// Menú de secciones de la ficha: llegada a una sección y scroll-spy.
import test from "node:test";
import assert from "node:assert/strict";

import {
  activeSectionFromPositions,
  sectionScrollOffset,
  shouldCorrectSectionScroll,
} from "./sectionNav.js";

test("el destino queda bajo la barra y el menú fijado", () => {
  assert.equal(sectionScrollOffset(64, 48), 122);
  assert.equal(sectionScrollOffset(64, 0), 74);
  assert.equal(sectionScrollOffset(64, undefined), 74);
});

const positions = [
  { id: "details", top: 900 },
  { id: "cast", top: 1600 },
  { id: "media", top: 2400 },
];

test("scroll-spy: la última sección que pasó la línea de sondeo", () => {
  // línea = scrollY + 100 + 16
  assert.equal(activeSectionFromPositions(positions, 0, 100), "details");
  assert.equal(activeSectionFromPositions(positions, 1484, 100), "cast");
  assert.equal(activeSectionFromPositions(positions, 1483, 100), "details");
  assert.equal(activeSectionFromPositions(positions, 9000, 100), "media");
});

test("scroll-spy sin secciones medidas", () => {
  assert.equal(activeSectionFromPositions([], 0, 100), null);
  assert.equal(activeSectionFromPositions(undefined, 0, 100), null);
});

test("corrección del destino: hasta dos veces y sin pelear con el final", () => {
  assert.equal(shouldCorrectSectionScroll({ attempt: 0, drift: 200, atBottom: false }), true);
  assert.equal(shouldCorrectSectionScroll({ attempt: 1, drift: -200, atBottom: true }), true);
  assert.equal(shouldCorrectSectionScroll({ attempt: 2, drift: 200, atBottom: false }), false);
  assert.equal(shouldCorrectSectionScroll({ attempt: 0, drift: 24, atBottom: false }), false);
  assert.equal(shouldCorrectSectionScroll({ attempt: 0, drift: 200, atBottom: true }), false);
});
