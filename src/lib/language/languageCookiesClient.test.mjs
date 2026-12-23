import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import { syncLanguageCookies } from "./languageCookiesClient.js";

function fakeDocument({ blocked = false } = {}) {
  const jar = new Map();
  return {
    get cookie() {
      return [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
    },
    set cookie(text) {
      if (blocked) return;
      const [, name, value] = text.match(/^([^=]+)=([^;]*)/);
      if (/max-age=0/.test(text)) jar.delete(name);
      else jar.set(name, value);
    },
  };
}

const english = { languageChoice: true, language: "en-US", uiSettings: {} };

beforeEach(() => { globalThis.document = fakeDocument(); });
afterEach(() => { delete globalThis.document; });

test("avisa solo cuando el idioma cambia de verdad", () => {
  assert.equal(syncLanguageCookies(english), true);
  assert.equal(syncLanguageCookies(english), false);
  assert.equal(syncLanguageCookies({ ...english, uiSettings: { artLanguage: "es" } }), true);
  assert.equal(document.cookie, "showverse_lang=en; showverse_art_lang=es");
});

test("fuera del piloto no cambia nada y sin sesión borra las cookies", () => {
  assert.equal(syncLanguageCookies({ language: "es-ES" }), false);
  syncLanguageCookies(english);
  assert.equal(syncLanguageCookies(null), true);
  assert.equal(document.cookie, "");
});

test("si el navegador no guarda cookies no pide recargar (evita un bucle)", () => {
  globalThis.document = fakeDocument({ blocked: true });
  assert.equal(syncLanguageCookies(english), false);
});
