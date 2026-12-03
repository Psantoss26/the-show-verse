// src/lib/today/storyViewerMotion.js
// Movimiento de entrada y salida del visor de historias (TodayStoryViewer).
//
// La entrada y la salida son las de los modales de acción
// (useActionModalMotion): el visor nace de lo que se pulsó (el aro del carril,
// la tarjeta del feed, la píldora «Hoy» del navbar) y vuelve ahí al cerrar.
// Aquí va lo propio de las historias, puro para probarlo con node --test:
//
//   - A qué vuelve al cerrar (pickStoryExitOrigin): si se sigue en la historia
//     abierta, a lo que se pulsó; si se ha pasado a otra, a SU aro del carril;
//     sin aro, a ninguno (el hook hace la salida corta hacia abajo).
//   - Deslizar hacia abajo para cerrar SIGUE AL DEDO (dragDismissFrame): baja,
//     encoge y apaga el fondo; al soltar decide shouldDismissDrag, y la salida
//     parte de donde quedó el visor (el hook lee su transform en línea).
//
// Solo transform y opacity: corren en el compositor, también en la WebView.

/** Píxeles de movimiento antes de decidir el gesto (y de cancelar la pausa por mantener). */
export const DRAG_START_PX = 10;
/** Distancia mínima (fracción del alto) para cerrar soltando despacio. */
const DISMISS_FRACTION = 0.15;
const DISMISS_MIN_PX = 90;
/** Tirón rápido (px/ms) que cierra aunque la distancia sea corta. */
const FLING_VELOCITY = 0.5;
const FLING_MIN_PX = 24;
const MIN_SCALE = 0.8;

const round = (value, digits) => {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
};

/**
 * Tipo de gesto según el eje dominante, una vez pasado DRAG_START_PX:
 * "dismiss" (hacia abajo), "vertical-up", "horizontal" o null (aún nada).
 */
export function dragGestureKind(dx, dy) {
  if (Math.max(Math.abs(dx), Math.abs(dy)) <= DRAG_START_PX) return null;
  if (Math.abs(dx) > Math.abs(dy)) return "horizontal";
  return dy > 0 ? "dismiss" : "vertical-up";
}

/** Posición del visor y opacidad del fondo para un arrastre de `dy` px. */
export function dragDismissFrame(dy, viewportHeight) {
  const height = Math.max(1, viewportHeight || 1);
  const translateY = Math.max(0, dy);
  const progress = translateY / height;
  const scale = round(Math.max(MIN_SCALE, 1 - progress * 0.35), 4);
  const backdropOpacity = round(Math.max(0, Math.min(1, 1 - progress * 1.6)), 3);
  return {
    translateY,
    scale,
    backdropOpacity,
    transform: `translate3d(0px, ${round(translateY, 2)}px, 0) scale(${scale})`,
  };
}

/** ¿Al soltar se cierra? Por distancia o por un tirón rápido hacia abajo. */
export function shouldDismissDrag({ dy, velocity = 0, viewportHeight }) {
  if (velocity < -0.1) return false; // volvía hacia arriba al soltar
  const distance = Math.max(DISMISS_MIN_PX, (viewportHeight || 0) * DISMISS_FRACTION);
  if (dy >= distance) return true;
  return dy >= FLING_MIN_PX && velocity >= FLING_VELOCITY;
}

/** Elemento al que vuelve el visor al cerrar (o null: salida sin origen). */
export function pickStoryExitOrigin({ openedKey, currentKey, openedEl, findRing }) {
  if (currentKey != null && currentKey === openedKey && openedEl) return openedEl;
  return (currentKey != null && findRing?.(currentKey)) || null;
}
