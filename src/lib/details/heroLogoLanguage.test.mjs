import "../testing/registerPathAlias.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";

const { heroLogoLanguages, pickDefaultHeroLogo } = await import("./heroLogo.js");
const DEFAULT = ["en", null, "es"];
const logos = [
  { file_path: "/en.png", iso_639_1: "en" },
  { file_path: "/es.png", iso_639_1: "es" },
];

test("el logo sigue el idioma de portadas elegido", () => {
  assert.equal(pickDefaultHeroLogo(logos, heroLogoLanguages("es", DEFAULT)), "/es.png");
  assert.equal(pickDefaultHeroLogo(logos, heroLogoLanguages("en", DEFAULT)), "/en.png");
});

test("sin idioma elegido el orden del logo no cambia", () => {
  assert.deepEqual(heroLogoLanguages(null, DEFAULT), DEFAULT);
});
