import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { actionLabelScale, actionLabelStyles } from "./actionButtonLabel.js";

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
  const styles = actionLabelStyles("45", 100, 0.42);
  assert.deepEqual(styles.number, { fontSize: 42, letterSpacing: -2.1 });
  assert.equal(styles.suffix.fontSize, 21);
  // Subido a la línea base del número (Satori lo deja caído).
  assert.ok(styles.suffix.top < 0);
  assert.equal(actionLabelStyles("8", 100, 0.46).number.letterSpacing, 0);
});
