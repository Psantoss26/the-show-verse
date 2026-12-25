// src/lib/ui/periodicShine.js
//
// Destello del borde de la píldora «Hoy»: una pasada de CSS que se lanza con
// un atributo (`.sv-today-shine[data-shine]::before` en globals.css) una vez
// por minuto.
//
// Antes era una animación infinita de 60 s que solo se veía los 3 primeros:
// los otros 57 seguía viva y el móvil recomponía la pantalla en cada refresco.

export const SHINE_ATTR = "data-shine";
const FIRST_DELAY_MS = 3_000;
const REPEAT_DELAY_MS = 60_000;

export function startPeriodicShine(el) {
  let timer = setTimeout(shine, FIRST_DELAY_MS);
  function shine() {
    el.setAttribute(SHINE_ATTR, "");
  }
  function onEnd() {
    el.removeAttribute(SHINE_ATTR);
    clearTimeout(timer);
    timer = setTimeout(shine, REPEAT_DELAY_MS);
  }
  // El `animationend` del ::before llega a su elemento.
  el.addEventListener("animationend", onEnd);
  return () => {
    clearTimeout(timer);
    el.removeEventListener("animationend", onEnd);
    el.removeAttribute(SHINE_ATTR);
  };
}
