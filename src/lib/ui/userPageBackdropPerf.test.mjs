import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const css = readFileSync(new URL("../../app/globals.css", import.meta.url), "utf8");

// Fondo animado de las páginas de usuario (UserPageBackdrop). Medido
// 2026-11-28 en la app de Android: con las manchas desenfocadas con
// `filter: blur()` moviéndose, la carga de Favoritos daba ~34-40 fps y ~100
// fotogramas tarde en 6 s (CPU ×4); sin `filter` y con el desenfoque pintado
// como degradado, ~57 fps y ~5. Desde 2026-12-03 también en escritorio: tres
// manchas de 800 px desenfocadas 150 px en cada fotograma no cabían a
// 144-240 Hz junto al hover de las tarjetas.
const blocks = (selector) => {
  const re = new RegExp(`(?:^|\\n)${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{([^}]*)\\}`, "g");
  return [...css.matchAll(re)].map((m) => m[1]).join("\n");
};
const ruleOf = (name) => {
  const m = css.match(new RegExp(`\\n${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{([^}]*)\\}`));
  assert.ok(m, `falta la regla ${name}`);
  return m[1];
};

test("las manchas del fondo no usan filter (en ningún dispositivo)", () => {
  assert.doesNotMatch(ruleOf(".sv-upage-blob"), /filter:/);
  assert.doesNotMatch(css, /\.sv-upage-blob[^{]*\{[^}]*filter:\s*blur/);
});

test("el desenfoque de las manchas se pinta con un degradado radial en un ::before", () => {
  const before = ruleOf(".sv-upage-blob::before");
  assert.match(before, /radial-gradient\(closest-side/);
  assert.match(before, /inset:\s*var\(--blob-spread\)/);
});

test("el perfil del degradado tiene valores para móvil, tableta y escritorio", () => {
  for (const spread of ["-122%", "-78%", "-62.5%", "-50%"]) {
    assert.ok(css.includes(`--blob-spread: ${spread};`), spread);
  }
});

test("cada mancha conserva su color y su opacidad originales", () => {
  for (const [variant, color, alpha] of [["a", "--c1", "0.2"], ["b", "--a2", "0.18"], ["c", "--c3", "0.25"]]) {
    const block = blocks(`.sv-upage-blob--${variant}`);
    assert.match(block, new RegExp(`--blob:\\s*var\\(${color}\\)`), variant);
    assert.match(block, new RegExp(`--blob-a:\\s*${alpha}`), variant);
  }
});

test("la aurora tampoco usa filter", () => {
  assert.doesNotMatch(ruleOf(".sv-upage-aurora"), /filter:/);
});

// Móvil y app (2026-11-28): fondo sencillo, solo las tres manchas del color de
// la página y quietas, como antes del fondo animado. Moverlo ensuciaba la
// pantalla entera en cada fotograma y la entrada del contenido iba ralentizada.
const MOBILE_MEDIA = "@media (max-width: 767px), (hover: none) and (pointer: coarse)";
const mobileBlock = () => {
  const start = css.indexOf(`${MOBILE_MEDIA} {\n  /* FONDO SENCILLO`);
  assert.ok(start >= 0, "falta el bloque del fondo sencillo en móvil");
  let depth = 0;
  for (let i = css.indexOf("{", start); i < css.length; i++) {
    if (css[i] === "{") depth++;
    else if (css[i] === "}" && --depth === 0) return css.slice(start, i + 1);
  }
  throw new Error("bloque sin cerrar");
};

test("en móvil y en la app las manchas del fondo no se animan ni tienen capa propia", () => {
  const rule = mobileBlock().match(/\.sv-upage-blob\s*\{([^}]*)\}/);
  assert.ok(rule, "regla de las manchas");
  assert.match(rule[1], /animation:\s*none/);
  assert.match(rule[1], /will-change:\s*auto/);
});

test("en móvil y en la app el fondo no lleva aurora, iconos, brasas ni grano", () => {
  const rule = mobileBlock().match(/\.sv-upage-bg :is\(\.sv-upage-fx, \.sv-upage-grain\)\s*\{([^}]*)\}/);
  assert.ok(rule, "regla que oculta la capa de efectos y el grano");
  assert.match(rule[1], /display:\s*none/);
});

// Con el panel lateral abierto el fondo se detiene (medido 2026-12-03,
// Favoritos 1920×1080, GPU sin tope: con el fondo moviéndose cada fotograma
// recomponía todo el cristal visible, página + panel, y el dibujo pasaba de
// 0,8 a 2,1 ms; parado, en reposo no se pinta nada). La marca va en el propio
// fondo, nunca en <html>: ahí recalcularía el estilo de todo el documento.
test("con el panel lateral abierto se pausan todas las animaciones del fondo", () => {
  const rule = ruleOf(".sv-upage-bg[data-paused] :is(.sv-upage-blob, .sv-upage-aurora, .sv-upage-icon, .sv-upage-ember)");
  assert.match(rule, /animation-play-state:\s*paused/);
});

test("UserPageBackdrop marca la pausa en el propio fondo mientras el panel lateral está en pantalla", () => {
  const src = readFileSync(new URL("../../components/ui/UserPageBackdrop.jsx", import.meta.url), "utf8");
  assert.match(src, /useDrawerMounted\(\)/);
  assert.match(src, /data-paused=\{drawerOpen \? "" : undefined\}/);
  assert.doesNotMatch(src, /documentElement\.setAttribute\([^)]*paused/);
});
