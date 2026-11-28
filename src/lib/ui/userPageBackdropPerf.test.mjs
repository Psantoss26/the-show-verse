import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const css = readFileSync(new URL("../../app/globals.css", import.meta.url), "utf8");

// Bloque de la app de Android del fondo animado de las páginas de usuario
// (UserPageBackdrop). Medido 2026-11-28: con las manchas desenfocadas con
// `filter: blur()` moviéndose, la carga de Favoritos daba ~34-40 fps y ~100
// fotogramas tarde en 6 s (CPU ×4, perfil de la app); sin `filter` y con el
// desenfoque pintado como degradado, ~57 fps y ~5, igual que sin fondo.
const appBlock = (selector) => {
  const re = new RegExp(`html\\[data-android-app\\] ${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{([^}]*)\\}`, "g");
  return [...css.matchAll(re)].map((m) => m[1]).join("\n");
};

test("en la app de Android las manchas del fondo no usan filter: blur", () => {
  assert.match(appBlock(".sv-upage-blob"), /filter:\s*none/);
});

test("el desenfoque de las manchas se pinta con un degradado radial en un ::before", () => {
  const before = appBlock(".sv-upage-blob::before");
  assert.match(before, /radial-gradient\(closest-side/);
  assert.match(before, /inset:\s*var\(--blob-spread\)/);
});

test("cada mancha conserva su color y su opacidad originales", () => {
  for (const [variant, color, alpha] of [["a", "--c1", "0.2"], ["b", "--a2", "0.18"], ["c", "--c3", "0.25"]]) {
    const block = appBlock(`.sv-upage-blob--${variant}`);
    assert.match(block, new RegExp(`--blob:\\s*var\\(${color}\\)`), variant);
    assert.match(block, new RegExp(`--blob-a:\\s*${alpha}`), variant);
  }
});

test("la aurora tampoco usa filter en la app de Android", () => {
  assert.match(appBlock(".sv-upage-aurora"), /filter:\s*none/);
});

// Móvil y app (2026-11-28): el fondo queda QUIETO. Aun sin `filter`, moverlo
// ensucia la pantalla entera en cada fotograma y la entrada del título, los
// botones y el contenido iba ralentizada. Pausadas en t=0, cada pieza se queda
// en el punto que marca su retardo negativo.
const MOBILE_MEDIA = "@media (max-width: 767px), (hover: none) and (pointer: coarse)";
const mobileBlock = () => {
  const start = css.indexOf(`${MOBILE_MEDIA} {\n  /* FONDO QUIETO`);
  assert.ok(start >= 0, "falta el bloque del fondo quieto en móvil");
  let depth = 0;
  for (let i = css.indexOf("{", start); i < css.length; i++) {
    if (css[i] === "{") depth++;
    else if (css[i] === "}" && --depth === 0) return css.slice(start, i + 1);
  }
  throw new Error("bloque sin cerrar");
};

test("en móvil y en la app el fondo de las páginas de usuario no se anima", () => {
  const block = mobileBlock();
  const rule = block.match(/:is\(\.sv-upage-blob, \.sv-upage-aurora, \.sv-upage-icon, \.sv-upage-ember\)\s*\{([^}]*)\}/);
  assert.ok(rule, "regla de pausa para manchas, aurora, iconos y brasas");
  assert.match(rule[1], /animation-play-state:\s*paused/);
  assert.match(rule[1], /will-change:\s*auto/);
});

test("el fondo quieto no quita las animaciones (se congelan en su punto de inicio)", () => {
  assert.doesNotMatch(mobileBlock(), /animation:\s*none/);
  assert.doesNotMatch(mobileBlock(), /display:\s*none/);
});
