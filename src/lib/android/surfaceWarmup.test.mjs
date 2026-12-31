import assert from "node:assert/strict";
import test from "node:test";

import {
  MAX_SURFACES,
  QUIET_MS,
  SAMPLE_VISIBLE_MS,
  playSurfaces,
  readSurfaces,
  recordSurfaces,
  saveSurface,
  sortSurfaces,
  surfaceKey,
} from "./surfaceWarmup.js";

function fakeCaches() {
  const store = new Map();
  const cache = {
    keys: async () => [...store.keys()],
    match: async (key) => store.get(key)?.clone(),
    put: async (key, response) => void store.set(key, response),
    delete: async (key) => store.delete(key),
  };
  return { store, open: async () => cache };
}

function fakeWindow() {
  const timers = new Map();
  const listeners = new Map();
  let nextId = 0;
  const win = {
    document: {
      visibilityState: "visible",
      addEventListener: (type, fn) => listeners.set(type, fn),
      removeEventListener: (type) => listeners.delete(type),
    },
    setTimeout: (fn, ms) => (timers.set(++nextId, { fn, ms }), nextId),
    clearTimeout: (id) => timers.delete(id),
  };
  const run = () => {
    const [id, timer] = timers.entries().next().value;
    timers.delete(id);
    timer.fn();
    return timer.ms;
  };
  return { win, timers, listeners, run };
}

function fakeMount() {
  const live = [];
  const order = [];
  const mount = (trees) => {
    const layer = { contains: (target) => target === layer, remove: () => live.splice(live.indexOf(layer), 1) };
    live.push(layer);
    order.push(trees[0]);
    return layer;
  };
  return { live, order, mount };
}

test("los modales van antes que las páginas y lo último usado, primero", () => {
  const sorted = sortSurfaces([
    { key: "page-a", savedAt: 9 },
    { key: "overlay-a", savedAt: 1 },
    { key: "overlay-b", savedAt: 2 },
  ]);
  assert.deepEqual(sorted.map((e) => e.key), ["overlay-b", "overlay-a", "page-a"]);
});

test("una página se llama por su sección, sin el título abierto", () => {
  assert.equal(surfaceKey({ overlay: false, roots: [] }, "/details/tv/1"), "page-details");
  assert.equal(surfaceKey({ overlay: false, roots: [] }, "/"), "page-home");
});

test("se conservan solo las últimas superficies y un almacén roto no falla", async () => {
  const caches = fakeCaches();
  for (let i = 0; i < MAX_SURFACES + 2; i += 1) await saveSurface(caches, { key: `page-${i}`, savedAt: i, trees: [] });
  const keys = (await readSurfaces(caches)).map((e) => e.key);
  assert.equal(keys.length, MAX_SURFACES);
  assert.ok(!keys.includes("page-0") && !keys.includes("page-1"));
  const broken = { open: async () => { throw new Error("sin espacio"); } };
  await saveSurface(broken, { key: "page-x", savedAt: 1, trees: [] });
  assert.deepEqual(await readSurfaces(broken), []);
});

test("pinta las muestras de una en una y termina sin dejar nada", () => {
  const { win, timers, listeners, run } = fakeWindow();
  const { live, order, mount } = fakeMount();
  let done = 0;
  playSurfaces(win, [{ trees: ["a"] }, { trees: ["b"] }], { mount, onDone: () => (done += 1) });
  assert.equal(live.length, 1);
  assert.equal(run(), SAMPLE_VISIBLE_MS);
  assert.equal(live.length, 1);
  run();
  assert.deepEqual(order, ["a", "b"]);
  assert.deepEqual([live.length, timers.size, listeners.size, done], [0, 0, 0, 1]);
});

test("al tocar retira la muestra y la repite tras un rato sin tocar", () => {
  const { win, listeners, run } = fakeWindow();
  const { live, order, mount } = fakeMount();
  playSurfaces(win, [{ trees: ["a"] }], { mount });
  listeners.get("scroll")({ type: "scroll", target: live[0] });
  assert.equal(live.length, 1, "el desplazamiento de la propia muestra no cuenta");
  listeners.get("pointerdown")({ type: "pointerdown" });
  assert.equal(live.length, 0);
  assert.equal(run(), QUIET_MS);
  assert.deepEqual(order, ["a", "a"]);
});

test("no pinta con la app en segundo plano y se puede cancelar", () => {
  const { win, timers, listeners } = fakeWindow();
  win.document.visibilityState = "hidden";
  const { live, mount } = fakeMount();
  const stop = playSurfaces(win, [{ trees: ["a"] }], { mount });
  assert.equal(live.length, 0);
  stop();
  assert.deepEqual([timers.size, listeners.size], [0, 0]);
});

test("un segundo toque no aplaza la captura pendiente", () => {
  const { win, timers, listeners } = fakeWindow();
  const stop = recordSurfaces(win);
  listeners.get("click")();
  listeners.get("click")();
  assert.equal(timers.size, 1);
  stop();
  assert.deepEqual([timers.size, listeners.size], [0, 0]);
});
