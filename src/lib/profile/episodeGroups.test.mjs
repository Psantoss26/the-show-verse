import test from "node:test";
import assert from "node:assert/strict";

import { episodeGroupLabel, getDiaryEpisode, getEpisodePreview } from "./episodeGroups.js";

const ep = (season, episode) => ({ mediaType: "tv", tmdbId: 10, title: "Serie", season, episode });

test("etiqueta de un grupo de una temporada: cuántos y de cuál a cuál, en orden", () => {
  assert.equal(episodeGroupLabel([ep(4, 5), ep(4, 4), ep(4, 3)]), "3 episodios · T4 · E3–E5");
});

test("etiqueta de un grupo que cruza de temporada", () => {
  assert.equal(episodeGroupLabel([ep(2, 1), ep(1, 10)]), "2 episodios · T2 E1 – T1 E10");
});

test("sin grupo no hay etiqueta", () => {
  assert.equal(episodeGroupLabel(undefined), "");
  assert.equal(episodeGroupLabel([ep(1, 1)]), "");
});

test("la vista previa de un registro lleva su episodio y la de una película no", () => {
  assert.deepEqual(getDiaryEpisode(ep(1, 2)), { season: 1, episode: 2 });
  const preview = getEpisodePreview(ep(1, 2));
  assert.equal(preview.showId, 10);
  assert.equal(preview.seasonNumber, 1);
  assert.equal(preview.episodeNumber, 2);
  assert.equal(getEpisodePreview({ mediaType: "movie", tmdbId: 10 }), undefined);
});
