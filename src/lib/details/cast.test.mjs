import assert from "node:assert/strict";
import test from "node:test";

import {
  formatCreditNames,
  getMovieDirectorsFromCrew,
  pickCastBase,
  ssrMovieCastFrom,
  tmdbCreditsUrl,
} from "./cast.js";

test("directores: Director y Co-Director, nombres unidos por comas", () => {
  const crew = [
    { id: 1, name: "Ana", job: "Director" },
    { id: 2, name: "Luis", job: "Writer" },
    { id: 3, name: "Eva", job: "Co-Director" },
  ];
  const dirs = getMovieDirectorsFromCrew(crew);
  assert.deepEqual(dirs.map((p) => p.id), [1, 3]);
  assert.equal(formatCreditNames(dirs), "Ana, Eva");
  assert.deepEqual(getMovieDirectorsFromCrew(null), []);
  assert.equal(formatCreditNames([]), null);
});

test("reparto del servidor: solo películas con credits.cast", () => {
  const cast = [{ id: 1, name: "A" }];
  assert.equal(ssrMovieCastFrom("movie", { credits: { cast } }), cast);
  assert.equal(ssrMovieCastFrom("tv", { credits: { cast } }), null);
  assert.equal(ssrMovieCastFrom("movie", { credits: { cast: [] } }), null);
  assert.equal(ssrMovieCastFrom("movie", null), null);
});

test("base del reparto: TMDb primero, luego props, si no vacío", () => {
  const tmdb = [{ id: 1 }];
  const props = [{ id: 2 }];
  assert.equal(pickCastBase(tmdb, props), tmdb);
  assert.equal(pickCastBase([], props), props);
  assert.equal(pickCastBase(null, undefined).length, 0);
});

test("URL de créditos de TMDb", () => {
  assert.equal(
    tmdbCreditsUrl("tv", 1396, "k", { aggregate: true }),
    "https://api.themoviedb.org/3/tv/1396/aggregate_credits?api_key=k",
  );
  assert.equal(tmdbCreditsUrl("movie", 7, "k"), "https://api.themoviedb.org/3/movie/7/credits?api_key=k");
});
