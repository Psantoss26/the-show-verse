// Pila de avisos en móvil: el más reciente delante y los demás detrás.
// Deslizar el de delante en vertical lo manda al fondo o trae el último
// (`offset` rota el orden); deslizarlo en horizontal lo descarta.

/** Avisos de delante a atrás: del más reciente al más antiguo, rotados `offset`. */
export function orderToastStack(toasts, offset = 0) {
  const n = toasts.length;
  if (n < 2) return [...toasts];
  const newestFirst = [...toasts].reverse();
  const shift = ((offset % n) + n) % n;
  return [...newestFirst.slice(shift), ...newestFirst.slice(0, shift)];
}

/** ¿Un gesto en un eje basta (por distancia o por velocidad)? */
export function isStackSwipe({ x = 0, velocityX = 0 } = {}, distance = 56, velocity = 420) {
  return Math.abs(x) >= distance || Math.abs(velocityX) >= velocity;
}

/**
 * Qué hace un gesto sobre un aviso, según el eje que domina:
 *   - horizontal → "dismiss" (se descarta hacia ese lado);
 *   - vertical, solo si hay más avisos (`canCycle`) → "next" hacia arriba
 *     (el de delante va al fondo) o "prev" hacia abajo (vuelve el del fondo);
 *   - corto o lento → null (vuelve a su sitio).
 * El vertical pide menos distancia: el aviso es bajo y el dedo recorre poco.
 */
export function toastSwipeAction(
  { x = 0, y = 0, velocityX = 0, velocityY = 0 } = {},
  { canCycle = false } = {},
) {
  const horizontal = Math.abs(x) + Math.abs(velocityX) * 0.1 >= Math.abs(y) + Math.abs(velocityY) * 0.1;
  if (horizontal) {
    return isStackSwipe({ x, velocityX }) ? "dismiss" : null;
  }
  if (!canCycle || !isStackSwipe({ x: y, velocityX: velocityY }, 28, 360)) return null;
  return y + velocityY * 0.1 < 0 ? "next" : "prev";
}
