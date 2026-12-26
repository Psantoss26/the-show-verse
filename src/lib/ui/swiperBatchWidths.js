// Módulo de Swiper: reparte de una vez el ancho de las tarjetas.
//
// `updateSlides` de Swiper recorre las tarjetas leyendo el estilo de cada una
// (`getComputedStyle`) y escribiendo después su ancho. Cada escritura invalida
// lo que lee la siguiente, así que el navegador recalcula estilos una vez POR
// TARJETA: al abrir una ficha, con varios carruseles recién montados, eran más
// de 200 recálculos seguidos y parte del bloqueo de la app de Android.
//
// Aquí se escribe antes el mismo ancho en todas. Cuando Swiper llega a cada
// tarjeta escribe el valor que ya tiene, que no invalida nada: un recálculo
// por carrusel. Los tamaños finales los sigue poniendo Swiper.

const resolve = (value, swiper) =>
  typeof value === "function" ? value.call(swiper) : value;

/** Ancho de tarjeta que va a poner Swiper, o `null` si lo mide de otra forma. */
export function batchedSlideWidth(swiper) {
  const { params, size } = swiper;
  const perView = params?.slidesPerView;
  if (
    typeof perView !== "number" ||
    !(size > 0) ||
    params.direction === "vertical" ||
    params.virtual?.enabled ||
    params.grid?.rows > 1
  ) {
    return null;
  }
  const available =
    size -
    (resolve(params.slidesOffsetBefore, swiper) || 0) -
    (resolve(params.slidesOffsetAfter, swiper) || 0);
  let gap = params.spaceBetween || 0;
  if (typeof gap === "string") {
    gap = gap.includes("%")
      ? (Number.parseFloat(gap) / 100) * available
      : Number.parseFloat(gap);
  }
  const width = (available - (perView - 1) * gap) / perView;
  if (!Number.isFinite(width)) return null;
  return params.roundLengths ? Math.floor(width) : width;
}

export function SwiperBatchWidths({ swiper }) {
  const updateSlides = swiper.updateSlides;
  swiper.updateSlides = function updateSlidesBatched(...args) {
    const width = batchedSlideWidth(this);
    if (width !== null && this.slidesEl) {
      for (const slide of this.slidesEl.children) {
        if (slide.classList.contains(this.params.slideClass)) {
          slide.style.width = `${width}px`;
        }
      }
    }
    return updateSlides.apply(this, args);
  };
}
