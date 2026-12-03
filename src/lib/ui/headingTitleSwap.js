// Relevo del título de las páginas de usuario (UserPageHeading) al cambiar
// de sección con el selector: Mis listas · Comunidad · Colecciones,
// Historial · Continuar viendo y En progreso · Completadas.
//
// El título viejo sale hacia un lado y se desvanece; el nuevo entra desde el
// otro, en el sentido en que se desliza la pastilla del selector (`index` de
// la sección: a la derecha, el nuevo entra por la derecha). Solo `transform`
// y `opacity` (compositor), con la misma duración y curva que la pastilla.
//
// En Listas las tres secciones son la misma página y el título cambia sin
// desmontarse. Las otras dos parejas son rutas hermanas: la página nueva se
// monta con su propio título y no sabe cuál había. Por eso cada título se
// apunta aquí por grupo, como useSiblingArrival: la página nueva lo lee al
// montarse, con la anterior aún montada o desmontada hace un instante. Si se
// llega desde otra página, o se vuelve pasado un rato, entra sin relevo.

import { SLIDE_EASING, SLIDE_MS } from "./siblingToolbarShift.js";

export const TITLE_SWAP_MAX_AGE_MS = 1500;
export const TITLE_SWAP_SHIFT_PX = 28;
export const TITLE_SWAP_OUT_MS = 200;
export const TITLE_SWAP_IN_DELAY_MS = 60;

const lastByGroup = new Map(); // group → { title, index, leftAt }

// Título del que viene el relevo hacia `title`, o null si no toca animar.
export function titleSwapSource(records, group, title, now = Date.now()) {
  const last = records.get(group);
  if (!last || last.title === title) return null;
  if (last.leftAt != null && now - last.leftAt >= TITLE_SWAP_MAX_AGE_MS) return null;
  return { title: last.title, index: last.index };
}

// 1: el nuevo entra por la derecha (sección posterior); -1: por la izquierda.
export function titleSwapDirection(fromIndex, toIndex) {
  if (Number.isFinite(fromIndex) && Number.isFinite(toIndex) && toIndex < fromIndex) return -1;
  return 1;
}

export function titleSwapKeyframes(dir) {
  const d = TITLE_SWAP_SHIFT_PX * (dir < 0 ? -1 : 1);
  return {
    out: [
      { opacity: 1, transform: "translate3d(0px,0,0)" },
      { opacity: 0, transform: `translate3d(${-d}px,0,0)` },
    ],
    in: [
      { opacity: 0, transform: `translate3d(${d}px,0,0)` },
      { opacity: 1, transform: "translate3d(0px,0,0)" },
    ],
  };
}

// Llamar en un useLayoutEffect con el título ya pintado. Devuelve la limpieza
// (marca la salida para que la página hermana lo recoja).
export function trackHeadingTitle(group, title, index) {
  const source = titleSwapSource(lastByGroup, group, title);
  lastByGroup.set(group, { title, index, leftAt: null });
  const leave = () => {
    const last = lastByGroup.get(group);
    if (last?.title === title) lastByGroup.set(group, { ...last, leftAt: Date.now() });
  };
  return { source, leave };
}

function prefersReducedMotion() {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

// `h1`: contenedor (relative). `textEl`: el texto nuevo ya pintado.
// `makeGhost(title)`: crea el nodo del título viejo (mismo estilo que el texto).
export function runHeadingTitleSwap({ h1, textEl, source, index, makeGhost }) {
  if (!h1 || !textEl || !source || typeof textEl.animate !== "function" || prefersReducedMotion()) return;
  // Un relevo encima de otro (clics seguidos en Listas): fuera el anterior.
  h1.querySelectorAll("[data-title-swap-ghost]").forEach((node) => node.remove());
  textEl.getAnimations?.().forEach((animation) => animation.cancel());

  const frames = titleSwapKeyframes(titleSwapDirection(source.index, index));
  const ghost = makeGhost(source.title);
  ghost.setAttribute("data-title-swap-ghost", "");
  ghost.setAttribute("aria-hidden", "true");
  h1.appendChild(ghost);
  ghost
    .animate(frames.out, { duration: TITLE_SWAP_OUT_MS, easing: "cubic-bezier(0.4, 0, 1, 1)", fill: "forwards" })
    .finished.catch(() => {})
    .then(() => ghost.remove());
  textEl.animate(frames.in, {
    duration: SLIDE_MS,
    delay: TITLE_SWAP_IN_DELAY_MS,
    easing: SLIDE_EASING,
    fill: "backwards",
  });
}
