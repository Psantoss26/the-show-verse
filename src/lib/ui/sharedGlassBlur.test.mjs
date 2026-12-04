import assert from "node:assert/strict";
import test from "node:test";
import {
  SHARED_GLASS_EMPTY_MASK,
  buildMaskImage,
  pieceCornerRadius,
  piecesBounds,
} from "./sharedGlassBlur.js";

test("corner radius is capped at half the shorter side", () => {
  assert.equal(pieceCornerRadius("9999px", 120, 40), 20);
  assert.equal(pieceCornerRadius("12px", 120, 40), 12);
  assert.equal(pieceCornerRadius("0px", 120, 40), 0);
  assert.equal(pieceCornerRadius("", 120, 40), 0);
});

test("bounds wrap every piece and are null without pieces", () => {
  assert.equal(piecesBounds([]), null);
  assert.deepEqual(
    piecesBounds([
      { left: 10, top: 100, width: 50, height: 20 },
      { left: 30, top: 80, width: 100, height: 10 },
    ]),
    { left: 10, top: 80, width: 120, height: 40 },
  );
});

test("mask has one rounded rect per piece relative to the bounds", () => {
  const rects = [
    { left: 10.123, top: 100, width: 50, height: 20, radius: "9999px" },
    { left: 30, top: 80, width: 100, height: 10, radius: "4px" },
  ];
  const mask = buildMaskImage(rects, piecesBounds(rects));
  assert.match(mask, /^url\("data:image\/svg\+xml,/);
  const svg = decodeURIComponent(mask.slice('url("data:image/svg+xml,'.length, -2));
  assert.equal((svg.match(/<rect /g) || []).length, 2);
  assert.match(svg, /<rect x='0' y='20' width='50' height='20' rx='10'\/>/);
  assert.match(svg, /<rect x='19.88' y='0' width='100' height='10' rx='4'\/>/);
  assert.match(svg, /viewBox='0 0 119.88 40'/);
});

test("the layer is never hidden with display:none (re-creating it blurs the cover)", async () => {
  const { readFile } = await import("node:fs/promises");
  assert.equal(SHARED_GLASS_EMPTY_MASK, "linear-gradient(transparent, transparent)");
  const hook = await readFile(new URL("../hooks/useSharedGlassBlur.js", import.meta.url), "utf8");
  assert.doesNotMatch(hook, /style\.display\s*=/);
  assert.match(hook, /SHARED_GLASS_EMPTY_MASK/);
  const css = await readFile(new URL("../../app/globals.css", import.meta.url), "utf8");
  assert.match(css, /html\[data-android-app\] \.sv-shared-glass-layer \{\s*display: block;/);
});

test("the mobile details page keeps its entrance animations", async () => {
  const { readFile } = await import("node:fs/promises");
  const css = await readFile(new URL("../../app/globals.css", import.meta.url), "utf8");
  // Con la capa montada desde el inicio las entradas ya no emborronan la
  // portada: no debe volver la regla que las apagaba en la ficha móvil.
  assert.doesNotMatch(css, /\[data-details-root\] :is\([^)]*\.sv-mobile-poster-reveal[^}]*animation: none !important/);
});

test("sticky toolbars share one blur in the app and the pieces keep no backdrop pass", async () => {
  const { readFile } = await import("node:fs/promises");
  const hook = await readFile(new URL("../../hooks/useStickyToolbarGlassBlur.js", import.meta.url), "utf8");
  assert.match(hook, /data-android-app/);
  assert.match(hook, /attachSharedGlassBlur/);
  const state = await readFile(new URL("../../hooks/useStickyToolbarState.js", import.meta.url), "utf8");
  assert.match(state, /useStickyToolbarGlassBlur\(toolbarRef, state\.isPinned\)/);
  const shared = await readFile(new URL("../hooks/useSharedGlassBlur.js", import.meta.url), "utf8");
  // Su propia transición de backdrop-filter no es movimiento (bucle si no).
  assert.match(shared, /isOwnBlurTransition/);
  const css = await readFile(new URL("../../app/globals.css", import.meta.url), "utf8");
  assert.match(
    css,
    /html\[data-android-app\] \[data-menu-pinned="true"\] \[data-sv-glass-shared\] \{\s*backdrop-filter: none;/,
  );
  assert.match(css, /html\[data-android-app\] \.sv-list-card-pills > \* \{\s*backdrop-filter: none;/);
});

test("hidden pieces stay out of the layer (ghost holes, blink when revealed)", async () => {
  const { readFile } = await import("node:fs/promises");
  const hook = await readFile(new URL("../hooks/useSharedGlassBlur.js", import.meta.url), "utf8");
  // Contadas ocultas, la capa pintaba su hueco sin pieza (bajo el navbar) y
  // al revelarse salían de la capa: primer fotograma sin fondo = parpadeo.
  assert.match(hook, /checkVisibility\(\{ visibilityProperty: true, opacityProperty: true \}\)/);
  assert.match(hook, /isShown\(el\) &&/);
  // Revelar no toca el DOM ni el tamaño: sin vigilar el atributo, con
  // movimiento reducido la pieza no entraba nunca en la capa.
  assert.match(hook, /attributeFilter: REVEAL_ATTRIBUTES/);
  assert.match(hook, /"data-mobile-reveal"/);
});
