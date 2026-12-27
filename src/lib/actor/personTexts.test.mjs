import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { personBiography, wikidataLabel, wikidataLanguages } from "./personTexts.js";

const translations = {
  translations: [
    { iso_639_1: "es", data: { biography: "Actor británico." } },
    { iso_639_1: "en", data: { biography: "British actor." } },
  ],
};

test("biografía: en el idioma de la web, y si falta, la que haya", () => {
  assert.equal(personBiography({ translations, base: "", lang: "es" }), "Actor británico.");
  assert.equal(personBiography({ translations, base: "Actor británico.", lang: "en" }), "British actor.");
  assert.equal(personBiography({ translations: null, base: "British actor.", lang: "en" }), "British actor.");
  const onlySpanish = { translations: [translations.translations[0]] };
  assert.equal(personBiography({ translations: onlySpanish, base: "", lang: "en" }), "Actor británico.");
  assert.equal(personBiography({ translations: null, base: null, lang: "es" }), "");
});

test("premios de Wikidata: nombre en el idioma de la web", () => {
  const entity = { labels: { es: { value: "Óscar al mejor actor" }, en: { value: "Academy Award for Best Actor" } } };
  assert.equal(wikidataLabel(entity, "Q1", "es"), "Óscar al mejor actor");
  assert.equal(wikidataLabel(entity, "Q1", "en"), "Academy Award for Best Actor");
  // «mul»: el nombre común a todos los idiomas, cuando no hay uno propio.
  assert.equal(wikidataLabel({ labels: { mul: { value: "Oppenheimer" }, es: { value: "Openjaimer" } } }, "Q1", "en"), "Oppenheimer");
  assert.equal(wikidataLabel({ labels: { es: { value: "Goya" } } }, "Q1", "en"), "Goya");
  assert.equal(wikidataLabel(undefined, "Q1", "en"), "Q1");
  assert.deepEqual(wikidataLanguages("en").split("|").sort(), ["en", "es", "mul"]);
});

test("las páginas que piden datos a TMDb en el servidor leen el idioma de la petición", () => {
  // En el servidor contentLocale() es siempre español: sin esto, la página sale en español.
  const pages = (dir) =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) return pages(path);
      return entry.name === "page.jsx" ? [path] : [];
    });
  const missing = pages(new URL("../../app", import.meta.url).pathname).filter((file) => {
    const code = readFileSync(file, "utf8");
    return /from "@\/lib\/api\/tmdb"/.test(code) && !/^"use client"/.test(code) && !/readRequestLanguage\(/.test(code);
  });
  assert.deepEqual(missing, []);
});
