// Los rangos, los logros y el desglose de XP llegan del backend en español: el
// texto es la clave del diccionario, así que cada uno necesita la suya.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { SPANISH } from "../language/spanish.js";
import { setActiveLanguage } from "../language/activeLanguage.js";
import en from "../language/en.js";
import enApp from "../language/enApp.js";
import { ACHIEVEMENT_FAMILY_LABELS, formatXp, LEVEL_TIER_VISUALS, RARITY_VISUALS } from "./tiers.mjs";

const ALL = { ...enApp, ...en };
const backend = (name) => readFile(new URL(`../../../backend/src/level/${name}.js`, import.meta.url), "utf8");
const texts = (source, field) => [...source.matchAll(new RegExp(`\\b${field}: '([^']+)'`, "g"))].map((match) => match[1]);
const missing = (list, messages) => list.filter((text) => !Object.hasOwn(messages, text));

test("los rangos se traducen también en el servidor (perfil e imagen compartida)", async () => {
  const names = [...Object.values(LEVEL_TIER_VISUALS).map((tier) => tier.name), ...texts(await backend("curve"), "name")];
  assert.ok(names.length >= 16);
  assert.deepEqual(missing(names, en), []);
});

test("rarezas, familias, logros y fuentes de XP tienen traducción", async () => {
  const achievements = await backend("achievements");
  const names = texts(achievements, "name");
  assert.ok(names.length >= 30);
  const list = [
    ...Object.values(RARITY_VISUALS).map((rarity) => rarity.label),
    ...Object.values(ACHIEVEMENT_FAMILY_LABELS),
    ...names,
    ...texts(achievements, "description"),
    ...texts(await backend("rules"), "label"),
  ];
  assert.deepEqual(missing(list, ALL), []);
});

test("la XP separa los miles según el idioma activo", () => {
  assert.equal(formatXp(12345), "12.345");
  setActiveLanguage({ ...SPANISH, lang: "en", tmdb: "en-US" });
  try {
    assert.equal(formatXp(12345), "12,345");
  } finally {
    setActiveLanguage(SPANISH);
  }
});
