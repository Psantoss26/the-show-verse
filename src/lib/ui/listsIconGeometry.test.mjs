import assert from "node:assert/strict";
import test from "node:test";

import { LISTS_ICON_VIEW_BOX, listsIconStrokeWidth } from "./listsIconGeometry.js";

const [x, y, width, height] = LISTS_ICON_VIEW_BOX.split(" ").map(Number);
const near = (a, b, margin = 1e-9) => assert.ok(Math.abs(a - b) <= margin, `${a} ≠ ${b}`);

test("las rayas y el triángulo quedan a la misma distancia del borde del círculo", () => {
  // Puntos extremos de `ListVideo`, en px de un icono de 24, desde el centro.
  const scale = 24 / width;
  const fromCenter = (px, py) =>
    Math.hypot((px - x - width / 2) * scale, (py - y - height / 2) * scale);
  near(fromCenter(3, 6), fromCenter(3, 18));
  near(fromCenter(3, 6), fromCenter(21, 15), 0.25);
});

test("ampliar el icono no engorda el trazo", () => {
  near((listsIconStrokeWidth(2) * 24) / width, 2);
});
