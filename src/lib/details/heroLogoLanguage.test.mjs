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

test("en español gana el logo de España aunque otro tenga más votos", () => {
  const spanish = [
    { file_path: "/en.png", iso_639_1: "en", vote_count: 90 },
    { file_path: "/mx.png", iso_639_1: "es", iso_3166_1: "MX", vote_count: 50 },
    { file_path: "/spain.png", iso_639_1: "es", iso_3166_1: "ES", vote_count: 0 },
  ];
  assert.equal(pickDefaultHeroLogo(spanish, heroLogoLanguages("es", DEFAULT)), "/spain.png");
  assert.equal(pickDefaultHeroLogo(spanish.slice(0, 2), heroLogoLanguages("es", DEFAULT)), "/mx.png");
});
