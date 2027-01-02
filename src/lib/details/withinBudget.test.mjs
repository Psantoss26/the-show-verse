import assert from "node:assert/strict";
import test from "node:test";
import { withinBudget, withinBudgetAfter } from "./withinBudget.js";

const later = (value, ms) => new Promise((resolve) => setTimeout(resolve, ms, value));

test("lo que llega a tiempo se usa; lo que tarda o falla, no retrasa", async () => {
  assert.equal(await withinBudget(later("a", 5), 200, null), "a");
  const start = performance.now();
  assert.deepEqual(await withinBudget(later("a", 1000), 20, []), []);
  assert.ok(performance.now() - start < 500);
  assert.equal(await withinBudget(Promise.reject(new Error("x")), 200, undefined), undefined);
});

test("el plazo empieza al terminar los datos principales", async () => {
  // Tarda más que el plazo, pero cabe dentro de la espera principal.
  assert.equal(await withinBudgetAfter(later("main", 120), later("extra", 60), 10), "extra");
  assert.equal(await withinBudgetAfter(later("main", 10), later("extra", 1000), 20, null), null);
  assert.equal(await withinBudgetAfter(Promise.reject(new Error("x")), later("extra", 5), 200), "extra");
  // `undefined` = «sin resolver» (el póster votado de temporada): no es null.
  assert.equal(await withinBudgetAfter(later("main", 5), later("extra", 1000), 20, undefined), undefined);
});
