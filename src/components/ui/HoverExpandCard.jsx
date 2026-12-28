"use client";

import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import styles from "./HoverExpandCard.module.css";
import { applyTmdbResponsiveImage } from "@/lib/ui/tmdbResponsiveImage";
import {
  isDrawerResizeActive,
  onDrawerResize,
} from "@/lib/ui/drawerResizeEvents";
import { observeNearViewport } from "@/lib/ui/nearViewport";
import { skipTransitionOnce } from "@/lib/ui/skipTransitionOnce";

// Tarjeta de póster que se AMPLÍA al pasar el ratón: nítida y sin vibrar.
//
// Dos problemas que resolver a la vez:
//
// 1. NITIDEZ. Ampliar con `transform: scale(1.15)` dejaba en manos del
//    navegador volver a pintar la tarjeta a su nuevo tamaño, y Chrome no
//    siempre lo hacía (p. ej. con el indicador de cristal, que lleva
//    `backdrop-filter` y `will-change`): el póster quedaba pintado pequeño y
//    ESTIRADO, borroso.
// 2. FLUIDEZ. Animar el tamaño real (`inset`) lo arreglaba, pero en cada
//    fotograma la tarjeta se volvía a maquetar con tamaños de subpíxel que se
//    redondean distinto en cada paso: la imagen vibraba y se deformaba un poco
//    hasta quedarse quieta.
//
// Solución (FLIP): al entrar, la tarjeta toma DE GOLPE su tamaño ampliado real
// (un 15% más grande), así que el póster se pinta ya a ese
// tamaño. En el mismo instante se reduce con la escala inversa para que no se
// note el salto, y solo se anima esa transformación hasta 1. Transformar no
// vuelve a maquetar (no vibra) y se REDUCE una imagen pintada en grande (no se
// ve borrosa). Al salir se hace lo inverso: se anima la transformación de
// vuelta al tamaño original y, al terminar, la tarjeta recupera su tamaño.
//
// SIN SALTO AL TERMINAR. Dos detalles hacían que la imagen "cambiara" un poco
// en el último fotograma:
//   - `inset: -7.5%` daba posiciones con decimales (13,725px en una tarjeta de
//     183px). Durante la animación la tarjeta se pinta en una capa aparte con
//     precisión de subpíxel; al terminar se ajustaba a la rejilla de píxeles y
//     se desplazaba o afinaba un poco. Ahora el crecimiento se calcula en
//     PÍXELES ENTEROS por lado, y la escala inicial se ajusta a ellos en cada
//     eje, así que el arranque sigue siendo exacto.
//   - Al acabar la transición la tarjeta dejaba su capa y volvía a pintarse
//     con el resto de la página, de otra forma (y en reposo se veía algo más
//     blanda que ampliada). Ahora está SIEMPRE en su propia capa donde hay
//     hover (`will-change: transform`, ver el CSS module): reposo, animación y
//     ampliada se pintan igual.
//
// MISMA NITIDEZ EN REPOSO Y AMPLIADA. Los pósteres de TMDb de la tarjeta se
// piden con `srcset` + `sizes` al ancho de la tarjeta AMPLIADA: el navegador
// descarga el tamaño de TMDb justo por encima (p. ej. `w342` en pantallas 1x),
// en vez de uno enorme que tenía que reducir más de 4 veces y dejaba el texto
// del póster blando. Ver `tmdbResponsiveImage.js`.
//
// Solo con ratón: en táctil no hay hover. Con «reducir movimiento», sin
// animación.
//
// Props:
//   cellClassName: clases de la CELDA (su proporción, p. ej. `aspect-[2/3]`).
//   className:     clases de la TARJETA visible (fondo, bordes, `group`…).
//   enabled:       sin ampliación cuando es `false`.
//   zIndex:        capa de la tarjeta ampliada (por defecto 100).
//   as:            etiqueta de la tarjeta (`div` por defecto).
//   fixedOverlay:  contenido anclado a la ESQUINA SUPERIOR IZQUIERDA de la
//                  tarjeta que NO cambia de tamaño al ampliarse (p. ej. el
//                  contador de episodios agrupados del Historial).
//   overlayAnchor: "top-left" (por defecto) o "bottom": el overlay sigue al
//                  centro del borde inferior (indicadores de hover de las
//                  páginas de usuario y del dashboard). Mientras la tarjeta
//                  está señalada lleva `data-sv-hover` y la clase
//                  `group/hover-overlay`: su contenido se muestra con
//                  `group-data-[sv-hover]/hover-overlay:`, que se apaga al
//                  EMPEZAR el cierre (no con el `:hover` de la tarjeta, que ya
//                  no lo envuelve).
//   bottomOverlay: segundo overlay, siempre anclado abajo, para las tarjetas
//                  que ya ocupan `fixedOverlay` con algo en la esquina.
//
// CONTENIDO DE TAMAÑO FIJO. Dentro de la tarjeta, todo se escala con ella
// durante el FLIP: un indicador se encogía al arrancar y crecía hasta su
// tamaño. Compensar la escala en cada fotograma (rAF + getComputedStyle) iba
// un fotograma tarde y escalaba desde su centro, así que temblaba y se salía
// de la esquina. `fixedOverlay` se pinta FUERA de la tarjeta, hermano en la
// misma celda (la escala no le llega), y se desplaza con `translate` a la
// esquina de la tarjeta ampliada con la MISMA duración y curva: la esquina de
// una caja escalada desde su centro avanza en línea recta con la escala, así
// que las dos transiciones coinciden en cada fotograma.

// Clases que muestran un indicador dentro de `fixedOverlay` mientras la
// tarjeta está señalada (el equivalente de `lg:group-hover:` de la tarjeta).
export const HOVER_OVERLAY_SHOW =
  "lg:group-data-[sv-hover]/hover-overlay:duration-[360ms] lg:group-data-[sv-hover]/hover-overlay:ease-[cubic-bezier(0.22,1,0.36,1)] lg:group-data-[sv-hover]/hover-overlay:translate-y-0 lg:group-data-[sv-hover]/hover-overlay:scale-100 lg:group-data-[sv-hover]/hover-overlay:opacity-100";

const EXPAND = 1.15;
// Acercamiento de la imagen dentro de la tarjeta (`HoverExpandZoom`), el mismo
// que `--sv-zoom` en `.zoom` del CSS module.
const ZOOM = 1.05;
const DURATION_MS = 360;
// SIN REBOTE. Con un muelle que pasaba de 1 la tarjeta se ampliaba MÁS que su
// tamaño pintado: la capa se estiraba (borrosa) y volvía a 1 (nítida) dos veces
// en el último tramo, y el texto de los pósteres parecía vibrar. Medido
// fotograma a fotograma: con esta curva la nitidez solo sube.
const EASING = "cubic-bezier(0.22, 1, 0.36, 1)";
// Vuelta al quitar el cursor. La imagen (`.zoom`) vuelve con esta MISMA
// duración y curva (variables `--sv-collapse-*` que lee el CSS module): antes
// volvía en 700 ms con otra curva, la tarjeta recuperaba su tamaño a mitad
// (repintado en pleno movimiento) y la imagen seguía 400 ms arrastrándose
// borrosa hasta enfocarse de golpe. Ahora todo acaba a la vez.
// Curva suave al principio y al final, sin concentrar el movimiento en los
// primeros fotogramas como `EASING` (al encoger, ese arranque brusco se veía
// como un tirón).
const COLLAPSE_MS = DURATION_MS;
const COLLAPSE_EASING = "cubic-bezier(0.4, 0, 0.2, 1)";
const COLLAPSE_VARS = {
  "--sv-collapse-ms": `${COLLAPSE_MS}ms`,
  "--sv-collapse-ease": COLLAPSE_EASING,
};

// Crecimiento por lado en píxeles ENTEROS, cerca de `fraction` del ancho, con
// el MISMO factor en los dos ejes. Redondear cada eje por su lado (13 px a los
// lados y 19 px arriba y abajo en 166,75 × 250,13) daba otra proporción: el
// póster se recortaba distinto y la escala horizontal no era la vertical, así
// que la tarjeta no crecía ni encogía igual en todas direcciones. Se busca un
// crecimiento horizontal entero con el que el vertical también lo sea (en 2:3
// cualquier par: 12 → 18); si no lo hay (16:9), el vertical lleva decimales.
function uniformGrowth(width, ratio, fraction) {
  const target = (width * fraction) / 2;
  const whole = [0, -1, 1, -2, 2]
    .map((offset) => Math.round(target) + offset)
    .filter((value) => value > 0)
    .sort((a, b) => Math.abs(a - target) - Math.abs(b - target))
    .find((value) => Math.abs(value * ratio - Math.round(value * ratio)) < 0.01);
  const dx = whole || Math.max(1, Math.round(target));
  return { dx, dy: whole ? Math.round(dx * ratio) : dx * ratio };
}

// Envoltorio del zoom de la imagen (`.zoom`) para una tarjeta de `width`:
// margen en píxeles enteros y la escala que lo devuelve al tamaño de la
// tarjeta. Con el 2,5% del CSS (−4,625 px en reposo, −5,325 px ampliada) cada
// tamaño se ajustaba a la rejilla de píxeles de otra forma y, al cambiar de
// tamaño la tarjeta al empezar a cerrarse, la imagen se iba 0,6 px a la
// izquierda durante toda la vuelta. Con márgenes enteros iguales a los dos
// lados queda centrada en los dos tamaños.
function zoomBox(width, ratio) {
  const { dx, dy } = uniformGrowth(width, ratio, ZOOM - 1);
  return { inset: `${-dy}px ${-dx}px`, scale: width / (width + 2 * dx) };
}

// Tamaño ampliado, escalas entre los dos tamaños y esquina de la tarjeta
// ampliada. Con decimales (`getBoundingClientRect`): `offsetWidth` redondea
// (167 en vez de 166,75) y la escala inversa no cuadraba con la celda.
//
// Si la celda viaja escalada (la página se recoloca con FLIP mientras el panel
// lateral acoplado entra o sale, ver drawerContentFlip.js), su rectángulo es el
// tamaño VISIBLE, no el maquetado, y la ampliación salía calculada para otra
// celda: la tarjeta saltaba al empezar. Entonces vale el de layout, redondeado.
function measureExpansion(el) {
  const cell = el.parentElement || el;
  const box = cell.getBoundingClientRect();
  const scaled =
    Math.abs(box.width - cell.offsetWidth) > 1 || Math.abs(box.height - cell.offsetHeight) > 1;
  const width = (!scaled && box.width) || cell.offsetWidth || el.offsetWidth;
  const height = (!scaled && box.height) || cell.offsetHeight || el.offsetHeight;
  const ratio = height / width;
  const { dx, dy } = uniformGrowth(width, ratio, EXPAND - 1);
  const scale = (width + 2 * dx) / width;
  return {
    inset: `${-dy}px ${-dx}px`,
    scale,
    // Esquina superior izquierda de la tarjeta ampliada respecto a la celda.
    corner: `${-dx}px ${-dy}px`,
    // Centro del borde inferior (`overlayAnchor="bottom"`).
    bottom: `0px ${dy}px`,
    zoomRest: zoomBox(width, ratio),
    zoomGrown: zoomBox(width + 2 * dx, ratio),
  };
}

// El envoltorio del zoom sigue al tamaño MAQUETADO de la tarjeta (variables
// que lee `.zoom`); sin medida, el porcentaje del CSS.
function setZoomBox(el, zoom, restScale) {
  if (!zoom) {
    el.style.removeProperty("--sv-zoom-inset");
    el.style.removeProperty("--sv-zoom-rest-scale");
    return;
  }
  el.style.setProperty("--sv-zoom-inset", zoom.inset);
  if (restScale) el.style.setProperty("--sv-zoom-rest-scale", String(restScale));
}

// Escala visible AHORA (a mitad de una transición, el valor en curso).
function currentScale(el) {
  const transform = window.getComputedStyle(el).transform;
  if (!transform || transform === "none") return 1;
  return new DOMMatrixReadOnly(transform).a;
}

const HOVER_QUERY = "(hover: hover) and (pointer: fine)";

function canHover() {
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.(HOVER_QUERY).matches
  );
}

function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  );
}

// `fixedOverlay` sigue a la esquina de la tarjeta (ver la nota de arriba).
function moveOverlay(overlay, translate, transition = "none") {
  if (!overlay) return;
  overlay.style.transition = transition;
  overlay.style.translate = translate;
}

// SOMBRA DE LA TARJETA AMPLIADA. Era un `box-shadow` de `.expanded`: aparecía
// entera al empezar a crecer y se quitaba de golpe al acabar el cierre, con la
// tarjeta ya en reposo. Transicionar el `box-shadow` de la tarjeta repintaría
// el póster en cada fotograma, así que va en una capa hermana, debajo, que
// copia el tamaño y la escala de la tarjeta y se funde con `opacity` (solo
// composición) con la misma duración y curva que su `transform`.
function syncShadow(el, shadow, opacity) {
  if (!el || !shadow) return;
  const transition = el.style.transition;
  shadow.style.transition =
    transition && transition !== "none"
      ? `${transition}, ${transition.replace(/^transform/, "opacity")}`
      : transition;
  shadow.style.inset = el.style.inset;
  shadow.style.transform = el.style.transform;
  if (opacity !== undefined) shadow.style.opacity = opacity;
  if (el.classList.contains(styles.expanded)) shadow.dataset.expanded = "";
  else delete shadow.dataset.expanded;
}

// EN MOVIMIENTO AUNQUE LA PÁGINA SE REORGANICE. Mientras el panel lateral
// acoplado cambia de vista o de ancho, globals.css apaga TODAS las transiciones
// de la página (`[data-sv-drawer-reflow]`, `!important`, que gana a las que el componente
// escribe en línea): la tarjeta que se ampliaba o cerraba en ese tramo
// (~540 ms) saltaba a su tamaño final en un fotograma. Sus piezas llevan esta
// marca desde que se amplía hasta que acaba de cerrarse, y la regla las salta.
// El zoom de la imagen la lleva SIEMPRE (`data-sv-hover-zoom` en
// `HoverExpandZoom`): su transición la arranca el `:hover` del CSS, que Chrome
// aplica antes de que llegue `pointerenter` a ponerle esta marca.
const LIVE_ATTR = "data-sv-hover-live";

function setHoverLive(el, shadow, overlayList, live) {
  if (!el) return;
  const pieces = [el, shadow];
  for (const [overlay] of overlayList) pieces.push(overlay);
  for (const piece of pieces) {
    if (!piece) continue;
    if (live) piece.setAttribute(LIVE_ATTR, "");
    else piece.removeAttribute(LIVE_ATTR);
  }
}

function restOverlay(overlay) {
  if (!overlay) return;
  moveOverlay(overlay, "");
  delete overlay.dataset.expanded;
  delete overlay.dataset.svHover;
}

function overlayTarget(geometry, anchor) {
  return anchor === "bottom" ? geometry.bottom : geometry.corner;
}

// Lleva cada overlay (`[elemento, anclaje]`) a su sitio en la tarjeta ampliada.
function expandOverlays(overlays, geometry, transition) {
  for (const [overlay, anchor] of overlays) {
    moveOverlay(overlay, overlayTarget(geometry, anchor), transition);
  }
}

// DELANTE HASTA ACABAR DE CERRARSE. Las páginas elevan la celda de la
// tarjeta con su propio `:hover` (p. ej. `relative z-0 hover:z-[50]` en
// Favoritos): ese contexto de apilamiento encierra el z-index de la tarjeta.
// Al quitar el cursor la celda bajaba a 0 en el acto y las vecinas, después
// en el DOM, tapaban la tarjeta durante todo el cierre. Al ampliarse se
// anotan los ancestros cercanos con z-index y su valor con el cursor encima;
// al cerrarse, los que han bajado se fijan en línea un punto por debajo de
// ese valor (otra tarjeta que se abra a la vez queda delante) hasta acabar.
//
// VARIAS CERRÁNDOSE A LA VEZ. Al barrer con el ratón hacia la izquierda (o
// hacia arriba) la tarjeta recién dejada y la anterior se cerraban a la vez
// con la MISMA capa fijada (49 y 49, medido fotograma a fotograma): empatadas,
// ganaba la que va después en el DOM, la anterior, y sus bordes tapaban los de
// la tarjeta principal durante casi todo el cierre. Los cierres en curso se
// apuntan en orden (`closingStacks`): el más reciente lleva el valor de antes
// y cada uno anterior un punto menos, nunca por debajo de reposo + 1.
const STACK_DEPTH = 5;

// Cierres en curso, del más antiguo al más reciente: cada uno, la lista de
// ancestros fijados con su z-index en reposo (`rest`) y con el cursor (`z`).
const closingStacks = [];

function pinnedItem(node) {
  for (let i = closingStacks.length - 1; i >= 0; i -= 1) {
    const item = closingStacks[i].find((entry) => entry.node === node);
    if (item) return item;
  }
  return null;
}

// Capa de cada ancestro fijado según la antigüedad del cierre más reciente que
// lo usa (0 = el último en empezar a cerrarse).
function relayerClosing() {
  const ages = new Map();
  closingStacks.forEach((stack, index) => {
    const age = closingStacks.length - 1 - index;
    for (const item of stack) ages.set(item.node, { item, age });
  });
  for (const [node, { item, age }] of ages) {
    node.style.zIndex = String(Math.max(item.rest + 1, item.z - 1 - age));
  }
}

function stackAncestors(el) {
  const found = [];
  let node = el.parentElement;
  for (let i = 0; node && node !== document.body && i < STACK_DEPTH; i += 1) {
    const z = Number.parseInt(window.getComputedStyle(node).zIndex, 10);
    if (Number.isFinite(z)) found.push({ node, z });
    node = node.parentElement;
  }
  return found;
}

function pinStack(hovered) {
  const pinned = [];
  for (const { node, z } of hovered || []) {
    if (!node.isConnected) continue;
    // Un z-index en línea que no es de otro cierre es de la página: se respeta.
    const known = pinnedItem(node);
    if (!known && node.style.zIndex) continue;
    const rest = known
      ? known.rest
      : Number.parseInt(window.getComputedStyle(node).zIndex, 10);
    if (!Number.isFinite(rest) || rest >= z) continue;
    pinned.push({ node, rest, z });
  }
  if (pinned.length) {
    closingStacks.push(pinned);
    relayerClosing();
  }
  return pinned;
}

function unpinStack(pinned) {
  if (!pinned.length) return;
  const index = closingStacks.indexOf(pinned);
  if (index !== -1) closingStacks.splice(index, 1);
  for (const { node } of pinned) {
    if (!pinnedItem(node)) node.style.zIndex = "";
  }
  pinned.length = 0;
  relayerClosing();
}

export default function HoverExpandCard({
  as: Tag = "div",
  cellClassName = "",
  className = "",
  enabled = true,
  zIndex,
  style,
  onPointerEnter,
  onPointerLeave,
  fixedOverlay = null,
  overlayAnchor = "top-left",
  bottomOverlay = null,
  children,
  ...props
}) {
  const cellRef = useRef(null);
  const cardRef = useRef(null);
  const overlayRef = useRef(null);
  const bottomOverlayRef = useRef(null);
  const shadowRef = useRef(null);
  const anchorRef = useRef(overlayAnchor);
  useEffect(() => {
    anchorRef.current = overlayAnchor;
  }, [overlayAnchor]);
  // Cada gesto invalida el cierre pendiente del anterior (entrar de nuevo a
  // mitad de la salida no debe acabar encogiendo la tarjeta).
  const gestureRef = useRef(0);
  const leaveTimerRef = useRef(null);
  // Medidas del gesto en curso (`measureExpansion`).
  const geometryRef = useRef(null);
  // `true` mientras la tarjeta tiene maquetado su tamaño AMPLIADO (al entrar y
  // ampliada); al empezar a cerrarse recupera ya el de reposo.
  const grownRef = useRef(false);
  // Ancestros con z-index medidos con el cursor encima, y los fijados en
  // línea durante el cierre (ver `pinStack`).
  const hoverStackRef = useRef(null);
  const pinnedStackRef = useRef([]);
  const stackFrameRef = useRef(0);

  // Los overlays montados, con el anclaje de cada uno (solo refs: vale dentro
  // de los `useCallback` sin dependencias).
  const overlays = () =>
    [
      [overlayRef.current, anchorRef.current],
      [bottomOverlayRef.current, "bottom"],
    ].filter(([overlay]) => overlay);

  const clearLeaveTimer = () => {
    if (leaveTimerRef.current) {
      window.clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
  };

  const releaseStack = () => {
    if (stackFrameRef.current) {
      window.cancelAnimationFrame(stackFrameRef.current);
      stackFrameRef.current = 0;
    }
    unpinStack(pinnedStackRef.current);
  };

  useEffect(() => () => {
    clearLeaveTimer();
    releaseStack();
  }, []);

  // AL OCULTARSE LA PÁGINA, A REPOSO. Pulsar la tarjeta abre la ficha y la
  // página queda oculta debajo (<Activity>, ver OverlayRouteHost): el puntero
  // ya no puede salir de la tarjeta, así que nunca llegaba `pointerleave` y al
  // volver seguía ampliada hasta mover el ratón. La limpieza de un efecto de
  // layout corre justo al ocultarse (y al desmontar), antes de pintar.
  useLayoutEffect(() => () => {
    const el = cardRef.current;
    if (!el) return;
    gestureRef.current += 1;
    clearLeaveTimer();
    releaseStack();
    el.style.transition = "none";
    el.style.transform = "";
    el.style.inset = "";
    if (geometryRef.current) setZoomBox(el, geometryRef.current.zoomRest);
    grownRef.current = false;
    el.classList.remove(styles.expanded);
    setHoverLive(el, shadowRef.current, overlays(), false);
    overlays().forEach(([overlay]) => restOverlay(overlay));
    syncShadow(el, shadowRef.current, "");
  }, []);

  const expand = useCallback(() => {
    const el = cardRef.current;
    if (!el) return;
    gestureRef.current += 1;
    clearLeaveTimer();
    releaseStack();
    // Con ratón, Chrome ya aplica el `:hover` de las celdas al entrar: se mide
    // ahora. Antes se medía al fotograma siguiente y, en un paso rápido, el
    // cursor salía antes; ese cierre no se fijaba delante (o usaba la medida
    // de otro gesto). Si aún no está aplicado, al fotograma siguiente.
    const cell = el.parentElement || el;
    if (cell.matches(":hover")) {
      hoverStackRef.current = stackAncestors(cell);
    } else {
      stackFrameRef.current = window.requestAnimationFrame(() => {
        stackFrameRef.current = 0;
        if (el.classList.contains(styles.expanded)) {
          hoverStackRef.current = stackAncestors(cell);
        }
      });
    }

    const reduced = prefersReducedMotion();
    if (!el.classList.contains(styles.expanded)) {
      geometryRef.current = measureExpansion(el);
      el.classList.add(styles.expanded);
      setHoverLive(el, shadowRef.current, overlays(), true);
      overlays().forEach(([overlay]) => { overlay.dataset.expanded = ""; });
    }
    // Estado «señalada» del overlay (`group-data-[sv-hover]/hover-overlay:`):
    // entra con la ampliación y se va al EMPEZAR el cierre.
    overlays().forEach(([overlay]) => { overlay.dataset.svHover = ""; });
    const geometry = geometryRef.current;
    if (!grownRef.current) {
      // Escala visible ahora sobre el tamaño de reposo: 1 desde reposo, o la
      // del cierre en curso si se vuelve a entrar a mitad.
      const current = reduced ? 1 : currentScale(el);
      el.style.transition = "none";
      el.style.inset = geometry.inset;
      setZoomBox(el, geometry.zoomGrown, geometry.zoomRest.scale);
      grownRef.current = true;
      if (reduced) {
        el.style.transform = "";
        expandOverlays(overlays(), geometry);
        syncShadow(el, shadowRef.current, "1");
        return;
      }
      // Tamaño final YA, compensado con la escala inversa: visualmente la
      // tarjeta sigue igual y el póster ya está pintado a tamaño ampliado.
      el.style.transform = `scale(${current / geometry.scale})`;
      if (shadowRef.current) {
        shadowRef.current.style.borderRadius = getComputedStyle(el).borderRadius;
      }
      syncShadow(el, shadowRef.current);
      // Fuerza a aplicar ese estado antes de arrancar la transición.
      void el.offsetWidth;
    } else if (reduced) {
      return;
    }
    el.style.transition = `transform ${DURATION_MS}ms ${EASING}`;
    el.style.transform = "";
    syncShadow(el, shadowRef.current, "1");
    expandOverlays(overlays(), geometry, `translate ${DURATION_MS}ms ${EASING}`);
  }, []);

  const collapse = useCallback(() => {
    const el = cardRef.current;
    if (!el || !el.classList.contains(styles.expanded)) return;
    const gesture = (gestureRef.current += 1);
    const geometry = geometryRef.current;
    overlays().forEach(([overlay]) => { delete overlay.dataset.svHover; });

    const finish = () => {
      if (gestureRef.current !== gesture) return;
      clearLeaveTimer();
      releaseStack();
      el.style.transition = "none";
      el.classList.remove(styles.expanded);
      setHoverLive(el, shadowRef.current, overlays(), false);
      el.style.inset = "";
      el.style.transform = "";
      setZoomBox(el, geometry.zoomRest);
      grownRef.current = false;
      overlays().forEach(([overlay]) => restOverlay(overlay));
      syncShadow(el, shadowRef.current, "");
    };

    if (prefersReducedMotion()) {
      finish();
      return;
    }
    if (stackFrameRef.current) {
      window.cancelAnimationFrame(stackFrameRef.current);
      stackFrameRef.current = 0;
    }
    pinnedStackRef.current = pinStack(hoverStackRef.current);

    // ACABAR EN EL TAMAÑO DE REPOSO, NO LLEGAR A ÉL. Antes la tarjeta
    // ampliada se reducía con la escala hasta igualar la celda y, al pararse,
    // recuperaba su tamaño. Chrome pinta esa capa reducida ajustada a otra
    // rejilla de píxeles: con composición por GPU los últimos fotogramas
    // salían hasta 1 px desplazados y, al relevarla la de reposo, la tarjeta
    // saltaba. Ahora es la inversa de la entrada: al empezar a cerrarse toma
    // YA su tamaño de reposo, ampliada con la escala inversa (desde la que
    // tenga, por si se cierra a medio abrir), y se anima hasta 1. El último
    // fotograma ES la tarjeta en reposo: nada que relevar.
    if (grownRef.current) {
      const current = currentScale(el);
      el.style.transition = "none";
      el.style.inset = "";
      setZoomBox(el, geometry.zoomRest);
      grownRef.current = false;
      el.style.transform = `scale(${current * geometry.scale})`;
      syncShadow(el, shadowRef.current);
      void el.offsetWidth;
    }
    const collapseTransition = `${COLLAPSE_MS}ms ${COLLAPSE_EASING}`;
    el.style.transition = `transform ${collapseTransition}`;
    el.style.transform = "";
    syncShadow(el, shadowRef.current, "0");
    overlays().forEach(([overlay]) =>
      moveOverlay(overlay, "0px 0px", `translate ${collapseTransition}`),
    );
    // Al pararse deja la capa superior (`expanded`). `transitionend` no llega
    // si la transición se interrumpe o no arranca: el temporizador lo cubre.
    const onEnd = (event) => {
      if (event.target !== el || event.propertyName !== "transform") return;
      el.removeEventListener("transitionend", onEnd);
      finish();
    };
    el.addEventListener("transitionend", onEnd);
    leaveTimerRef.current = window.setTimeout(() => {
      el.removeEventListener("transitionend", onEnd);
      finish();
    }, COLLAPSE_MS + 120);
  }, []);

  const handlePointerEnter = (event) => {
    onPointerEnter?.(event);
    if (!enabled || event.pointerType !== "mouse" || !canHover()) return;
    expand();
  };

  const handlePointerLeave = (event) => {
    onPointerLeave?.(event);
    if (!enabled) return;
    collapse();
  };

  // Pósteres al tamaño justo (ver la nota de arriba). Se aplica cuando aparece
  // una imagen, cuando cambia de `src` y cuando cambia el ancho de la celda.
  useEffect(() => {
    const card = cardRef.current;
    const cell = card?.parentElement;
    if (!card || !cell) return undefined;

    let frame = 0;
    // Arrastrando el tirador del panel lateral acoplado, TODAS las tarjetas de
    // la página cambian de tamaño en cada fotograma. Se espera al final del
    // gesto: una sola pasada con el ancho definitivo en vez de un rAF por
    // tarjeta y fotograma.
    let deferred = false;
    // Ancho de la celda según el ResizeObserver. Leer `offsetWidth` al montar
    // forzaba un layout por tarjeta (cada una escribe `srcset` justo antes):
    // al reagrupar Favoritos, cientos de layouts en un fotograma de ~1 s con
    // CPU ×4, durante el que ningún toque respondía. La primera notificación
    // del observador llega antes de pintar, con el layout ya hecho.
    let cellWidth = 0;
    let cellHeight = 0;
    const update = () => {
      frame = 0;
      if (isDrawerResizeActive()) {
        deferred = true;
        return;
      }
      deferred = false;
      // Márgenes enteros del zoom YA en reposo (ver `zoomBox`): si solo se
      // fijaran al pasar el ratón, la imagen saltaría 0,5 px al empezar.
      // EN TÁCTIL, NADA: sin ratón no hay zoom que preparar y el CSS module deja
      // `.zoom` al tamaño de la tarjeta. Escribir las dos variables (se heredan:
      // recalculan toda la tarjeta) y saltarse la transición en cada una costaba
      // ~85 ms de estilos en la tablet cada vez que el panel lateral acoplado
      // cambiaba el ancho de la cuadrícula.
      const zoom =
        enabled && !grownRef.current && canHover() && card.querySelector(`.${styles.zoom}`);
      if (zoom) {
        const rect = cellWidth ? null : cell.getBoundingClientRect();
        const w = cellWidth || rect.width;
        const h = cellHeight || rect.height;
        if (w && h) {
          const rest = zoomBox(w, h / w);
          // La tarjeta ha cambiado de tamaño (el panel lateral se acopla o se
          // retira, la ventana cambia): su zoom en reposo salta al valor nuevo.
          // Con la transición de `.zoom`, cientos de tarjetas arrancaban a la
          // vez una animación de su escala que nadie había pedido.
          if (
            card.style.getPropertyValue("--sv-zoom-rest-scale") !== String(rest.scale) ||
            card.style.getPropertyValue("--sv-zoom-inset") !== rest.inset
          ) {
            skipTransitionOnce(zoom);
          }
          setZoomBox(card, rest, rest.scale);
        }
      }
      const width = (cellWidth || cell.offsetWidth) * (enabled ? EXPAND : 1);
      card.querySelectorAll("img").forEach((img) => {
        // Dentro del zoom la imagen se maqueta un 5% más grande (ver `.zoom`).
        const zoomed = enabled && img.closest(`.${styles.zoom}`);
        applyTmdbResponsiveImage(img, zoomed ? width * ZOOM : width);
      });
    };
    const schedule = () => {
      if (isDrawerResizeActive()) {
        deferred = true;
        return;
      }
      if (!frame) frame = window.requestAnimationFrame(update);
    };
    const stopDrawerResize = onDrawerResize((active) => {
      if (!active && deferred) schedule();
    });

    // Solo `src`: `srcset` y `sizes` los escribe `update`, y observarlos
    // provocaría un bucle.
    const mutations = new MutationObserver(schedule);
    mutations.observe(card, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["src"],
    });
    const resize =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver((entries) => {
            const box = entries[entries.length - 1]?.borderBoxSize?.[0];
            if (!box?.inlineSize) return schedule();
            const first = !cellWidth;
            cellWidth = box.inlineSize;
            cellHeight = box.blockSize;
            // La primera medida se aplica ya (antes de pintar); los cambios
            // de tamaño siguientes, agrupados en el próximo fotograma.
            if (first && !isDrawerResizeActive()) update();
            else schedule();
          })
        : null;
    if (resize) resize.observe(cell);
    else update();
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      mutations.disconnect();
      resize?.disconnect();
      stopDrawerResize();
    };
  }, [enabled]);

  // CAPA SOLO CERCA DE LA PANTALLA. La tarjeta, su sombra y su overlay van en
  // capa propia (`will-change`) para pintarse igual en reposo y ampliados,
  // pero solo las celdas marcadas por `observeNearViewport` (ver el CSS
  // module): con todas las de la página en capa, cada hover recolocaba cientos
  // de capas y la animación daba tirones, sobre todo a alta frecuencia de
  // refresco y con el panel lateral abierto.
  useEffect(() => {
    // En táctil ninguna regla usa la marca (todas van en `@media (hover)`), y
    // cambiarla en cada fila que entra o sale invalida estilos al desplazar. Se
    // vuelve a mirar si se conecta o se quita un ratón.
    if (!enabled) return undefined;
    const query = window.matchMedia?.(HOVER_QUERY);
    let stop = null;
    const sync = () => {
      stop?.();
      stop = canHover() ? observeNearViewport(cellRef.current) : null;
    };
    sync();
    query?.addEventListener?.("change", sync);
    return () => {
      query?.removeEventListener?.("change", sync);
      stop?.();
    };
  }, [enabled]);

  // Si se desactiva con la tarjeta ampliada, vuelve a su tamaño sin animar.
  useEffect(() => {
    if (enabled) return;
    const el = cardRef.current;
    if (!el) return;
    gestureRef.current += 1;
    clearLeaveTimer();
    releaseStack();
    el.style.transition = "none";
    el.style.transform = "";
    el.style.inset = "";
    if (geometryRef.current) setZoomBox(el, geometryRef.current.zoomRest);
    grownRef.current = false;
    el.classList.remove(styles.expanded);
    setHoverLive(el, shadowRef.current, overlays(), false);
    overlays().forEach(([overlay]) => restOverlay(overlay));
    syncShadow(el, shadowRef.current, "");
  }, [enabled]);

  const layerStyle =
    zIndex != null
      ? { ...COLLAPSE_VARS, "--sv-hover-expand-z": zIndex }
      : COLLAPSE_VARS;

  return (
    <div
      ref={cellRef}
      data-sv-flip-leaf=""
      className={`relative ${styles.cell} ${cellClassName}`}
      style={layerStyle}
    >
      {enabled ? (
        <div ref={shadowRef} className={styles.shadow} aria-hidden="true" />
      ) : null}
      <Tag
        ref={cardRef}
        className={`absolute inset-0 ${enabled ? styles.expand : ""} ${className}`}
        style={
          zIndex != null
            ? { ...style, "--sv-hover-expand-z": zIndex }
            : style
        }
        onPointerEnter={handlePointerEnter}
        onPointerLeave={handlePointerLeave}
        {...props}
      >
        {children}
      </Tag>
      {fixedOverlay ? (
        <div ref={overlayRef} className={`group/hover-overlay ${styles.fixedOverlay}`}>
          {fixedOverlay}
        </div>
      ) : null}
      {bottomOverlay ? (
        <div ref={bottomOverlayRef} className={`group/hover-overlay ${styles.fixedOverlay}`}>
          {bottomOverlay}
        </div>
      ) : null}
    </div>
  );
}

// Envoltorio de la IMAGEN de una tarjeta `HoverExpandCard`: al pasar el ratón,
// la imagen se acerca un poco dentro de la tarjeta (zoom lento y suave, como en
// las páginas de las secciones de los dashboards). Los indicadores van fuera
// de él para no ampliarse. Ver `.zoom` en el CSS module.
export function HoverExpandZoom({ className = "", children }) {
  return (
    <div className={`${styles.zoom} ${className}`} data-sv-hover-zoom="">
      {children}
    </div>
  );
}
