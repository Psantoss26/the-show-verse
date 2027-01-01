import assert from "node:assert/strict";
import test from "node:test";

import { isSwiperUpToDate, SwiperIdleResize } from "./swiperIdleResize.js";

// Un Swiper de mentira con lo que usa el módulo, y el aviso de tamaño de
// Swiper tal cual (compara con `width`/`height` en el fotograma siguiente).
function mount({ width = 396, height = 186, horizontal = true, slidesPerView = 3 } = {}) {
  const handlers = {};
  const observers = [];
  globalThis.ResizeObserver = class {
    constructor(cb) {
      this.cb = cb;
      observers.push(this);
    }
    observe(el) {
      this.el = el;
    }
    disconnect() {
      this.off = true;
    }
  };
  const swiper = { el: {}, params: { slidesPerView }, width, height, isHorizontal: () => horizontal };
  SwiperIdleResize({ swiper, on: (name, fn) => (handlers[name] = fn) });
  handlers.init();
  const resizeTo = (w, h) => {
    observers[0].cb([{ target: swiper.el, contentRect: { width: w, height: h } }]);
    return w !== swiper.width || h !== swiper.height; // ¿recalcula Swiper?
  };
  return { swiper, handlers, observers, resizeTo };
}

test("el ancho con decimales de siempre no es un cambio de tamaño", () => {
  const { resizeTo } = mount();
  assert.equal(resizeTo(395.567, 185.993), false);
  assert.equal(resizeTo(395.567, 185.993), false);
});

test("un cambio de ancho de verdad sí recalcula", () => {
  const { resizeTo } = mount();
  assert.equal(resizeTo(412.4, 185.993), true);
});

test("en una fila horizontal, el alto solo no recalcula; en una vertical, sí", () => {
  assert.equal(mount().resizeTo(395.567, 240), false);
  assert.equal(mount({ horizontal: false }).resizeTo(395.567, 240), true);
});

test("con tarjetas de ancho «auto», un cambio de alto sí recalcula", () => {
  const { resizeTo } = mount({ slidesPerView: "auto" });
  assert.equal(resizeTo(395.567, 185.993), false);
  assert.equal(resizeTo(395.567, 240), true);
});

test("ocultar la página no borra el ancho guardado: al volver no recalcula", () => {
  const { swiper, resizeTo } = mount();
  resizeTo(0, 0);
  assert.equal(swiper.width, 396);
  assert.equal(resizeTo(395.567, 185.993), false);
});

test("al destruirse deja de observar", () => {
  const { handlers, observers } = mount();
  handlers.destroy();
  assert.equal(observers[0].off, true);
});

test("isSwiperUpToDate: mismo ancho y mismas tarjetas", () => {
  const slide = { classList: { contains: () => true } };
  const swiper = {
    width: 396,
    el: { clientWidth: 396 },
    params: { slidesPerView: 3, slideClass: "swiper-slide" },
    slides: [slide, slide],
    slidesEl: { children: [slide, slide] },
  };
  assert.equal(isSwiperUpToDate(swiper), true);
  assert.equal(isSwiperUpToDate({ ...swiper, el: { clientWidth: 500 } }), false);
  assert.equal(isSwiperUpToDate({ ...swiper, slides: [slide] }), false);
  // Con «auto» el ancho lo pone cada tarjeta y puede cambiar sin avisar.
  assert.equal(
    isSwiperUpToDate({ ...swiper, params: { ...swiper.params, slidesPerView: "auto" } }),
    false,
  );
});
