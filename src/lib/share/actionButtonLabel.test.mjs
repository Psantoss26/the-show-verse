import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { actionLabelLayout, actionLabelScale } from "./actionButtonLabel.js";

const row = (...labels) => labels.map((label) => ({ label }));

test("mismos tamaños que la ficha móvil: 46 % del botón con una cifra, 42 % con varias", () => {
  assert.equal(actionLabelScale(row("1", "8")), 0.46);
  assert.equal(actionLabelScale(row("12", "7.5")), 0.42);
  // Los valores son los de las clases de DetailActionsRow: si cambian allí, aquí también.
  const ficha = readFileSync(new URL("../../components/details/DetailActionsRow.jsx", import.meta.url), "utf8");
  assert.match(ficha, /_\.text-2xl\]:!text-\[46cqw\]/);
  assert.match(ficha, /_\.text-xl\]:!text-\[42cqw\]/);
});

test("visionado y puntuación comparten tamaño aunque uno tenga una cifra y otro varias", () => {
  assert.equal(actionLabelScale(row("1", "8.5")), 0.46);
  assert.equal(actionLabelScale(row("45", "9")), 0.46);
  // Los botones de icono no cuentan.
  assert.equal(actionLabelScale([{ icon: "heart" }, { label: "8.5" }]), 0.42);
  // Cuatro cifras no caben al tamaño grande.
  assert.equal(actionLabelScale(row("1000", "8")), 0.42);
});

test("el «%» mide la mitad que su número y varias cifras van apretadas, como en la ficha", () => {
  const layout = actionLabelLayout("45", "%", 100, 0.42);
  assert.equal(layout.number.fontSize, 42);
  assert.equal(layout.number.letterSpacing, -2.1);
  assert.equal(layout.suffix.fontSize, 21);
  assert.equal(actionLabelLayout("8", null, 100, 0.46).number.letterSpacing, 0);
  assert.equal(actionLabelLayout("8", null, 100, 0.46).suffix, null);
});

test("lo pintado queda centrado en el botón con cualquier número posible", () => {
  const plays = Array.from({ length: 9999 }, (_, i) => [String(i + 1), null]);
  const progress = Array.from({ length: 100 }, (_, i) => [String(i), "%"]);
  const ratings = Array.from({ length: 100 }, (_, i) => [((i + 1) / 10).toFixed(1).replace(/\.0$/, ""), null]);
  for (const [label, suffix] of [...plays, ...progress, ...ratings]) {
    for (const scale of [0.46, 0.42]) {
      if (label.length > 3 && scale === 0.46) continue; // actionLabelScale no lo permite
      const { ink } = actionLabelLayout(label, suffix, 112, scale);
      assert.ok(Math.abs((ink.left + ink.right) / 2 - 56) < 0.02, `${label}${suffix || ""} descentrado`);
      assert.ok(ink.left > 5, `${label}${suffix || ""} no cabe`);
    }
  }
});

test("el «7.» va más junto en la fuente y se descuenta al centrar", () => {
  const width = (label) => {
    const { ink } = actionLabelLayout(label, null, 100, 0.42);
    return ink.right - ink.left;
  };
  // 6 y 7 empiezan casi igual (0,052 y 0,060 em): la diferencia es el kerning.
  assert.ok(width("6.5") - width("7.5") > 0.119 * 42);
});
