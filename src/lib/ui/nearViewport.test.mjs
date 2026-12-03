import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// Tarjetas de hover (HoverExpandCard) en capa solo cerca de la pantalla.
// Medido 2026-12-03 en Favoritos (348 tarjetas, panel lateral abierto):
// 1 213 capas y `Layerize` de hasta 25 ms en cada hover con todas en capa;
// 463 capas y sin fotogramas perdidos marcando solo las cercanas.

const css = readFileSync(new URL("../../components/ui/HoverExpandCard.module.css", import.meta.url), "utf8");

class FakeIO {
  static last = null;
  constructor(cb, opts) {
    this.cb = cb;
    this.opts = opts;
    this.targets = new Set();
    FakeIO.last = this;
  }
  observe(el) { this.targets.add(el); }
  unobserve(el) { this.targets.delete(el); }
}

const fakeEl = () => {
  const attrs = new Map();
  return {
    attrs,
    setAttribute: (k, v) => attrs.set(k, v),
    removeAttribute: (k) => attrs.delete(k),
  };
};

test("marca y desmarca la tarjeta según entra o sale del margen", async () => {
  globalThis.window = globalThis;
  globalThis.IntersectionObserver = FakeIO;
  const { observeNearViewport, NEAR_ATTR, NEAR_ROOT_MARGIN } = await import("./nearViewport.js");
  const el = fakeEl();
  const stop = observeNearViewport(el);
  const io = FakeIO.last;
  assert.equal(io.opts.rootMargin, NEAR_ROOT_MARGIN);
  assert.ok(io.targets.has(el));

  io.cb([{ target: el, isIntersecting: true }]);
  assert.ok(el.attrs.has(NEAR_ATTR));
  io.cb([{ target: el, isIntersecting: false }]);
  assert.ok(!el.attrs.has(NEAR_ATTR));

  io.cb([{ target: el, isIntersecting: true }]);
  stop();
  assert.ok(!io.targets.has(el));
  assert.ok(!el.attrs.has(NEAR_ATTR));

  // Un solo observador para todas las tarjetas.
  observeNearViewport(fakeEl());
  assert.equal(FakeIO.last, io);
});

test("will-change de tarjeta, sombra y overlay solo cerca de la pantalla o ampliada", () => {
  assert.match(css, /\[data-sv-near\] > \.expand,\s*\.expanded\s*\{\s*will-change: transform;/);
  assert.match(css, /\[data-sv-near\] > \.shadow,\s*\.shadow\[data-expanded\]\s*\{\s*will-change: transform, opacity;/);
  assert.match(css, /\[data-sv-near\] > \.fixedOverlay,\s*\.fixedOverlay\[data-expanded\]\s*\{\s*will-change: translate;/);
  // Ninguna regla suelta que vuelva a poner en capa todas las tarjetas.
  assert.doesNotMatch(css, /^\s*\.(expand|shadow|fixedOverlay)\s*\{\s*will-change/m);
});

test("las píldoras de cristal ocultas no llevan backdrop-filter ni capa", () => {
  const m = css.match(/\.fixedOverlay:not\(\[data-expanded\]\) :global\(\.sv-hover-pill\)\s*\{([^}]*)\}/);
  assert.ok(m, "falta la regla de las píldoras ocultas");
  assert.match(m[1], /backdrop-filter:\s*none/);
  assert.match(m[1], /will-change:\s*auto/);
});
