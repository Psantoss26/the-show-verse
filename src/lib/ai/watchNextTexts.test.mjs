import assert from "node:assert/strict";
import { test } from "node:test";

import { parseWatchIntent, GENRES } from "./watchNextIntent.js";
import { buildSelectionReply, watchNextTexts } from "./watchNextTexts.js";

const shape = (value) =>
  value && typeof value === "object" && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, shape(v)]))
    : typeof value === "function" ? "fn" : "text";

test("los dos idiomas tienen los mismos textos", () => {
  assert.deepEqual(shape(watchNextTexts("en")), shape(watchNextTexts("es")));
});

test("la respuesta en inglés no lleva nada en español", () => {
  const intent = parseWatchIntent("a comedy under 90 minutes", { lang: "en" });
  const reply = buildSelectionReply({
    lang: "en", intent, count: 5, contextSummary: {}, relaxed: ["runtime", "genres"], watchlistHits: 2,
  });
  assert.match(reply, /^I looked for .*comed/i);
  assert.match(reply, /2 of them are on your Watchlist\./);
  assert.match(reply, /the exact runtime and the genre/);
  assert.doesNotMatch(reply, /[áéíóúñ]|\b(?:de|que|comedia|minutos)\b/i);
});

test("sin idioma, la respuesta sigue en español", () => {
  const intent = parseWatchIntent("");
  assert.match(buildSelectionReply({ intent, count: 3, contextSummary: {}, quickPick: true }), /^He elegido 3 /);
  assert.match(buildSelectionReply({ intent, count: 3, contextSummary: { watchlistCount: 2 } }), /^He combinado/);
});

test("todos los géneros tienen etiqueta en inglés", () => {
  const { label } = watchNextTexts("en");
  for (const def of Object.values(GENRES)) {
    if (["drama", "romance", "western", "reality"].includes(def.label)) continue;
    assert.notEqual(label(def.label), def.label, def.label);
  }
});
