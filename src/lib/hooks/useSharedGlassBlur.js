"use client";

import { useLayoutEffect } from "react";

import {
  GLASS_GROW_ANIMATION_ID,
  SHARED_GLASS_ATTR,
  SHARED_GLASS_BLUR,
  SHARED_GLASS_EMPTY_MASK,
  buildClipPath,
  buildGrowClipPaths,
  insetBottomOf,
  piecesBounds,
} from "@/lib/ui/sharedGlassBlur";

// Las piezas de cristal salen de liquidGlass.js con `backdrop-blur-[7px]`; se
// preseleccionan por clase para no leer el estilo de cada nodo de la columna.
const CANDIDATES = `[class*="backdrop-blur-[7px]"]`;

// Un solo desenfoque para todas las piezas de cristal de `rootRef` (solo en la
// app de Android, `html[data-android-app]`): ver src/lib/ui/sharedGlassBlur.js.
//
// `layerRef` es una capa `.sv-shared-glass-layer` colocada ANTES de las piezas
// (se pinta debajo). Una pieza entra en la capa cuando:
//   - su `--tw-backdrop-blur` es `blur(7px)` (las de otro radio siguen solas);
//   - no está dentro de algo sticky/fixed (se movería respecto al recorte);
//   - ni ella ni sus antepasados se están animando (entradas, pulsación): la
//     el recorte se mide quieta y no se actualiza por fotograma;
//   - se ve: ni `visibility: hidden` ni opacidad 0 en ella o un antepasado.
//     Las piezas que el scroll revela (marcador, pestañas, píldoras de la
//     ficha móvil) esperan ocultas: contadas, la capa pintaba su hueco
//     desenfocado sin pieza encima (rectángulos fantasma bajo el navbar) y, al
//     revelarse, la entrada las sacaba de la capa y recuperaban su propio
//     desenfoque, cuyo primer fotograma la WebView pinta sin fondo: el
//     parpadeo del cristal al hacer scroll. Ocultas conservan el suyo y entran
//     en la capa cuando acaba la entrada.
// Al entrar, su hueco en la capa (un `clip-path`, que se aplica en el mismo
// fotograma) y la pérdida de su propio desenfoque van juntos: ni un fotograma
// con los dos (el filtro dos veces, más saturado) ni sin ninguno. Al salir
// (empieza a animarse, desaparece), recupera el suyo en el acto.
//
// Una pieza dentro de un `[data-sv-glass-scope]` de la raíz es de la capa de
// ese ámbito, no de esta: el panel de pestañas de la ficha lleva la suya,
// que se desliza con él al cambiar de pestaña, y sus tarjetas no tienen que
// salir de la capa (y volver) en cada cambio.
//
// Se engancha en un efecto de diseño: un panel recién montado mide en el
// mismo fotograma y sus piezas nunca se pintan con su propio desenfoque (el
// primer fotograma de un backdrop-filter nuevo la WebView lo pinta sin
// fondo).
//
// La capa NUNCA se oculta con `display: none`: sin piezas se queda montada con
// una máscara transparente (SHARED_GLASS_EMPTY_MASK). Crear su backdrop-filter
// a mitad de la apertura hacía que la WebView volviera a rasterizar la portada.
export function useSharedGlassBlur(rootRef, layerRef, deps = [], options) {
  useLayoutEffect(() => {
    const root = rootRef.current;
    const layer = layerRef.current;
    if (!root || !layer) return undefined;
    if (!document.documentElement.hasAttribute("data-android-app")) return undefined;
    return attachSharedGlassBlur(root, layer, options);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

// Lo mismo sin React: engancha la capa `layer` a las piezas de `root` y
// devuelve la función que lo deshace. Opciones:
//   - `selector`: piezas candidatas (por defecto, las de `backdrop-blur-[7px]`).
//   - `blur`: desenfoque que comparten (por defecto SHARED_GLASS_BLUR). Una
//     pieza que aún no comparte entra solo si su `backdrop-filter` EMPIEZA por
//     él (las de otro radio siguen solas).
//   - `filter`: `backdrop-filter` de la capa (por defecto, `blur`). Si las
//     piezas llevan más que el desenfoque (saturación, brillo), va aquí y el
//     CSS de las piezas compartidas les quita el suyo entero: cada pieza con
//     CUALQUIER backdrop-filter es otra pasada que lee el fondo, y en la
//     WebView pesa el número de pasadas (medido en la barra del Historial).
//   - `exact`: una pieza entra solo si su `backdrop-filter` es EXACTAMENTE
//     `filter` (la capa le pone su brillo y su saturación: una pieza con otros
//     se vería distinta, así que sigue sola).
//   - `group`: valor del atributo de las piezas compartidas, para enganchar
//     varias capas a la misma raíz (la ficha: cristal de 7 px y etiquetas de
//     6 px) sin que una se lleve las piezas de la otra.
// Lo usan la columna de info de la ficha (arriba) y las barras de filtros
// fijas de las páginas de usuario (useStickyToolbarGlassBlur).
// Al compartir, la pieza suelta su `backdrop-filter`; si lleva
// `transition-all` (los controles de las barras de filtros), ese cambio es una
// transición. No es movimiento: contarla como tal la sacaba de la capa, al
// salir recuperaba su desenfoque (otra transición)… y así en bucle.
function isOwnBlurTransition(property) {
  return property === "backdrop-filter" || property === "-webkit-backdrop-filter";
}

// Atributos con los que la ficha móvil revela bloques al hacer scroll
// (details/MobileDetailsHero, DetailsClient). Cambian la visibilidad de piezas
// sin tocar el DOM ni el tamaño: sin vigilarlos, con movimiento reducido (sin
// animaciones que avisen) una pieza revelada no entraba nunca en la capa.
const SCOPE_SELECTOR = "[data-sv-glass-scope]";

const REVEAL_ATTRIBUTES = [
  "data-mobile-reveal",
  "data-mobile-reveal-stats",
  "data-mobile-actions-reveal",
];

function isShown(el) {
  if (typeof el.checkVisibility === "function") {
    return el.checkVisibility({ visibilityProperty: true, opacityProperty: true });
  }
  return getComputedStyle(el).visibility !== "hidden";
}

export function attachSharedGlassBlur(
  root,
  layer,
  { selector = CANDIDATES, blur = SHARED_GLASS_BLUR, filter = blur, exact = false, group = "" } = {},
) {
  const sharedSelector = `[${SHARED_GLASS_ATTR}="${group}"]`;
  const candidates = `${selector}, ${sharedSelector}`;
  const usesTailwindBlur = blur === SHARED_GLASS_BLUR && selector === CANDIDATES && !exact;
  layer.style.backdropFilter = usesTailwindBlur && filter === blur ? "" : filter;

  let frame = 0;
  let disposed = false;
  const watched = new WeakSet();
  // Hueco animado de una pieza que crece (GLASS_GROW_ANIMATION_ID).
  let growAnimation = null;
  // Animación de la pieza que sigue y trazados con los que se creó: si una
  // medida nueva da lo mismo, el hueco sigue con la animación que ya corre.
  let growSource = null;
  let growPaths = "";
  const stopGrow = () => {
    growAnimation?.cancel();
    growAnimation = null;
    growSource = null;
    growPaths = "";
  };

  // Misma `startTime` que la animación de la pieza. Si la de la pieza aún
  // está pendiente (sin `startTime`), en cuanto arranque.
  const syncGrowStart = (grow, source) => {
    if (source.startTime != null) {
      grow.startTime = source.startTime;
      return;
    }
    grow.currentTime = source.currentTime ?? 0;
    source.ready.then(() => {
      if (growAnimation === grow && source.startTime != null) grow.startTime = source.startTime;
    }, () => {});
  };

  const isPinned = (el) => {
    for (let p = el; p && p !== root; p = p.parentElement) {
      const pos = getComputedStyle(p).position;
      if (pos === "sticky" || pos === "fixed") return true;
    }
    return false;
  };

  const isMoving = (el, animatedTargets) => {
    for (let p = el; p && p !== root; p = p.parentElement) {
      if (animatedTargets.has(p)) return true;
    }
    return false;
  };

  // Sin piezas: la capa no deja ver nada pero conserva su caja y su capa.
  const hideLayer = () => {
    stopGrow();
    layer.style.maskImage = SHARED_GLASS_EMPTY_MASK;
    layer.style.webkitMaskImage = SHARED_GLASS_EMPTY_MASK;
    layer.style.clipPath = "";
  };

  // De la capa de un ámbito interior (ver arriba).
  const isInOtherScope = (el) => {
    const scope = el.closest(SCOPE_SELECTOR);
    return Boolean(scope && scope !== root && root.contains(scope));
  };

  const measure = () => {
    frame = 0;
    if (disposed) return;

    const animatedTargets = new Set();
    // Piezas que crecen o encogen por abajo (ver GLASS_GROW_ANIMATION_ID):
    // siguen en la capa y la capa anima su hueco con ellas.
    const growing = new Map();
    for (const a of root.getAnimations({ subtree: true })) {
      if (isOwnBlurTransition(a.transitionProperty)) continue;
      // El hueco animado de la propia capa (abajo): ni movimiento ni algo que
      // vigilar, o cada medida lo recrearía.
      if (a === growAnimation) continue;
      if (a.playState === "running" || a.pending) {
        const t = a.effect?.target;
        if (t && a.id === GLASS_GROW_ANIMATION_ID && !growing.has(t)) growing.set(t, a);
        else if (t) animatedTargets.add(t);
        // Las animaciones WAAPI (el FLIP del panel acoplado, entradas de
        // framer) no emiten eventos al acabar: sin esto, las piezas que
        // soltó se quedaban con su desenfoque hasta el siguiente cambio de
        // tamaño. Con el panel lateral de Favoritos, 6 de 8 controles de la
        // barra, y abrirlo seguía con un 30 % de fotogramas tarde.
        if (!watched.has(a)) {
          watched.add(a);
          a.finished.then(schedule, schedule);
        }
      }
    }

    const pieces = [];
    for (const el of root.querySelectorAll(candidates)) {
      if (el === layer) continue;
      const pieceGroup = el.getAttribute(SHARED_GLASS_ATTR);
      // De otra capa enganchada a la misma raíz.
      if (pieceGroup !== null && pieceGroup !== group) continue;
      if (isInOtherScope(el)) continue;
      const shared = pieceGroup === group;
      if (!shared) {
        const own = usesTailwindBlur
          ? getComputedStyle(el).getPropertyValue("--tw-backdrop-blur").trim()
          : getComputedStyle(el).backdropFilter;
        if (exact ? own !== filter : usesTailwindBlur ? own !== blur : !own.startsWith(blur)) {
          continue;
        }
      }
      const rect = el.getBoundingClientRect();
      const ok =
        rect.width > 0 &&
        rect.height > 0 &&
        isShown(el) &&
        !isPinned(el) &&
        !isMoving(el, animatedTargets);
      if (!ok) {
        if (shared) el.removeAttribute(SHARED_GLASS_ATTR);
        continue;
      }
      pieces.push({ el, shared, rect, radius: getComputedStyle(el).borderTopLeftRadius });
    }

    if (!pieces.length) {
      hideLayer();
      return;
    }

    const rects = pieces.map(({ rect, radius }) => ({
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
      radius,
    }));
    const bounds = piecesBounds(rects);
    const parent = layer.offsetParent ?? root;
    const parentRect = parent.getBoundingClientRect();
    const s = layer.style;
    s.left = `${bounds.left - parentRect.left - parent.clientLeft}px`;
    s.top = `${bounds.top - parentRect.top - parent.clientTop}px`;
    s.width = `${bounds.width}px`;
    s.height = `${bounds.height}px`;
    s.clipPath = buildClipPath(rects, bounds);
    s.maskImage = "none";
    s.webkitMaskImage = "none";

    // Una sola pieza creciendo a la vez (la barra de stats): su hueco sigue a
    // su `clip-path` con la misma duración, curva y `startTime`. Con
    // `fill: forwards`: al encoger, la fila se pliega al acabar y el hueco no
    // debe volver a su alto entero hasta la siguiente medida.
    //
    // Durante el despliegue la capa se mide una docena de veces (revelados,
    // transiciones de las insignias): recrear el hueco en cada una y ponerle
    // `currentTime` lo dejaba pendiente y un fotograma por detrás del panel,
    // y en el borde que crece se veía una franja sin desenfoque (medido en la
    // app, 2026-12-05). Si la pieza y los trazados no cambian, se conserva; si
    // no, la nueva comparte el `startTime` de la del panel: misma línea de
    // tiempo, mismo fotograma.
    const growIndex = pieces.findIndex(({ el }) => growing.has(el));
    const animation = growIndex >= 0 ? growing.get(pieces[growIndex].el) : null;
    const frames = animation ? animation.effect.getKeyframes() : [];
    const paths =
      frames.length >= 2 && typeof layer.animate === "function"
        ? buildGrowClipPaths(rects, bounds, growIndex, frames.map((f) => insetBottomOf(f.clipPath)))
        : null;
    if (!paths) {
      stopGrow();
    } else if (animation !== growSource || paths.join("|") !== growPaths) {
      stopGrow();
      const { duration, easing, delay } = animation.effect.getTiming();
      growAnimation = layer.animate({ clipPath: paths }, { duration, easing, delay, fill: "forwards" });
      growSource = animation;
      growPaths = paths.join("|");
      syncGrowStart(growAnimation, animation);
    }

    for (const { el, shared } of pieces) {
      if (!shared) el.setAttribute(SHARED_GLASS_ATTR, group);
    }
  };

  const schedule = () => {
    if (!frame && !disposed) frame = requestAnimationFrame(measure);
  };

  // Una pieza que empieza a moverse recupera su desenfoque YA, sin esperar
  // al siguiente fotograma: si no, durante uno se vería fuera de su hueco.
  const onMotionStart = (event) => {
    if (isOwnBlurTransition(event.propertyName)) return;
    const target = event.target;
    // La raíz que se mueve entera (el panel de pestañas al entrar) lleva la
    // capa consigo: sus piezas no se salen de su hueco.
    if (target === root) return;
    if (target instanceof Element) {
      // Solo las piezas de ESTA capa: las de un ámbito interior son de la suya.
      if (target.matches(sharedSelector)) target.removeAttribute(SHARED_GLASS_ATTR);
      for (const el of target.querySelectorAll(sharedSelector)) {
        el.removeAttribute(SHARED_GLASS_ATTR);
      }
    }
    schedule();
  };

  const resize = new ResizeObserver(schedule);
  resize.observe(root);
  const mutations = new MutationObserver(schedule);
  mutations.observe(root, { childList: true, subtree: true });
  const reveals = new MutationObserver(schedule);
  reveals.observe(root, { subtree: true, attributeFilter: REVEAL_ATTRIBUTES });
  root.addEventListener("animationstart", onMotionStart, true);
  root.addEventListener("transitionrun", onMotionStart, true);
  for (const type of ["animationend", "animationcancel", "transitionend", "transitioncancel"]) {
    root.addEventListener(type, schedule, true);
  }
  // Las entradas hechas con WAAPI no emiten eventos: un repaso al final.
  const settle = window.setTimeout(schedule, 1500);
  // Primera medida ya, no en el siguiente fotograma: enganchada desde un
  // efecto de diseño, las piezas de un panel recién montado se pintan desde
  // el primer fotograma dentro de la capa.
  measure();

  return () => {
    disposed = true;
    cancelAnimationFrame(frame);
    stopGrow();
    window.clearTimeout(settle);
    resize.disconnect();
    mutations.disconnect();
    reveals.disconnect();
    root.removeEventListener("animationstart", onMotionStart, true);
    root.removeEventListener("transitionrun", onMotionStart, true);
    for (const type of ["animationend", "animationcancel", "transitionend", "transitioncancel"]) {
      root.removeEventListener(type, schedule, true);
    }
    for (const el of root.querySelectorAll(sharedSelector)) {
      el.removeAttribute(SHARED_GLASS_ATTR);
    }
    hideLayer();
  };
}
