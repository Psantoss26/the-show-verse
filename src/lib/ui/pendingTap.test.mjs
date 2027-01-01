import assert from "node:assert/strict";
import test from "node:test";

import { PENDING_TAP_MAX_AGE_MS, createPendingTap, tapAction } from "./pendingTap.js";

test("con el estado aún leyéndose, el toque se guarda en vez de perderse", () => {
  assert.equal(tapAction({ pending: true, disabled: true, loading: true }), "hold");
});

test("con una operación en curso o sin conexión, el toque se ignora", () => {
  assert.equal(tapAction({ disabled: true }), "ignore");
  assert.equal(tapAction({ loading: true }), "ignore");
  assert.equal(tapAction({ pending: true, readOnly: true }), "ignore");
});

test("listo, el toque actúa al momento", () => {
  assert.equal(tapAction({}), "run");
});

test("el toque guardado se ejecuta una sola vez al quedar listo", () => {
  const tap = createPendingTap({ now: () => 0 });
  tap.hold("evento");
  assert.equal(tap.settle({ pending: true }), null);
  assert.equal(tap.settle({}), "evento");
  assert.equal(tap.settle({}), null);
});

test("cancelado, no se ejecuta al quedar listo", () => {
  const tap = createPendingTap({ now: () => 0 });
  tap.hold("evento");
  tap.cancel();
  assert.equal(tap.settle({}), null);
});

test("si al acabar la lectura empieza una operación, se descarta", () => {
  const tap = createPendingTap({ now: () => 0 });
  tap.hold("evento");
  assert.equal(tap.settle({ disabled: true }), null);
  assert.equal(tap.settle({}), null);
});

test("un toque demasiado antiguo no abre nada por sorpresa", () => {
  let time = 0;
  const tap = createPendingTap({ now: () => time });
  tap.hold("evento");
  time = PENDING_TAP_MAX_AGE_MS + 1;
  assert.equal(tap.settle({}), null);
});
