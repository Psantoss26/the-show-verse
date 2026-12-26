import assert from "node:assert/strict";
import test from "node:test";
import { batchedSlideWidth, SwiperBatchWidths } from "./swiperBatchWidths.js";

// Swiper alterna, tarjeta a tarjeta, leer su estilo y escribir su ancho: con
// la ficha recién montada cada lectura recalculaba la página otra vez.
function fakeSwiper(params, count = 4) {
  const log = [];
  const slides = Array.from({ length: count }, (_, i) => {
    let width = "";
    return {
      classList: { contains: (name) => name === "swiper-slide" },
      style: {
        get width() {
          return width;
        },
        set width(value) {
          if (value !== width) log.push(`escribe ${i}`);
          width = value;
        },
      },
    };
  });
  const swiper = {
    size: 360,
    params: {
      slideClass: "swiper-slide",
      direction: "horizontal",
      slidesOffsetBefore: 0,
      slidesOffsetAfter: 0,
      spaceBetween: 12,
      slidesPerView: 3,
      ...params,
    },
    slidesEl: { children: slides },
    // El mismo orden que Swiper: lee la tarjeta y después escribe su ancho.
    updateSlides() {
      const width = (this.size - 2 * 12) / 3;
      slides.forEach((slide, i) => {
        log.push(`lee ${i}`);
        slide.style.width = `${width}px`;
      });
    },
  };
  SwiperBatchWidths({ swiper });
  return { swiper, log, slides };
}

test("los anchos se escriben todos antes de la primera lectura", () => {
  const { swiper, log, slides } = fakeSwiper();
  swiper.updateSlides();
  assert.deepEqual(log, [
    ...[0, 1, 2, 3].map((i) => `escribe ${i}`),
    ...[0, 1, 2, 3].map((i) => `lee ${i}`),
  ]);
  assert.equal(slides[0].style.width, "112px");
});

test("el ancho es el mismo que calcula Swiper", () => {
  const base = fakeSwiper().swiper;
  const width = (params) =>
    batchedSlideWidth({ ...base, params: { ...base.params, ...params } });
  assert.equal(width({}), 112);
  assert.equal(width({ spaceBetween: "12px" }), 112);
  assert.equal(width({ spaceBetween: "10%" }), 96);
  assert.equal(width({ slidesOffsetBefore: () => 30, slidesOffsetAfter: 6 }), 100);
  assert.equal(width({ slidesPerView: 3.5, roundLengths: true }), 94);
});

test("no toca los carruseles que Swiper mide de otra forma", () => {
  const base = fakeSwiper().swiper;
  const width = (params, extra) =>
    batchedSlideWidth({ ...base, ...extra, params: { ...base.params, ...params } });
  assert.equal(width({ slidesPerView: "auto" }), null);
  assert.equal(width({ direction: "vertical" }), null);
  assert.equal(width({ virtual: { enabled: true } }), null);
  assert.equal(width({ grid: { rows: 2 } }), null);
  assert.equal(width({}, { size: undefined }), null);
});
