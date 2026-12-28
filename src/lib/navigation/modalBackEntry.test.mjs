import { test } from "node:test";
import assert from "node:assert/strict";

const avisos = [];
const entries = [{}];
globalThis.window = {
  TSVAndroidBridge: { isApp: () => true, setModalOpen: (open) => avisos.push(open) },
  addEventListener() {},
  removeEventListener() {},
  history: {
    get state() { return entries.at(-1); },
    pushState(state) { entries.push(state); },
    replaceState(state) { entries[entries.length - 1] = state; },
    back() { entries.pop(); },
  },
};
globalThis.document = { addEventListener() {} };
const { closeModalEntry, openModalEntry, setForeignBackLayer } = await import("./modalBackEntry.js");

test("el panel lateral avisa a la app de que atrás solo lo cierra", () => {
  const panel = {};
  setForeignBackLayer(panel, true);
  setForeignBackLayer(panel, true); // cambio de título: sin avisos repetidos
  setForeignBackLayer(panel, false);
  assert.deepEqual(avisos.splice(0), [true, false]);
});

test("cerrar un modal abierto sobre el panel no da por cerrado el panel", () => {
  const panel = {};
  setForeignBackLayer(panel, true);
  const modal = openModalEntry(() => {});
  modal.popped = true;
  closeModalEntry(modal);
  assert.deepEqual(avisos.splice(0), [true]);
  setForeignBackLayer(panel, false);
  assert.deepEqual(avisos.splice(0), [false]);
});
