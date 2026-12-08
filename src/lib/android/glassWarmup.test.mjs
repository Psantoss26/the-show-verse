import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  GLASS_WARMUP_DELAY_MS,
  GLASS_WARMUP_VISIBLE_MS,
  scheduleGlassWarmup,
} from "./glassWarmup.js";

function fakeWindow({ idle = true, visibility = "visible" } = {}) {
  const timers = new Map();
  let nextId = 0;
  const listeners = new Map();
  const win = {
    document: {
      visibilityState: visibility,
      addEventListener: (type, fn) => listeners.set(type, fn),
      removeEventListener: (type) => listeners.delete(type),
    },
    setTimeout(fn, ms) {
      timers.set(++nextId, { fn, ms });
      return nextId;
    },
    clearTimeout: (id) => timers.delete(id),
  };
  if (idle) {
    win.requestIdleCallback = (fn) => win.setTimeout(fn, 0);
    win.cancelIdleCallback = win.clearTimeout;
  }
  const run = () => {
    const [id, timer] = timers.entries().next().value;
    timers.delete(id);
    timer.fn();
    return timer.ms;
  };
  return { win, timers, listeners, run };
}

test("pinta la muestra en un hueco libre y la retira después", () => {
  for (const idle of [true, false]) {
    const { win, timers, run } = fakeWindow({ idle });
    const calls = [];
    scheduleGlassWarmup(win, (shown) => calls.push(shown));

    assert.equal(run(), GLASS_WARMUP_DELAY_MS);
    if (idle) {
      assert.deepEqual(calls, []);
      run();
    }
    assert.deepEqual(calls, [true]);
    assert.equal(run(), GLASS_WARMUP_VISIBLE_MS);
    assert.deepEqual(calls, [true, false]);
    assert.equal(timers.size, 0);
  }
});

test("con la app oculta espera a que vuelva a verse", () => {
  const { win, timers, listeners } = fakeWindow({ visibility: "hidden" });
  scheduleGlassWarmup(win, () => assert.fail("no debe pintar oculta"));
  assert.equal(timers.size, 0);

  win.document.visibilityState = "visible";
  listeners.get("visibilitychange")();
  assert.equal(timers.size, 1);
  assert.equal(listeners.size, 0);
});

test("al cancelar no queda nada pendiente", () => {
  for (const visibility of ["visible", "hidden"]) {
    const { win, timers, listeners } = fakeWindow({ visibility });
    scheduleGlassWarmup(win, () => {})();
    assert.equal(timers.size, 0);
    assert.equal(listeners.size, 0);
  }
});

test("la muestra solo se monta en la app y no se puede tocar ni leer", async () => {
  const source = await readFile(
    new URL("../../components/android/AndroidGlassWarmup.jsx", import.meta.url),
    "utf8",
  );
  assert.match(source, /isAndroidApp\(\)/);
  assert.match(source, /LIQUID_GLASS_PANEL/);
  assert.match(source, /\binert\b/);
  assert.match(source, /aria-hidden/);
  assert.match(source, /pointer-events-none/);
  // Un modal de verdad bloquea el scroll y lo detectan otras partes de la app.
  assert.doesNotMatch(source, /aria-modal=|data-detail-modal-layer=|<button|<a /);
});
