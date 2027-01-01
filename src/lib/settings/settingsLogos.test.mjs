import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { SETTINGS_LOGOS, preloadSettingsLogos } from "./settingsLogos.js";

const root = new URL("../../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");

test("los logos de las pestañas de Ajustes se piden todos por adelantado", () => {
  // Tarjetas que se ven al abrir una pestaña; los modales van aparte.
  const panels = readdirSync(new URL("src/components/settings/", root))
    .filter((name) => /^(Letterboxd|Imdb).*\.jsx$/.test(name))
    .map((name) => `src/components/settings/${name}`);
  const used = new Set();
  for (const file of ["src/app/profile/settings/ProfileSettingsClient.jsx", ...panels]) {
    for (const [, src] of read(file).matchAll(/"(\/[\w-]+\.png)"/g)) used.add(src);
  }
  assert.ok(used.size > 0);
  assert.deepEqual([...used].filter((src) => !SETTINGS_LOGOS.includes(src)), []);
});

test("ningún logo de Ajustes pesa más de 70 KB: se pintan a 28-48 px", () => {
  const heavy = SETTINGS_LOGOS
    .map((src) => [src, statSync(new URL(`public${src}`, root)).size])
    .filter(([, size]) => size > 70 * 1024);
  assert.deepEqual(heavy, []);
});

test("cada logo se pide una sola vez aunque se vuelva a entrar en Ajustes", () => {
  const images = [];
  const createImage = () => {
    const image = {};
    images.push(image);
    return image;
  };
  preloadSettingsLogos(createImage);
  preloadSettingsLogos(createImage);
  assert.deepEqual(images.map((image) => image.src), SETTINGS_LOGOS);
});
