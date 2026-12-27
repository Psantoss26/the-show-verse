import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// Con la pantalla quieta, una animación infinita obliga a componerla ENTERA
// (cristal incluido) en cada refresco. Medido en un Galaxy Note 10+
// (2026-12-25): la flecha del hero sola llevaba la app del 26 al 156 % de CPU.

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const globals = read("../../app/globals.css");
const hero = read("../../components/dashboard/FeaturedHero.css");
const block = (css, selector) => {
  const start = css.indexOf(`${selector} {`);
  assert.ok(start >= 0, `falta ${selector}`);
  return css.slice(start, css.indexOf("}", start));
};

test("en la app la flecha del hero se detiene tras unas pasadas", () => {
  assert.match(block(hero, "html[data-android-app] .hero-scroll-cue"), /animation-iteration-count:\s*\d+;/);
});

test("el destello de «Hoy» es una pasada; en bucle solo con ratón", () => {
  assert.doesNotMatch(globals, /animation:\s*sv-today-shine\s[^;]*infinite/);
  const loops = globals.match(/animation:\s*sv-today-shine-loop[^;]*infinite/g);
  assert.equal(loops?.length, 1);
  assert.match(
    globals,
    /@media \(hover: hover\) and \(pointer: fine\) and \(prefers-reduced-motion: no-preference\) \{\s*\.sv-today-shine\[data-loop\]::before \{[^}]*sv-today-shine-loop/,
  );
});

test("en la app la barra superior usa un solo desenfoque", () => {
  assert.match(block(globals, "html[data-android-app] .sv-topbar-glass-soft"), /display:\s*none/);
});

test("los puntos «oficial» de los vídeos solo laten cerca de la pantalla", () => {
  const row = read("../../components/details/sections/DetailsVideosRow.jsx");
  assert.doesNotMatch(row, /(?<!data-\[sv-near\]:)animate-pulse"/);
  assert.match(row, /observeNearViewport/);
});

test("los iconos de la barra inferior no fuerzan capa propia en reposo", () => {
  const nav = read("../../components/navigation/Navbar.jsx");
  assert.doesNotMatch(nav, /shrink-0 transform-gpu transition-all duration-300 ease-out drop-shadow/);
});
