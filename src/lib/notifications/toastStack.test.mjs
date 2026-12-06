import test from "node:test";
import assert from "node:assert/strict";
import { isStackSwipe, orderToastStack } from "./toastStack.js";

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
