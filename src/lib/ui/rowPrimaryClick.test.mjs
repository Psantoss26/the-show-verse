import test from "node:test";
import assert from "node:assert/strict";

import { shouldDelegateRowClick } from "./rowPrimaryClick.js";

function fakeRow(interactiveInside = true) {
  return { contains: () => interactiveInside };
}

function fakeTarget(closestResult) {
  return { closest: () => closestResult };
}

test("un clic en la superficie de la fila se delega al enlace principal", () => {
  const event = { defaultPrevented: false, currentTarget: fakeRow(), target: fakeTarget(null) };
  assert.equal(shouldDelegateRowClick(event), true);
});

test("un clic en un enlace o botón propio de la fila no se delega", () => {
  const event = { defaultPrevented: false, currentTarget: fakeRow(true), target: fakeTarget({ tagName: "A" }) };
  assert.equal(shouldDelegateRowClick(event), false);
});

test("un clic ya atendido (defaultPrevented) no se delega", () => {
  const event = { defaultPrevented: true, currentTarget: fakeRow(), target: fakeTarget(null) };
  assert.equal(shouldDelegateRowClick(event), false);
});
