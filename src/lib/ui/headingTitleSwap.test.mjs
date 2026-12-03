import assert from "node:assert/strict";
import test from "node:test";
import {
  TITLE_SWAP_INTENT_MAX_AGE_MS,
  TITLE_SWAP_MAX_AGE_MS,
  titleSwapActionFrames,
  titleSwapDirection,
  titleSwapKeyframes,
  titleSwapSource,
} from "./headingTitleSwap.js";

// Clic en el selector a los 900 ms.
const clicked = new Map([["g", 900]]);

test("relevo desde el título de la sección hermana aún montada", () => {
  const records = new Map([["g", { title: "Historial", index: 0, leftAt: null }]]);
  assert.deepEqual(titleSwapSource(records, clicked, "g", "Continuar viendo", 1000), { title: "Historial", index: 0 });
});

test("relevo desde una sección desmontada hace un instante", () => {
  const records = new Map([["g", { title: "Mis Listas", index: 0, leftAt: 1000 }]]);
  assert.deepEqual(titleSwapSource(records, clicked, "g", "Colecciones", 1200), { title: "Mis Listas", index: 0 });
});

test("sin relevo pasado el plazo, con el mismo título o sin registro", () => {
  const records = new Map([["g", { title: "Mis Listas", index: 0, leftAt: 1000 }]]);
  assert.equal(titleSwapSource(records, clicked, "g", "Colecciones", 1000 + TITLE_SWAP_MAX_AGE_MS), null);
  assert.equal(titleSwapSource(records, clicked, "g", "Mis Listas", 1100), null);
  assert.equal(titleSwapSource(records, clicked, "otro", "Colecciones", 1100), null);
});

test("sin clic en el selector no hay relevo (pestaña corregida al llegar)", () => {
  const records = new Map([["g", { title: "Mis Listas", index: 0, leftAt: null }]]);
  assert.equal(titleSwapSource(records, new Map(), "g", "Colecciones", 1000), null);
  // Un clic de hace demasiado tampoco vale.
  const old = new Map([["g", 1000]]);
  assert.equal(titleSwapSource(records, old, "g", "Colecciones", 1000 + TITLE_SWAP_INTENT_MAX_AGE_MS), null);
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

test("los botones se deslizan desde donde dejaba el título viejo", () => {
  const { actions } = titleSwapActionFrames(-120, 1);
  assert.equal(actions[0].transform, "translate3d(120px,0,0)");
  assert.equal(actions[1].transform, "translate3d(0px,0,0)");
  assert.deepEqual(titleSwapActionFrames(0.2, 1), { actions: null, inClip: null, outClip: null });
});

test("título nuevo más largo: empieza recortado al ancho del viejo", () => {
  // Entra desde +28 px: en sus coordenadas sobran 100 + 28 px.
  const { inClip, outClip } = titleSwapActionFrames(100, 1);
  assert.match(inClip[0].clipPath, / 128px /);
  assert.match(inClip[1].clipPath, / 0px /);
  assert.equal(outClip, null);
  // Entrando desde -28 px sobran 72.
  assert.match(titleSwapActionFrames(100, -1).inClip[0].clipPath, / 72px /);
  // Si el desplazamiento ya lo deja dentro, sin recorte.
  assert.equal(titleSwapActionFrames(20, -1).inClip, null);
});

test("título viejo más largo: acaba recortado al ancho del nuevo", () => {
  const { inClip, outClip } = titleSwapActionFrames(-100, 1);
  assert.equal(inClip, null);
  assert.match(outClip[0].clipPath, / 0px /);
  assert.match(outClip[1].clipPath, / 100px /);
  // Si se va hacia la derecha, también lo que avanza.
  assert.match(titleSwapActionFrames(-100, -1).outClip[1].clipPath, / 128px /);
});
