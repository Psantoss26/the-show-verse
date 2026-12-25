import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";

import { countLabel } from "../lists/shareList.js";
import { createTranslator } from "../language/translate.js";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

// Las escenas las pinta el servidor (next/og): `useLanguage` es de cliente y
// allí falla al llamarlo, así que la imagen o la capa sale con un 500.
test("ninguna escena compartible usa los hooks de idioma del cliente", async () => {
  const files = (await readdir(new URL(".", import.meta.url))).filter((name) => name.endsWith(".jsx"));
  assert.ok(files.length >= 3);
  for (const name of files) {
    assert.doesNotMatch(await read(name), /useLanguage|LanguageProvider/, name);
  }
});

test("las rutas con textos leen el idioma de la petición y lo guardan en la clave", async () => {
  for (const name of ["list-card", "list-story", "details-story", "profile-card"]) {
    const source = await read(`../../app/api/share/${name}/route.jsx`);
    assert.match(source, /readRequestLanguage\(\)/, name);
    assert.match(source, /language=\{language\}/, name);
    assert.match(source, /`[^`]*\$\{language\.lang\}[^`]*`/, name);
  }
});

test("el recuento de una lista se traduce con el t() que recibe", () => {
  const t = createTranslator({ serie: "show", series: "shows", "películas": "movies" });
  assert.equal(countLabel(1, "tv", t), "1 show");
  assert.equal(countLabel(3, "tv", t), "3 shows");
  assert.equal(countLabel(3, "movie", t), "3 movies");
  assert.equal(countLabel(3, "tv"), "3 series");
});

test("la imagen del recap y las páginas de vuelta de Plex y Google salen en el idioma de la petición", async () => {
  for (const name of ["recap/card/route.jsx", "plex/auth/close/route.js", "auth/google/callback/route.js", "auth/google/done/route.js"]) {
    const source = await read(`../../app/api/${name}`);
    assert.match(source, /readRequestLanguage\(\)/, name);
    assert.match(source, /createTranslator\(await loadMessages\(/, name);
  }
});
