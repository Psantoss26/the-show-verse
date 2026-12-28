import assert from "node:assert/strict";
import test from "node:test";
import { keepActiveFeatured, startFeaturedAutoAdvance } from "./featuredRotation.js";

// El destacado que se está viendo no puede cambiar solo al volver a la app o al
// dashboard: ni por un temporizador que venció en segundo plano ni porque la
// lista personalizada se recalcule.

function setup(t, options = {}) {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const previous = globalThis.document;
  globalThis.document = Object.assign(new EventTarget(), { hidden: false });
  t.after(() => { globalThis.document = previous; });
  let advances = 0;
  const stop = startFeaturedAutoAdvance({
    delay: 6000,
    onAdvance: () => { advances += 1; },
    ...options,
  });
  const setHidden = (hidden) => {
    document.hidden = hidden;
    document.dispatchEvent(new Event("visibilitychange"));
  };
  return { stop, setHidden, advances: () => advances };
}

test("avanza una vez al cumplirse la espera", (t) => {
  const { advances } = setup(t);
  t.mock.timers.tick(5999);
  assert.equal(advances(), 0);
  t.mock.timers.tick(1);
  assert.equal(advances(), 1);
});

test("en segundo plano no avanza y al volver la espera empieza de cero", (t) => {
  const { setHidden, advances } = setup(t);
  t.mock.timers.tick(5500);
  setHidden(true);
  t.mock.timers.tick(60_000);
  assert.equal(advances(), 0);
  setHidden(false);
  t.mock.timers.tick(5999);
  assert.equal(advances(), 0);
  t.mock.timers.tick(1);
  assert.equal(advances(), 1);
});

test("si el sistema congeló la app sin avisar, el aviso atrasado no cambia de título", (t) => {
  const { advances } = setup(t);
  t.mock.timers.tick(3000);
  // El reloj sigue, los temporizadores no: vence con minutos de retraso.
  t.mock.timers.setTime(Date.now() + 300_000);
  t.mock.timers.tick(0);
  assert.equal(advances(), 0);
  t.mock.timers.tick(6000);
  assert.equal(advances(), 1);
});

test("espera otra vuelta mientras haya motivo y se detiene al parar", (t) => {
  let wait = true;
  const { stop, setHidden, advances } = setup(t, { shouldWait: () => wait });
  t.mock.timers.tick(6000);
  assert.equal(advances(), 0);
  wait = false;
  stop();
  setHidden(true);
  setHidden(false);
  t.mock.timers.tick(20_000);
  assert.equal(advances(), 0);
});

const movie = (id) => ({ id, media_type: "movie" });
const ids = ({ list }) => list.map((item) => item.id);

test("la lista recalculada mantiene en pantalla el título activo aunque cambie de sitio", () => {
  const result = keepActiveFeatured([movie(2), movie(3), movie(1)], movie(1), 0);
  assert.equal(result.list[result.index].id, 1);
  assert.deepEqual(ids(result), [2, 3, 1]);
});

test("si el título activo sale de la lista, se queda en su sitio sin alargarla", () => {
  const result = keepActiveFeatured([movie(1), movie(3), movie(4)], movie(2), 1);
  assert.equal(result.index, 1);
  assert.deepEqual(ids(result), [1, 2, 3]);
  const last = keepActiveFeatured([movie(1)], movie(9), 5);
  assert.equal(last.list[last.index].id, 9);
});

test("una película y una serie con el mismo id no se confunden", () => {
  const result = keepActiveFeatured([{ id: 1, media_type: "tv" }, movie(5)], movie(1), 0);
  assert.equal(result.list[result.index].media_type, "movie");
});

test("sin título activo o sin lista, se usa la lista nueva", () => {
  assert.deepEqual(keepActiveFeatured([], movie(1), 2), { list: [], index: 0 });
  assert.deepEqual(ids(keepActiveFeatured([movie(4)], null, 0)), [4]);
});
