import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

import {
  buildExternalLinks,
  justwatchCacheKey,
  justwatchQuery,
  letterboxdQuery,
  letterboxdUrl,
  normalizeUrl,
  seriesGraphUrl,
} from "./externalLinks.js";

test("normalizeUrl añade https:// y descarta vacíos", () => {
  assert.equal(normalizeUrl("hbo.com/show"), "https://hbo.com/show");
  assert.equal(normalizeUrl(" http://a.b "), "http://a.b");
  assert.equal(normalizeUrl("https://a.b"), "https://a.b");
  assert.equal(normalizeUrl("   "), null);
  assert.equal(normalizeUrl(null), null);
});

test("SeriesGraph solo para series con nombre; Letterboxd solo películas", () => {
  assert.equal(
    seriesGraphUrl("tv", { id: 1399, name: "Juego de tronos", original_name: "Game of Thrones" }),
    "https://seriesgraph.com/show/1399-game-of-thrones",
  );
  assert.equal(seriesGraphUrl("movie", { id: 1, name: "x" }), null);
  assert.equal(seriesGraphUrl("tv", { id: 1 }), null);

  assert.equal(
    letterboxdUrl({ isMovie: true, title: "Dune", imdbId: "tt1160419" }),
    "https://letterboxd.com/imdb/tt1160419/",
  );
  assert.equal(
    letterboxdUrl({ isMovie: true, title: "Dune: Part Two" }),
    "https://letterboxd.com/search/Dune%3A%20Part%20Two/",
  );
  assert.equal(letterboxdUrl({ isMovie: false, title: "Dune" }), null);
});

test("consultas de JustWatch y Letterboxd", () => {
  assert.equal(justwatchCacheKey("movie", 5, " 2021 "), "showverse:jw:movie:5:2021");
  assert.equal(justwatchCacheKey("tv", 5, undefined), "showverse:jw:tv:5:");

  const byTitle = new URLSearchParams(justwatchQuery({ title: "Dune", yearIso: "2021" }));
  assert.deepEqual(Object.fromEntries(byTitle), { country: "es", year: "2021", title: "Dune" });

  const tmdbWatch = new URLSearchParams(
    justwatchQuery({ title: "Dune", watchLink: "https://www.themoviedb.org/movie/1/watch" }),
  );
  assert.equal(tmdbWatch.get("title"), "Dune");
  assert.equal(tmdbWatch.get("watchnow"), null);

  const direct = new URLSearchParams(
    justwatchQuery({ title: "Dune", watchLink: "https://www.justwatch.com/es/pelicula/dune" }),
  );
  assert.equal(direct.get("watchnow"), "https://www.justwatch.com/es/pelicula/dune");
  assert.equal(direct.get("title"), null);

  assert.equal(letterboxdQuery({ imdbId: "tt1", title: "X" }), "imdb=tt1");
  assert.equal(letterboxdQuery({ title: "X Y" }), "title=X+Y");
});

test("lista de enlaces: orden, filtros por tipo e Instagram", () => {
  const ids = (links) => links.map((l) => l.id);
  const movie = buildExternalLinks({
    officialSiteUrl: "https://dune.com",
    justwatchHref: "https://jw",
    isMovie: true,
    letterboxdHref: "https://lb",
    type: "movie",
    seriesGraphHref: "https://sg",
    filmAffinitySearchUrl: "https://fa",
  });
  assert.deepEqual(ids(movie).slice(0, 4), ["web", "jw", "lb", "fa"]);

  const tv = buildExternalLinks({
    isMovie: false,
    letterboxdHref: "https://lb",
    type: "tv",
    seriesGraphHref: "https://sg",
    filmAffinitySearchUrl: "https://fa",
    instagramId: "gameofthrones",
  });
  assert.ok(ids(tv).includes("sg"));
  assert.ok(!ids(tv).includes("lb"));
  assert.ok(tv.some((l) => String(l.href).includes("instagram.com/gameofthrones")));
});

test("la ficha usa el hook de enlaces externos", async () => {
  const src = await readFile(new URL("../../components/details/DetailsClient.jsx", import.meta.url), "utf8");
  assert.match(src, /useExternalLinks\(\{/);
  assert.doesNotMatch(src, /\/api\/links\/justwatch/);
  assert.doesNotMatch(src, /const normalizeUrl = /);
});
