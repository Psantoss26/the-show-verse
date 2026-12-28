// LA PÁGINA DE DETRÁS DEL DRAWER ACOPLADO SE RECOLOCA CON FLIP.
//
// Al abrir o cerrar el drawer acoplado, el margen derecho de la página cambia
// UNA vez y la rejilla se coloca directamente en su sitio definitivo. Lo que se
// anima es el VIAJE de cada pieza visible desde donde estaba hasta donde queda,
// con `transform` (compositor) y el reloj del panel.
//
// Antes se animaba el propio `margin-right` fotograma a fotograma. La rejilla
// se reorganizaba en cada fotograma: las tarjetas cambiaban de tamaño a saltos
// de píxel, el contenedor centrado saltaba de alineación a mitad del camino y
// las piezas "parpadeaban" de una posición a otra.
//
// Qué se anima (recorrido desde el contenedor de la página):
// - una pieza que solo se ha DESPLAZADO (mismo tamaño) viaja entera, con todo
//   lo que lleva dentro;
// - una pieza pequeña que ha cambiado de tamaño SIN deformarse (una tarjeta de
//   póster: misma proporción) viaja y escala como un bloque rígido;
// - una pieza que se ha deformado (la rejilla, la cabecera, la barra de
//   filtros: cambian de ancho pero no de alto) viaja anclada por su esquina
//   superior izquierda y se baja a sus hijos; si tiene fondo y crece, se
//   descubre con un recorte.
// Se MIDE lo que haya a una pantalla de distancia (una tarjeta puede llegar de
// lejos al cambiar las columnas), pero solo se ANIMA lo que cruza la pantalla en
// algún momento del viaje: cada animación es una capa, y en la tablet se creaban
// 56 para 20 tarjetas a la vista.
//
// Las animaciones se crean PAUSADAS en el primer fotograma (la pieza sigue
// pintada donde estaba) y arrancan cuando lo hace el panel, copiando su
// `startTime`: framer crea la animación del panel uno o dos fotogramas después
// de este commit, y en desarrollo montar la ficha bloquea ~400 ms.

const PANEL_SELECTOR = ".sv-drawer-panel";
const ASPECT_TOLERANCE = 0.03;
const SIZE_EPSILON = 0.5;
const MOVE_EPSILON = 0.5;
const MAX_DEPTH = 14;
// Pieza que siempre viaja entera (las celdas de póster de HoverExpandCard): no
// se mide su interior.
const FLIP_LEAF_ATTR = "data-sv-flip-leaf";

let running = [];

function viewportBand() {
  const h = window.innerHeight || 0;
  return { top: -h, bottom: h * 2 };
}

// Lo que puede verse en algún punto del viaje entre las dos posiciones, con un
// margen corto por si la página se desplaza mientras tanto.
const TRAVEL_MARGIN = 0.15;

export function travelsInView(first, last, viewportHeight) {
  const margin = viewportHeight * TRAVEL_MARGIN;
  return (
    Math.max(first.bottom, last.bottom) >= -margin &&
    Math.min(first.top, last.top) <= viewportHeight + margin
  );
}

function inBand(rect, band) {
  return rect.bottom >= band.top && rect.top <= band.bottom && rect.width > 0 && rect.height > 0;
}

// FIRST: rectángulos de todo lo que pueda verse (antes o después), sin bajar a
// lo que queda lejos de la pantalla.
function collectRects(root) {
  const band = viewportBand();
  const rects = new Map();
  const walk = (el, depth) => {
    const rect = el.getBoundingClientRect();
    if (!inBand(rect, band)) return;
    rects.set(el, rect);
    if (depth >= MAX_DEPTH || el.hasAttribute(FLIP_LEAF_ATTR)) return;
    for (const child of el.children) walk(child, depth + 1);
  };
  for (const child of root.children) walk(child, 0);
  return rects;
}

function sameAspect(a, b) {
  const ra = a.width / a.height;
  const rb = b.width / b.height;
  return Math.abs(ra - rb) / rb <= ASPECT_TOLERANCE;
}

// Solo se escala como bloque una pieza PEQUEÑA (una tarjeta). Un contenedor
// grande puede crecer casi en proporción por casualidad (la página entera: más
// ancha y, con tarjetas mayores, más alta), y escalarlo encogería también la
// cabecera y el texto, que luego saltarían a su tamaño real al acabar.
function isRigidPiece(first, last) {
  const vw = window.innerWidth || 0;
  const vh = window.innerHeight || 0;
  return (
    last.width > 0 &&
    last.height > 0 &&
    Math.max(first.width, last.width) <= vw * 0.4 &&
    Math.max(first.height, last.height) <= vh
  );
}

function parseOrigin(value = "") {
  const [x, y] = value.split(" ").map((part) => parseFloat(part));
  return { x: Number.isFinite(x) ? x : 0, y: Number.isFinite(y) ? y : 0 };
}

// Anota la animación y devuelve la función que la crea: se crean todas juntas
// cuando ya no queda nada por medir (ver `buildAnimations`).
function pausedAnimation(el, keyframes, composite) {
  return () => {
    const animation = el.animate(keyframes, { duration: 1, fill: "backwards", composite });
    animation.pause();
    animation.currentTime = 0;
    return animation;
  };
}

// `offset`: lo que ya desplazan los antepasados deformados (ver abajo); la
// pieza se pinta en su caja de layout MÁS ese desplazamiento. `own`: la
// transformación y el origen que la pieza ya tenía (hover, entradas), leídos
// antes de crear ninguna animación.
function playFrom(el, first, last, scale, offset, own) {
  // La caja de layout es `last`; con `scale` alrededor del origen del elemento,
  // la esquina superior izquierda acaba en last + origen·(1 − s) + d. Se busca
  // la d que la lleva a `first`.
  const origin = scale === 1 ? { x: 0, y: 0 } : parseOrigin(own?.origin);
  const dx = first.left - last.left - offset.x - origin.x * (1 - scale);
  const dy = first.top - last.top - offset.y - origin.y * (1 - scale);
  if (scale === 1 && Math.abs(dx) < MOVE_EPSILON && Math.abs(dy) < MOVE_EPSILON) {
    return { animation: null, dx: 0, dy: 0 };
  }
  const move = scale === 1
    ? `translate(${dx}px, ${dy}px)`
    : `translate(${dx}px, ${dy}px) scale(${scale})`;
  const rest = scale === 1 ? "translate(0px, 0px)" : "translate(0px, 0px) scale(1)";
  // La transformación propia de la pieza va DELANTE, igual que la sumaría
  // `composite: "add"`, pero escrita a mano y con `replace`: Chrome no lleva
  // al compositor las animaciones `add` (motivo 16), así que las ~60 tarjetas
  // se movían en el hilo principal, el mismo que monta la ficha a la vez, y
  // la página iba a tirones. Lo que cambie esa transformación mientras viaja
  // (un hover) se ve al acabar, 420 ms después.
  const base = own?.transform;
  const prefix = base && base !== "none" ? `${base} ` : "";
  const animation = pausedAnimation(
    el,
    [{ transform: prefix + move }, { transform: prefix + rest }],
    "replace",
  );
  return { animation, dx, dy };
}

function hasVisibleBox(el) {
  const style = window.getComputedStyle(el);
  if (style.backgroundImage !== "none" || style.boxShadow !== "none") return true;
  if (parseFloat(style.borderTopWidth) > 0 || parseFloat(style.borderLeftWidth) > 0) return true;
  if (style.backdropFilter && style.backdropFilter !== "none") return true;
  const bg = style.backgroundColor || "";
  return !(bg === "transparent" || /rgba\(.*,\s*0\)$/.test(bg));
}

// Una caja con fondo que CRECE (el buscador al cerrar) se recorta al ancho y
// alto que tenía y se descubre a la vez que viaja: si no, su fondo saltaría a
// la medida nueva en el primer fotograma y taparía a sus vecinas, que aún
// vienen de camino. Al encoger no hay nada que recortar: la caja queda
// anclada por la izquierda y sus vecinas llegan a su lado.
//
// NUNCA se recorta la RAÍZ de la página ni una caja de una pantalla de alto o
// más. Un `clip-path` recorta también a sus descendientes `position: fixed`, y
// la raíz lleva el fondo de la página (`fixed inset-0`, que pasa por detrás de
// la barra superior y la lateral). En una página corta o aún cargando la raíz
// mide justo una pantalla (`min-h-screen`), y al cerrar el drawer acoplado su
// fondo quedaba recortado a la caja de la página: las dos barras se veían
// sobre el negro del <body> hasta acabar el viaje.
export function growthClipInsets(first, last, viewportHeight, isPageRoot) {
  if (isPageRoot) return null;
  const right = Math.max(0, last.width - first.width);
  const bottom = Math.max(0, last.height - first.height);
  if (right < SIZE_EPSILON && bottom < SIZE_EPSILON) return null;
  if (Math.max(first.height, last.height) >= viewportHeight) return null;
  return { right, bottom };
}

function revealGrowth(el, first, last, isPageRoot) {
  const insets = growthClipInsets(first, last, window.innerHeight || 0, isPageRoot);
  if (!insets) return null;
  if (!hasVisibleBox(el)) return null;
  const { right, bottom } = insets;
  const radius = window.getComputedStyle(el).borderRadius || "0px";
  return pausedAnimation(
    el,
    [
      { clipPath: `inset(0px ${right}px ${bottom}px 0px round ${radius})` },
      { clipPath: `inset(0px 0px 0px 0px round ${radius})` },
    ],
    "replace",
  );
}

// LAST + INVERT: compara y crea las animaciones.
function buildAnimations(root, firstRects) {
  const viewportHeight = window.innerHeight || 0;
  // Todo se MIDE antes de crear ninguna animación (`pausedAnimation` solo la
  // anota): una animación en pausa ya pinta su primer fotograma, y medir un
  // hijo después de animar a su padre contaba dos veces el viaje del padre;
  // leer estilos después de animar otra pieza los recalcularía una vez por
  // pieza. Y solo se miden las piezas que el recorrido visita: el interior de
  // una tarjeta viaja con ella, y leer el estilo de sus cientos de elementos
  // alargaba el fotograma del toque.
  const pending = [];
  const own = (el) => {
    const style = window.getComputedStyle(el);
    return { transform: style.transform, origin: style.transformOrigin };
  };
  const walk = (el, depth, offset) => {
    const first = firstRects.get(el);
    if (!first || !el.isConnected) return;
    const last = el.getBoundingClientRect();
    if (!travelsInView(first, last, viewportHeight)) return;
    const sameSize =
      Math.abs(first.width - last.width) < SIZE_EPSILON &&
      Math.abs(first.height - last.height) < SIZE_EPSILON;
    if (sameSize) {
      const { animation } = playFrom(el, first, last, 1, offset, own(el));
      if (animation) pending.push(animation);
      return;
    }
    if (isRigidPiece(first, last) && sameAspect(first, last)) {
      const { animation } = playFrom(el, first, last, first.width / last.width, offset, own(el));
      if (animation) pending.push(animation);
      return;
    }
    // DEFORMADA (la rejilla, la cabecera, el buscador): viaja anclada por su
    // esquina superior izquierda, y sus hijos se miden contando con ese viaje.
    // Sin anclarla, la caja se quedaba en su sitio nuevo mientras su icono y
    // su texto venían del viejo, y se veían fuera de ella.
    const { animation, dx, dy } = playFrom(el, first, last, 1, offset, own(el));
    if (animation) pending.push(animation);
    const clip = revealGrowth(el, first, last, depth === 0);
    if (clip) pending.push(clip);
    if (depth >= MAX_DEPTH) return;
    const childOffset = { x: offset.x + dx, y: offset.y + dy };
    for (const child of el.children) walk(child, depth + 1, childOffset);
  };
  for (const child of root.children) walk(child, 0, { x: 0, y: 0 });
  return pending.map((create) => create());
}

function findPanelTransformAnimation() {
  for (const panel of document.querySelectorAll(PANEL_SELECTOR)) {
    for (const animation of panel.getAnimations()) {
      const frames = animation.effect?.getKeyframes?.() ?? [];
      if (frames.some((frame) => frame.transform != null)) return animation;
    }
  }
  return null;
}

function startWithPanel(group, motion, triesLeft = 3) {
  window.requestAnimationFrame(() => {
    if (running !== group) return;
    const panel = findPanelTransformAnimation();
    if (panel?.startTime == null && triesLeft > 0) {
      startWithPanel(group, motion, triesLeft - 1);
      return;
    }
    // Sin panel animado (movimiento reducido): la página ya está en su sitio.
    if (panel?.startTime == null) {
      stopDrawerContentFlip();
      return;
    }
    for (const animation of group) {
      animation.effect.updateTiming({ duration: motion.duration, easing: motion.easing });
      animation.startTime = panel.startTime;
    }
    Promise.all(group.map((animation) => animation.finished))
      .catch(() => {})
      .then(() => {
        if (running === group) running = [];
      });
  });
}

// TRANSICIONES CSS QUE TAMBIÉN VIAJAN CON EL PANEL (el navbar que se aparta).
//
// Sus `transition` del CSS tienen su propia duración y curva (320 ms, frenando
// al final): al cerrar, el navbar volvía a su sitio mucho antes que el panel
// saliente —que acelera al irse— y que la página, que copia el reloj del panel.
// Aquí se toman las transiciones recién creadas de `properties` en `elements`
// y se les da la duración, la curva y el `startTime` del panel, como al FLIP.
// Sin panel animado (movimiento reducido) se dejan como están.
export function syncTransitionsWithPanel(elements, properties, motion, triesLeft = 3) {
  if (typeof window === "undefined" || !elements?.length) return;
  window.requestAnimationFrame(() => {
    const transitions = [];
    for (const el of elements) {
      if (!el.isConnected || typeof el.getAnimations !== "function") continue;
      for (const animation of el.getAnimations()) {
        if (properties.includes(animation.transitionProperty)) transitions.push(animation);
      }
    }
    if (!transitions.length) return;
    const panel = findPanelTransformAnimation();
    if (panel?.startTime == null) {
      if (triesLeft > 0) syncTransitionsWithPanel(elements, properties, motion, triesLeft - 1);
      return;
    }
    for (const animation of transitions) {
      animation.effect.updateTiming({ duration: motion.duration, easing: motion.easing });
      animation.startTime = panel.startTime;
    }
  });
}

// BARRA SUPERIOR TÁCTIL: su `margin-right` cambia de una vez y lo que se anima es
// el viaje de sus grupos (`translate`, en el compositor) con el reloj del panel.
// Animar el propio margen maquetaba la barra y recalculaba ~300 elementos en CADA
// fotograma: 7-10 ms de los 8,3 disponibles a 120 Hz.
//
// `delta`: lo que cambia el margen (positivo al abrir). `pieces`: elemento, parte
// de ese recorrido que le toca (el grupo derecho entero, el logo centrado la
// mitad) y su `translate` en reposo. Va en `translate` y no en `transform`, que es
// la escala con la que la barra se compacta.
const shifts = new WeakMap();

export function shiftWithPanel(pieces, delta, motion) {
  if (typeof window === "undefined" || !delta) return;
  const group = [];
  for (const { el, share, rest = ["0px", "0px"] } of pieces) {
    if (typeof el?.animate !== "function") continue;
    // A medias (abrir y cerrar seguidos): sale de donde se ve.
    const previous = shifts.get(el);
    const progress = previous?.animation.effect?.getComputedTiming?.().progress;
    const pendingX = previous && progress != null ? previous.from * (1 - progress) : 0;
    previous?.animation.cancel();
    const from = delta * share + pendingX;
    const animation = el.animate(
      [
        { translate: `calc(${rest[0]} + ${from}px) ${rest[1]}` },
        { translate: `${rest[0]} ${rest[1]}` },
      ],
      { duration: 1, fill: "backwards" },
    );
    animation.pause();
    animation.currentTime = 0;
    const entry = { animation, from };
    shifts.set(el, entry);
    animation.finished
      .catch(() => {})
      .then(() => {
        if (shifts.get(el) === entry) shifts.delete(el);
      });
    group.push(animation);
  }
  if (group.length) startShift(group, motion);
}

function startShift(group, motion, triesLeft = 3) {
  window.requestAnimationFrame(() => {
    const live = group.filter((animation) => animation.playState !== "idle");
    if (!live.length) return;
    const panel = findPanelTransformAnimation();
    if (panel?.startTime == null) {
      if (triesLeft > 0) startShift(live, motion, triesLeft - 1);
      // Sin panel animado (movimiento reducido): ya está en su sitio.
      else for (const animation of live) animation.cancel();
      return;
    }
    for (const animation of live) {
      animation.effect.updateTiming({ duration: motion.duration, easing: motion.easing });
      animation.startTime = panel.startTime;
    }
  });
}

export function stopDrawerContentFlip() {
  const group = running;
  running = [];
  for (const animation of group) animation.cancel();
}

// Aplica `mutate` (el cambio de margen) y anima la página de su colocación
// anterior a la nueva con `motion` ({ duration, easing }) y el reloj del panel.
export function flipDrawerContent(root, mutate, motion) {
  if (!root || typeof window === "undefined" || typeof root.animate !== "function") {
    mutate();
    return;
  }
  // Un FLIP a medias (abrir y cerrar seguidos): se mide con él aplicado, así
  // la pieza sale de donde se ve, no de donde estaba su caja.
  const firstRects = collectRects(root);
  stopDrawerContentFlip();
  mutate();
  const group = buildAnimations(root, firstRects);
  if (!group.length) return;
  running = group;
  startWithPanel(group, motion);
}
