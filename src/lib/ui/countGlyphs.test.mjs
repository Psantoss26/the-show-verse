import assert from "node:assert/strict";
import test from "node:test";
import { layoutCount } from "./countGlyphs.js";

test("cualquier número queda centrado en su píldora, a lo ancho y a lo alto", () => {
  for (const height of [18, 20]) {
    for (const count of [...Array(120).keys(), 999]) {
      const { width, ink, y } = layoutCount(count, { height });
      assert.ok(Math.abs(ink.left - (width - ink.right)) < 1e-9, `${count} a ${height}px`);
      assert.equal(y - 4, height / 2);
    }
  }
});

test("una cifra cabe en un círculo; con más, la píldora crece", () => {
  for (let n = 0; n < 10; n += 1) assert.equal(layoutCount(n, { height: 20 }).width, 20);
  const wide = layoutCount(88, { height: 20 });
  assert.ok(wide.width > 20);
  assert.equal(wide.width % 2, 0);
  assert.ok(wide.ink.left >= 5);
});
