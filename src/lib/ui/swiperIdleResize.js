// Módulo de Swiper: no recalcular la fila cuando su tamaño no ha cambiado.
//
// Swiper guarda el ancho ENTERO de la fila (`clientWidth`, 396) y su
// ResizeObserver lo compara con el exacto (395,567). En un móvil casi ningún
// ancho es entero, así que cada aviso —el primero, nada más montar, y el de
// cada vez que la página se oculta y vuelve— acababa en un `onResize` completo:
// leer y escribir el ancho de todas las tarjetas, fila a fila, justo al abrir
// una ficha o volver atrás, que es cuando se pierde el primer toque.
//
// Este observador avisa antes que la comparación de Swiper (que espera al
// fotograma siguiente) y, si el tamaño es el mismo, deja apuntado el exacto:
// Swiper lo encuentra igual y no hace nada. `swiper.size`, el ancho con el que
// calcula, no se toca.

const sameLength = (a, b) => Math.round(a) === Math.round(b);

function isIdleResize(swiper, { width, height }) {
  const horizontal = swiper.isHorizontal();
  // Oculta (`display: none`): se conserva el tamaño de antes.
  if (!(horizontal ? width > 0 : height > 0)) return false;
  // El alto de una fila horizontal no interviene en el cálculo. Con «auto» sí
  // puede delatar que alguna tarjeta ha cambiado de ancho.
  const widthOnly = horizontal && swiper.params?.slidesPerView !== "auto";
  return (
    sameLength(width, swiper.width) &&
    (widthOnly || sameLength(height, swiper.height))
  );
}

export function SwiperIdleResize({ swiper, on }) {
  let observer = null;
  on("init", () => {
    if (typeof ResizeObserver === "undefined") return;
    observer = new ResizeObserver((entries) => {
      const rect = entries[entries.length - 1]?.contentRect;
      if (!rect || swiper.destroyed || !isIdleResize(swiper, rect)) return;
      swiper.width = rect.width;
      swiper.height = rect.height;
    });
    observer.observe(swiper.el);
  });
  on("destroy", () => {
    observer?.disconnect();
    observer = null;
  });
}

/** ¿Sobra un `swiper.update()`? Mismo ancho y mismas tarjetas que al calcular. */
export function isSwiperUpToDate(swiper) {
  const { el, params, slides, slidesEl } = swiper;
  if (!el || !slidesEl || !slides || params?.slidesPerView === "auto") return false;
  if (!sameLength(el.clientWidth, swiper.width)) return false;
  const current = [...slidesEl.children].filter((child) =>
    child.classList.contains(params.slideClass),
  );
  return (
    current.length === slides.length &&
    current.every((child, index) => child === slides[index])
  );
}
