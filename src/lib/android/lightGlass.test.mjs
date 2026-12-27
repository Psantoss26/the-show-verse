import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

import { ANDROID_GPU_STORAGE_KEY, LIGHT_GLASS_BOOT_SCRIPT } from "./lightGlass.js";

const APP_UA = "Mozilla/5.0 (Linux; Android 12) TheShowVerseApp/1.0";

// Ejecuta el script de arranque con una GPU dada y dice si pidió cristal ligero.
function boot({ gpu = null, stored = null, userAgent = APP_UA, brokenStorage = false } = {}) {
  const attributes = new Map();
  const storage = new Map(stored === null ? [] : [[ANDROID_GPU_STORAGE_KEY, stored]]);
  let contexts = 0;
  let released = 0;
  const gl = {
    RENDERER: 0x1f01,
    getExtension: (name) => {
      if (name === "WEBGL_debug_renderer_info") return { UNMASKED_RENDERER_WEBGL: 0x9246 };
      if (name === "WEBGL_lose_context") return { loseContext: () => (released += 1) };
      return null;
    },
    getParameter: (id) => (id === 0x9246 ? gpu : "WebKit WebGL"),
  };
  vm.runInNewContext(LIGHT_GLASS_BOOT_SCRIPT, {
    navigator: { userAgent },
    document: {
      documentElement: { setAttribute: (k, v) => attributes.set(k, v) },
      createElement: () => ({
        getContext: () => {
          contexts += 1;
          return gpu === null ? null : gl;
        },
      }),
    },
    localStorage: {
      getItem: (k) => {
        if (brokenStorage) throw new Error("SecurityError");
        return storage.get(k) ?? null;
      },
      setItem: (k, v) => {
        if (brokenStorage) throw new Error("SecurityError");
        storage.set(k, v);
      },
    },
  });
  return { light: attributes.has("data-sv-glass-light"), contexts, released, storage };
}

test("only known powerful GPUs keep the full glass", () => {
  for (const gpu of [
    "Adreno (TM) 730",
    "Adreno (TM) 740",
    "Adreno (TM) 829",
    "Adreno (TM) 840",
    "ANGLE (Qualcomm, Adreno (TM) 750, OpenGL ES 3.2)",
    "Mali-G710 MC10",
    "Mali-G715-Immortalis MC11",
    "Mali-G720-Immortalis MC12",
    "Xclipse 920",
    "Xclipse 940",
  ]) {
    assert.equal(boot({ gpu }).light, false, gpu);
  }
});

test("modest, mid-range and unknown GPUs get the light glass", () => {
  for (const gpu of [
    "Mali-G76",
    "ANGLE (ARM, Mali-G76 MC4, OpenGL ES 3.2)",
    "Mali-G52 MC2",
    "Mali-G57 MC2",
    "Mali-G68 MC4",
    "Mali-G77",
    "Mali-G610 MC6",
    "Mali-G710",
    "Mali-G715 MC7",
    "Mali-T880",
    "Adreno (TM) 640",
    "Adreno (TM) 660",
    "Adreno (TM) 710",
    "Adreno (TM) 720",
    "Adreno (TM) 810",
    "Xclipse 530",
    "PowerVR B-Series BXM-8-256",
    "",
  ]) {
    assert.equal(boot({ gpu }).light, true, gpu);
  }
});

test("the GPU is asked once per device, and its context released", () => {
  const first = boot({ gpu: "Mali-G76" });
  assert.equal(first.contexts, 1);
  assert.equal(first.released, 1);
  assert.equal(first.storage.get(ANDROID_GPU_STORAGE_KEY), "Mali-G76");
  const next = boot({ stored: "Mali-G76" });
  assert.equal(next.contexts, 0);
  assert.equal(next.light, true);
});

test("without WebGL nothing is stored and the glass is light", () => {
  const { light, storage } = boot({ gpu: null });
  assert.equal(light, true);
  assert.equal(storage.size, 0);
});

test("blocked storage does not break the page nor the detection", () => {
  assert.equal(boot({ gpu: "Mali-G76", brokenStorage: true }).light, true);
});

test("outside the Android app the GPU is never asked", () => {
  const web = boot({ gpu: "Mali-G76", userAgent: "Mozilla/5.0 (Linux; Android 12) Chrome/140" });
  assert.equal(web.contexts, 0);
  assert.equal(web.light, false);
});

test("the root layout runs the script before the first paint", async () => {
  const layout = await readFile(new URL("../../app/layout.jsx", import.meta.url), "utf8");
  const head = layout.slice(layout.indexOf("<head>"), layout.indexOf("</head>"));
  assert.match(head, /__html: LIGHT_GLASS_BOOT_SCRIPT/);
});

test("light glass drops the blur of the details pieces, leaving bars to their own rules", async () => {
  const css = await readFile(new URL("../../app/globals.css", import.meta.url), "utf8");
  assert.match(
    css,
    /html\[data-sv-glass-light\] \[data-details-root\] \.sv-shared-glass-layer \{\s*display: none;/,
  );
  const rule = css.match(/html\[data-sv-glass-light\] \[data-details-root\] :is\([^{]*\{[^}]*\}/)?.[0];
  assert.ok(rule);
  assert.match(rule, /backdrop-blur-\[7px\]/);
  assert.match(rule, /backdrop-blur-\[6px\]/);
  assert.match(rule, /:not\(\.sticky, \.sticky \*, \.fixed, \.fixed \*\)/);
  assert.match(rule, /backdrop-filter: none;/);
});

test("light glass pieces share the tint of the fixed bars, without repainting active buttons or the score panel", async () => {
  const css = await readFile(new URL("../../app/globals.css", import.meta.url), "utf8");
  const rule = css.match(
    /html\[data-sv-glass-light\] \[data-details-root\] :is\([^{]*\)\[class\*="bg-black\/"\]:not\([^{]*\{[^}]*\}/,
  )?.[0];
  assert.ok(rule);
  assert.match(rule, /backdrop-blur-\[7px\]/);
  assert.match(rule, /backdrop-blur-\[6px\]/);
  // La placa del marcador ya lleva el tinte: el panel que la contiene no lo repite.
  assert.match(
    rule,
    /:not\(\.sticky, \.sticky \*, \.fixed, \.fixed \*, \.sv-stats-unfold \.sv-score-panel\)/,
  );
  // El mismo color que la barra inferior y el menú de secciones (`--sv-light-tint`), más translúcido.
  assert.match(rule, /background-color: var\(--sv-light-card\);/);
  // Los botones activos son blancos con `!bg-white`: un !important aquí los taparía.
  assert.doesNotMatch(rule, /!important/);
});

test("large light glass panels soften the white of their gradient, keeping the shared tint", async () => {
  const css = await readFile(new URL("../../app/globals.css", import.meta.url), "utf8");
  const panel = css.match(
    /html\[data-sv-glass-light\] \[data-details-root\] :is\([^{]*\)\[class\*="bg-black\/"\]\.rounded-card:not\([^{]*\) \{([^}]*)\}/,
  );
  assert.ok(panel);
  assert.equal(panel[1].trim(), "--tw-gradient-from: rgb(255 255 255 / 0.05);");
});

test("fixed bars trade their blur for a page-colored tint, never opaque", async () => {
  const css = await readFile(new URL("../../app/globals.css", import.meta.url), "utf8");
  // El tinte sale del color de la página y deja pasar algo de fondo.
  assert.match(
    css,
    /html\[data-sv-glass-light\] \{\s*--sv-light-tint: color-mix\(in srgb, rgb\(var\(--upage-tint, [\d ]+\)\) 24%, rgb\(16 16 19\)\);\s*--sv-light-card: color-mix\(in srgb, var\(--sv-light-tint\) 72%, transparent\);\s*--sv-light-bar: color-mix\(in srgb, var\(--sv-light-tint\) 86%, transparent\);/,
  );
  const rule = css.match(/html\[data-sv-glass-light\] :is\(\s*\.sv-topbar-glass,[^{]*\{[^}]*\}/)?.[0];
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
  // La regla de la capa de filtros fijada va después en el CSS: hace falta `!important`.
  const rule = css.match(
    /html\[data-sv-glass-light\] :is\(\.sv-toolbar-glass-layer, \.sv-nav-lens\) \{([^}]*)\}/,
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
  const rule = css.match(/html\[data-sv-glass-light\] \[data-sv-section-entry\] \{([^}]*)\}/);
  assert.ok(rule);
  assert.match(rule[1], /opacity: 1 !important;/);
  assert.match(rule[1], /transform: none !important;/);
});

test("details page drops the costly raster work: row masks, hero blur and extra layers", async () => {
  const css = await readFile(new URL("../../app/globals.css", import.meta.url), "utf8");
  const root = String.raw`html\[data-sv-glass-light\] \[data-details-root\] `;
  assert.match(css, new RegExp(root + String.raw`\.sv-row-edge-fade \{\s*mask-image: none;`));
  assert.match(css, new RegExp(root + String.raw`\.transform-gpu \{\s*transform: none;`));
  const hero = css.match(new RegExp(root + String.raw`\.hero-bg-base \{([^}]*)\}`))?.[1];
  assert.ok(hero);
  assert.match(hero, /background-image: var\(--sv-hero-bg-mobile-light, none\);/);
  // La opacidad 0,9 sobre el negro de detrás hace de `brightness(0.9)` sin pagar
  // un `filter`. Sin animación, el fondo se quedaría en opacidad 0.
  assert.match(hero, /filter: none;/);
  assert.match(hero, /animation-name: sv-hero-scroll-in-light;/);
  assert.match(css, /@keyframes sv-hero-scroll-in-light \{\s*from \{ opacity: 0; \}\s*to \{ opacity: 0\.9; \}/);
  const client = await readFile(
    new URL("../../components/details/DetailsClient.jsx", import.meta.url),
    "utf8",
  );
  assert.match(client, /"--sv-hero-bg-mobile-light": `url\(https:\/\/image\.tmdb\.org\/t\/p\/w92\$\{heroBackgroundPath\}\)`/);
});
