import assert from "node:assert/strict";
import test from "node:test";

import {
  computeFilmographyProgress,
  formatProgressPercent,
} from "./filmographyProgress.js";

const NOW = Date.parse("2026-12-03T00:00:00Z");

const movie = (id, extra = {}) => ({
  id,
  media_type: "movie",
  kind: "acting",
  release_date: "2010-01-01",
  popularity: id,
  ...extra,
});
const show = (id, extra = {}) => ({
  id,
  media_type: "tv",
  kind: "acting",
  first_air_date: "2012-01-01",
  popularity: id,
  ...extra,
});

test("cuenta títulos únicos vistos sobre la filmografía estrenada", () => {
  const credits = [movie(1), movie(1, { kind: "crew", department: "Directing", job: "Director" }), movie(2), show(3), show(4)];
  const progress = computeFilmographyProgress(credits, [movie(1), show(3)], { now: NOW });

  assert.equal(progress.total, 4);
  assert.equal(progress.watched, 2);
  assert.equal(progress.percent, 50);
  assert.deepEqual(
    { total: progress.movies.total, watched: progress.movies.watched },
    { total: 2, watched: 1 },
  );
  assert.deepEqual(
    { total: progress.tv.total, watched: progress.tv.watched },
    { total: 2, watched: 1 },
  );
});

test("deja fuera apariciones como sí mismo, títulos sin estrenar y equipo que no dirige", () => {
  const credits = [
    movie(1),
    show(2, { character: "Self" }),
    show(3, { character: "Himself - Guest" }),
    movie(4, { release_date: "2027-05-01" }),
    movie(5, { release_date: "" }),
    movie(6, { kind: "crew", department: "Production", job: "Producer" }),
    movie(7, { kind: "crew", department: "Directing", job: "Director" }),
    show(8, { character: "", genre_ids: [10767] }),
    show(9, { genre_ids: [35, 10764] }),
  ];
  const progress = computeFilmographyProgress(credits, [], { now: NOW });

  assert.equal(progress.total, 2);
  assert.deepEqual(progress.pending.map((item) => item.id), [7, 1]);
});

test("un título visto siempre cuenta aunque el filtro lo hubiera dejado fuera", () => {
  const credits = [movie(1), show(2, { character: "Self" })];
  const progress = computeFilmographyProgress(credits, [show(2, { character: "Self" })], { now: NOW });

  assert.equal(progress.total, 2);
  assert.equal(progress.watched, 1);
  assert.equal(progress.percent, 50);
});

test("no redondea a 0 % con algo visto ni a 100 % con algo pendiente", () => {
  const many = Array.from({ length: 300 }, (_, i) => movie(i + 1));
  assert.equal(computeFilmographyProgress(many, [movie(1)], { now: NOW }).percent, 1);
  assert.equal(
    computeFilmographyProgress(many, many.slice(0, 299), { now: NOW }).percent,
    99,
  );
  assert.equal(computeFilmographyProgress(many, many, { now: NOW }).percent, 100);
});

test("sin créditos ni vistos el progreso es nulo", () => {
  const progress = computeFilmographyProgress([], [], { now: NOW });
  assert.equal(progress.total, 0);
  assert.equal(progress.percent, null);
  assert.equal(formatProgressPercent(progress), null);
});

test("pendientes por popularidad y vistos en el orden recibido", () => {
  const credits = [movie(1), movie(5), show(9), movie(3)];
  const progress = computeFilmographyProgress(credits, [movie(3), show(9)], { now: NOW });
  assert.deepEqual(progress.pending.map((item) => item.id), [5, 1]);
  assert.deepEqual(progress.watchedItems.map((item) => item.id), [3, 9]);
  assert.equal(formatProgressPercent(progress), "50%");
});
