// Geometría de la píldora de scroll de la página (ver PageScrollbar).

// Aire arriba y abajo del carril. El mismo valor es el `top` de la píldora en
// globals.css (.sv-page-scrollbar).
const INSET = 8;
const MIN_SIZE = 40;
// Cuánto tiempo sin cambios de tamaño hace falta para enseñar la píldora.
const SETTLE_MS = 700;
// Una página que solo desborda esto es el esqueleto de carga (o una corta).
const SKELETON_OVERFLOW = 100;
const SKELETON_SETTLE_MS = 2000;
const SETTLE_MAX_MS = 5000;
// Inercia del arrastre: en este tiempo se recorre el 63 % de lo que falta.
const GLIDE_TAU_MS = 60;

/** Alto, posición y recorrido de la píldora, o `null` si no hay nada que desplazar. */
export function getThumbGeometry({ scrollTop, scrollHeight, viewport }) {
  const max = scrollHeight - viewport;
  const track = viewport - INSET * 2;
  if (max <= 1 || track <= MIN_SIZE) return null;
  const size = Math.max(MIN_SIZE, Math.round((track * viewport) / scrollHeight));
  const progress = Math.min(1, Math.max(0, scrollTop / max));
  const travel = track - size;
  return { size, offset: travel * progress, travel };
}

/**
 * Milisegundos que faltan para enseñar la píldora tras cargar o navegar; 0 =
 * ya. Mientras la página crece, su tamaño todavía no es el final.
 */
export function getSettleDelay({ now, startedAt, changedAt, scrollHeight, viewport }) {
  const quiet = scrollHeight - viewport <= SKELETON_OVERFLOW ? SKELETON_SETTLE_MS : SETTLE_MS;
  return Math.max(0, Math.min(changedAt + quiet, startedAt + SETTLE_MAX_MS) - now);
}

/** Posición de la página tras arrastrar la píldora `delta` píxeles. */
export function getDragScrollTop({ startScrollTop, delta, scrollHeight, viewport }) {
  const geometry = getThumbGeometry({ scrollTop: 0, scrollHeight, viewport });
  if (!geometry) return startScrollTop;
  const max = scrollHeight - viewport;
  const { travel } = geometry;
  if (travel <= 0) return startScrollTop;
  return Math.min(max, Math.max(0, startScrollTop + (delta * max) / travel));
}

/**
 * Siguiente posición de la página al arrastrar. En páginas largas un píxel de
 * ratón son decenas de la página: saltar a cada evento se ve a tirones.
 */
export function getGlideStep({ current, target, elapsed }) {
  const next = target - (target - current) * Math.exp(-elapsed / GLIDE_TAU_MS);
  return Math.abs(target - next) < 0.5 ? target : next;
}
