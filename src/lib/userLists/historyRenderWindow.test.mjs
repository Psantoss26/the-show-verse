import assert from "node:assert/strict";
import test from "node:test";

import {
  HISTORY_RENDER_STEP,
  initialHistoryRenderLimit,
  nextHistoryRenderStep,
} from "./historyRenderWindow.js";

test("al entrar de nuevo se pinta siempre la primera tanda, aunque la caché tenga más", () => {
  // Escenario del fallo: se cargaron 5 páginas, se salió y se vuelve a entrar.
  const limit = initialHistoryRenderLimit({ isBackNav: false, savedLimit: 1000 });
  assert.equal(limit, HISTORY_RENDER_STEP);
});

test("al volver atrás se restaura lo que había pintado para recuperar el scroll", () => {
  assert.equal(initialHistoryRenderLimit({ isBackNav: true, savedLimit: 800 }), 800);
});

test("volver atrás sin tanda guardada pinta la primera", () => {
  assert.equal(initialHistoryRenderLimit({ isBackNav: true, savedLimit: null }), HISTORY_RENDER_STEP);
  assert.equal(initialHistoryRenderLimit({ isBackNav: true, savedLimit: -3 }), HISTORY_RENDER_STEP);
});

test("al bajar se revela primero lo cacheado sin pedir nada", () => {
  assert.deepEqual(
    nextHistoryRenderStep({ renderLimit: 200, availableCount: 1000, hasMoreRemote: true }),
    { type: "reveal", limit: 400 },
  );
});

test("sin nada cacheado por revelar se pide la página siguiente y se amplía la tanda", () => {
  assert.deepEqual(
    nextHistoryRenderStep({ renderLimit: 400, availableCount: 400, hasMoreRemote: true }),
    { type: "fetch", limit: 600 },
  );
});

test("sin más en caché ni en el servidor no hace nada", () => {
  assert.deepEqual(
    nextHistoryRenderStep({ renderLimit: 400, availableCount: 350, hasMoreRemote: false }),
    { type: "none", limit: 400 },
  );
});
