import assert from "node:assert/strict";
import test from "node:test";
import { continueWatchingPercentFor } from "./continueWatchingPercent.js";

const rows = [
  { tmdbId: 550, mediaType: "movie", percent: 0.42 },
  { tmdbId: 1399, mediaType: "tv", season: 1, episode: 3, percent: 0.1 },
  { tmdbId: 603, mediaType: "movie", percent: 0.999 },
  { tmdbId: 13, mediaType: "movie", percent: 0.002 },
];

test("película en curso devuelve su %", () => {
  assert.equal(continueWatchingPercentFor(rows, { tmdbId: "550", mediaType: "movie" }), 42);
});

test("episodio: casa serie, temporada y episodio", () => {
  assert.equal(continueWatchingPercentFor(rows, { tmdbId: 1399, mediaType: "tv", season: 1, episode: 3 }), 10);
  assert.equal(continueWatchingPercentFor(rows, { tmdbId: 1399, mediaType: "tv", season: 1, episode: 4 }), null);
  assert.equal(continueWatchingPercentFor(rows, { tmdbId: 1399, mediaType: "tv" }), null);
});

test("terminado, sin empezar o sin fila → null", () => {
  assert.equal(continueWatchingPercentFor(rows, { tmdbId: 603, mediaType: "movie" }), null);
  assert.equal(continueWatchingPercentFor(rows, { tmdbId: 13, mediaType: "movie" }), null);
  assert.equal(continueWatchingPercentFor(rows, { tmdbId: 1, mediaType: "movie" }), null);
  assert.equal(continueWatchingPercentFor(null, { tmdbId: 550, mediaType: "movie" }), null);
});
