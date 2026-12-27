import assert from "node:assert/strict";
import test from "node:test";

import {
  formatActivityRatingTarget,
  getActivityDetailsHref,
} from "./activityRatingTarget.js";

test("describe y enlaza las puntuaciones de serie, temporada y episodio", () => {
  assert.equal(
    formatActivityRatingTarget({ mediaType: "tv" }),
    "la serie",
  );
  assert.equal(
    formatActivityRatingTarget({ ratingTarget: "season", season: 2 }),
    "la temporada 2 de",
  );
  assert.equal(
    formatActivityRatingTarget({ ratingTarget: "episode", season: 2, episode: 4 }),
    "el episodio S02E04 de",
  );

  assert.equal(
    getActivityDetailsHref({ type: "rating", mediaType: "tv", tmdbId: 100 }),
    "/details/tv/100",
  );
  assert.equal(
    getActivityDetailsHref({ type: "rating", ratingTarget: "season", tmdbId: 100, season: 2 }),
    "/details/tv/100/season/2",
  );
  assert.equal(
    getActivityDetailsHref({ type: "rating", ratingTarget: "episode", tmdbId: 100, season: 2, episode: 4 }),
    "/details/tv/100/season/2/episode/4",
  );
});

test("enlaza el historial de actividad de temporadas y episodios a su ficha concreta", () => {
  assert.equal(
    getActivityDetailsHref({ type: "watched", mediaType: "tv", tmdbId: 100, season: 3 }),
    "/details/tv/100/season/3",
  );
  assert.equal(
    getActivityDetailsHref({ type: "watched", mediaType: "tv", tmdbId: 100, season: 0, episode: 2 }),
    "/details/tv/100/season/0/episode/2",
  );
  assert.equal(
    getActivityDetailsHref({ mediaType: "episode", tmdbId: 100, season_number: 1, episode_number: 4 }),
    "/details/tv/100/season/1/episode/4",
  );
});

test("sin idioma explícito usa el activo", async () => {
  const { default: en } = await import("../language/en.js");
  const { createTranslator } = await import("../language/translate.js");
  const { setActiveLanguage } = await import("../language/activeLanguage.js");
  const { SPANISH } = await import("../language/spanish.js");
  setActiveLanguage({ tmdb: "en-US", t: createTranslator(en) });
  try {
    assert.equal(formatActivityRatingTarget({ mediaType: "tv", season: 2 }), "season 2 of");
  } finally {
    setActiveLanguage(SPANISH);
  }
  assert.equal(formatActivityRatingTarget({ mediaType: "tv", season: 2 }), "la temporada 2 de");
});
