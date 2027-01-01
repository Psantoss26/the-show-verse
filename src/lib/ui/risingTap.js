// La fila de acciones entra subiendo 20px (`sv-mobile-actions-rise`): un toque
// en el borde de un botón puede resolverse cuando este ya se ha movido y caer
// en el contenedor. Mientras dura la subida, ese toque es del botón.

export const RISE_PX = 20;
const SIDE_SLOP_PX = 8;

// Índice del botón al que pertenece el punto, o -1.
export function pickRisingTarget(rects, x, y) {
  let best = -1;
  let bestDistance = Infinity;
  rects.forEach((rect, index) => {
    if (y < rect.top || y > rect.bottom + RISE_PX) return;
    const distance = Math.max(rect.left - x, 0, x - rect.right);
    if (distance > SIDE_SLOP_PX || distance >= bestDistance) return;
    best = index;
    bestDistance = distance;
  });
  return best;
}

// `onClick` del contenedor animado. La zona bajo la fila la añade su `::after`
// en globals.css, solo durante la subida.
export function forwardRisingTap(event) {
  const row = event.currentTarget;
  if (event.target.closest?.("button, a")) return;
  const rising = row
    .getAnimations?.()
    .some((animation) => animation.animationName === "sv-mobile-actions-rise");
  if (!rising) return;
  const buttons = [...row.querySelectorAll("button, a")];
  const index = pickRisingTarget(
    buttons.map((button) => button.getBoundingClientRect()),
    event.clientX,
    event.clientY,
  );
  if (index < 0) return;
  event.stopPropagation();
  buttons[index].click();
}
