import assert from "node:assert/strict";
import test from "node:test";

import { computeListProgress, normalizeProgressItem } from "./listProgress.js";

test("cuenta los títulos de la lista con el estado de visto del visor", () => {
  const items = [
    { id: 1, media_type: "movie", title: "A", release_date: "2001-01-01" },
    { tmdbId: 2, mediaType: "tv", title: "B", posterPath: "/b.jpg" },
    { id: 3, title: "C" },
    { id: 1, media_type: "movie", title: "A repetida" },
  ];
  const states = { "movie:1": { watched: true }, "tv:2": { watched: false }, "movie:3": { watched: true } };
  const progress = computeListProgress(items, states);
  assert.equal(progress.total, 3);
  assert.equal(progress.watched, 2);
  assert.equal(progress.percent, 67);
  assert.deepEqual([progress.movies.watched, progress.movies.total], [2, 2]);
  assert.deepEqual([progress.tv.watched, progress.tv.total], [0, 1]);
  assert.deepEqual(progress.pending.map((item) => item.id), [2]);
  assert.deepEqual(progress.watchedItems.map((item) => item.id), [1, 3]);
});

test("normaliza los títulos de la comunidad a la forma de TMDb", () => {
  const item = normalizeProgressItem({ tmdbId: "7", mediaType: "tv", title: "Serie", posterPath: "/p.jpg", releaseDate: "2010-02-03" });
  assert.equal(item.id, 7);
  assert.equal(item.media_type, "tv");
  assert.equal(item.poster_path, "/p.jpg");
  assert.equal(item.first_air_date, "2010-02-03");
  assert.equal(normalizeProgressItem({ title: "sin id" }), null);
});

test("lista vacía o sin estados: sin porcentaje o 0 %", () => {
  assert.equal(computeListProgress([], {}).percent, null);
  assert.equal(computeListProgress([{ id: 1, media_type: "movie" }], {}).percent, 0);
});
