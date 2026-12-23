import assert from "node:assert/strict";
import test from "node:test";
import en from "../language/en.js";
import { createTranslator } from "../language/translate.js";
import { formatDashboardAwards } from "./awardsText.js";

const ENGLISH = { lang: "en", tmdb: "en-US", t: createTranslator(en) };

test("premios: en español por defecto", () => {
  assert.equal(formatDashboardAwards("Won 4 Oscars. 159 wins & 220 nominations total"), "4 Oscar · 159 premios · 220 nominaciones");
  assert.equal(formatDashboardAwards("Nominated for 1 Golden Globe. 1 win & 1 nomination"), "1 nominación Globo de Oro · 1 premio · 1 nominación");
  assert.equal(formatDashboardAwards("Something else"), "Reconocida en premios");
});

test("premios: en inglés", () => {
  assert.equal(formatDashboardAwards("Won 4 Oscars. 159 wins & 220 nominations total", ENGLISH), "4 Oscars · 159 awards · 220 nominations");
  assert.equal(formatDashboardAwards("Nominated for 1 Golden Globe. 1 win & 1 nomination", ENGLISH), "1 Golden Globe nomination · 1 award · 1 nomination");
  assert.equal(formatDashboardAwards("Something else", ENGLISH), "Award-recognized");
  assert.equal(formatDashboardAwards("N/A", ENGLISH), null);
});
