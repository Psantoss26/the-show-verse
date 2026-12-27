import assert from "node:assert/strict";
import test from "node:test";

import { dedupeActivityItems, dedupeProfileItems } from "./activityItems.js";

test("conserva una sola copia de cada evento de actividad al solaparse páginas", () => {
  const firstRating = { id: "rating:652e5d7c-5831-43dc-a80a-2408ca6cbea5", rating: 8 };
  const repeatedRating = { id: firstRating.id, rating: 8, stale: true };
  const watched = { id: "watched:abc" };

  assert.deepEqual(
    dedupeActivityItems([firstRating, watched, repeatedRating]),
    [firstRating, watched],
  );
});

test("no descarta eventos sin una identidad pública", () => {
  const anonymousA = { type: "list" };
  const anonymousB = { type: "list" };

  assert.deepEqual(dedupeActivityItems([anonymousA, anonymousB]), [anonymousA, anonymousB]);
});

test("favoritos, pendientes y notas: un título sale una vez aunque las páginas se solapen", () => {
  const movie = { tmdbId: 1578, mediaType: "movie" };
  const show = { tmdbId: 1578, mediaType: "tv" };
  for (const section of ["favorites", "watchlist", "ratings"]) {
    assert.deepEqual(dedupeProfileItems(section, [movie, show, { ...movie }]), [movie, show]);
  }
});

test("el diario conserva los revisionados y solo quita la misma fila", () => {
  const first = { id: "a", tmdbId: 1578, mediaType: "movie" };
  const rewatch = { id: "b", tmdbId: 1578, mediaType: "movie" };
  assert.deepEqual(dedupeProfileItems("watched", [first, rewatch, { ...first }]), [first, rewatch]);
});
