import assert from "node:assert/strict";
import test from "node:test";
import { languageCacheKey, languageCookies, resolveContentLanguage } from "./contentLanguage.js";

test("sin cookies: español y el orden de portadas de siempre", () => {
  assert.deepEqual(resolveContentLanguage(), { lang: "es", tmdb: "es-ES", art: null });
  assert.deepEqual(resolveContentLanguage({ lang: "fr", art: "xx" }), { lang: "es", tmdb: "es-ES", art: null });
});

test("las portadas siguen al idioma salvo que se elija otro", () => {
  assert.deepEqual(resolveContentLanguage({ lang: "en" }), { lang: "en", tmdb: "en-US", art: "en" });
  assert.deepEqual(resolveContentLanguage({ lang: "es", art: "en" }), { lang: "es", tmdb: "es-ES", art: "en" });
});

test("las cookies solo existen para las cuentas con permiso", () => {
  const prefs = { language: "en-US", uiSettings: { artLanguage: "es" } };
  assert.deepEqual(languageCookies(prefs), { lang: null, art: null });
  assert.deepEqual(languageCookies({ ...prefs, languageChoice: true }), { lang: "en", art: "es" });
  assert.deepEqual(languageCookies({ language: "es-ES", languageChoice: true }), { lang: "es", art: null });
});

test("la clave de caché no cambia sin idioma elegido y separa cada combinación", () => {
  assert.equal(languageCacheKey("k", resolveContentLanguage()), "k");
  const keys = [{ lang: "es" }, { lang: "en" }, { lang: "es", art: "en" }].map((c) => languageCacheKey("k", resolveContentLanguage(c)));
  assert.equal(new Set(["k", ...keys]).size, 4);
});
