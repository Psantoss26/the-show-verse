import assert from "node:assert/strict";
import test from "node:test";

import {
  buildBackendWatchedMap,
  buildTraktWatchedMap,
  dedupePersonCredits,
  watchedKey,
} from "./watchedCredits.js";
import { creditRole } from "./creditRole.js";
import { setActiveLanguage } from "../language/activeLanguage.js";
import en from "../language/en.js";
import { SPANISH } from "../language/spanish.js";
import { createTranslator } from "../language/translate.js";

test("indexes canonical backend history without requiring a Trakt payload", () => {
  const watched = buildBackendWatchedMap([
    {
      tmdbId: 1399,
      mediaType: "tv",
      watchedAt: "2026-01-02T12:00:00.000Z",
      season: 1,
      episode: 1,
    },
    {
      tmdbId: 1399,
      mediaType: "tv",
      watchedAt: "2026-03-04T12:00:00.000Z",
      season: 1,
      episode: 2,
    },
    {
      tmdbId: 155,
      mediaType: "movie",
      watchedAt: "2026-02-03T12:00:00.000Z",
    },
  ]);

  assert.deepEqual(watched.get("tv:1399"), {
    plays: 2,
    last_watched_at: "2026-03-04T12:00:00.000Z",
  });
  assert.deepEqual(watched.get("movie:155"), {
    plays: 1,
    last_watched_at: "2026-02-03T12:00:00.000Z",
  });
});

test("accepts backend snake_case fields and ignores invalid history rows", () => {
  const watched = buildBackendWatchedMap([
    {
      tmdb_id: 550,
      media_type: "movie",
      watched_at: "2026-05-06T12:00:00.000Z",
    },
    { tmdbId: null, mediaType: "movie" },
    { tmdbId: 10, mediaType: "episode" },
  ]);

  assert.equal(watched.size, 1);
  assert.equal(watched.get("movie:550")?.plays, 1);
});

test("preserves the existing Trakt watched response compatibility", () => {
  const watched = buildTraktWatchedMap(
    [
      {
        plays: 3,
        last_watched_at: "2026-06-07T12:00:00.000Z",
        movie: { ids: { tmdb: 680 } },
      },
    ],
    "movie",
  );

  assert.equal(watchedKey("show", 1399), "tv:1399");
  assert.equal(watched.get("movie:680")?.plays, 3);
});

test("los créditos vistos llevan datos y el papel se redacta en el idioma activo", () => {
  const cast = [
    { id: 1, media_type: "movie", title: "Argo", character: "Tony Mendez", release_date: "2012-10-11" },
    { id: 2, media_type: "movie", title: "Dogma", character: "Bartleby" },
  ];
  const crew = [
    { id: 1, media_type: "movie", title: "Argo", department: "Directing", job: "Director" },
    { id: 3, media_type: "movie", title: "Air", department: "Directing", job: "Director" },
    { id: 4, media_type: "movie", title: "Otra", department: "Sound", job: "Mixer" },
  ];
  const credits = dedupePersonCredits(cast, crew);
  assert.deepEqual(credits.map((item) => item.id), [1, 2, 3]);
  assert.equal(credits[0].kind, "acting");
  assert.equal(credits[0].year, 2012);
  assert.ok(credits.every((item) => !("subtitle" in item)));
  assert.deepEqual(credits.map(creditRole), ["como Tony Mendez · Director", "como Bartleby", "Director"]);

  setActiveLanguage({ tmdb: "en-US", t: createTranslator(en) });
  try {
    assert.deepEqual(credits.map(creditRole), ["as Tony Mendez · Director", "as Bartleby", "Director"]);
  } finally {
    setActiveLanguage(SPANISH);
  }
});
