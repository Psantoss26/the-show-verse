"use client";

import { useLayoutEffect } from "react";

import {
  SHARED_GLASS_ATTR,
  SHARED_GLASS_BLUR,
  SHARED_GLASS_EMPTY_MASK,
  buildClipPath,
  isPaintTransition,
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
// Lo usan la columna de info de la ficha (arriba), el destacado del inicio y
// las barras de filtros fijas de las páginas de usuario
// (useStickyToolbarGlassBlur).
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

const SETTLED_EVENTS = ["animationend", "animationcancel", "transitionend", "transitioncancel"];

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
    for (const a of root.getAnimations({ subtree: true })) {
      // Al compartir, la pieza suelta su `backdrop-filter`; si lleva
      // `transition-all`, ese cambio es una transición. Contarla como
      // movimiento la sacaba de la capa, recuperaba su desenfoque (otra
      // transición)… en bucle. Tampoco lo son los cambios de color.
      if (isPaintTransition(a.transitionProperty)) continue;
      if (a.playState === "running" || a.pending) {
        const t = a.effect?.target;
        if (t) animatedTargets.add(t);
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
    // Las que salen de la capa se sueltan al final: quitar el atributo entre
    // lecturas obligaba a recalcular el estilo una vez por pieza.
    const released = [];
    for (const el of root.querySelectorAll(candidates)) {
      if (el === layer) continue;
      const pieceGroup = el.getAttribute(SHARED_GLASS_ATTR);
      // De otra capa enganchada a la misma raíz.
      if (pieceGroup !== null && pieceGroup !== group) continue;
      if (isInOtherScope(el)) continue;
      const shared = pieceGroup === group;
      // Pieza que deja de ser cristal por CSS (el panel del marcador móvil,
      // cuyo cristal lleva su placa: `.sv-stats-unfold` en globals.css). Ya
      // marcada, su filtro lo quita la regla de las compartidas y no se puede
      // leer: lo dice `--sv-glass-share: none`.
      if (getComputedStyle(el).getPropertyValue("--sv-glass-share").trim() === "none") {
        if (shared) released.push(el);
        continue;
      }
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
        if (shared) released.push(el);
        continue;
      }
      // El radio calculado no lleva el `zoom` de los antepasados (el bloque
      // del destacado del inicio va con zoom); el rectángulo, sí.
      const zoom = el.currentCSSZoom ?? 1;
      const radius = `${Number.parseFloat(getComputedStyle(el).borderTopLeftRadius) * zoom}px`;
      pieces.push({ el, shared, rect, radius });
    }

    // La caja de referencia también se lee antes de escribir nada.
    const parent = layer.offsetParent ?? root;
    const parentRect = parent.getBoundingClientRect();
    const parentLeft = parentRect.left + parent.clientLeft;
    const parentTop = parentRect.top + parent.clientTop;

    for (const el of released) el.removeAttribute(SHARED_GLASS_ATTR);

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
    const s = layer.style;
    s.left = `${bounds.left - parentLeft}px`;
    s.top = `${bounds.top - parentTop}px`;
    s.width = `${bounds.width}px`;
    s.height = `${bounds.height}px`;
    s.clipPath = buildClipPath(rects, bounds);
    s.maskImage = "none";
    s.webkitMaskImage = "none";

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
    if (isPaintTransition(event.propertyName)) return;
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

  // Lo que revela a la raíz ENTERA está por encima de ella (el bloque de
  // pestañas de la ficha móvil, raíz de su propia capa): medida oculta, sin
  // vigilar a los antepasados no se volvía a medir y cada tarjeta seguía con
  // su propio desenfoque durante todo el scroll.
  const onAncestorSettled = ({ target }) => {
    if (target instanceof Element && target !== root && target.contains(root)) schedule();
  };

  const resize = new ResizeObserver(schedule);
  resize.observe(root);
  const mutations = new MutationObserver(schedule);
  mutations.observe(root, { childList: true, subtree: true });
  const reveals = new MutationObserver(schedule);
  reveals.observe(root, { subtree: true, attributeFilter: REVEAL_ATTRIBUTES });
  for (let p = root.parentElement; p; p = p.parentElement) {
    reveals.observe(p, { attributeFilter: REVEAL_ATTRIBUTES });
  }
  root.addEventListener("animationstart", onMotionStart, true);
  root.addEventListener("transitionrun", onMotionStart, true);
  for (const type of SETTLED_EVENTS) {
    root.addEventListener(type, schedule, true);
    document.addEventListener(type, onAncestorSettled, true);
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
    window.clearTimeout(settle);
    resize.disconnect();
    mutations.disconnect();
    reveals.disconnect();
    root.removeEventListener("animationstart", onMotionStart, true);
    root.removeEventListener("transitionrun", onMotionStart, true);
    for (const type of SETTLED_EVENTS) {
      root.removeEventListener(type, schedule, true);
      document.removeEventListener(type, onAncestorSettled, true);
    }
    for (const el of root.querySelectorAll(sharedSelector)) {
      el.removeAttribute(SHARED_GLASS_ATTR);
    }
    hideLayer();
  };
}
