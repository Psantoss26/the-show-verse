import test from "node:test";
import assert from "node:assert/strict";
import { pickPriorityPosterItems } from "./priorityPosters.js";

const row = (key, n) => ({
  key,
  items: Array.from({ length: n }, (_, i) => ({ id: `${key}-${i}` })),
});

test("primero las recomendaciones y luego «Más esperadas»", () => {
  const rows = [row("top_rated", 9), row("anticipated", 9), row("rec", 9), row("otra", 9)];
  assert.deepEqual(
    pickPriorityPosterItems(rows, 2).map((i) => i.id),
    ["rec-0", "rec-1", "anticipated-0", "anticipated-1"],
  );
});

test("no pasa de un lote de arte y aguanta filas ausentes", () => {
  assert.equal(pickPriorityPosterItems([row("rec", 40), row("anticipated", 40)], 30).length, 16);
  assert.deepEqual(pickPriorityPosterItems([row("trending", 3)], 4), []);
  assert.deepEqual(pickPriorityPosterItems(null, 4), []);
});
