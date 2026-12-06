// Pila de avisos en móvil: el más reciente delante y los demás detrás.
// Deslizar el de delante lo manda al fondo (`offset` rota el orden).

/** Avisos de delante a atrás: del más reciente al más antiguo, rotados `offset`. */
export function orderToastStack(toasts, offset = 0) {
  const n = toasts.length;
  if (n < 2) return [...toasts];
  const newestFirst = [...toasts].reverse();
  const shift = ((offset % n) + n) % n;
  return [...newestFirst.slice(shift), ...newestFirst.slice(0, shift)];
}

/** ¿Un gesto horizontal basta para pasar al siguiente aviso? */
export function isStackSwipe({ x = 0, velocityX = 0 } = {}, distance = 56, velocity = 420) {
  return Math.abs(x) >= distance || Math.abs(velocityX) >= velocity;
}
