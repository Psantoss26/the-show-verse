// Movimiento entre pantallas del recap ("Panorámica"): las dos pantallas se
// desplazan juntas hacia el lado del avance, la figura de fondo va más lenta y
// el texto llega un poco después, como al mover una cámara.
//
// Todo son `transform` en cadena (framer los manda a WAAPI, en el compositor) y
// con la misma forma `100% * k + Npx`, para que intermedios e interrupciones
// interpolen en línea recta.

// Lo que el fondo de cada pantalla sobresale por cada lado de su contenido.
export const SLIDE_LEAD = 48;
// Hueco para pintar la pantalla nueva fuera del marco antes de moverla.
export const SLIDE_WAIT = 0.08;
export const SLIDE_DURATION = 0.72;
export const TEXT_DURATION = 0.9;

const SLIDE_EASE = [0.65, 0, 0.2, 1];
const TEXT_EASE = [0.2, 0.8, 0.2, 1];
const FIGURE_LAG = 0.45;
const TEXT_LAG = 0.6;

const instantZ = { zIndex: { duration: 0 } };
const slideTransition = { delay: SLIDE_WAIT, duration: SLIDE_DURATION, ease: SLIDE_EASE, ...instantZ };

const shift = (factor, px = 0) => ({ transform: `translateX(calc(100% * ${factor} + ${px}px))` });

const STILL = { enter: {}, center: {}, exit: {} };

const PANORAMA = {
  // El 100 % de la pantalla es el marco más los dos salientes. La nueva sale de
  // un saliente más allá del marco (si no, asomaría antes de arrancar) y la
  // anterior recorre justo el marco: siempre se solapan, nunca hay rendija.
  slide: {
    enter: (direction) => ({ ...shift(direction, -direction * SLIDE_LEAD), zIndex: 2 }),
    center: { ...shift(0), zIndex: 2, transition: slideTransition },
    exit: (direction) => ({ ...shift(-direction, direction * 2 * SLIDE_LEAD), zIndex: 1, transition: slideTransition }),
  },
  figure: {
    enter: (direction) => shift(-direction * FIGURE_LAG),
    center: { ...shift(0), transition: slideTransition },
    exit: (direction) => ({ ...shift(direction * FIGURE_LAG), transition: slideTransition }),
  },
  content: {
    enter: (direction) => shift(direction * TEXT_LAG),
    center: { ...shift(0), transition: { delay: SLIDE_WAIT, duration: TEXT_DURATION, ease: TEXT_EASE } },
    exit: {},
  },
  guard: {
    enter: { opacity: 1 },
    center: { opacity: 0, transition: { delay: SLIDE_WAIT + SLIDE_DURATION, duration: 0 } },
    exit: { opacity: 1, transition: { duration: 0 } },
  },
};

const REDUCED = {
  slide: {
    enter: { zIndex: 2 },
    center: { zIndex: 2, transition: { duration: 0 } },
    exit: { zIndex: 1, transition: { duration: 0 } },
  },
  figure: STILL,
  content: STILL,
  guard: STILL,
};

/** Variantes de framer por capa (pantalla, figura, texto y franjas del borde). */
export function recapMotion({ reduced = false } = {}) {
  return reduced ? REDUCED : PANORAMA;
}
