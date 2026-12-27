import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import { clientLanguageQuery, syncLanguageCookies } from "./languageCookiesClient.js";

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

const english = { language: "en-US", uiSettings: {} };

beforeEach(() => { globalThis.document = fakeDocument(); });
afterEach(() => { delete globalThis.document; });

test("avisa solo cuando el idioma cambia de verdad", () => {
  assert.equal(syncLanguageCookies(english), true);
  assert.equal(syncLanguageCookies(english), false);
  assert.equal(syncLanguageCookies({ ...english, uiSettings: { artLanguage: "es" } }), true);
  assert.equal(document.cookie, "showverse_lang=en; showverse_art_lang=es");
});

test("sin sesión borra las cookies", () => {
  syncLanguageCookies(english);
  assert.equal(syncLanguageCookies(null), true);
  assert.equal(document.cookie, "");
});

test("si el navegador no guarda cookies no pide recargar (evita un bucle)", () => {
  globalThis.document = fakeDocument({ blocked: true });
  assert.equal(syncLanguageCookies(english), false);
});

test("el idioma viaja siempre en la URL; el de las portadas, si se ha elegido", () => {
  assert.equal(clientLanguageQuery(), "&lang=en");
  syncLanguageCookies({ ...english, uiSettings: { artLanguage: "es" } });
  assert.equal(clientLanguageQuery(), "&lang=en&art=es");
});
