import assert from "node:assert/strict";
import test from "node:test";
import { LANGUAGE_COOKIE, backendLanguageHeaders, languageCacheKey, languageCookies, resolveContentLanguage } from "./contentLanguage.js";

test("sin cookies: inglés, también en las portadas", () => {
  assert.deepEqual(resolveContentLanguage(), { lang: "en", tmdb: "en-US", art: "en" });
  assert.deepEqual(resolveContentLanguage({ lang: "fr", art: "xx" }), { lang: "en", tmdb: "en-US", art: "en" });
});

test("las portadas siguen al idioma salvo que se elija otro", () => {
  assert.deepEqual(resolveContentLanguage({ lang: "en" }), { lang: "en", tmdb: "en-US", art: "en" });
  assert.deepEqual(resolveContentLanguage({ lang: "es", art: "en" }), { lang: "es", tmdb: "es-ES", art: "en" });
});

test("cualquier cuenta tiene cookies de idioma; sin sesión no hay", () => {
  assert.deepEqual(languageCookies(null), { lang: null, art: null });
  assert.deepEqual(languageCookies({ language: "en-US", uiSettings: { artLanguage: "es" } }), { lang: "en", art: "es" });
  assert.deepEqual(languageCookies({}), { lang: "en", art: null });
  assert.deepEqual(languageCookies({ language: "es-ES" }), { lang: "es", art: null });
});

test("la clave de caché no cambia sin idioma y separa cada combinación", () => {
  assert.equal(languageCacheKey("k"), "k");
  const keys = [{ lang: "es" }, { lang: "en" }, { lang: "es", art: "en" }].map((c) => languageCacheKey("k", resolveContentLanguage(c)));
  assert.equal(new Set(["k", ...keys]).size, 4);
});

test("el backend sabe en qué idioma está la web por la cookie", () => {
  const withCookie = (value) => ({
    cookies: { get: (name) => (name === LANGUAGE_COOKIE && value ? { value } : undefined) },
  });
  assert.deepEqual(backendLanguageHeaders(withCookie("en")), { "X-ShowVerse-Language": "en" });
  assert.deepEqual(backendLanguageHeaders(withCookie("es")), { "X-ShowVerse-Language": "es" });
  assert.deepEqual(backendLanguageHeaders(withCookie(null)), { "X-ShowVerse-Language": "en" });
  assert.deepEqual(backendLanguageHeaders(null), {});
});
