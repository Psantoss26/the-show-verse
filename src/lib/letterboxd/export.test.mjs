import { test } from "node:test";
import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";
import {
  buildLetterboxdImport,
  chunkLetterboxdImport,
  letterboxdRating,
  listZipEntries,
  parseCsv,
  readLetterboxdFiles,
} from "./export.js";
import { pickLetterboxdMatch } from "./resolve.js";

const DIARY = `Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date
2023-05-15,"Crouching Tiger, Hidden Dragon",2000,https://boxd.it/a,4.5,,,2023-05-14
2024-01-02,The Matrix,1999,https://boxd.it/b,5,Yes,,2024-01-01
2019-03-03,The Matrix,1999,https://boxd.it/c,4,,,2019-03-03
`;
const WATCHED = `Date,Name,Year,Letterboxd URI
2020-02-02,The Matrix,1999,https://boxd.it/m
2020-02-03,Amélie,2001,https://boxd.it/n
`;
const RATINGS = `Date,Name,Year,Letterboxd URI,Rating
2024-01-02,The Matrix,1999,https://boxd.it/m,5
2021-07-07,Amélie,2001,https://boxd.it/n,3.5
`;

const LIKES = `Date,Name,Year,Letterboxd URI
2022-03-03,Amélie,2001,https://boxd.it/n
`;
const WATCHLIST = `Date,Name,Year,Letterboxd URI
2024-02-02,Paris\, Texas,1984,https://boxd.it/p
2024-02-03,Paris\, Texas,1984,https://boxd.it/p
`;

// ZIP mínimo (deflate) para probar el lector.
function makeZip(files) {
  const encoder = new TextEncoder();
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const nameBytes = encoder.encode(name);
    const data = deflateRawSync(Buffer.from(text));
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt16LE(nameBytes.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBytes, data);
    centrals.push(central, nameBytes);
    offset += 30 + nameBytes.length + data.length;
  }
  const centralSize = centrals.reduce((sum, part) => sum + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  const buffer = Buffer.concat([...locals, ...centrals, end]);
  return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.length);
}

test("lee los CSV de la raíz del ZIP y no los de deleted/ ni lists/", async () => {
  const zip = makeZip({
    "diary.csv": DIARY,
    "deleted/diary.csv": "Date,Name\n2000-01-01,Nope\n",
    "lists/ratings.csv": "x",
    "ratings.csv": RATINGS,
    "likes/films.csv": LIKES,
    "watchlist.csv": WATCHLIST,
  });
  assert.equal(listZipEntries(zip).length, 6);
  const file = { name: "letterboxd-export.zip", arrayBuffer: async () => zip };
  const texts = await readLetterboxdFiles([file]);
  assert.deepEqual(Object.keys(texts).sort(), ["diary.csv", "likes/films.csv", "ratings.csv", "watchlist.csv"]);
  assert.equal(texts["diary.csv"], DIARY);
});

test("parsea CSV con comillas y BOM", () => {
  const rows = parseCsv(`﻿${DIARY}`);
  assert.equal(rows[0].name, "Crouching Tiger, Hidden Dragon");
  assert.equal(rows[0]["watched date"], "2023-05-14");
});

test("estrellas a 1–10", () => {
  assert.equal(letterboxdRating("0.5"), 1);
  assert.equal(letterboxdRating("3.5"), 7);
  assert.equal(letterboxdRating("5"), 10);
  assert.equal(letterboxdRating(""), null);
});

test("diario como historial, vistas sin diario sin fecha y puntuaciones", () => {
  const data = buildLetterboxdImport({ "diary.csv": DIARY, "watched.csv": WATCHED, "ratings.csv": RATINGS });
  assert.equal(data.films.length, 3);
  assert.deepEqual(
    data.history.map((item) => [item.film, item.watchedAt.slice(0, 10), item.rewatch, item.undated]),
    [
      ["crouching tiger hidden dragon|2000", "2023-05-14", false, false],
      ["the matrix|1999", "2024-01-01", true, false],
      ["the matrix|1999", "2019-03-03", false, false],
      ["amelie|2001", "2020-02-03", false, true],
    ],
  );
  const ratings = Object.fromEntries(data.ratings.map((item) => [item.film, item.rating]));
  // Sin ratings.csv para Tigre y Dragón: la del diario.
  assert.deepEqual(ratings, { "the matrix|1999": 10, "amelie|2001": 7, "crouching tiger hidden dragon|2000": 9 });

  const chunks = chunkLetterboxdImport(data, 2);
  assert.equal(chunks.length, 2);
  assert.equal(chunks[0].history.length, 3);
  assert.equal(chunks[1].films[0].key, "amelie|2001");
  assert.equal(chunks[1].ratings[0].rating, 7);
});

test("elige la película de TMDb por título y año", () => {
  const results = [
    { id: 1, title: "Matrix", original_title: "The Matrix", release_date: "2021-12-22" },
    { id: 2, title: "Matrix", original_title: "The Matrix", release_date: "1999-03-30" },
    { id: 3, title: "Otra", original_title: "Other", release_date: "1999-01-01" },
  ];
  assert.equal(pickLetterboxdMatch(results, { name: "The Matrix", year: 1999 }).id, 2);
  assert.equal(pickLetterboxdMatch(results, { name: "Nada que ver", year: 2010 }), null);
  assert.equal(pickLetterboxdMatch([{ id: 4, title: "Festival", release_date: "2001-01-01" }], { name: "Festival cut", year: 2000 }).id, 4);
  assert.equal(pickLetterboxdMatch([{ id: 5, title: "Distinta" }], { name: "Sin año" }), null);
});

test("solo envía visionados y notas nuevos o cambiados", async () => {
  const { pendingLetterboxdImport, letterboxdChunkKeys } = await import("./export.js");
  const data = buildLetterboxdImport({ "diary.csv": DIARY, "watched.csv": WATCHED, "ratings.csv": RATINGS });
  const first = pendingLetterboxdImport(data, new Set());
  assert.equal(first.films.length, 3);
  const synced = new Set(letterboxdChunkKeys(first));
  assert.equal(pendingLetterboxdImport(data, synced).films.length, 0);

  // Cambia la nota de Amélie y se registra un visionado nuevo de Heat.
  const changed = buildLetterboxdImport({
    "diary.csv": `${DIARY}2025-01-01,Heat,1995,x,,,,2025-01-01\n`,
    "watched.csv": WATCHED,
    "ratings.csv": RATINGS.replace("Amélie,2001,https://boxd.it/n,3.5", "Amélie,2001,https://boxd.it/n,5"),
  });
  const next = pendingLetterboxdImport(changed, synced);
  assert.deepEqual(next.films.map((film) => film.key).sort(), ["amelie|2001", "heat|1995"]);
  assert.deepEqual(next.ratings.map((item) => [item.film, item.rating]), [["amelie|2001", 10]]);
  assert.deepEqual(next.history.map((item) => item.watchedAt.slice(0, 10)), ["2025-01-01"]);
});

test("likes como favoritas y watchlist como pendientes, en sus tandas", async () => {
  const { pendingLetterboxdImport, letterboxdChunkKeys } = await import("./export.js");
  const csvWatchlist = 'Date,Name,Year,Letterboxd URI\n2024-02-02,"Paris, Texas",1984,x\n2024-02-03,"Paris, Texas",1984,x\n';
  const data = buildLetterboxdImport({ "ratings.csv": RATINGS, "likes/films.csv": LIKES, "watchlist.csv": csvWatchlist });
  assert.deepEqual(data.favorites, [{ film: "amelie|2001", addedAt: "2022-03-03T12:00:00.000Z" }]);
  assert.deepEqual(data.watchlist, [{ film: "paris texas|1984", addedAt: "2024-02-02T12:00:00.000Z" }]);
  const [chunk] = chunkLetterboxdImport(data);
  assert.equal(chunk.favorites.length, 1);
  assert.equal(chunk.watchlist.length, 1);
  const synced = new Set(letterboxdChunkKeys(chunk));
  assert.equal(pendingLetterboxdImport(data, synced).films.length, 0);
});

test("CSV sueltos: films.csv son los likes", async () => {
  const file = (name, text) => ({ name, text: async () => text });
  const texts = await readLetterboxdFiles([file("films.csv", LIKES), file("watchlist.csv", "a")]);
  assert.deepEqual(Object.keys(texts).sort(), ["likes/films.csv", "watchlist.csv"]);
});

const REVIEWS = `Date,Name,Year,Letterboxd URI,Rating,Rewatch,Review,Tags,Watched Date
2024-01-02,The Matrix,1999,https://boxd.it/r1,5,Yes,"<p>Still <i>perfect</i> &amp; loud.</p><p>Second line<br />third</p>",,2024-01-01
2019-03-04,The Matrix,1999,https://boxd.it/r2,4,,First watch,,2019-03-03
2021-07-07,Amélie,2001,https://boxd.it/r3,3.5,,"   ",,2021-07-07
`;

test("reseñas: una por entrada, en texto plano y con su fecha", async () => {
  const { letterboxdChunkKeys, pendingLetterboxdImport } = await import("./export.js");
  const zip = makeZip({
    "reviews.csv": REVIEWS,
    "deleted/reviews.csv": "Date,Name\n2000-01-01,Nope\n",
  });
  const texts = await readLetterboxdFiles([{ name: "letterboxd.zip", arrayBuffer: async () => zip }]);
  assert.deepEqual(Object.keys(texts), ["reviews.csv"]);

  const data = buildLetterboxdImport(texts);
  assert.deepEqual(
    data.reviews.map((item) => [item.film, item.body, item.reviewedAt.slice(0, 10), item.uri]),
    [
      ["the matrix|1999", "Still perfect & loud.\n\nSecond line\nthird", "2024-01-02", "https://boxd.it/r1"],
      ["the matrix|1999", "First watch", "2019-03-04", "https://boxd.it/r2"],
    ],
  );
  assert.equal(data.reviews[0].spoiler, false);

  const [chunk] = chunkLetterboxdImport(data);
  assert.equal(chunk.reviews.length, 2);
  const synced = new Set(letterboxdChunkKeys(chunk));
  assert.equal(pendingLetterboxdImport(data, synced).reviews.length, 0);
});

test("reseñas sueltas y recorte al máximo", async () => {
  const { letterboxdReviewBody, LETTERBOXD_REVIEW_MAX } = await import("./export.js");
  const texts = await readLetterboxdFiles([{ name: "reviews.csv", text: async () => REVIEWS }]);
  assert.deepEqual(Object.keys(texts), ["reviews.csv"]);
  const long = letterboxdReviewBody("a".repeat(LETTERBOXD_REVIEW_MAX + 50));
  assert.equal(long.length, LETTERBOXD_REVIEW_MAX);
  assert.ok(long.endsWith("…"));
  assert.equal(letterboxdReviewBody("x &#128512; &#99999999; y"), "x 😀 &#99999999; y");
});

test("resolución: no acepta una ficha casi vacía solo porque coincide el año", async () => {
  const { resolveLetterboxdFilm } = await import("./resolve.js");
  // Respuestas reales de TMDb (es-ES/en-US) para cada intento.
  const catalog = {
    "The Gentlemen": ({ primary_release_year, language }) =>
      primary_release_year === 2019
        ? [{ id: 991530, title: "Gentlemen Of The World", original_title: "Gentlemen Of The World", release_date: "2019-06-24", vote_count: 1 }]
        : [{ id: 522627, title: language === "en-US" ? "The Gentlemen" : "The Gentlemen: Los señores de la mafia", original_title: "The Gentlemen", release_date: "2020-01-01", vote_count: 6000 }],
    300: ({ primary_release_year }) =>
      primary_release_year === 2006
        ? [{ id: 719963, title: "Home Movies 300-1", original_title: "Home Movies 300-1", release_date: "2006-01-01", vote_count: 0 }]
        : [{ id: 1271, title: "300", original_title: "300", release_date: "2007-03-07", vote_count: 14000 }],
    Snowpiercer: ({ language }) =>
      language === "en-US"
        ? [{ id: 110415, title: "Snowpiercer", original_title: "설국열차", release_date: "2013-08-01", vote_count: 10000 }]
        : [
            { id: 612154, title: "Snowpiercer International Special Animation", original_title: "Snowpiercer International Special Animation", release_date: "2013-01-01", vote_count: 2 },
            { id: 110415, title: "Rompenieves", original_title: "설국열차", release_date: "2013-08-01", vote_count: 10000 },
          ],
    "Spirited Away": () => [{ id: 129, title: "El viaje de Chihiro", original_title: "千と千尋の神隠し", release_date: "2001-07-20", vote_count: 17000 }],
  };
  const search = async (query, params) => catalog[query]?.(params) || [];
  const details = async (id) => ({ 110415: { title: "Rompenieves", poster_path: "/es.jpg" }, 522627: { title: "The Gentlemen: Los señores de la mafia" } })[id] || null;

  assert.equal((await resolveLetterboxdFilm({ name: "The Gentlemen", year: 2019 }, { search, details })).tmdbId, 522627);
  assert.equal((await resolveLetterboxdFilm({ name: "300", year: 2006 }, { search, details })).tmdbId, 1271);
  const snow = await resolveLetterboxdFilm({ name: "Snowpiercer", year: 2013 }, { search, details });
  assert.deepEqual(snow, { tmdbId: 110415, mediaType: "movie", title: "Rompenieves", posterPath: "/es.jpg", replaces: [612154] });
  // Sin coincidencia de título pero conocida y del mismo año: se acepta.
  assert.equal((await resolveLetterboxdFilm({ name: "Spirited Away", year: 2001 }, { search: async (q, p) => (p.language === "es-ES" ? catalog["Spirited Away"]() : []), details })).tmdbId, 129);
});

test("resolución: una homónima de otra época o sin votos no gana a la película buena", async () => {
  const { resolveLetterboxdFilm } = await import("./resolve.js");
  const paprika = { id: 4977, original_title: "パプリカ", release_date: "2006-10-01", vote_count: 4000, poster_path: "/p.jpg" };
  const parasite = { id: 496243, original_title: "기생충", release_date: "2019-05-30", vote_count: 19000, poster_path: "/g.jpg" };
  const catalog = {
    // En español el título no coincide; sin año aparece otra «Paprika».
    Paprika: ({ primary_release_year, year, language }) => [
      { ...paprika, title: language === "en-US" ? "Paprika" : "Paprika, el reino de los sueños" },
      ...(primary_release_year || year
        ? []
        : [{ id: 315646, title: "Paprika", original_title: "Paprika", release_date: "1959-01-01", vote_count: 1 }]),
    ],
    // Un corto del mismo año, sin votos, con el título idéntico.
    Parasite: ({ language }) => [
      { id: 1, title: "Parasite", original_title: "Parasite", release_date: "2019-02-02", vote_count: 0 },
      { ...parasite, title: language === "en-US" ? "Parasite" : "Parásitos" },
    ],
    // Estreno en TMDb un año después, y un corto con el año exacto.
    Crash: () => [
      { id: 2, title: "Crash", original_title: "Crash", release_date: "2004-03-01", vote_count: 0 },
      { id: 1640, title: "Crash", original_title: "Crash", release_date: "2005-05-06", vote_count: 3500 },
    ],
    // La del año exacto existe, pero es casi desconocida.
    Split: () => [
      { id: 358364, title: "Split", original_title: "Split", release_date: "2016-04-07", vote_count: 59 },
      { id: 381288, title: "Split", original_title: "Split", release_date: "2017-01-19", vote_count: 18000 },
    ],
    Lejana: () => [{ id: 3, title: "Lejana", original_title: "Lejana", release_date: "1950-01-01", vote_count: 900 }],
  };
  const search = async (query, params) => catalog[query]?.(params) || [];
  const resolve = (name, year) => resolveLetterboxdFilm({ name, year }, { search, details: async () => null });

  assert.equal((await resolve("Paprika", 2006)).tmdbId, 4977);
  assert.equal((await resolve("Parasite", 2019)).tmdbId, 496243);
  assert.equal((await resolve("Crash", 2004)).tmdbId, 1640);
  assert.equal((await resolve("Split", 2016)).tmdbId, 381288);
  // Mejor sin resolver que con la portada de otra.
  assert.equal(await resolve("Lejana", 2010), null);
});

test("resolución: señala la película equivocada que se guardó antes", async () => {
  const { mapLetterboxdChunk, resolveLetterboxdFilms } = await import("./resolve.js");
  const good = { id: 4977, original_title: "パプリカ", release_date: "2006-10-01", vote_count: 4000, poster_path: "/p.jpg" };
  const old = { id: 315646, title: "Paprika", original_title: "Paprika", release_date: "1959-01-01", vote_count: 30, poster_path: "/o.jpg" };
  const search = async (query, { primary_release_year: year, year: anyYear, language }) => {
    const wanted = year || anyYear;
    return [{ ...good, title: language === "en-US" ? "Paprika" : "Paprika, el reino de los sueños" }, old].filter(
      (movie) => !wanted || movie.release_date.startsWith(String(wanted)),
    );
  };
  const options = { search, details: async () => null };
  const film = { key: "paprika|2006", name: "Paprika", year: 2006 };

  const { resolved } = await resolveLetterboxdFilms([film], options);
  const chunk = mapLetterboxdChunk({ watchlist: [{ film: film.key, addedAt: "2024-02-02T12:00:00.000Z" }] }, resolved);
  assert.equal(chunk.watchlist[0].tmdbId, 4977);
  assert.deepEqual(chunk.watchlist[0].replaces, [315646]);

  // Si la exportación trae también la otra, sus filas son buenas.
  const both = await resolveLetterboxdFilms([film, { key: "paprika|1959", name: "Paprika", year: 1959 }], options);
  assert.equal(both.resolved.get("paprika|1959").tmdbId, 315646);
  assert.equal(both.resolved.get(film.key).replaces, undefined);
});

test("exportación: cada película lleva el enlace a su ficha, no el de la entrada del diario", async () => {
  const { buildLetterboxdImport, letterboxdFilmUri } = await import("./export.js");
  const data = buildLetterboxdImport({
    "diary.csv": "Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date\n2024-01-02,Paprika,2006,https://boxd.it/entrada1,,,,2024-01-01\n",
    "watched.csv": "Date,Name,Year,Letterboxd URI\n2024-01-02,Paprika,2006,https://boxd.it/23wW\n",
    "watchlist.csv": "Date,Name,Year,Letterboxd URI\n2024-01-03,Gemelas,2020,https://boxd.it/aaaa\n2024-01-04,Gemelas,2020,https://boxd.it/bbbb\n",
  });
  assert.equal(data.films.find((film) => film.name === "Paprika").uri, "https://boxd.it/23wW");
  assert.equal(data.history.length, 1);
  // Mismo nombre y año, dos fichas: son dos películas.
  assert.equal(new Set(data.watchlist.map((item) => item.film)).size, 2);

  assert.equal(letterboxdFilmUri("http://www.letterboxd.com/film/paprika-2006/"), "https://letterboxd.com/film/paprika-2006");
  for (const other of ["https://evil.test/23wW", "https://boxd.it.evil.test/a", "https://boxd.it/a?x=1", "https://letterboxd.com/ana/film/paprika/", "", null]) {
    assert.equal(letterboxdFilmUri(other), "");
  }
});

test("tandas: las homónimas viajan juntas aunque una ya se enviara", async () => {
  const { chunkLetterboxdImport, letterboxdChunkKeys, pendingLetterboxdImport } = await import("./export.js");
  const films = [["paprika", 1959], ["split", 2016], ["paprika", 2006]].map(([name, year]) => ({ key: `${name}|${year}`, name, year }));
  const item = (film) => ({ film, addedAt: "2024-01-01T12:00:00.000Z" });
  const data = { films, history: [], ratings: [], reviews: [], favorites: [], watchlist: films.map((film) => item(film.key)) };
  const chunks = chunkLetterboxdImport(data, 2);
  assert.deepEqual(chunks.map((chunk) => chunk.films.map((film) => film.key)), [["paprika|1959", "paprika|2006"], ["split|2016"]]);

  const sent = new Set(letterboxdChunkKeys({ ...data, watchlist: [item("paprika|1959"), item("split|2016")] }));
  const pending = pendingLetterboxdImport(data, sent);
  assert.deepEqual(pending.watchlist.map((entry) => entry.film), ["paprika|2006"]);
  assert.deepEqual(pending.films.map((film) => film.key), ["paprika|1959", "paprika|2006"]);
});

test("resolución: manda la ficha de Letterboxd y no el nombre", async () => {
  const { mapLetterboxdChunk, resolveLetterboxdFilm, resolveLetterboxdFilms } = await import("./resolve.js");
  const wrong = { id: 111, title: "Manolito", original_title: "Manolito", release_date: "1999-01-01", vote_count: 90, poster_path: null };
  const film = { key: "manolito|1999", name: "Manolito", year: 1999, uri: "https://boxd.it/abcd" };
  const options = (linked, details) => ({
    search: async () => [wrong], details: async () => null, readFilm: async () => linked, title: async () => details,
  });
  const right = { title: "Manolito Gafotas", poster_path: "/m.jpg" };
  assert.deepEqual(await resolveLetterboxdFilm(film, options({ tmdbId: 72900, mediaType: "movie" }, right)), {
    tmdbId: 72900, mediaType: "movie", title: "Manolito Gafotas", posterPath: "/m.jpg", replaces: [111],
  });
  // Sin ficha legible o con un id que TMDb ya no tiene: por nombre y año.
  assert.equal((await resolveLetterboxdFilm(film, options(null, right))).tmdbId, 111);
  assert.equal((await resolveLetterboxdFilm(film, options({ tmdbId: 72900, mediaType: "movie" }, null))).tmdbId, 111);
  // TMDb no responde: sin resolver, no se adivina.
  const down = { ...options({ tmdbId: 72900, mediaType: "movie" }), title: async () => { throw new Error("TMDb 503"); } };
  assert.equal((await resolveLetterboxdFilms([film], down)).missing.length, 1);
  // Las series de Letterboxd siguen siendo series.
  const { resolved } = await resolveLetterboxdFilms([film], options({ tmdbId: 111, mediaType: "tv" }, { name: "Serie", poster_path: "/s.jpg" }));
  const [entry] = mapLetterboxdChunk({ watchlist: [{ film: film.key, addedAt: null }] }, resolved).watchlist;
  assert.deepEqual([entry.mediaType, entry.tmdbId, entry.title, entry.replaces], ["tv", 111, "Serie", [111]]);
});

test("sincronización: lo que no se pudo comprobar en su ficha se vuelve a enviar", async () => {
  const { letterboxdChunkKeys, pendingLetterboxdImport } = await import("./export.js");
  const { resolveLetterboxdFilms } = await import("./resolve.js");
  const movie = { id: 111, title: "Manolito", original_title: "Manolito", release_date: "1999-01-01", vote_count: 90, poster_path: "/x.jpg" };
  const films = ["ok", "blocked", "noid"].map((id) => ({ key: `${id}|1999`, name: "Manolito", year: 1999, uri: id }));
  const options = {
    search: async () => [movie],
    details: async () => null,
    title: async () => ({ title: "Manolito", poster_path: "/x.jpg" }),
    readFilm: async (uri) => {
      if (uri === "blocked") throw new Error("403");
      return uri === "ok" ? { tmdbId: 72900, mediaType: "movie" } : null;
    },
  };
  const { resolved, missing, unconfirmed } = await resolveLetterboxdFilms(films, options);
  assert.equal(resolved.get("blocked|1999").tmdbId, 111);
  assert.equal(missing.length, 0);
  assert.deepEqual(unconfirmed, ["blocked|1999"]);
  // TMDb no responde: tampoco se da por enviada.
  const down = await resolveLetterboxdFilms([films[0]], { ...options, title: async () => { throw new Error("503"); } });
  assert.deepEqual([down.missing.length, down.unconfirmed], [1, ["ok|1999"]]);

  const data = { films, watchlist: films.map((film) => ({ film: film.key, addedAt: null })) };
  const sent = new Set(letterboxdChunkKeys(data, unconfirmed));
  assert.deepEqual(pendingLetterboxdImport(data, sent).watchlist.map((item) => item.film), ["blocked|1999"]);
});

test("tandas: cada una lleva las demás películas de título parecido, aunque ya se enviaran", async () => {
  const { chunkLetterboxdImport, pendingLetterboxdImport, letterboxdFavoriteKey } = await import("./export.js");
  const { mapLetterboxdChunk } = await import("./resolve.js");
  const films = [["Paprika", 2006], ["Paprika: The Dream CG World", 2007], ["Paprikash", 2006]].map(([name, year]) => ({
    key: `${name.toLowerCase().replace(":", "")}|${year}`, name, year,
  }));
  const favorites = films.map((film) => ({ film: film.key, addedAt: "2024-02-02T12:00:00.000Z" }));
  const synced = new Set(favorites.slice(1).map(letterboxdFavoriteKey));
  const [chunk] = chunkLetterboxdImport(pendingLetterboxdImport({ films, favorites }, synced));
  assert.deepEqual(chunk.films.map((film) => film.key), ["paprika|2006"]);
  assert.deepEqual(chunk.rivals, ["paprika the dream cg world|2007"]);
  const resolved = new Map([["paprika|2006", { tmdbId: 4977, mediaType: "movie", title: "Paprika" }]]);
  assert.equal(mapLetterboxdChunk(chunk, resolved).favorites[0].film, "paprika|2006");
});
