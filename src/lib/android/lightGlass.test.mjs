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

test("modest GPUs get the light glass", () => {
  for (const gpu of [
    "Mali-G76",
    "ANGLE (ARM, Mali-G76 MC4, OpenGL ES 3.2)",
    "Mali-G72",
    "Mali-G52 MC2",
    "Mali-G57 MC2",
    "Mali-T880",
    "Mali-450 MP",
    "Adreno (TM) 640",
    "Adreno (TM) 618",
    "Adreno (TM) 540",
  ]) {
    assert.equal(boot({ gpu }).light, true, gpu);
  }
});

test("newer and unknown GPUs keep the full glass", () => {
  for (const gpu of [
    "Mali-G77",
    "Mali-G78",
    "Mali-G610 MC6",
    "Mali-G710",
    "Mali-G720-Immortalis MC12",
    "Adreno (TM) 650",
    "Adreno (TM) 740",
    "Adreno (TM) 840",
    "Xclipse 920",
    "PowerVR B-Series BXM-8-256",
    "",
  ]) {
    assert.equal(boot({ gpu }).light, false, gpu);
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

test("without WebGL nothing is stored and the glass stays full", () => {
  const { light, storage } = boot({ gpu: null });
  assert.equal(light, false);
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

test("light glass drops the details blur but never the sticky or fixed bars", async () => {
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

test("light glass pieces get a light veil instead of the dark tint, without repainting active buttons or the score panel", async () => {
  const css = await readFile(new URL("../../app/globals.css", import.meta.url), "utf8");
  const rule = css.match(
    /html\[data-sv-glass-light\] \[data-details-root\] :is\([^{]*\)\[class\*="bg-black\/"\][^{]*\{[^}]*\}/,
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
    /html\[data-sv-glass-light\][^{]*\[class\*="bg-black\/"\]:not\([^{]*\[class\*="!bg-white"\]\) \{\s*--tw-gradient-to: rgb\(255 255 255 \/ 0\);/,
  );
  // Los botones activos son blancos con `!bg-white`: un !important aquí los taparía.
  assert.doesNotMatch(rule, /!important/);
});

test("large light glass panels get a softer veil, so their stacked whites never read as gray", async () => {
  const css = await readFile(new URL("../../app/globals.css", import.meta.url), "utf8");
  const general = css.indexOf("background-color: rgb(255 255 255 / 0.08);\n  --sv-score-plate-foot");
  const panel = css.match(
    /html\[data-sv-glass-light\] \[data-details-root\] :is\([^{]*\)\[class\*="bg-black\/"\]\.rounded-card:not\(([^{]*)\) \{([^}]*)\}/,
  );
  assert.ok(panel);
  // Misma especificidad como mínimo que la regla general, y después de ella.
  assert.equal(panel[1], ".sticky, .sticky *, .fixed, .fixed *, .sv-stats-unfold .sv-score-panel");
  assert.ok(general > -1 && panel.index > general);
  assert.match(panel[2], /background-color: rgb\(255 255 255 \/ 0\.04\);/);
  assert.match(panel[2], /--tw-gradient-from: rgb\(255 255 255 \/ 0\.05\);/);
});
