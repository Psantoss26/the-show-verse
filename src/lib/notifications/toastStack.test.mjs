import test from "node:test";
import assert from "node:assert/strict";
import { isStackSwipe, orderToastStack, toastSwipeAction } from "./toastStack.js";

const ids = (list) => list.map((t) => t.id);
const toasts = [{ id: "a" }, { id: "b" }, { id: "c" }];

test("el más reciente va delante", () => {
  assert.deepEqual(ids(orderToastStack(toasts)), ["c", "b", "a"]);
});

test("deslizar manda el de delante al fondo", () => {
  assert.deepEqual(ids(orderToastStack(toasts, 1)), ["b", "a", "c"]);
  assert.deepEqual(ids(orderToastStack(toasts, 3)), ["c", "b", "a"]);
  assert.deepEqual(ids(orderToastStack(toasts, -1)), ["a", "c", "b"]);
});

test("con uno o ninguno no cambia", () => {
  assert.deepEqual(orderToastStack([], 2), []);
  assert.deepEqual(ids(orderToastStack([{ id: "a" }], 5)), ["a"]);
});

test("gesto: distancia o velocidad", () => {
  assert.equal(isStackSwipe({ x: 70 }), true);
  assert.equal(isStackSwipe({ x: -10, velocityX: -600 }), true);
  assert.equal(isStackSwipe({ x: 20, velocityX: 100 }), false);
});

test("deslizar en horizontal descarta el aviso", () => {
  assert.equal(toastSwipeAction({ x: 80, y: 10 }), "dismiss");
  assert.equal(toastSwipeAction({ x: -70, y: -20 }, { canCycle: true }), "dismiss");
  assert.equal(toastSwipeAction({ x: -10, velocityX: -700 }), "dismiss");
  assert.equal(toastSwipeAction({ x: 20, y: 4 }), null);
});

test("deslizar en vertical cambia de aviso solo si hay varios", () => {
  assert.equal(toastSwipeAction({ x: 5, y: -40 }, { canCycle: true }), "next");
  assert.equal(toastSwipeAction({ x: -6, y: 40 }, { canCycle: true }), "prev");
  assert.equal(toastSwipeAction({ y: 5, velocityY: -500 }, { canCycle: true }), "next");
  assert.equal(toastSwipeAction({ x: 5, y: -40 }), null);
  assert.equal(toastSwipeAction({ x: 0, y: 12 }, { canCycle: true }), null);
});

test("anterior y siguiente recorren la pila en círculo", () => {
  assert.deepEqual(ids(orderToastStack(toasts, 1)), ["b", "a", "c"]);
  assert.deepEqual(ids(orderToastStack(toasts, 1 - 1)), ["c", "b", "a"]);
  assert.deepEqual(ids(orderToastStack(toasts, -1)), ["a", "c", "b"]);
});
