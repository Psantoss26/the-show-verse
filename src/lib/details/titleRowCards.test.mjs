import assert from "node:assert/strict";
import test from "node:test";

import {
  awardStartsNominations,
  recommendationMediaType,
  titleCardMarks,
} from "./titleRowCards.js";

test("marcas: el estado del visitante manda y la cuenta completa", () => {
  assert.deepEqual(titleCardMarks(null, null), {
    favorite: false,
    watchlist: false,
    userRating: null,
  });
  assert.deepEqual(
    titleCardMarks({ favorite: true, rating: 8 }, { watchlist: true, rating: 3 }),
    { favorite: true, watchlist: true, userRating: 8 },
  );
  // Sin nota del visitante (null/undefined) vale la de la cuenta.
  assert.equal(titleCardMarks({ rating: null }, { rating: 6.5 }).userRating, 6.5);
  assert.equal(titleCardMarks(undefined, { rating: 7 }).userRating, 7);
});

test("marcas: nota cero, no numérica o no finita = sin nota", () => {
  assert.equal(titleCardMarks({ rating: 0 }, { rating: 9 }).userRating, null);
  assert.equal(titleCardMarks({ rating: "8" }, null).userRating, null);
  assert.equal(titleCardMarks({ rating: Number.NaN }, null).userRating, null);
  assert.equal(titleCardMarks({ rating: Infinity }, null).userRating, null);
});

test("tipo de una recomendación: el suyo si es película o serie; si no, el de la ficha", () => {
  assert.equal(recommendationMediaType({ media_type: "tv" }, "movie"), "tv");
  assert.equal(recommendationMediaType({ media_type: "movie" }, "tv"), "movie");
  assert.equal(recommendationMediaType({ media_type: "person" }, "tv"), "tv");
  assert.equal(recommendationMediaType({}, "movie"), "movie");
  assert.equal(recommendationMediaType({}, "otro"), "movie");
});

test("premios: el separador va en la primera nominación tras un premio ganado", () => {
  const items = [
    { result: "winner" },
    { result: "winner" },
    { result: "nominee" },
    { result: "nominee" },
  ];
  assert.deepEqual(
    items.map((_, index) => awardStartsNominations(items, index)),
    [false, false, true, false],
  );
  assert.equal(awardStartsNominations([{ result: "nominee" }], 0), false);
  assert.equal(awardStartsNominations([null, { result: "nominee" }], 1), false);
});
