import assert from "node:assert/strict";
import test from "node:test";
import {
  GLASS_GROW_ANIMATION_ID,
  SHARED_GLASS_EMPTY_MASK,
  buildClipPath,
  buildGrowClipPaths,
  insetBottomOf,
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

test("clip path has one rounded rect per piece relative to the bounds", () => {
  const rects = [
    { left: 10.123, top: 100, width: 50, height: 20, radius: "9999px" },
    { left: 30, top: 80, width: 100, height: 10, radius: "0px" },
  ];
  const clip = buildClipPath(rects, piecesBounds(rects));
  assert.match(clip, /^path\('.*'\)$/);
  // Una figura cerrada por pieza.
  assert.equal((clip.match(/M/g) || []).length, 2);
  assert.equal((clip.match(/Z/g) || []).length, 2);
  // Píldora: radio acotado a media altura (10), arranca en x + radio.
  assert.match(clip, /M10 20H40A10 10 0 0 1 50 30/);
  // Sin radio: rectángulo recto desplazado respecto a la caja.
  assert.match(clip, /M19\.88 0H119\.88V10H19\.88Z/);
});

test("the layer is clipped in the same frame and tab panels own a layer", async () => {
  const { readFile } = await import("node:fs/promises");
  const hook = await readFile(new URL("../hooks/useSharedGlassBlur.js", import.meta.url), "utf8");
  // Una máscara SVG llega un par de fotogramas tarde: filtro doble.
  assert.doesNotMatch(hook, /buildMaskImage/);
  assert.match(hook, /s\.clipPath = buildClipPath\(rects, bounds\)/);
  assert.match(hook, /useLayoutEffect\(/);
  assert.match(hook, /if \(isInOtherScope\(el\)\) continue;/);
  assert.match(hook, /if \(target === root\) return;/);
  const tabs = await readFile(
    new URL("../../components/details/DetailsInfoTabs.jsx", import.meta.url),
    "utf8",
  );
  assert.match(tabs, /useSharedGlassBlur\(panelRef, panelGlassLayerRef, \[activeTab\], PANEL_GLASS_LAYER_OPTIONS\)/);
  assert.match(tabs, /ref=\{panelRef\}\s+data-sv-glass-scope=""/);
  const css = await readFile(new URL("../../app/globals.css", import.meta.url), "utf8");
  assert.match(css, /html\[data-android-app\] \[data-sv-glass-shared="panel"\],/);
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

test("inset bottom is read from computed and authored inset() values", () => {
  assert.equal(insetBottomOf("inset(0px 0px 36px round 16px)"), 36);
  assert.equal(insetBottomOf("inset(0 0 12.5px 0 round 16px)"), 12.5);
  assert.equal(insetBottomOf("inset(0px round 16px)"), 0);
  assert.equal(insetBottomOf("inset(4px 2px)"), 4);
  assert.equal(insetBottomOf("none"), 0);
  assert.equal(insetBottomOf(undefined), 0);
  assert.equal(typeof GLASS_GROW_ANIMATION_ID, "string");
});

test("a growing piece gets one layer path per keyframe, trimmed from the bottom", () => {
  const rects = [
    { left: 0, top: 0, width: 100, height: 40, radius: "0px" },
    { left: 0, top: 50, width: 100, height: 108, radius: "0px" },
  ];
  const bounds = piecesBounds(rects);
  const paths = buildGrowClipPaths(rects, bounds, 1, [36, 0]);
  assert.equal(paths.length, 2);
  assert.equal(paths[0], "path('M0 0H100V40H0ZM0 50H100V122H0Z')");
  assert.equal(paths[1], buildClipPath(rects, bounds));
  // Las otras piezas no cambian y los trazados tienen los mismos comandos
  // (si no, el navegador no los interpola).
  const commands = (path) => path.replace(/[\d.\s-]+/g, "#");
  const rounded = rects.map((r) => ({ ...r, radius: "16px" }));
  const [from, to] = buildGrowClipPaths(rounded, bounds, 1, [36, 0]);
  assert.equal(commands(from), commands(to));
});

test("the growing hole is reused and shares the panel's startTime (no lagging band)", async () => {
  const { readFile } = await import("node:fs/promises");
  const hook = await readFile(new URL("../hooks/useSharedGlassBlur.js", import.meta.url), "utf8");
  // Recrearlo en cada medida con `currentTime` lo dejaba un fotograma tarde.
  assert.doesNotMatch(hook, /growAnimation\.currentTime = /);
  assert.match(hook, /animation !== growSource \|\| paths\.join\("\|"\) !== growPaths/);
  assert.match(hook, /grow\.startTime = source\.startTime/);
  const hero = await readFile(
    new URL("../../components/details/MobileDetailsHero.jsx", import.meta.url),
    "utf8",
  );
  assert.match(hero, /animation\.startTime = document\.timeline\.currentTime/);
});

test("the scoreboard gradient is sized to its face, not to the unfolding panel", async () => {
  const { readFile } = await import("node:fs/promises");
  const hero = await readFile(
    new URL("../../components/details/MobileDetailsHero.jsx", import.meta.url),
    "utf8",
  );
  assert.match(hero, /panel\.offsetHeight - row\.offsetHeight/);
  assert.match(hero, /syncScoreFaceHeight\(el\)\s+\/\/ Antes de cambiar el atributo/);
  const css = await readFile(new URL("../../app/globals.css", import.meta.url), "utf8");
  assert.match(css, /\.sv-stats-unfold \.sv-score-panel \{\s*background-image: linear-gradient\(/);
  assert.match(css, /\.sv-stats-unfold \.sv-score-panel > \.sv-glass-top-light \{/);
  const layers = await readFile(
    new URL("../../components/ui/LiquidGlassOpticalLayers.jsx", import.meta.url),
    "utf8",
  );
  assert.match(layers, /sv-glass-top-light/);
});
