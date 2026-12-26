import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// Cristal ligero de la app de Android: un solo diseño en todos los móviles y
// tablets, sin preguntar qué GPU llevan.
test("the light glass is the only app design, whatever the GPU", async () => {
  const css = await readFile(new URL("../../app/globals.css", import.meta.url), "utf8");
  const layout = await readFile(new URL("../../app/layout.jsx", import.meta.url), "utf8");
  assert.doesNotMatch(css, /data-sv-glass-light/);
  assert.doesNotMatch(layout, /data-sv-glass-light|WEBGL/);
});

test("without a mouse, card images carry no rest scale", async () => {
  const touch = /@media not \(\(hover: hover\) and \(pointer: fine\)\) \{\s*\.(zoom|sv-crisp-zoom) \{([^}]*)\}/;
  for (const file of ["../../app/globals.css", "../../components/ui/HoverExpandCard.module.css"]) {
    const css = await readFile(new URL(file, import.meta.url), "utf8");
    const rule = css.match(touch);
    assert.ok(rule, file);
    assert.match(rule[2], /scale: none;/, file);
  }
});

test("light glass drops the blur of the details pieces, leaving bars to their own rules", async () => {
  const css = await readFile(new URL("../../app/globals.css", import.meta.url), "utf8");
  assert.match(
    css,
    /html\[data-android-app\] \[data-details-root\] \.sv-shared-glass-layer \{\s*display: none;/,
  );
  const rule = css.match(/html\[data-android-app\] \[data-details-root\] :is\([^{]*\{[^}]*\}/)?.[0];
  assert.ok(rule);
  assert.match(rule, /backdrop-blur-\[7px\]/);
  assert.match(rule, /backdrop-blur-\[6px\]/);
  assert.match(rule, /:not\(\.sticky, \.sticky \*, \.fixed, \.fixed \*\)/);
  assert.match(rule, /backdrop-filter: none;/);
});

test("light glass pieces get a light veil instead of the dark tint, without repainting active buttons or the score panel", async () => {
  const css = await readFile(new URL("../../app/globals.css", import.meta.url), "utf8");
  const rule = css.match(
    /html\[data-android-app\] \[data-details-root\] :is\([^{]*\)\[class\*="bg-black\/"\][^{]*\{[^}]*\}/,
  )?.[0];
  assert.ok(rule);
  assert.match(rule, /backdrop-blur-\[7px\]/);
  assert.match(rule, /backdrop-blur-\[6px\]/);
  // La placa del marcador ya lleva el tinte: el panel que la contiene no lo repite.
  assert.match(
    rule,
    /:not\(\.sticky, \.sticky \*, \.fixed, \.fixed \*, \.sv-stats-unfold \.sv-score-panel\)/,
  );
  assert.match(rule, /background-color: rgb\(255 255 255 \/ 0\.08\);/);
  // Ni el degradado de las piezas ni el de la placa terminan en negro.
  assert.match(rule, /--sv-score-plate-foot: rgb\(255 255 255 \/ 0\);/);
  assert.match(css, /var\(--sv-score-plate-foot, rgb\(0 0 0 \/ 0\.15\)\) var\(--sv-score-face-h, 100%\)/);
  assert.match(
    css,
    /html\[data-android-app\][^{]*\[class\*="bg-black\/"\]:not\([^{]*\[class\*="!bg-white"\]\) \{\s*--tw-gradient-to: rgb\(255 255 255 \/ 0\);/,
  );
  // Los botones activos son blancos con `!bg-white`: un !important aquí los taparía.
  assert.doesNotMatch(rule, /!important/);
});

test("large light glass panels get a softer veil, so their stacked whites never read as gray", async () => {
  const css = await readFile(new URL("../../app/globals.css", import.meta.url), "utf8");
  const general = css.indexOf("background-color: rgb(255 255 255 / 0.08);\n  --sv-score-plate-foot");
  const panel = css.match(
    /html\[data-android-app\] \[data-details-root\] :is\([^{]*\)\[class\*="bg-black\/"\]\.rounded-card:not\(([^{]*)\) \{([^}]*)\}/,
  );
  assert.ok(panel);
  // Misma especificidad como mínimo que la regla general, y después de ella.
  assert.equal(panel[1], ".sticky, .sticky *, .fixed, .fixed *, .sv-stats-unfold .sv-score-panel");
  assert.ok(general > -1 && panel.index > general);
  assert.match(panel[2], /background-color: rgb\(255 255 255 \/ 0\.04\);/);
  assert.match(panel[2], /--tw-gradient-from: rgb\(255 255 255 \/ 0\.05\);/);
});

test("fixed bars trade their blur for a page-colored tint, never opaque", async () => {
  const css = await readFile(new URL("../../app/globals.css", import.meta.url), "utf8");
  // El tinte sale del color de la página y deja pasar algo de fondo.
  assert.match(
    css,
    /html\[data-android-app\] \{\s*--sv-light-bar: color-mix\(in srgb, color-mix\(in srgb, rgb\(var\(--upage-tint, [\d ]+\)\) 16%, rgb\(10 10 12\)\) 86%, transparent\);/,
  );
  const rule = css.match(/html\[data-android-app\] :is\(\s*\.sv-topbar-glass,[^{]*\{[^}]*\}/)?.[0];
  assert.ok(rule);
  for (const bar of [
    ".sv-navbar-bottom-shift",
    ".sv-activity-pill",
    '[data-sv-pinned-bar] .rounded-2xl[class*="backdrop-blur-[7px]"]',
    '[data-menu-pinned="true"] .backdrop-blur-lg:not([data-sv-glass-shared])',
    '[data-menu-pinned="true"] .sv-toolbar-glass-layer',
  ]) {
    assert.ok(rule.includes(bar), bar);
  }
  assert.match(rule, /background-color: var\(--sv-light-bar\);/);
  // Los modales también son `.fixed` con el mismo cristal: conservan el suyo.
  assert.doesNotMatch(rule, /\.fixed/);
});

test("filters at rest and the active nav lens only lose the blur, not their color", async () => {
  const css = await readFile(new URL("../../app/globals.css", import.meta.url), "utf8");
  // El filtro de la capa de filtros va en línea: hace falta `!important`.
  const rule = css.match(
    /html\[data-android-app\] :is\(\.sv-toolbar-glass-layer, \.sv-nav-lens\) \{([^}]*)\}/,
  );
  assert.ok(rule);
  assert.equal(rule[1].trim(), "backdrop-filter: none !important;");
});

test("the activity pill of the navbar carries the class the light glass targets", async () => {
  const pill = await readFile(
    new URL("../../components/today/TodayNavbarEntry.jsx", import.meta.url),
    "utf8",
  );
  assert.match(pill, /const pillSurface = `sv-activity-pill group \$\{LIQUID_GLASS_BAR\}`;/);
});

test("details sections are already visible when they scroll in, without the entry fade", async () => {
  const section = await readFile(
    new URL("../../components/details/AnimatedSection.jsx", import.meta.url),
    "utf8",
  );
  const body = section.match(/export function AnimatedSection\([\s\S]*?\n\}\n/)?.[0];
  assert.match(body, /data-sv-section-entry/);
  const css = await readFile(new URL("../../app/globals.css", import.meta.url), "utf8");
  // framer escribe el estado oculto en línea y anima con WAAPI: sin
  // `!important` ganaría siempre a la regla.
  const rule = css.match(/html\[data-android-app\] \[data-sv-section-entry\] \{([^}]*)\}/);
  assert.ok(rule);
  assert.match(rule[1], /opacity: 1 !important;/);
  assert.match(rule[1], /transform: none !important;/);
});

test("in the app, details cards keep their stacking context without a compositor layer each", async () => {
  const css = await readFile(new URL("../../app/globals.css", import.meta.url), "utf8");
  const rule = css.match(/:where\(html\[data-android-app\] :is\(\[data-details-root\], \[data-subroute-root\]\)\) \.transform-gpu([^{]*)\{([^}]*)\}/);
  assert.ok(rule);
  // `none` quitaría el contexto de apilado; un transform 3D devolvería la capa.
  assert.match(rule[2], /^\s*transform: translate\(0\);\s*$/);
  // La cabecera se mueve con el scroll: conserva su capa. `:where` no suma
  // especificidad, así que cualquier transform propio sigue ganando.
  assert.match(rule[1], /^:where\(:not\(\[data-mobile-reveal\], \[data-mobile-reveal-stats\], \[data-mobile-actions-reveal\]\)\) $/);
});
