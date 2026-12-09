/**
 * Alto de la franja superior que no debe dejar pasar el puntero al contenido:
 * desde arriba hasta el borde inferior de la barra fijada más baja.
 *
 * Las barras se fijan cada una a su `top` y entre ellas (y con el navbar) quedan
 * huecos por los que las tarjetas que pasan por detrás seguían reaccionando.
 *
 * @param {{ top: number, bottom: number, stickyTop: number }[]} bars
 * @param {number} scrollY
 * @returns {number} píxeles; 0 = no hay nada que tapar
 */
export function computePinnedShieldHeight(bars, scrollY) {
  if (!(scrollY > 0)) return 0;
  let height = 0;
  for (const { top, bottom, stickyTop } of bars) {
    // Fijada = ha llegado a su `top` (1 px de margen por los subpíxeles).
    if (!(top <= stickyTop + 1) || !(bottom > top)) continue;
    height = Math.max(height, Math.ceil(bottom));
  }
  return height;
}

/**
 * Contorno del escudo: el rectángulo completo menos un hueco por cada barra
 * fijada, para que el puntero llegue a las barras (viven en el contexto de
 * apilamiento de la página, por debajo del escudo) y no a lo que hay entre
 * ellas.
 *
 * @param {{ top: number, bottom: number, left: number, right: number, stickyTop: number }[]} bars
 * @param {number} width ancho del escudo
 * @param {number} height alto del escudo (`computePinnedShieldHeight`)
 * @returns {string} valor de `clip-path`; "" = sin recorte
 */
export function computePinnedShieldClip(bars, width, height) {
  if (!(height > 0)) return "";
  const rects = [];
  for (const { top, bottom, left, right, stickyTop } of bars) {
    if (!(top <= stickyTop + 1) || !(bottom > top)) continue;
    const y0 = Math.max(0, top);
    const y1 = Math.min(height, bottom);
    const x0 = Math.max(0, left);
    const x1 = Math.min(width, right);
    if (y1 > y0 && x1 > x0) rects.push([x0, y0, x1, y1]);
  }
  if (!rects.length) return "";
  let d = `M0 0H${width}V${height}H0Z`;
  for (const [x0, y0, x1, y1] of rects) {
    d += `M${x0} ${y0}H${x1}V${y1}H${x0}Z`;
  }
  return `path(evenodd, "${d}")`;
}
