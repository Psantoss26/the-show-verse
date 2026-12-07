import assert from "node:assert/strict";
import test from "node:test";

import { ratedValueFrom, tmdbRatingUrl, traktFlagAfterToggle } from "./tmdbAccountStates.js";

test("puntuación de account_states: solo un número", () => {
  assert.equal(ratedValueFrom(null), null);
  assert.equal(ratedValueFrom({ rated: false }), null);
  assert.equal(ratedValueFrom({ rated: { value: "8" } }), null);
  assert.equal(ratedValueFrom({ rated: { value: 7.5 } }), 7.5);
  assert.equal(ratedValueFrom({ rated: { value: 0 } }), 0);
});

test("URL de la puntuación en TMDb", () => {
  assert.equal(
    tmdbRatingUrl("tv", 1396, "k", "s"),
    "https://api.themoviedb.org/3/tv/1396/rating?api_key=k&session_id=s",
  );
});

test("Trakt tras favorito o pendiente: solo conectado y sincronizado", () => {
  const off = { connected: false, favorite: false };
  assert.equal(traktFlagAfterToggle(off, "favorite", { trakt: { synced: true } }, true), off);
  assert.equal(traktFlagAfterToggle(null, "favorite", {}, true), null);

  const on = { connected: true, inWatchlist: true, rating: 8 };
  assert.deepEqual(traktFlagAfterToggle(on, "inWatchlist", { trakt: { synced: true } }, false), {
    connected: true,
    inWatchlist: false,
    rating: 8,
  });
  // Sin sincronía, Trakt conserva lo que tenía.
  assert.equal(traktFlagAfterToggle(on, "inWatchlist", {}, false).inWatchlist, true);
  assert.equal(traktFlagAfterToggle(on, "favorite", null, true).favorite, false);
});
