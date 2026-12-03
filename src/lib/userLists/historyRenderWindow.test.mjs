import assert from "node:assert/strict";
import test from "node:test";

import {
  HISTORY_PREFETCH_REMAINING,
  HISTORY_RENDER_STEP,
  HISTORY_REVEAL_STEP,
  initialHistoryRenderLimit,
  nextHistoryRenderStep,
  shouldPrefetchHistory,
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

test("al bajar se revela lo cacheado en tandas pequeñas sin pedir nada si queda de sobra", () => {
  assert.deepEqual(
    nextHistoryRenderStep({ renderLimit: 200, availableCount: 1000, hasMoreRemote: true }),
    { type: "reveal", limit: 200 + HISTORY_REVEAL_STEP, prefetch: false },
  );
});

test("la tanda revelada nunca pasa de lo cargado", () => {
  assert.deepEqual(
    nextHistoryRenderStep({ renderLimit: 380, availableCount: 400, hasMoreRemote: false }),
    { type: "reveal", limit: 400, prefetch: false },
  );
});

test("si tras revelar queda poco cargado se pide ya la página siguiente", () => {
  const step = nextHistoryRenderStep({ renderLimit: 300, availableCount: 400, hasMoreRemote: true });
  assert.equal(step.type, "reveal");
  assert.equal(step.prefetch, true);
});

test("sin nada cacheado por revelar se pide la página siguiente sin ampliar la ventana", () => {
  assert.deepEqual(
    nextHistoryRenderStep({ renderLimit: 400, availableCount: 400, hasMoreRemote: true }),
    { type: "fetch", limit: 400, prefetch: true },
  );
});

test("sin más en caché ni en el servidor no hace nada", () => {
  assert.deepEqual(
    nextHistoryRenderStep({ renderLimit: 400, availableCount: 350, hasMoreRemote: false }),
    { type: "none", limit: 400, prefetch: false },
  );
});

test("la precarga anticipada pide la segunda página con la primera pintada entera", () => {
  assert.equal(
    shouldPrefetchHistory({ renderLimit: 200, availableCount: 200, hasMoreRemote: true }),
    true,
  );
  assert.equal(
    shouldPrefetchHistory({
      renderLimit: 200,
      availableCount: 200 + HISTORY_PREFETCH_REMAINING,
      hasMoreRemote: true,
    }),
    false,
  );
  assert.equal(
    shouldPrefetchHistory({ renderLimit: 200, availableCount: 200, hasMoreRemote: false }),
    false,
  );
});
