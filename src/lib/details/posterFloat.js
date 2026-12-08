// Flotación 3D de la portada del hero en escritorio: un fotograma del bucle.
// La portada no sigue al puntero; oscila sola con un arranque suave (0,8 s)
// para no empezar inclinada ni dar un zoom de golpe.

export const POSTER_OVERSCAN = 1.02; // mínimo para no perder nitidez

export function posterFloatTarget(seconds) {
  const progress = Math.min(Math.max(seconds, 0) / 0.8, 1);
  const strength = progress * progress * (3 - 2 * progress);
  return {
    rx: Math.sin(seconds * 1.05) * 5.5 * strength,
    ry: Math.sin(seconds * 0.9) * 8.5 * strength,
    s: 1 + (0.03 + Math.sin(seconds * 1.6) * 0.01) * strength,
  };
}

// Acerca `cur` al objetivo según el tiempo transcurrido (ms, tope 50) y lo
// devuelve mutado.
export function stepPosterFloat(cur, seconds, deltaMs) {
  const target = posterFloatTarget(seconds);
  const easing = 1 - Math.exp(-Math.min(deltaMs, 50) / 110);
  cur.rx += (target.rx - cur.rx) * easing;
  cur.ry += (target.ry - cur.ry) * easing;
  cur.s += (target.s - cur.s) * easing;
  return cur;
}

export function posterFloatTransform({ rx, ry, s }) {
  const scale = s.toFixed(4);
  return (
    `translateZ(0px) rotateX(${rx.toFixed(3)}deg) rotateY(${ry.toFixed(3)}deg) ` +
    `scale3d(${scale}, ${scale}, ${scale})`
  );
}
