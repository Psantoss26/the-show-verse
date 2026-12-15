import assert from "node:assert/strict";
import test from "node:test";
import { STAGED_FIRST, STAGED_STEP, initialStagedCount, nextStagedCount, takeFromGroups } from "./stagedList.js";

test("una lista corta se monta entera; una larga, solo el principio", () => {
  assert.equal(initialStagedCount(STAGED_FIRST), Infinity);
  assert.equal(initialStagedCount(300), STAGED_FIRST);
});

test("crece por tramos hasta quedar completa para siempre", () => {
  let count = initialStagedCount(60);
  let steps = 0;
  while (count !== Infinity) { count = nextStagedCount(count, 60); steps += 1; assert.ok(steps < 50); }
  assert.equal(steps, Math.ceil((60 - STAGED_FIRST) / STAGED_STEP));
});

test("los grupos se recortan por filas, sin grupos vacíos", () => {
  const groups = [{ id: "a", items: [1, 2, 3] }, { id: "b", items: [4, 5] }, { id: "c", items: [6] }];
  assert.deepEqual(takeFromGroups(groups, 4, "items"), [groups[0], { id: "b", items: [4] }]);
  assert.equal(takeFromGroups(groups, Infinity, "items"), groups);
});
