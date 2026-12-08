// Flotación 3D de la portada del hero: arranque sin salto y fotograma estable.
import test from "node:test";
import assert from "node:assert/strict";

import {
  posterFloatTarget,
  posterFloatTransform,
  stepPosterFloat,
} from "./posterFloat.js";

test("el primer fotograma parte de la portada recta", () => {
  assert.deepEqual(posterFloatTarget(0), { rx: 0, ry: 0, s: 1 });
  const cur = stepPosterFloat({ rx: 0, ry: 0, s: 1 }, 0, 0);
  assert.deepEqual(cur, { rx: 0, ry: 0, s: 1 });
});

test("tras el arranque oscila dentro de sus límites", () => {
  for (let t = 0.8; t < 30; t += 0.37) {
    const { rx, ry, s } = posterFloatTarget(t);
    assert.ok(Math.abs(rx) <= 5.5 + 1e-9);
    assert.ok(Math.abs(ry) <= 8.5 + 1e-9);
    assert.ok(s >= 1.02 - 1e-9 && s <= 1.04 + 1e-9);
  }
});

test("un salto largo entre fotogramas no da un tirón", () => {
  const a = stepPosterFloat({ rx: 0, ry: 0, s: 1 }, 2, 50);
  const b = stepPosterFloat({ rx: 0, ry: 0, s: 1 }, 2, 5000);
  assert.deepEqual(a, b);
});

test("transform con precisión fija", () => {
  assert.equal(
    posterFloatTransform({ rx: 1, ry: -2.5, s: 1.03 }),
    "translateZ(0px) rotateX(1.000deg) rotateY(-2.500deg) scale3d(1.0300, 1.0300, 1.0300)",
  );
});
