import assert from "node:assert/strict";
import test from "node:test";
import { SHINE_ATTR, startPeriodicShine } from "./periodicShine.js";

function setup(t) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const attrs = new Set();
  const el = Object.assign(new EventTarget(), {
    setAttribute: (k) => attrs.add(k),
    removeAttribute: (k) => attrs.delete(k),
  });
  const stop = startPeriodicShine(el);
  return { el, stop, on: () => attrs.has(SHINE_ATTR) };
}

test("un destello a los 3 s y luego uno por minuto, sin animación entre medias", (t) => {
  const { el, on } = setup(t);
  assert.equal(on(), false);
  t.mock.timers.tick(3000);
  assert.equal(on(), true);
  el.dispatchEvent(new Event("animationend"));
  assert.equal(on(), false);
  t.mock.timers.tick(59999);
  assert.equal(on(), false);
  t.mock.timers.tick(1);
  assert.equal(on(), true);
});

test("al desmontar no vuelve a lanzarse", (t) => {
  const { stop, on } = setup(t);
  stop();
  t.mock.timers.tick(120000);
  assert.equal(on(), false);
});
