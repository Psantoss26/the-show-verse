// Qué se funde de cada temporada al cambiar de vista en «Temporadas»
// (SeasonsSection).
//
// Las tarjetas de la vista «Tarjetas» son cristal (LIQUID_GLASS_CARD). Fundir
// la tarjeta o un antepasado suyo con `opacity` la convierte en backdrop root y
// su desenfoque se queda sin fondo: en la WebView de Android se veía nítida
// durante el fundido y el desenfoque aparecía de golpe al acabar. Además, en
// la app las tarjetas quieto van en la capa de cristal compartida
// (useSharedGlassBlur), que suelta cualquier pieza que se anime (ella o un
// antepasado) y la vuelve a meter al acabar: dos cambios de desenfoque por
// cambio de vista, y el primer fotograma de cada uno la WebView lo pinta sin
// fondo.
//
// Por eso, de una pieza de cristal se funden sus HIJOS (póster, textos,
// número): la caja de cristal se queda quieta, dentro de la capa compartida,
// y aparece y desaparece de una vez con su vista. Un póster (sin cristal) se
// funde entero.

export const SEASON_ITEM_SELECTOR = "[data-season-item]";

// Cristal de liquidGlass.js: siempre lleva una clase `backdrop-blur-*`.
const GLASS_CLASS = "backdrop-blur";

function isGlass(el) {
  return typeof el?.className === "string" && el.className.includes(GLASS_CLASS);
}

// Elementos a fundir de una temporada (`[data-season-item]`).
export function seasonFadeTargets(item) {
  const card = item?.firstElementChild;
  if (isGlass(card)) return Array.from(card.children);
  return [item];
}

// Fotogramas de entrada y salida. Solo opacidad y transform: el compositor
// los lleva sin repintar. Sin `filter: blur()` (se rasterizaba la temporada
// entera en cada fotograma). El hijo de una tarjeta de cristal solo se funde:
// si se moviera por dentro, se vería salirse de su caja, que está quieta.
export function seasonEnterKeyframes(isWholeItem) {
  return isWholeItem
    ? [
        { opacity: 0, transform: "translateY(10px) scale(0.96)" },
        { opacity: 1, transform: "none" },
      ]
    : [{ opacity: 0 }, { opacity: 1 }];
}

export function seasonExitKeyframes(isWholeItem) {
  return isWholeItem
    ? [
        { opacity: 1, transform: "none" },
        { opacity: 0, transform: "scale(0.97)" },
      ]
    : [{ opacity: 1 }, { opacity: 0 }];
}
