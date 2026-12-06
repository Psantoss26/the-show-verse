// Movimiento del overlay de búsqueda móvil (Navbar). Ninguna pieza con cristal
// (backdrop-filter) anima `opacity`: en la WebView de Android el desenfoque se
// apaga mientras dura el fundido y reaparece de golpe al final (ver
// DetailPeekLayout). El velo anima el propio blur y su color; la barra y el
// desplegable, solo transform / clip-path.

export const MOBILE_SEARCH_ENTER_S = 0.34;
export const MOBILE_SEARCH_ENTER = {
  duration: MOBILE_SEARCH_ENTER_S,
  ease: [0.22, 1, 0.36, 1],
};
export const MOBILE_SEARCH_EXIT = { duration: 0.22, ease: [0.4, 0, 1, 1] };

// El teclado abre al terminar la entrada: abrirlo a mitad redimensionaba la
// vista mientras la barra bajaba y el desplegable se recolocaba.
export const MOBILE_SEARCH_FOCUS_DELAY_MS = Math.ceil(MOBILE_SEARCH_ENTER_S * 1000) + 20;

const VEIL_HIDDEN = { backdropFilter: "blur(0px)", backgroundColor: "rgba(0, 0, 0, 0)" };
const VEIL_SHOWN = { backdropFilter: "blur(16px)", backgroundColor: "rgba(0, 0, 0, 0.6)" };

export const MOBILE_SEARCH_VEIL = {
  initial: VEIL_HIDDEN,
  animate: { ...VEIL_SHOWN, transition: MOBILE_SEARCH_ENTER },
  exit: { ...VEIL_HIDDEN, transition: MOBILE_SEARCH_EXIT },
};

const BAR_HIDDEN = { y: -80, scale: 0.97 };
export const MOBILE_SEARCH_BAR = {
  initial: BAR_HIDDEN,
  animate: { y: 0, scale: 1, transition: MOBILE_SEARCH_ENTER },
  exit: { ...BAR_HIDDEN, transition: MOBILE_SEARCH_EXIT },
};

// Desplegable de resultados: se revela de arriba abajo con clip-path. El final
// amplía el recorte 48px por cada lado para no cortar su sombra.
const DROP_HIDDEN = "inset(0px 0px 100% 0px round 16px)";
const DROP_SHOWN = "inset(-48px -48px -48px -48px round 16px)";
export const MOBILE_SEARCH_DROPDOWN = {
  initial: { clipPath: DROP_HIDDEN, y: -10 },
  animate: { clipPath: DROP_SHOWN, y: 0, transition: { duration: 0.24, ease: [0.22, 1, 0.36, 1] } },
  exit: { clipPath: DROP_HIDDEN, y: -10, transition: { duration: 0.18, ease: [0.4, 0, 1, 1] } },
};
