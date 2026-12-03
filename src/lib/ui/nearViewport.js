// src/lib/ui/nearViewport.js
//
// Marca con `data-sv-near` los elementos que están en pantalla o cerca (una
// pantalla por arriba y otra por abajo), con UN solo IntersectionObserver
// compartido por todos.
//
// Para qué: las tarjetas que se amplían al pasar el ratón (HoverExpandCard)
// van en su propia capa del compositor también en reposo, para que reposo y
// ampliada se pinten igual. Con todas las tarjetas de una página en capa
// (Favoritos: 348 tarjetas, ~1 200 capas con su sombra y su indicador), cada
// hover obligaba a Chrome a recolocar TODAS las capas (`Layerize` de hasta
// 25 ms con el panel lateral abierto) y cada fotograma del compositor las
// recorría, y a 144-240 Hz no cabía. Solo las cercanas a la pantalla, que son
// las únicas que el ratón puede señalar, necesitan la capa.

export const NEAR_ATTR = "data-sv-near";
// Una pantalla por arriba y por abajo: al hacer scroll la tarjeta ya tiene su
// capa antes de verse (sin cambio de nitidez al aparecer).
export const NEAR_ROOT_MARGIN = "100% 0px 100% 0px";

let observer = null;

function getObserver() {
  if (observer) return observer;
  if (typeof window === "undefined" || typeof IntersectionObserver === "undefined") {
    return null;
  }
  observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) entry.target.setAttribute(NEAR_ATTR, "");
        else entry.target.removeAttribute(NEAR_ATTR);
      }
    },
    { rootMargin: NEAR_ROOT_MARGIN },
  );
  return observer;
}

// Empieza a marcar `el`; devuelve la función que deja de hacerlo. Sin
// IntersectionObserver se marca siempre (como antes: todas en capa).
export function observeNearViewport(el) {
  if (!el) return () => {};
  const io = getObserver();
  if (!io) {
    el.setAttribute(NEAR_ATTR, "");
    return () => {};
  }
  io.observe(el);
  return () => {
    io.unobserve(el);
    el.removeAttribute(NEAR_ATTR);
  };
}
