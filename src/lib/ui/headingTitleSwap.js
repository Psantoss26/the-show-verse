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
//
// SOLO SI LO HA PEDIDO EL USUARIO con el selector (markTitleSwapIntent, desde
// el clic que lanza la pastilla en useSlidingSectionIndicator). El título
// también cambia sin que nadie toque nada y eso no es un relevo: Listas
// corrige antes de pintar la pestaña de llegada con la guardada (el efecto del
// título, hijo, corre antes y apuntaba la de por defecto, así que se veía
// «Mis Listas» saliendo encima de «Colecciones»), Social salta solo a Hoy o a
// Siguiendo, y el keep-alive vuelve a enseñar una copia oculta de la página.
// En esos casos el título aparece ya con el definitivo, quieto.

import { SLIDE_EASING, SLIDE_MS } from "./siblingToolbarShift.js";

export const TITLE_SWAP_MAX_AGE_MS = 1500;
export const TITLE_SWAP_SHIFT_PX = 28;
export const TITLE_SWAP_OUT_MS = 200;
// Lo que puede tardar la sección en llegar tras el clic (la página hermana se
// monta en una transición; en desarrollo y en la app, bastante).
export const TITLE_SWAP_INTENT_MAX_AGE_MS = 5000;

const lastByGroup = new Map(); // group → { title, index, leftAt }
const intentByGroup = new Map(); // group → instante del clic en el selector

// El usuario ha elegido otra sección en el selector de `group`.
export function markTitleSwapIntent(group, now = Date.now()) {
  if (group) intentByGroup.set(group, now);
}

// Título del que viene el relevo hacia `title`, o null si no toca animar.
export function titleSwapSource(records, intents, group, title, now = Date.now()) {
  const last = records.get(group);
  if (!last || last.title === title) return null;
  if (last.leftAt != null && now - last.leftAt >= TITLE_SWAP_MAX_AGE_MS) return null;
  const intentAt = intents.get(group);
  if (intentAt == null || now - intentAt >= TITLE_SWAP_INTENT_MAX_AGE_MS) return null;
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
  const source = titleSwapSource(lastByGroup, intentByGroup, group, title);
  const last = lastByGroup.get(group);
  // La sección ha cambiado (con relevo o sin él, p. ej. Actividad → Siguiendo
  // en Social, mismo título): el clic ya se ha cumplido y no vale para otro.
  if (last && (last.title !== title || last.index !== index)) intentByGroup.delete(group);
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

// Los botones junto al título (sincronizar, cerrar sesión…) van detrás del
// <h1> en la fila y saltarían en el acto al ancho del título nuevo, por encima
// del viejo, que aún se está yendo. Se deslizan desde donde estaban con la
// misma duración y curva que el texto nuevo (FLIP con `transform`), y los dos
// títulos se recortan por la derecha a la vez que avanzan los botones
// (`clip-path`), para que ninguno asome por debajo de ellos.
//   delta: ancho del título nuevo menos el del viejo (px).
//   inShift / outShift: dónde empieza el nuevo y dónde acaba el viejo (px).
const CLIP_BLEED = "-24px"; // descendentes, halo y el remate de la cursiva
const clip = (right) => `inset(${CLIP_BLEED} ${Math.max(0, right)}px ${CLIP_BLEED} ${CLIP_BLEED})`;

export function titleSwapActionFrames(delta, dir) {
  const d = TITLE_SWAP_SHIFT_PX * (dir < 0 ? -1 : 1);
  const inShift = d; // el nuevo entra desde +d
  const outShift = -d; // el viejo acaba en -d
  if (!delta || Math.abs(delta) < 0.5) return { actions: null, inClip: null, outClip: null };
  // Desde dónde estaban los botones hasta su sitio.
  const actions = [{ transform: `translate3d(${-delta}px,0,0)` }, { transform: "translate3d(0px,0,0)" }];
  // Título nuevo más largo: al principio solo cabe el ancho del viejo. En las
  // coordenadas del texto (que se mueve `inShift`), lo que sobra a la derecha.
  const inStart = delta + inShift;
  const inClip = delta > 0 && inStart > 0 ? [{ clipPath: clip(inStart) }, { clipPath: clip(0) }] : null;
  // Título viejo más largo: al final solo cabe el ancho del nuevo (si se va
  // hacia la derecha, eso también).
  const outEnd = -delta + Math.max(0, outShift);
  const outClip = delta < 0 ? [{ clipPath: clip(0) }, { clipPath: clip(outEnd) }] : null;
  return { actions, inClip, outClip };
}

const SWAP_ANIMATION_ID = "sv-title-swap";

// `h1`: contenedor (relative), dentro de la fila del título y los botones.
// `textEl`: el texto nuevo ya pintado. `makeGhost(title)`: crea el nodo del
// título viejo (mismo estilo que el texto).
export function runHeadingTitleSwap({ h1, textEl, source, index, makeGhost }) {
  if (!h1 || !textEl || !source || typeof textEl.animate !== "function" || prefersReducedMotion()) return;
  const actions = [...(h1.parentElement?.children ?? [])].filter((el) => el !== h1);
  // Un relevo encima de otro (clics seguidos en Listas): fuera el anterior.
  h1.querySelectorAll("[data-title-swap-ghost]").forEach((node) => node.remove());
  [textEl, ...actions].forEach((el) =>
    el.getAnimations?.().forEach((animation) => {
      if (animation.id === SWAP_ANIMATION_ID) animation.cancel();
    }),
  );

  const dir = titleSwapDirection(source.index, index);
  const frames = titleSwapKeyframes(dir);
  const ghost = makeGhost(source.title);
  ghost.setAttribute("data-title-swap-ghost", "");
  ghost.setAttribute("aria-hidden", "true");
  h1.appendChild(ghost);
  // Mismo tipo de letra y tamaño: la diferencia de anchos es lo que se mueven
  // los botones (un `translate` no cambia el ancho medido).
  const delta = textEl.getBoundingClientRect().width - ghost.getBoundingClientRect().width;
  const extra = titleSwapActionFrames(delta, dir);

  const slide = { duration: SLIDE_MS, easing: SLIDE_EASING, id: SWAP_ANIMATION_ID };
  ghost
    .animate(frames.out, {
      duration: TITLE_SWAP_OUT_MS,
      easing: "cubic-bezier(0.4, 0, 1, 1)",
      fill: "forwards",
      id: SWAP_ANIMATION_ID,
    })
    .finished.catch(() => {})
    .then(() => ghost.remove());
  if (extra.outClip) ghost.animate(extra.outClip, { ...slide, fill: "forwards" });
  textEl.animate(frames.in, { ...slide, fill: "backwards" });
  if (extra.inClip) textEl.animate(extra.inClip, { ...slide, fill: "backwards" });
  if (extra.actions) actions.forEach((el) => el.animate(extra.actions, { ...slide, fill: "backwards" }));
}
