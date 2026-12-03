import assert from "node:assert/strict";
import test from "node:test";
import {
  TITLE_SWAP_MAX_AGE_MS,
  titleSwapDirection,
  titleSwapKeyframes,
  titleSwapSource,
} from "./headingTitleSwap.js";

test("relevo desde el título de la sección hermana aún montada", () => {
  const records = new Map([["g", { title: "Historial", index: 0, leftAt: null }]]);
  assert.deepEqual(titleSwapSource(records, "g", "Continuar viendo", 1000), { title: "Historial", index: 0 });
});

test("relevo desde una sección desmontada hace un instante", () => {
  const records = new Map([["g", { title: "Mis Listas", index: 0, leftAt: 1000 }]]);
  assert.deepEqual(titleSwapSource(records, "g", "Colecciones", 1200), { title: "Mis Listas", index: 0 });
});

test("sin relevo pasado el plazo, con el mismo título o sin registro", () => {
  const records = new Map([["g", { title: "Mis Listas", index: 0, leftAt: 1000 }]]);
  assert.equal(titleSwapSource(records, "g", "Colecciones", 1000 + TITLE_SWAP_MAX_AGE_MS), null);
  assert.equal(titleSwapSource(records, "g", "Mis Listas", 1100), null);
  assert.equal(titleSwapSource(records, "otro", "Colecciones", 1100), null);
});

test("el título entra en el sentido de la pastilla", () => {
  assert.equal(titleSwapDirection(0, 2), 1);
  assert.equal(titleSwapDirection(2, 1), -1);
  assert.equal(titleSwapDirection(undefined, 1), 1);
  const right = titleSwapKeyframes(1);
  assert.match(right.in[0].transform, /translate3d\(28px/);
  assert.match(right.out[1].transform, /translate3d\(-28px/);
  const left = titleSwapKeyframes(-1);
  assert.match(left.in[0].transform, /translate3d\(-28px/);
  assert.match(left.out[1].transform, /translate3d\(28px/);
});
