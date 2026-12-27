// /src/lib/ui/rowEdgeFade.js
// Difuminado de los bordes laterales de las filas de tarjetas (Swiper) de las
// fichas: cuando el borde de la fila corta una tarjeta, ese lado se funde a
// transparente (.sv-row-edge-fade en globals.css) en vez de mostrar el corte
// vertical seco. La fila se sigue recortando en su borde; si el borde cae en el
// hueco entre dos tarjetas (ninguna cortada), ese lado queda nítido.
//
// Se escribe directamente en el DOM (data-fade-start / data-fade-end) para no
// re-renderizar el carrusel, que clona todas sus tarjetas en cada render. Se
// llama también en cada `setTranslate` (arrastre, inercia, scroll nativo), así
// que el cálculo es aritmética sobre la rejilla de Swiper, sin medir el DOM.

// Margen para no difuminar por medio píxel de redondeo.
const EPSILON = 1;

export function rowEdgeCuts(swiper) {
  const grid = swiper?.slidesGrid;
  const sizes = swiper?.slidesSizesGrid;
  const width = swiper?.size;
  if (!grid?.length || !sizes?.length || !width || swiper.isLocked) {
    return { start: false, end: false };
  }
  const translate = swiper.translate || 0;
  let start = false;
  let end = false;
  for (let i = 0; i < grid.length; i += 1) {
    const left = grid[i] + translate;
    const right = left + (sizes[i] || 0);
    if (left < -EPSILON && right > EPSILON) start = true;
    if (left < width - EPSILON && right > width + EPSILON) end = true;
    if (left >= width) break;
  }
  return { start, end };
}

// Rejilla de una fila con scroll nativo y tarjetas iguales, con las propiedades
// de Swiper que lee rowEdgeCuts (ver ui/NativeRowEdgeFade.jsx).
export function nativeRowGrid({ count, cardWidth, gap, size, scrollable }) {
  const width = cardWidth || 0;
  const step = width + (gap || 0);
  return {
    slidesGrid: Array.from({ length: count }, (_, i) => i * step),
    slidesSizesGrid: Array(count).fill(width),
    size,
    isLocked: !scrollable || count * step - (gap || 0) <= size + EPSILON,
  };
}

// Al deslizar, los huecos entre tarjetas cruzan el borde en unos pocos
// fotogramas: apagar el difuminado en cada uno lo haría latir. Encenderlo es
// inmediato; apagarlo espera a que la fila lleve este tiempo quieta con el
// borde en un hueco (en reposo, o al llegar con las flechas, se apaga tras él).
export const FADE_OFF_DELAY_MS = 160;

const offTimers = new WeakMap();

function setFadeAttr(el, swiper, name, on) {
  // El envoltorio es ancestro del Swiper y los carruseles van con
  // `observeParents`: sin esto, cada cambio de atributo lanzaba su
  // `update()`, que recolocaba la fila en la tarjeta activa a mitad del
  // arrastre. Swiper comprueba la bandera al recibir las mutaciones, que
  // llegan en una microtarea encolada al mutar, antes que la nuestra.
  const silence = !swiper.__preventObserver__;
  if (silence) swiper.__preventObserver__ = true;
  el.toggleAttribute(name, on);
  if (silence) {
    queueMicrotask(() => {
      if (!swiper.destroyed) swiper.__preventObserver__ = false;
    });
  }
}

function syncSide(el, swiper, name, want) {
  let timers = offTimers.get(el);
  if (!timers) {
    timers = {};
    offTimers.set(el, timers);
  }
  const has = el.hasAttribute(name);
  if (want) {
    if (timers[name]) {
      clearTimeout(timers[name]);
      timers[name] = 0;
    }
    if (!has) setFadeAttr(el, swiper, name, true);
    return;
  }
  if (!has || timers[name]) return;
  const side = name === "data-fade-start" ? "start" : "end";
  const check = (since) => {
    timers[name] = setTimeout(() => {
      timers[name] = 0;
      if (swiper.destroyed || !el.isConnected) return;
      // Se vuelve a calcular: la fila puede haberse movido sin otro aviso.
      if (rowEdgeCuts(swiper)[side]) return;
      // Si se movió durante la espera sigue deslizando (con fotogramas
      // lentos un hueco puede tardar más que el retardo en cruzar el
      // borde): solo se apaga con la fila quieta.
      const now = swiper.translate || 0;
      if (Math.abs(now - since) > EPSILON) {
        check(now);
        return;
      }
      setFadeAttr(el, swiper, name, false);
    }, FADE_OFF_DELAY_MS);
  };
  check(swiper.translate || 0);
}

export function syncRowEdgeFade(el, swiper) {
  if (!el || !swiper || swiper.destroyed) return;
  const { start, end } = rowEdgeCuts(swiper);
  syncSide(el, swiper, "data-fade-start", start);
  syncSide(el, swiper, "data-fade-end", end);
}
