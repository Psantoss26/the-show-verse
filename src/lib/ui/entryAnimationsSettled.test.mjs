import assert from "node:assert/strict";
import test from "node:test";

import { entryAnimationsSettled } from "./entryAnimationsSettled.js";

// Animación falsa: `finished` se resuelve o se rechaza a mano.
function fakeAnimation({ endTime = 900 } = {}) {
  let resolve;
  let reject;
  const finished = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return {
    effect: { getComputedTiming: () => ({ endTime }) },
    finished,
    finish: () => resolve(),
    cancel: () => reject(new DOMException("cancelada", "AbortError")),
  };
}
const element = (...animations) => ({ getAnimations: () => animations });
const state = async (promise) =>
  Promise.race([promise.then(() => "hecha"), new Promise((r) => setTimeout(() => r("pendiente"), 10))]);

test("sin elementos ni animaciones, ya ha terminado", async () => {
  assert.equal(await state(entryAnimationsSettled([])), "hecha");
  assert.equal(await state(entryAnimationsSettled([null, element()])), "hecha");
});

test("espera a que terminen las entradas de todos los elementos", async () => {
  const bar = fakeAnimation();
  const header = fakeAnimation({ endTime: 1200 });
  const settled = entryAnimationsSettled([element(bar), element(header)]);
  bar.finish();
  assert.equal(await state(settled), "pendiente");
  header.finish();
  assert.equal(await state(settled), "hecha");
});

test("una entrada cancelada (página oculta en <Activity>) cuenta como terminada", async () => {
  const bar = fakeAnimation();
  const settled = entryAnimationsSettled([element(bar)]);
  bar.cancel();
  assert.equal(await state(settled), "hecha");
});

test("las infinitas (pulsos de carga) no se esperan", async () => {
  const pulse = fakeAnimation({ endTime: Infinity });
  assert.equal(await state(entryAnimationsSettled([element(pulse)])), "hecha");
});

test("busca en el subárbol de cada elemento", async () => {
  let options;
  const el = { getAnimations: (o) => ((options = o), []) };
  await entryAnimationsSettled([el]);
  assert.deepEqual(options, { subtree: true });
});
