// src/components/details/sections/rowCarousel.js
// Medidas comunes de los carruseles de tarjetas de la ficha (Reparto,
// Recomendaciones, Colección y Premios).

export const DETAILS_ROW_CAROUSEL_PROPS = {
  spaceBetween: 12,
  slidesPerView: 3,
  breakpoints: {
    500: { slidesPerView: 3, spaceBetween: 14 },
    768: { slidesPerView: 4, spaceBetween: 16 },
    1024: { slidesPerView: 5, spaceBetween: 18 },
    1280: { slidesPerView: 6, spaceBetween: 20 },
  },
};
