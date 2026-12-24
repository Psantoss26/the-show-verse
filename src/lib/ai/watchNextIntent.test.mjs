import assert from "node:assert/strict";
import test from "node:test";

import { describeIntent, genreIdsFor, parseWatchIntent } from "./watchNextIntent.js";

const NOW = new Date("2026-11-04T12:00:00Z");
const parse = (q) => parseWatchIntent(q, { now: NOW });

test("tipo de título", () => {
  assert.equal(parse("una peli de acción").mediaType, "movie");
  assert.equal(parse("una serie para el finde").mediaType, "tv");
  assert.equal(parse("pelis o series de terror").mediaType, null);
  assert.equal(parse("qué hay en cines").mediaType, "movie");
  assert.equal(parse("una miniserie de crimen").mediaType, "tv");
  // Minutos sin tipo: película (las series se miden por capítulos).
  assert.equal(parse("una comedia de menos de 90 minutos").mediaType, "movie");
  assert.equal(parse("una serie de menos de 30 minutos").mediaType, "tv");
  assert.equal(parse("algo corto").mediaType, null);
});

test("géneros pedidos y excluidos, con negación", () => {
  const a = parse("Serie coreana de misterio sin romance");
  assert.deepEqual(a.genres, ["mystery"]);
  assert.deepEqual(a.excludeGenres, ["romance"]);

  const b = parse("que no sea de miedo ni drama, algo para reír");
  assert.deepEqual(b.genres, ["comedy"]);
  assert.deepEqual(b.excludeGenres.sort(), ["drama", "horror"]);

  // «animado» suelto es un ánimo, no animación.
  assert.deepEqual(parse("algo animado para esta noche").genres, []);
  assert.ok(parse("una peli animada").genres.includes("animation"));
  assert.ok(parse("documental de hechos reales").genres.includes("documentary"));
});

test("ánimos: ligero, llorar, pensar, con niños", () => {
  assert.deepEqual(parse("Una serie ligera para desconectar").moods, ["lighthearted"]);
  assert.ok(parse("algo para llorar").moods.includes("cry"));
  assert.ok(parse("algo que me haga pensar, con giros").moods.includes("mindBending"));
  const kids = parse("pelis para ver con niños");
  assert.ok(kids.moods.includes("kids"));
  // Con niños: familia O animación, y nada de terror; sin nombrarlos.
  assert.deepEqual(kids.genres.sort(), ["animation", "family"]);
  assert.ok(kids.excludeGenres.includes("horror"));
  assert.equal(describeIntent(kids), "películas, para ver con niños");
});

test("duración en minutos, horas y palabras", () => {
  assert.equal(parse("comedia de menos de 90 minutos").runtime.max, 90);
  assert.equal(parse("algo de menos de 2 horas").runtime.max, 120);
  assert.equal(parse("que no pase de una hora y media").runtime.max, 90);
  assert.equal(parse("película de más de 150 min").runtime.min, 150);
  const around = parse("película de 2 horas y media");
  assert.deepEqual([around.runtime.min, around.runtime.max], [135, 165]);
  assert.equal(parse("algo corto").runtime.max, 100);
  assert.equal(parse("una serie con capítulos cortos").runtime.episodes.max, 35);
});

test("nota mínima", () => {
  assert.equal(parse("con más de 7").rating.min, 7);
  assert.equal(parse("nota de 7,5 o más").rating.min, 7.5);
  assert.equal(parse("algo con buena nota").rating.min, 7);
  assert.equal(parse("una obra maestra").rating.min, 7.8);
  // Los minutos no son nota.
  assert.equal(parse("de más de 90 minutos").rating, null);
  assert.equal(parse("de más de 2 horas").rating, null);
});

test("plataformas de España, sin falsos positivos", () => {
  assert.deepEqual(parse("una comedia en Netflix").providers.map((p) => p.key), ["netflix"]);
  assert.deepEqual(
    parse("algo en HBO Max o Disney+").providers.map((p) => p.key).sort(),
    ["disney", "max"],
  );
  assert.deepEqual(parse("anime en Crunchyroll").providers.map((p) => p.key), ["crunchyroll"]);
  assert.deepEqual(parse("de 90 minutos como máximo").providers, []);
  assert.deepEqual(parse("algo que no esté en Netflix").providers, []);
  assert.deepEqual(parse("en Prime Video").providers[0].ids, [119, 2100]);
});

test("cines, época y novedad", () => {
  assert.equal(parse("qué hay en cines de terror").inCinemas, true);
  assert.equal(parse("pelis de los 80").years.from, "1980-01-01");
  assert.equal(parse("thrillers de los 90").years.to, "1999-12-31");
  // «los 10 mejores» y «de 90 minutos» no son décadas.
  assert.equal(parse("los 10 mejores thrillers").years, null);
  assert.equal(parse("una de 90 minutos").years, null);
  assert.equal(parse("de 1996").years.from, "1996-01-01");
  assert.equal(parse("entre 2010 y 2015").years.to, "2015-12-31");
  assert.equal(parse("series nuevas en Disney+").years.recent, true);
  // «algo nuevo» es «que no haya visto», no un estreno.
  assert.equal(parse("algo nuevo que ver").years, null);
  assert.equal(parse("un clásico del western").years.classic, true);
});

test("país o idioma original", () => {
  assert.equal(parse("serie coreana").origin.language, "ko");
  assert.equal(parse("anime").origin.language, "ja");
  assert.equal(parse("una peli española").origin.country, "ES");
});

test("parecida a un título o a mis favoritas", () => {
  assert.deepEqual(parse("Algo parecido a mis favoritas").similar, { favorites: true, title: null });
  assert.equal(parse('parecida a "La casa de papel"').similar.title, "La casa de papel");
  assert.equal(parse("Algo como Dark pero más corto").similar.title, "Dark");
  assert.equal(parse("si me gustó Breaking Bad, ¿qué veo?").similar.title, "Breaking Bad");
  // «como para reír» no es un título.
  assert.equal(parse("algo como para reír").similar, null);
});

test("pendientes, rever, futuro, número de títulos", () => {
  assert.equal(parse("algo para llorar de mis pendientes").onlyWatchlist, true);
  assert.equal(parse("algo que ya haya visto para rever").rewatch, true);
  assert.equal(parse("los próximos estrenos más esperados").future, true);
  assert.equal(parse("recomiéndame 3 series").count, 3);
  assert.equal(parse("dame un par de pelis").count, 2);
});

test("sin criterios no hay filtros", () => {
  const i = parse("Recomiéndame algo");
  assert.equal(i.hasConstraints, false);
  assert.equal(i.hasIntent, false);
});

test("géneros de TMDb por tipo", () => {
  assert.deepEqual(genreIdsFor(["scifi"], "movie"), [878]);
  assert.deepEqual(genreIdsFor(["scifi"], "tv"), [10765]);
  // Las series no tienen terror como género (va por palabra clave).
  assert.deepEqual(genreIdsFor(["horror"], "tv"), []);
});

test("la descripción resume los criterios", () => {
  assert.equal(
    describeIntent(parse("Una comedia en Netflix de menos de 90 minutos con más de 7")),
    "películas de comedia, de 90 min como mucho, nota de 7 o más, en Netflix",
  );
  assert.equal(
    describeIntent(parse("que no sea de miedo ni drama, algo para reír")),
    "títulos de comedia, para reír, sin drama ni terror",
  );
});

test("«sin más de 4 temporadas» no es nota, y «en caso de ser serie» no fija el tipo", () => {
  const i = parse("los mejores títulos de comedia que tenga en pendientes entre 2010 y 2015 y en caso de ser serie sin más de 4 temporadas");
  assert.equal(i.mediaType, null);
  assert.equal(i.rating.min, 7, "«los mejores» pide bien valoradas");
  assert.deepEqual([i.seasons.min, i.seasons.max], [null, 4]);
  assert.equal(i.onlyWatchlist, true);
  assert.equal(
    describeIntent(i),
    "títulos de comedia, bien valoradas, si es serie, de 4 temporadas como mucho, de 2010 a 2015, de tus pendientes",
  );
});

test("temporadas en sus distintas formas", () => {
  assert.equal(parse("una serie de menos de 3 temporadas").seasons.max, 2);
  assert.equal(parse("serie de una sola temporada").seasons.max, 1);
  assert.equal(parse("series con al menos 5 temporadas").seasons.min, 5);
  assert.equal(parse("series de más de 3 temporadas").seasons.min, 4);
  assert.equal(parse("con más de 3 capítulos").rating, null);
  assert.equal(parse("que tengo en pendientes").onlyWatchlist, true);
});

// ---------------------------------------------------------------------------
// Inglés: mismos criterios que la petición equivalente en español.

const parseEn = (q) => parseWatchIntent(q, { now: NOW, lang: "en" });

test("inglés: las sugerencias de la página se interpretan", () => {
  const a = parseEn("Something short, intense and well rated");
  assert.equal(a.runtime.max, 100);
  assert.deepEqual(a.moods, ["thrill"]);
  assert.equal(a.rating.min, 7);
  const b = parseEn("A light show to unwind");
  assert.equal(b.mediaType, "tv");
  assert.deepEqual(b.moods, ["lighthearted"]);
  assert.deepEqual(parseEn("Well-paced science fiction").genres, ["scifi"]);
  assert.deepEqual(parseEn("Something like my favorites").similar, { favorites: true, title: null });
  assert.equal(parseEn("Recommend 3 things to watch now").count, 3);
  assert.equal(parseEn("Recommend something").hasIntent, false);
});

test("inglés: géneros, ánimos y negaciones", () => {
  const a = parseEn("Korean mystery show without romance or horror");
  assert.equal(a.mediaType, "tv");
  assert.equal(a.origin.language, "ko");
  assert.deepEqual(a.genres, ["mystery"]);
  assert.deepEqual(a.excludeGenres.sort(), ["horror", "romance"]);
  assert.deepEqual(parseEn("a funny movie that isn't too scary").excludeGenres, ["horror"]);
  assert.deepEqual(parseEn("I don't want any drama").excludeGenres, ["drama"]);
  assert.ok(parseEn("movies to watch with my kids").moods.includes("kids"));
  assert.ok(parseEn("something that makes me think").moods.includes("mindBending"));
  assert.ok(parseEn("a tearjerker").moods.includes("cry"));
  assert.deepEqual(parseEn("a movie based on a true story").keywords, ["trueStory"]);
  assert.ok(parseEn("superhero movies").keywords.includes("superhero"));
});

test("inglés: duración, nota y temporadas", () => {
  assert.equal(parseEn("a comedy under 90 minutes").runtime.max, 90);
  assert.equal(parseEn("less than an hour and a half").runtime.max, 90);
  assert.equal(parseEn("no longer than two hours").runtime.max, 120);
  assert.equal(parseEn("movies over 150 min").runtime.min, 150);
  const around = parseEn("a 2-hour movie").runtime;
  assert.deepEqual([around.min, around.max], [105, 135]);
  assert.equal(parseEn("a show with short episodes").runtime.episodes.max, 35);
  assert.equal(parseEn("a show with short episodes").runtime.max, null);
  assert.equal(parseEn("rated over 7").rating.min, 7);
  assert.equal(parseEn("7.5 or higher").rating.min, 7.5);
  assert.equal(parseEn("over 90 minutes").rating, null);
  assert.equal(parseEn("a masterpiece").rating.min, 7.8);
  assert.equal(parseEn("a series with no more than 4 seasons").seasons.max, 4);
  assert.equal(parseEn("shows with fewer than 3 seasons").seasons.max, 2);
  assert.equal(parseEn("shows with at least 5 seasons").seasons.min, 5);
  assert.equal(parseEn("more than 3 seasons").rating, null);
});

test("inglés: plataformas, cines y época", () => {
  assert.deepEqual(parseEn("a comedy on Netflix").providers.map((p) => p.key), ["netflix"]);
  assert.deepEqual(parseEn("something on Max or Prime").providers.map((p) => p.key).sort(), ["max", "prime"]);
  assert.deepEqual(parseEn("something not on Netflix").providers, []);
  assert.deepEqual(parseEn("90 minutes max").providers, []);
  assert.equal(parseEn("what's in theaters").inCinemas, true);
  assert.equal(parseEn("movies from the 80s").years.from, "1980-01-01");
  assert.equal(parseEn("2010s thrillers").years.to, "2019-12-31");
  assert.equal(parseEn("between 2010 and 2015").years.to, "2015-12-31");
  assert.equal(parseEn("movies since 2020").years.from, "2020-01-01");
  assert.equal(parseEn("movies before 2000").years.to, "1999-12-31");
  assert.equal(parseEn("new shows on Disney+").years.recent, true);
  assert.equal(parseEn("something new to watch").years, null);
  assert.equal(parseEn("a classic western").years.classic, true);
});

test("inglés: parecida a un título, sin que su nombre cuente como criterio", () => {
  const a = parseEn("Something like Modern Family but shorter");
  assert.equal(a.similar.title, "Modern Family");
  assert.equal(a.years, null);
  assert.deepEqual(a.genres, []);
  assert.equal(a.runtime.max, 100);
  assert.equal(parseEn('similar to "The Office"').similar.title, "The Office");
  assert.equal(parseEn("If I liked Breaking Bad, what should I watch?").similar.title, "Breaking Bad");
  assert.equal(parseEn("Shows like Dark on Netflix").similar.title, "Dark");
  assert.equal(parseEn("I'd like A comedy").similar, null);
  assert.equal(parseEn("something like a comedy").similar, null);
});

test("inglés: pendientes, rever, futuro y número", () => {
  assert.equal(parseEn("a movie from my watchlist").onlyWatchlist, true);
  assert.equal(parseEn("something I've already seen to watch again").rewatch, true);
  assert.equal(parseEn("something I haven't seen").rewatch, false);
  assert.equal(parseEn("the most anticipated upcoming releases").future, true);
  assert.equal(parseEn("give me a couple of movies").count, 2);
  assert.equal(parseEn("suggest three shows").count, 3);
  assert.equal(parseEn("show me a movie").mediaType, "movie");
});

test("con la web en inglés, una petición en español se sigue entendiendo", () => {
  for (const q of [
    "Una comedia en Netflix de menos de 90 minutos con más de 7",
    "Algo parecido a mis favoritas",
    "que no sea de miedo ni drama, algo para reír",
    "Algo como Dark pero más corto",
  ]) assert.deepEqual(parseEn(q), parse(q));
});

test("la descripción en inglés resume los criterios", () => {
  const en = (q) => describeIntent(parseEn(q), "en");
  assert.equal(
    en("A comedy on Netflix under 90 minutes rated over 7"),
    "comedy movies, 90 min at most, rated 7 or higher, on Netflix",
  );
  assert.equal(en("Korean mystery show without romance or horror"), "mystery series, Korean, no horror or romance");
  assert.equal(en("movies to watch with kids"), "movies, to watch with kids");
  assert.equal(en("documentaries from the 90s"), "documentaries, from the 90s");
  assert.equal(en("shows with fewer than 3 seasons"), "series, with fewer than 3 seasons");
  assert.equal(en("Something like Dark"), "titles, similar to “Dark”");
  assert.equal(en("something short from my watchlist"), "titles, short, from your watchlist");
});
