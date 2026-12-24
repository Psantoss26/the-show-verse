import assert from "node:assert/strict";
import test from "node:test";

import {
  deriveSectionLabel,
  normalizeDashboardSectionTitle,
  translateSectionLabel,
  translateSectionTitle,
} from "./sectionLabel.js";

test("normalizes legacy decade dashboard titles", () => {
  assert.equal(
    normalizeDashboardSectionTitle("Lo mejor de los 1980"),
    "Lo mejor de 1980",
  );
  assert.equal(
    normalizeDashboardSectionTitle("Lo mejor de los 1990"),
    "Lo mejor de 1990",
  );
});

test("formats decade dashboard labels as full decade names", () => {
  assert.equal(deriveSectionLabel("Lo mejor de 1980"), "DÉCADA 1980");
  assert.equal(deriveSectionLabel("Lo mejor de 1990"), "DÉCADA 1990");
  assert.equal(deriveSectionLabel("Lo mejor de 2010"), "DÉCADA 2010");
  assert.equal(deriveSectionLabel("Lo mejor de 2020"), "DÉCADA 2020");
});

test("keeps legacy decade dashboard titles readable while caches expire", () => {
  assert.equal(deriveSectionLabel("Lo mejor de los 1990"), "DÉCADA 1990");
  assert.equal(deriveSectionLabel("Clásicos de los 90"), "DÉCADA 1990");
});

test("traduce títulos y etiquetas al pintar sin cambiar el valor interno", () => {
  const t = (text, values) =>
    `EN:${text}`.replace(/\{(\w+)\}/g, (match, name) => values?.[name] ?? match);
  assert.equal(translateSectionTitle("Porque te gustó Dune", t), "EN:Porque te gustó Dune");
  assert.equal(translateSectionTitle("Lo mejor de los 1990", t), "EN:Lo mejor de 1990");
  assert.equal(translateSectionTitle(null, t), null);
  const label = deriveSectionLabel("Lo mejor de 1990");
  assert.equal(label, "DÉCADA 1990");
  assert.equal(translateSectionLabel(label, t), "EN:DÉCADA 1990");
  assert.equal(translateSectionLabel(null, t), null);
});
