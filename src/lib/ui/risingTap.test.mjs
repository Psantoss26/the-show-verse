import assert from "node:assert/strict";
import test from "node:test";

import { pickRisingTarget } from "./risingTap.js";

const rects = [
  { left: 10, right: 60, top: 100, bottom: 150 },
  { left: 64, right: 114, top: 100, bottom: 150 },
];

test("el toque que queda justo debajo del botón que sube es suyo", () => {
  assert.equal(pickRisingTarget(rects, 30, 165), 0);
  assert.equal(pickRisingTarget(rects, 90, 168), 1);
});

test("entre dos botones gana el más cercano", () => {
  assert.equal(pickRisingTarget(rects, 61, 120), 0);
  assert.equal(pickRisingTarget(rects, 63, 120), 1);
});

test("lejos de la fila no se pulsa nada", () => {
  assert.equal(pickRisingTarget(rects, 30, 200), -1);
  assert.equal(pickRisingTarget(rects, 30, 90), -1);
  assert.equal(pickRisingTarget(rects, 160, 120), -1);
  assert.equal(pickRisingTarget([], 30, 120), -1);
});
