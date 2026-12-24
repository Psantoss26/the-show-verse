import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import en from "../language/en.js";
import { createTranslator } from "../language/translate.js";
import { calendarCountdown } from "./calendarCountdown.js";
import { deriveSectionLabel, SECTION_LABELS, translateSectionLabel, translateSectionTitle } from "./sectionLabel.js";
import { seasonsEpisodesLabel } from "./seasonsEpisodesLabel.js";

const es = createTranslator();
const t = createTranslator(en);

test("los títulos dinámicos de las filas se traducen conservando su dato", () => {
  assert.equal(translateSectionTitle("Porque te gustó Dune", t), "Because you liked Dune");
  assert.equal(translateSectionTitle("Nombres que te gustan: A, B y más", t), "Names you like: A, B and more");
  assert.equal(translateSectionTitle("Nombres que te gustan: A", t), "Names you like: A");
  assert.equal(translateSectionTitle("Lo mejor de los 1990", t), "Best of the 1990s");
});

test("en español los títulos y etiquetas no cambian", () => {
  for (const title of ["Porque te gustó Dune", "Nombres que te gustan: A, B y más", "Lo mejor de 1990", "Terror"]) {
    assert.equal(translateSectionTitle(title, es), title);
  }
  assert.equal(translateSectionLabel("DÉCADA 1990", es), "DÉCADA 1990");
});

test("las etiquetas se traducen, también las de década", () => {
  assert.equal(translateSectionLabel(deriveSectionLabel("Lo mejor de 1990"), t), "1990s");
  assert.equal(translateSectionLabel(deriveSectionLabel("Terror"), t), "GENRE");
  assert.equal(translateSectionLabel(null, t), null);
});

test("todo título fijo del motor y toda etiqueta tienen inglés", () => {
  const read = (file) => readFileSync(new URL(`../../../backend/src/dashboard/${file}`, import.meta.url), "utf8");
  const titles = [...(read("surfaces.js") + read("tmdb.js")).matchAll(/\b(?:title|label): '([^']+)'/g)].map((m) => m[1]);
  assert.ok(titles.length > 40);
  assert.deepEqual([...new Set([...titles, ...SECTION_LABELS])].filter((text) => !Object.hasOwn(en, text)), []);
});

test("temporadas y episodios", () => {
  assert.equal(seasonsEpisodesLabel(3, 24, es), "3 Temp. · 24 Eps.");
  assert.equal(seasonsEpisodesLabel(3, 24, t), "3 Seasons · 24 Eps.");
  assert.equal(seasonsEpisodesLabel(1, 0, t), "1 Season");
  assert.equal(seasonsEpisodesLabel(0, 8, t), null);
});

test("cuenta atrás del calendario", () => {
  const all = (tr) => [null, 0, 1, 2, -1, -3, 5, 14, 21].map((days) => calendarCountdown(days, tr));
  assert.deepEqual(all(es), ["Próximamente", "Hoy", "Mañana", "Pasado mañana", "Ayer", "Hace 3 días", "Dentro de 5 días", "Dentro de 2 semanas", "Dentro de 3 semanas"]);
  assert.deepEqual(all(t), ["Coming soon", "Today", "Tomorrow", "In 2 days", "Yesterday", "3 days ago", "In 5 days", "In 2 weeks", "In 3 weeks"]);
});
