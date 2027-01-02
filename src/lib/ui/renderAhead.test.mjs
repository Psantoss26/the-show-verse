import test from "node:test";
import assert from "node:assert/strict";
import { shouldRenderAhead } from "./renderAhead.js";

const phone = { viewportHeight: 800 };

test("sin scroll no adelanta tandas: la entrada se queda como está", () => {
  assert.equal(shouldRenderAhead({ ...phone, scrollY: 0, endTop: 900 }), false);
});

test("al bajar, pinta más antes de llegar al final de lo pintado", () => {
  assert.equal(shouldRenderAhead({ ...phone, scrollY: 40, endTop: 2000 }), true);
});

test("con el final ya por encima (scroll muy rápido) sigue pintando", () => {
  assert.equal(shouldRenderAhead({ ...phone, scrollY: 3000, endTop: -50 }), true);
});

test("con tres pantallas de margen no pinta más", () => {
  assert.equal(shouldRenderAhead({ ...phone, scrollY: 40, endTop: 3300 }), false);
});
