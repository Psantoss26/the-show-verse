"use client";

// /src/hooks/useActionModalMotion.js
// Entrada y salida animadas de los modales de los botones de acción de las
// fichas. El panel nace del botón pulsado y vuelve a él al cerrar; el fondo se
// funde. Ver src/lib/ui/actionModalMotion.js para el diseño y sus reglas.
//
// Uso:
//   const { present, closing, panelRef, backdropRef } = useActionModalMotion(open);
//   if (!present) return null;
//   <div className={closing ? "pointer-events-none" : ""}>
//     <div ref={backdropRef} … />
//     <div ref={panelRef} … />
//
// `present` sigue en true mientras dura la salida, así que el modal se
// desmonta solo cuando el panel ya ha vuelto al botón.

import { useLayoutEffect, useRef, useState } from "react";
import { BACK_PANEL_ATTR, takeBackGesture } from "@/lib/navigation/modalBackGesture";
import { isAndroidApp } from "@/lib/android/appBridge";
import { knownBlurredCover } from "@/lib/details/coverContrast";
import { isScreenReveal } from "@/lib/navigation/screenReveal";
import { ORIGIN_MAX_AGE_MS, buildModalMotion } from "@/lib/ui/actionModalMotion";

// ---- Origen: el último botón pulsado ------------------------------------
// Un único escuchador en captura (antes que el onClick del botón) recuerda el
// elemento pulsado. Así cualquier botón de cualquier ficha (DetailsClient,
// DetailModal, temporada, episodio) sirve de origen sin tocar cada botón.
let lastPress = null;
let trackerInstalled = false;

function recordPress(event) {
  const target = event.target;
  const el = target?.closest?.('[data-action-modal-origin], button, [role="button"], a');
  if (el) lastPress = { el, time: performance.now() };
}

// Llama a `fn` cuando el navegador ya ha pintado el fotograma del montaje (dos
// rAF); con la página oculta rAF no corre, así que un temporizador lo asegura.
const FIRST_PAINT_FALLBACK_MS = 120;
function startAfterFirstPaint(fn) {
  let done = false;
  const run = () => {
    if (done) return;
    done = true;
    window.clearTimeout(timer);
    fn();
  };
  const timer = window.setTimeout(run, FIRST_PAINT_FALLBACK_MS);
  requestAnimationFrame(() => requestAnimationFrame(run));
}

// Toque que se ejecuta más tarde (usePendingTap): vuelve a ser el más reciente.
export function rememberActionOrigin(el) {
  lastPress = { el, time: performance.now() };
}

export function ensurePressTracker() {
  if (trackerInstalled || typeof document === "undefined") return;
  trackerInstalled = true;
  document.addEventListener("pointerdown", recordPress, true);
  document.addEventListener("click", recordPress, true);
}

function recentOriginElement() {
  if (!lastPress) return null;
  if (performance.now() - lastPress.time > ORIGIN_MAX_AGE_MS) return null;
  return lastPress.el?.isConnected ? lastPress.el : null;
}

function rectOf(el) {
  if (!el?.isConnected) return null;
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, width: r.width, height: r.height };
}

// Cristal ligero (app de Android): el velo no desenfoca la página, lleva la portada
// a la vista ya difuminada. Sin portada (páginas de usuario), un tinte. Va en `body`,
// fuera de la ficha, y puede haber fichas ocultas aún montadas.
const COVER_GLASS_ATTR = "data-sv-cover-glass";

function applyCoverGlass(panel, backdrop) {
  if (!panel || !backdrop || !document.documentElement.hasAttribute("data-sv-glass-light")) return;
  const cover = [...document.querySelectorAll("[data-sv-cover-src]")]
    .filter((el) => el.getClientRects().length)
    .pop();
  const image = cover ? knownBlurredCover(cover.dataset.svCoverSrc) : null;
  for (const el of [panel, backdrop]) el.toggleAttribute(COVER_GLASS_ATTR, !!image);
  if (image) backdrop.style.setProperty("--sv-cover-blur", `url("${image}")`);
  else backdrop.style.removeProperty("--sv-cover-blur");
}

function prefersReducedMotion() {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

function canAnimate(el) {
  return !!el && typeof el.animate === "function";
}

// `anchor: "below"`: para desplegables que cuelgan de un botón de la barra
// superior. El panel nace y vuelve bajo el botón (su borde superior no se
// mueve) en vez de encogerse hasta el centro del botón, encima de la barra.
//
// `buildMotion`: otro plan de movimiento con la misma forma que el de
// `buildModalMotion` (visor de historias: buildStoryMotion). Puede llevar
// `parts`, piezas de dentro del panel con su propia animación de entrada
// (`{ selector, keyframes, options }`). Tiene que ser una función estable.
//
// Si al cerrar el panel o el fondo llevan `transform`/`opacity` en línea (un
// arrastre que sigue al dedo), la salida parte de ahí y no salta al reposo.
export default function useActionModalMotion(open, { anchor = "center", buildMotion = buildModalMotion } = {}) {
  const [present, setPresent] = useState(!!open);
  const panelRef = useRef(null);
  const backdropRef = useRef(null);
  const originElRef = useRef(null);
  const runningRef = useRef([]);
  const partsRef = useRef([]);

  // Estado derivado: al abrir se monta en el mismo render (sin esperar a un
  // efecto), para que el efecto de abajo ya encuentre el panel en el DOM.
  if (open && !present) setPresent(true);

  useLayoutEffect(() => {
    ensurePressTracker();
  }, []);

  useLayoutEffect(() => {
    if (!open && !present) return undefined;

    const panel = panelRef.current;
    const backdrop = backdropRef.current;
    let cancelled = false;

    // Panel que mueve el gesto de atrás de la app de Android (modalBackGesture).
    // Si la salida viene de ese gesto, la recoge: parte de donde lo dejó el dedo.
    if (open) {
      panel?.setAttribute(BACK_PANEL_ATTR, "");
      applyCoverGlass(panel, backdrop);
    }
    const gestureTransform = open ? null : takeBackGesture(panel);

    // Donde esté AHORA el panel (p. ej. a mitad de una salida que se
    // interrumpe reabriendo): la nueva animación parte de ahí, sin saltos.
    const currentTransform =
      panel && runningRef.current.length ? getComputedStyle(panel).transform : null;
    // Lo mismo con la opacidad al reabrir a mitad de una salida.
    const interrupted = open && runningRef.current.length > 0;
    const currentOpacity = interrupted && panel ? Number(getComputedStyle(panel).opacity) : null;
    const currentBackdropOpacity = interrupted && backdrop ? Number(getComputedStyle(backdrop).opacity) : null;
    for (const a of runningRef.current) a.cancel();
    runningRef.current = [];
    // Las piezas a medio entrar siguen su curso si se cierra: van dentro del
    // panel, que ya se marcha, y cortarlas daría un salto.
    if (open) {
      for (const a of partsRef.current) a.cancel();
      partsRef.current = [];
    }

    if (open) originElRef.current = recentOriginElement() ?? originElRef.current;

    // Posición dejada en línea por un arrastre (p. ej. deslizar para cerrar).
    const inlineTransform = !open ? panel?.style.transform || null : null;
    const inlineOpacity = !open ? backdrop?.style.opacity || null : null;
    // Se mide el panel en su sitio, sin el arrastre: la salida ya parte de
    // `inlineTransform` en su primer fotograma, así que no se ve el salto.
    if (inlineTransform) panel.style.transform = "";
    // Igual con el fondo: si se reabre a mitad de la salida, su entrada no
    // debe acabar en la opacidad que dejó el arrastre.
    if (inlineOpacity) backdrop.style.opacity = "";

    if (!canAnimate(panel)) {
      if (!open) setPresent(false);
      return undefined;
    }

    // VOLVER ATRÁS a una pantalla que seguía montada (OverlayRouteHost la
    // oculta en <Activity> y al revelarla React repite este efecto): el modal
    // ya estaba abierto, así que aparece tal cual, en reposo, sin entrar otra
    // vez desde el botón.
    if (open && isScreenReveal()) return undefined;

    const plan = buildMotion({
      phase: open ? "enter" : "exit",
      panelRect: rectOf(panel),
      originRect: rectOf(originElRef.current),
      viewport: { width: window.innerWidth, height: window.innerHeight },
      reducedMotion: prefersReducedMotion(),
      anchor,
      fromDrag: !!inlineTransform,
    });

    const anims = [];
    if (plan.panel) {
      const keyframes = plan.panel.keyframes.map((k) => ({ ...k }));
      if (currentTransform && currentTransform !== "none") keyframes[0].transform = currentTransform;
      else if (gestureTransform) keyframes[0].transform = gestureTransform;
      else if (inlineTransform) keyframes[0].transform = inlineTransform;
      anims.push(panel.animate(keyframes, plan.panel.options));
    }
    if (plan.panelFade) {
      const keyframes = plan.panelFade.keyframes.map((k) => ({ ...k }));
      if (currentOpacity !== null) keyframes[0].opacity = currentOpacity;
      anims.push(panel.animate(keyframes, plan.panelFade.options));
    }
    if (plan.backdrop && canAnimate(backdrop)) {
      const keyframes = plan.backdrop.keyframes.map((k) => ({ ...k }));
      if (inlineOpacity !== null && inlineOpacity !== "") keyframes[0].opacity = Number(inlineOpacity);
      else if (currentBackdropOpacity !== null) keyframes[0].opacity = currentBackdropOpacity;
      anims.push(backdrop.animate(keyframes, plan.backdrop.options));
    }
    runningRef.current = anims;
    // Al reabrir a mitad de una salida las piezas ya están en su sitio.
    const parts = interrupted ? [] : (plan.parts ?? []).flatMap(({ selector, keyframes, options }) =>
      [...panel.querySelectorAll(selector)].map((el) => el.animate(keyframes, options)),
    );
    if (parts.length) partsRef.current = parts;
    const starting = [...anims, ...parts];

    // APK: el primer modal que se abre trae un primer fotograma lento (la GPU
    // compila programas y rasteriza el cristal y la lista por primera vez) y
    // el reloj de WAAPI ya corre durante él: la entrada «salta» a mitad de
    // camino. Se deja la animación en su primer fotograma y se arranca cuando
    // el panel ya se ha pintado, así dura y se ve igual la primera vez que la
    // décima.
    if (open && starting.length && isAndroidApp()) {
      for (const a of starting) a.pause();
      startAfterFirstPaint(() => {
        if (cancelled) return;
        for (const a of starting) {
          a.currentTime = 0;
          a.play();
        }
      });
    }

    if (!open) {
      Promise.all(anims.map((a) => a.finished))
        .then(() => {
          if (cancelled) return;
          runningRef.current = [];
          originElRef.current = null;
          setPresent(false);
        })
        .catch(() => {});
    } else {
      Promise.all(anims.map((a) => a.finished))
        .then(() => {
          if (cancelled) return;
          runningRef.current = [];
        })
        .catch(() => {});
    }

    return () => {
      cancelled = true;
    };
    // `present` no es dependencia a propósito: solo el cambio de `open` lanza
    // una fase nueva; el montaje que provoca `present` ya llega con `open`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Al desmontar el componente entero, nada sigue animando.
  useLayoutEffect(
    () => () => {
      for (const a of [...runningRef.current, ...partsRef.current]) a.cancel();
      runningRef.current = [];
      partsRef.current = [];
    },
    [],
  );

  return { present, closing: present && !open, panelRef, backdropRef };
}
