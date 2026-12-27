import assert from "node:assert/strict";
import test from "node:test";
import { nativeRowGrid, rowEdgeCuts } from "./rowEdgeFade.js";

// 5 tarjetas de 100px con hueco de 10px: posiciones 0, 110, 220, 330, 440.
const row = (translate, size) => ({
  slidesGrid: [0, 110, 220, 330, 440],
  slidesSizesGrid: [100, 100, 100, 100, 100],
  size,
  translate,
  isLocked: false,
});

test("en reposo con la última visible cortada: solo el final", () => {
  assert.deepEqual(rowEdgeCuts(row(0, 250)), { start: false, end: true });
});

test("borde en el hueco entre tarjetas: nada se difumina", () => {
  assert.deepEqual(rowEdgeCuts(row(0, 215)), { start: false, end: false });
  assert.deepEqual(rowEdgeCuts(row(-110, 215)), { start: false, end: false });
});

test("desplazada a mitad de tarjeta: los dos lados", () => {
  assert.deepEqual(rowEdgeCuts(row(-50, 250)), { start: true, end: true });
});

test("al final, alineada al borde derecho: solo el principio si corta", () => {
  assert.deepEqual(rowEdgeCuts(row(-290, 250)), { start: true, end: false });
});

test("fila bloqueada (cabe entera) o sin rejilla: nada", () => {
  assert.deepEqual(rowEdgeCuts({ ...row(0, 600), isLocked: true }), { start: false, end: false });
  assert.deepEqual(rowEdgeCuts({}), { start: false, end: false });
});

test("al cruzar un hueco deslizando no se apaga; en reposo sí, tras el retardo", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { syncRowEdgeFade, FADE_OFF_DELAY_MS } = await import("./rowEdgeFade.js");
  const attrs = new Set();
  const el = {
    isConnected: true,
    hasAttribute: (n) => attrs.has(n),
    toggleAttribute: (n, on) => (on ? attrs.add(n) : attrs.delete(n)),
  };
  const swiper = row(-50, 250);
  syncRowEdgeFade(el, swiper);
  assert.ok(attrs.has("data-fade-start"));

  swiper.translate = -105; // borde en el hueco 100–110
  syncRowEdgeFade(el, swiper);
  t.mock.timers.tick(FADE_OFF_DELAY_MS / 2);
  swiper.translate = -130; // vuelve a cortar antes del retardo
  syncRowEdgeFade(el, swiper);
  t.mock.timers.tick(FADE_OFF_DELAY_MS * 2);
  assert.ok(attrs.has("data-fade-start"), "no parpadea al pasar el hueco");

  swiper.translate = -105;
  syncRowEdgeFade(el, swiper);
  t.mock.timers.tick(FADE_OFF_DELAY_MS + 1);
  assert.ok(!attrs.has("data-fade-start"), "en reposo en el hueco se apaga");
});

test("con fotogramas lentos no se apaga mientras la fila se mueve", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { syncRowEdgeFade, FADE_OFF_DELAY_MS } = await import("./rowEdgeFade.js");
  const attrs = new Set(["data-fade-start"]);
  const el = {
    isConnected: true,
    hasAttribute: (n) => attrs.has(n),
    toggleAttribute: (n, on) => (on ? attrs.add(n) : attrs.delete(n)),
  };
  const swiper = row(-102, 250); // hueco 100–110 bajo el borde
  syncRowEdgeFade(el, swiper);
  swiper.translate = -108; // sigue en el hueco, pero se ha movido
  t.mock.timers.tick(FADE_OFF_DELAY_MS + 1);
  assert.ok(attrs.has("data-fade-start"), "sigue encendido mientras se mueve");
  t.mock.timers.tick(FADE_OFF_DELAY_MS + 1);
  assert.ok(!attrs.has("data-fade-start"), "se apaga con la fila quieta");
});

test("fila con scroll nativo: tres tarjetas justas, a medias y rejilla", () => {
  // Como el Perfil en móvil: tres a la vista y hueco de 12px.
  const size = 343;
  const cardWidth = (size - 24) / 3;
  const grid = nativeRowGrid({ count: 5, cardWidth, gap: 12, size, scrollable: true });
  assert.deepEqual(rowEdgeCuts({ ...grid, translate: 0 }), { start: false, end: false });
  assert.deepEqual(rowEdgeCuts({ ...grid, translate: -50 }), { start: true, end: true });
  assert.deepEqual(rowEdgeCuts({ ...grid, translate: -2 * (cardWidth + 12) }), { start: false, end: false });

  const locked = [{ count: 3, scrollable: true }, { count: 5, scrollable: false }, { count: 0, scrollable: true }];
  for (const options of locked) {
    const row = nativeRowGrid({ cardWidth, gap: 12, size, ...options });
    assert.deepEqual(rowEdgeCuts({ ...row, translate: -50 }), { start: false, end: false });
  }
});
