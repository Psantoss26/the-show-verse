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
