import assert from "node:assert/strict";
import test from "node:test";

import {
  EMPTY_REC_ACCOUNT_STATE,
  imdbRatingFrom,
  recAccountStateFrom,
  recKey,
  recMediaType,
  recsToPrefetchImdb,
} from "./recommendationBadges.js";

test("tipo de una recomendación: el suyo o el de la ficha", () => {
  assert.equal(recMediaType({ media_type: "tv" }, "movie"), "tv");
  assert.equal(recMediaType({ media_type: "person" }, "tv"), "tv");
  assert.equal(recMediaType({}, "movie"), "movie");
  assert.equal(recMediaType(null, "otro"), "movie");
  assert.equal(recKey("tv", 1396), "tv:1396");
});

test("estado de cuenta reducido", () => {
  assert.deepEqual(recAccountStateFrom({ favorite: 1, watchlist: 0, rated: { value: 8 } }), {
    favorite: true,
    watchlist: false,
    rating: 8,
  });
  assert.deepEqual(recAccountStateFrom(null), { ...EMPTY_REC_ACCOUNT_STATE });
  assert.equal(recAccountStateFrom({ rated: false }).rating, null);
});

test("nota de IMDb: solo positiva y finita", () => {
  assert.equal(imdbRatingFrom({ rating: "7.4" }), 7.4);
  assert.equal(imdbRatingFrom({ rating: 0 }), null);
  assert.equal(imdbRatingFrom({ rating: "n/a" }), null);
  assert.equal(imdbRatingFrom(null), null);
});

test("IMDb adelantada: pendientes que no son favoritas, en las 15 primeras", () => {
  const viewerKey = ({ tmdbId, mediaType }) => `${mediaType}-${tmdbId}`;
  const recs = [
    { id: 1 },
    { id: 2, media_type: "tv" },
    { id: 3 },
    { id: 4 },
    null,
    ...Array.from({ length: 12 }, (_, i) => ({ id: 100 + i })),
  ];
  const viewer = { "movie-1": { watchlist: true }, "tv-2": { watchlist: true, favorite: false } };
  const account = { "movie:3": { watchlist: true, favorite: true }, "movie:4": { watchlist: true }, "movie:111": { watchlist: true } };
  const picked = recsToPrefetchImdb(recs, "movie", viewer, account, viewerKey);
  assert.deepEqual(
    picked.map(({ rec, mediaType }) => `${mediaType}:${rec.id}`),
    ["movie:1", "tv:2", "movie:4"],
  );
  assert.deepEqual(recsToPrefetchImdb(null, "movie", {}, {}, viewerKey), []);
});
