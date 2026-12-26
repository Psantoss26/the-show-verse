// Recorrido del relevo portada → fondo (`--sv-hero-scroll-end`, en px).
//
// Las variables CSS se heredan: escribirla en <html> recalculaba el estilo de
// TODO el documento (unos 6.700 elementos y 140 ms en un móvil modesto con la
// ficha montada). Aquí va en una regla propia que solo alcanza a las capas que
// la leen (globals.css), también a las que se monten después.

const HERO_SCROLL_LAYERS =
  ".sv-hero-scroll-in, .sv-hero-scroll-shade, .sv-hero-scroll-out, .sv-details-nav-glass";

/** Regla propia de cada cabecera montada: `set(px)` y `remove()`. */
export function createHeroScrollRange(doc = document) {
  let style = null;
  return {
    set(px) {
      if (!style) {
        style = doc.createElement("style");
        style.setAttribute("data-sv-hero-scroll-range", "");
        doc.head.appendChild(style);
      }
      style.textContent = `${HERO_SCROLL_LAYERS} { --sv-hero-scroll-end: ${px}px; }`;
    },
    remove() {
      style?.remove();
      style = null;
    },
  };
}
