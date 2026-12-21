// src/lib/today/storyViewerMotion.js
// Movimiento de entrada y salida del visor de historias (TodayStoryViewer).
//
// El visor es una hoja a pantalla completa y NUNCA cambia de tamaño (los
// modales de acción nacen del botón y encogen al cerrar; aquí no):
//
//   - ENTRADA (buildStoryMotion "enter"): el fondo se funde, la hoja sube un
//     tramo corto y sus piezas llegan escalonadas: primero el cartel, luego la
//     cabecera (baja) y el pie (sube). Cada pieza se marca con
//     `data-story-part`.
//   - SALIDA ("exit"): la hoja baja entera, a su tamaño, hasta salir por abajo
//     mientras el fondo se apaga y deja ver la página.
//   - ARRASTRE hacia abajo (dragDismissFrame): es la misma salida llevada con
//     el dedo. Al soltar decide shouldDismissDrag, y la salida sigue desde ahí
//     (el hook lee su transform en línea) con una curva que arranca rápida, para
//     no frenar al dedo.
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
  const backdropOpacity = round(Math.max(0, Math.min(1, 1 - progress * 1.6)), 3);
  return {
    translateY,
    backdropOpacity,
    transform: `translate3d(0px, ${round(translateY, 2)}px, 0)`,
  };
}

/** ¿Al soltar se cierra? Por distancia o por un tirón rápido hacia abajo. */
export function shouldDismissDrag({ dy, velocity = 0, viewportHeight }) {
  if (velocity < -0.1) return false; // volvía hacia arriba al soltar
  const distance = Math.max(DISMISS_MIN_PX, (viewportHeight || 0) * DISMISS_FRACTION);
  if (dy >= distance) return true;
  return dy >= FLING_MIN_PX && velocity >= FLING_VELOCITY;
}

const ENTER_EASING = "cubic-bezier(0.22, 1, 0.36, 1)";
/** Desde parado (X, Esc) arranca suave; tras un arrastre, ya lanzada. */
const EXIT_EASING = "cubic-bezier(0.4, 0, 0.3, 1)";
const EXIT_DRAG_EASING = "cubic-bezier(0.32, 0.72, 0.3, 1)";
const REST = "translate3d(0px, 0px, 0)";
const ENTER_MS = 460;
const EXIT_MS = 380;
const REDUCED_MS = 140;
/** Subida de la hoja al entrar: fracción del alto, con tope. */
const ENTER_RISE_FRACTION = 0.12;
const ENTER_RISE_MAX_PX = 110;
/** Margen extra al salir, para que tampoco asome la sombra. */
const EXIT_MARGIN_PX = 40;

const fade = (entering, duration, easing = "linear") => ({
  keyframes: entering ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 1 }, { opacity: 0 }],
  options: { duration, easing, fill: entering ? "none" : "forwards" },
});

// `backwards`: cada pieza espera su turno ya en su punto de partida.
const part = (name, from, to, duration, delay) => ({
  selector: `[data-story-part="${name}"]`,
  keyframes: [from, to],
  options: { duration, delay, easing: ENTER_EASING, fill: "backwards" },
});

/**
 * Plan de una fase (`enter` | `exit`) con la forma de `buildModalMotion`, más
 * `parts`: las piezas de dentro del panel que entran escalonadas.
 */
export function buildStoryMotion({ phase, panelRect, viewport, reducedMotion = false, fromDrag = false }) {
  const entering = phase === "enter";
  if (reducedMotion) {
    return { panel: null, panelFade: fade(entering, REDUCED_MS), backdrop: fade(entering, REDUCED_MS) };
  }
  const height = viewport?.height || 0;
  if (!entering) {
    const distance = Math.round(height - (panelRect?.top || 0) + EXIT_MARGIN_PX);
    return {
      panel: {
        keyframes: [{ transform: REST }, { transform: `translate3d(0px, ${distance}px, 0)` }],
        options: { duration: EXIT_MS, easing: fromDrag ? EXIT_DRAG_EASING : EXIT_EASING, fill: "forwards" },
      },
      panelFade: null,
      backdrop: fade(false, EXIT_MS, "ease-out"),
    };
  }
  const rise = Math.round(Math.min(ENTER_RISE_MAX_PX, height * ENTER_RISE_FRACTION));
  return {
    panel: {
      keyframes: [{ transform: `translate3d(0px, ${rise}px, 0)` }, { transform: REST }],
      options: { duration: ENTER_MS, easing: ENTER_EASING, fill: "none" },
    },
    panelFade: fade(true, 220, "ease-out"),
    backdrop: fade(true, 320, "ease-out"),
    parts: [
      part("poster", { transform: "translate3d(0px, 56px, 0)" }, { transform: REST }, 560, 40),
      part("top", { opacity: 0, transform: "translate3d(0px, -14px, 0)" }, { opacity: 1, transform: REST }, 360, 160),
      part("body", { opacity: 0, transform: "translate3d(0px, 28px, 0)" }, { opacity: 1, transform: REST }, 420, 200),
      part("side", { opacity: 0 }, { opacity: 1 }, 300, 260),
    ],
  };
}
