import test from "node:test";
import assert from "node:assert/strict";

import { discRadii, episodeSteps, polar, treeRings, yearFraction } from "./recapFigures.js";

test("yearFraction sitúa una fecha dentro del año, también en bisiesto", () => {
  assert.equal(yearFraction("2026-01-01"), 0);
  assert.equal(yearFraction("2026-12-31"), 1);
  assert.equal(yearFraction("2024-12-31T22:00:00.000Z"), 1);
  assert.ok(Math.abs(yearFraction("2026-07-02") - 0.5) < 0.01);
  assert.equal(yearFraction(null), null);
  assert.equal(yearFraction("no es fecha"), null);
});

test("discRadii reparte el valor en área, no en radio", () => {
  assert.deepEqual(discRadii([400, 100, 0], 60), [60, 30, 0]);
  assert.deepEqual(discRadii([0, 0], 60), [0, 0]);
  assert.deepEqual(discRadii([undefined, 4], 10), [0, 10]);
});

test("treeRings apila anillos con grosor según el valor y llena el radio", () => {
  const rings = treeRings([1, 3], { inner: 10, outer: 50 });
  assert.deepEqual(rings, [
    { radius: 15, width: 10 },
    { radius: 35, width: 30 },
  ]);
  assert.deepEqual(treeRings([0, 0], { inner: 10, outer: 50 }), []);
});

test("episodeSteps dibuja un escalón por episodio, con tope", () => {
  const steps = episodeSteps(4, { width: 100, height: 200 });
  assert.equal(steps.length, 4);
  assert.deepEqual(steps[0], { x: 0, y: 150, width: 25, height: 50 });
  assert.deepEqual(steps[3], { x: 75, y: 0, width: 25, height: 200 });
  assert.equal(episodeSteps(90, { width: 100, height: 200 }).length, 30);
  assert.deepEqual(episodeSteps(0, { width: 100, height: 200 }), []);
});

test("polar empieza arriba y gira como un reloj, con decimales estables", () => {
  assert.deepEqual(polar(100, 100, 50, 0), [100, 50]);
  assert.deepEqual(polar(100, 100, 50, 0.25), [150, 100]);
});
