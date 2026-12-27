import assert from "node:assert/strict";
import test from "node:test";
import {
  SHARED_GLASS_EMPTY_MASK,
  buildClipPath,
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
  // La capa no se suelta al fijarse la barra: vaciarla dejaba ~220 ms cada
  // control con su propio desenfoque (parpadeo).
  assert.match(state, /useStickyToolbarGlassBlur\(toolbarRef\)/);
  assert.doesNotMatch(hook, /isPinned/);
  const shared = await readFile(new URL("../hooks/useSharedGlassBlur.js", import.meta.url), "utf8");
  // Las transiciones de color o de filtro no son movimiento (bucle si no).
  assert.equal(shared.match(/isPaintTransition\(/g).length, 2);
  const css = await readFile(new URL("../../app/globals.css", import.meta.url), "utf8");
  assert.match(
    css,
    /html\[data-android-app\] \[data-menu-pinned\] \[data-sv-glass-shared\] \{\s*backdrop-filter: none;/,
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

test("the scoreboard glass is one plate that grows with the stats row", async () => {
  const { readFile } = await import("node:fs/promises");
  const hero = await readFile(
    new URL("../../components/details/MobileDetailsHero.jsx", import.meta.url),
    "utf8",
  );
  // La placa crece de verdad (altura) y la fila se recorta a la vez: mismo
  // `startTime`. Antes el recorte del panel, la capa compartida y la sombra
  // iban por separado y se desacompasaban.
  assert.match(hero, /plate\.animate\(\{ height: /);
  assert.match(hero, /row\.animate\(\{ clipPath: /);
  assert.match(hero, /animations\.forEach\(\(animation\) => \{ animation\.startTime = now \}\)/);
  assert.match(hero, /panel\.offsetHeight - row\.offsetHeight/);
  const panel = await readFile(
    new URL("../../components/details/DetailsScoreboardPanel.jsx", import.meta.url),
    "utf8",
  );
  assert.match(panel, /sv-score-plate/);
  const css = await readFile(new URL("../../app/globals.css", import.meta.url), "utf8");
  // El panel deja de ser cristal (y sale de la capa compartida): lo lleva la placa.
  assert.match(css, /\.sv-stats-unfold \.sv-score-panel \{\s*--sv-glass-share: none;/);
  const hook = await readFile(new URL("../hooks/useSharedGlassBlur.js", import.meta.url), "utf8");
  assert.match(hook, /getPropertyValue\("--sv-glass-share"\)\.trim\(\) === "none"/);
  assert.doesNotMatch(hook, /growAnimation|buildGrowClipPaths/);
});

test("a panel revealed by an outer ancestor is measured again", async () => {
  const { readFile } = await import("node:fs/promises");
  const hook = await readFile(new URL("../hooks/useSharedGlassBlur.js", import.meta.url), "utf8");
  // El panel de pestañas es raíz de su capa, pero lo revela un bloque EXTERIOR:
  // vigilando solo la raíz se medía oculto, no se volvía a medir y cada
  // tarjeta seguía con su propio desenfoque durante todo el scroll.
  assert.match(hook, /for \(let p = root\.parentElement; p; p = p\.parentElement\) \{\s*reveals\.observe\(p, \{ attributeFilter: REVEAL_ATTRIBUTES \}\);/);
  assert.match(hook, /target !== root && target\.contains\(root\)/);
  assert.match(hook, /document\.addEventListener\(type, onAncestorSettled, true\)/);
  assert.match(hook, /document\.removeEventListener\(type, onAncestorSettled, true\)/);
});

test("paint transitions keep a piece in the layer; movement and opacity do not", async () => {
  const { isPaintTransition } = await import("./sharedGlassBlur.js");
  for (const p of ["backdrop-filter", "background-color", "color", "border-top-color", "box-shadow", "--sv-glass-rest", "--tw-gradient-from"]) {
    assert.equal(isPaintTransition(p), true, p);
  }
  for (const p of ["transform", "scale", "translate", "min-width", "opacity", "top", "", undefined]) {
    assert.equal(isPaintTransition(p), false, String(p));
  }
});
