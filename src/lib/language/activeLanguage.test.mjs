import assert from "node:assert/strict";
import test from "node:test";
import { activeLocale, contentLocale, languagePending, paintInLanguage, setActiveLanguage, setContentLocale, tr } from "./activeLanguage.js";
import { SPANISH } from "./spanish.js";
import { createTranslator } from "./translate.js";

test("sin idioma elegido devuelve el español y su locale", () => {
  assert.equal(tr("{n} días", { n: 2 }), "2 días");
  assert.equal(activeLocale(), "es-ES");
});

test("con el inglés activo traduce y cambia el locale; al volver, español", () => {
  setActiveLanguage({ lang: "en", tmdb: "en-US", art: "en", t: createTranslator({ "{n} días": "{n} days" }) });
  assert.equal(tr("{n} días", { n: 2 }), "2 days");
  assert.equal(activeLocale(), "en-US");
  setActiveLanguage(SPANISH);
  assert.equal(tr("{n} días", { n: 2 }), "2 días");
});

test("los datos se piden en el idioma elegido antes de tener los textos", () => {
  assert.equal(contentLocale(), "es-ES");
  setContentLocale("en-US");
  assert.equal(contentLocale(), "en-US");
  assert.equal(activeLocale(), "es-ES");
  setContentLocale(null);
});

test("está pendiente mientras se pinta en un idioma distinto del elegido", () => {
  assert.equal(languagePending(SPANISH), false);
  setContentLocale("en-US");
  assert.equal(languagePending(SPANISH), true);
  assert.equal(languagePending({ ...SPANISH, tmdb: "en-US" }), false);
  setContentLocale(null);
});

test("en el servidor tr() sigue a quien pinta y no deja el idioma puesto para otra petición", async () => {
  paintInLanguage({ ...SPANISH, tmdb: "en-US", t: createTranslator({ Portada: "Poster" }) });
  assert.equal(tr("Portada"), "Poster");
  assert.equal(activeLocale(), "en-US");
  paintInLanguage(SPANISH);
  assert.equal(tr("Portada"), "Portada");
  paintInLanguage({ ...SPANISH, tmdb: "en-US", t: createTranslator({ Portada: "Poster" }) });
  await Promise.resolve();
  assert.equal(tr("Portada"), "Portada");
  assert.equal(activeLocale(), "es-ES");
});
