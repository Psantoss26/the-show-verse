import assert from "node:assert/strict";
import test from "node:test";

import { createClientLanguageStore } from "./clientLanguageStore.js";

const english = { lang: "en", tmdb: "en-US", art: "en" };
const spanish = { lang: "es", tmdb: "es-ES", art: "es" };

test("en español está listo desde el principio y no descarga el inglés", () => {
  let loads = 0;
  const store = createClientLanguageStore({ read: () => spanish, load: async () => loads++ });
  store.subscribe(() => {});
  assert.equal(store.getSnapshot().ready, true);
  assert.equal(store.getSnapshot().language.art, "es");
  assert.equal(store.getSnapshot().language.t("Hola"), "Hola");
  assert.equal(loads, 0);
});

test("en inglés espera a los textos, avisa una vez y los descarga una sola vez", async () => {
  let loads = 0;
  const store = createClientLanguageStore({ read: () => english, load: async () => (loads++, { Hola: "Hi" }) });
  let calls = 0;
  store.subscribe(() => calls++);
  store.subscribe(() => {});
  assert.equal(store.getSnapshot().ready, false);
  await new Promise((resolve) => setTimeout(resolve));
  assert.equal(store.getSnapshot().ready, true);
  assert.equal(store.getSnapshot().language.lang, "en");
  assert.equal(store.getSnapshot().language.t("Hola"), "Hi");
  assert.equal(store.getSnapshot(), store.getSnapshot());
  assert.deepEqual([calls, loads], [1, 1]);
});

test("si el inglés no se puede descargar, se ve en español en vez de quedar oculto", async () => {
  const store = createClientLanguageStore({ read: () => english, load: () => Promise.reject(new Error("red")) });
  store.subscribe(() => {});
  await new Promise((resolve) => setTimeout(resolve));
  assert.equal(store.getSnapshot().ready, true);
  assert.equal(store.getSnapshot().language.lang, "es");
});
