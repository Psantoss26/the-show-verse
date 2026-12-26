import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { LIQUID_GLASS_PANEL } from "../ui/liquidGlass.js";

// Carga el módulo desde cero (guarda lo medido) con un navegador simulado.
let loads = 0;
async function loadModule({ light }) {
  const canvases = [];
  const loaded = [];
  globalThis.document = {
    documentElement: { hasAttribute: (name) => light && name === "data-sv-glass-light" },
    createElement: () => {
      const context = new Proxy({}, {
        get: (target, key) => {
          if (key in target) return target[key];
          if (key === "getImageData") {
            return (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4).fill(255) });
          }
          if (key === "createLinearGradient") return () => ({ addColorStop() {} });
          return () => {};
        },
      });
      const canvas = {
        getContext: () => context,
        toDataURL: () => "data:image/png;base64,blur",
      };
      canvases.push({ canvas, context });
      return canvas;
    },
  };
  globalThis.Image = class {
    naturalWidth = 92;
    naturalHeight = 138;
    set src(value) {
      loaded.push(value);
      queueMicrotask(() => this.onload());
    }
  };
  loads += 1;
  const cover = await import(`./coverContrast.js?load=${loads}`);
  return { cover, canvases, loaded };
}

test.afterEach(() => {
  delete globalThis.document;
  delete globalThis.Image;
});

const POSTER = "https://image.tmdb.org/t/p/w780/poster.jpg";

test("with light glass the measured cover also leaves its blurred copy, for any size", async () => {
  const { cover, canvases, loaded } = await loadModule({ light: true });
  assert.equal(cover.knownBlurredCover(POSTER), null);
  const scrim = await cover.readCoverContrastScrim(POSTER);
  assert.ok(scrim > 0);
  assert.equal(cover.knownBlurredCover(POSTER), "data:image/png;base64,blur");
  assert.equal(
    cover.knownBlurredCover(POSTER.replace("w780", "w500")),
    "data:image/png;base64,blur",
  );
  // Sale de la misma copia diminuta que ya se medía, sin otra descarga.
  assert.deepEqual(loaded, [POSTER.replace("w780", "w92")]);
  assert.match(canvases.at(-1).context.filter, /^blur\(/);
});

test("without light glass nothing is blurred and the scrim is the same", async () => {
  const plain = await loadModule({ light: false });
  const scrim = await plain.cover.readCoverContrastScrim(POSTER);
  assert.equal(plain.cover.knownBlurredCover(POSTER), null);
  assert.equal(plain.canvases.length, 1);
  const glass = await loadModule({ light: true });
  assert.equal(await glass.cover.readCoverContrastScrim(POSTER), scrim);
});

const read = (path) => readFile(new URL(`../../${path}`, import.meta.url), "utf8");

test("light glass modals keep no live blur in the veil nor the panel", async () => {
  const css = await read("app/globals.css");
  const veil = css.match(
    /html\[data-sv-glass-light\] \.absolute\.inset-0\.backdrop-blur-lg:is\([^{]*\) \{([^}]*)\}/,
  );
  assert.match(veil[1], /backdrop-filter: none;/);
  // El panel se reconoce por la clase del cristal compartido.
  assert.ok(LIQUID_GLASS_PANEL.includes("backdrop-blur-[16px]"));
  const panel = css.match(
    /html\[data-sv-glass-light\] \[data-sv-back-panel\]:is\(\[class\*="backdrop-blur-\[16px\]"\], \.sv-modal-glass-panel\) \{([^}]*)\}/,
  );
  assert.match(panel[1], /box-shadow: none;/);
  assert.match(panel[1], /filter: none;/);
  assert.match(css, /\[data-sv-cover-glass\] \{\s*background: [^}]*var\(--sv-cover-blur\)/);
});

test("the watched episodes modal, with its glass in a sibling layer, is covered too", async () => {
  const modal = await read("components/trakt/TraktEpisodesWatchedModal.jsx");
  assert.match(modal, /className="sv-modal-panel-glass /);
  assert.match(modal, /const PanelClass = `sv-modal-glass-panel /);
  const css = await read("app/globals.css");
  assert.match(
    css,
    /\.sv-modal-glass-panel > :is\(\.sv-modal-panel-glass, \.backdrop-blur-xl\),[^{]*\{\s*backdrop-filter: none;/,
  );
});

test("the details cover tells the modals which poster is on screen", async () => {
  assert.match(await read("components/details/MobileDetailsHero.jsx"), /data-sv-cover-src=\{firstSrc\}/);
  assert.match(await read("hooks/useActionModalMotion.js"), /data-sv-cover-src/);
});
