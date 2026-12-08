// Geometría de la píldora de scroll de la página (ver PageScrollbar).

// Aire arriba y abajo del carril. El mismo valor es el `top` de la píldora en
// globals.css (.sv-page-scrollbar).
const INSET = 8;
const MIN_SIZE = 40;

/** Alto y posición de la píldora, o `null` si no hay nada que desplazar. */
export function getThumbGeometry({ scrollTop, scrollHeight, viewport }) {
  const max = scrollHeight - viewport;
  const track = viewport - INSET * 2;
  if (max <= 1 || track <= MIN_SIZE) return null;
  const size = Math.max(MIN_SIZE, Math.round((track * viewport) / scrollHeight));
  const progress = Math.min(1, Math.max(0, scrollTop / max));
  return { size, offset: Math.round((track - size) * progress) };
}

/** Posición de la página tras arrastrar la píldora `delta` píxeles. */
export function getDragScrollTop({ startScrollTop, delta, scrollHeight, viewport }) {
  const geometry = getThumbGeometry({ scrollTop: 0, scrollHeight, viewport });
  if (!geometry) return startScrollTop;
  const max = scrollHeight - viewport;
  const travel = viewport - INSET * 2 - geometry.size;
  if (travel <= 0) return startScrollTop;
  return Math.min(max, Math.max(0, startScrollTop + (delta * max) / travel));
}
