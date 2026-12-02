"use client";

import { useEffect } from "react";

import {
  SHARED_GLASS_ATTR,
  SHARED_GLASS_BLUR,
  SHARED_GLASS_EMPTY_MASK,
  buildMaskImage,
  piecesBounds,
} from "@/lib/ui/sharedGlassBlur";

// Las piezas de cristal salen de liquidGlass.js con `backdrop-blur-[7px]`; se
// preseleccionan por clase para no leer el estilo de cada nodo de la columna.
const CANDIDATES = `[class*="backdrop-blur-[7px]"], [${SHARED_GLASS_ATTR}]`;

// Un solo desenfoque para todas las piezas de cristal de `rootRef` (solo en la
// app de Android, `html[data-android-app]`): ver src/lib/ui/sharedGlassBlur.js.
//
// `layerRef` es una capa `.sv-shared-glass-layer` colocada ANTES de las piezas
// (se pinta debajo). Una pieza entra en la capa cuando:
//   - su `--tw-backdrop-blur` es `blur(7px)` (las de otro radio siguen solas);
//   - no está dentro de algo sticky/fixed (se movería respecto a la máscara);
//   - ni ella ni sus antepasados se están animando (entradas, pulsación): la
//     máscara se mide quieta y no se actualiza por fotograma.
// Al entrar, primero aparece su hueco en la máscara y DOS fotogramas después
// la pieza suelta su propio desenfoque: la WebView pinta sin fondo el primer
// fotograma de un backdrop-filter nuevo, y así nunca se ve la pieza sin
// desenfocar. Al salir (empieza a animarse, desaparece), recupera el suyo en
// el acto.
//
// La capa NUNCA se oculta con `display: none`: sin piezas se queda montada con
// una máscara transparente (SHARED_GLASS_EMPTY_MASK). Crear su backdrop-filter
// a mitad de la apertura hacía que la WebView volviera a rasterizar la portada.
export function useSharedGlassBlur(rootRef, layerRef, deps = []) {
  useEffect(() => {
    const root = rootRef.current;
    const layer = layerRef.current;
    if (!root || !layer) return undefined;
    if (!document.documentElement.hasAttribute("data-android-app")) return undefined;

    let frame = 0;
    let armFrame = 0;
    let disposed = false;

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
    };

    const measure = () => {
      frame = 0;
      if (disposed) return;

      const animatedTargets = new Set();
      for (const a of root.getAnimations({ subtree: true })) {
        if (a.playState === "running" || a.pending) {
          const t = a.effect?.target;
          if (t) animatedTargets.add(t);
        }
      }

      const pieces = [];
      for (const el of root.querySelectorAll(CANDIDATES)) {
        if (el === layer) continue;
        const shared = el.hasAttribute(SHARED_GLASS_ATTR);
        if (
          !shared &&
          getComputedStyle(el).getPropertyValue("--tw-backdrop-blur").trim() !==
            SHARED_GLASS_BLUR
        ) {
          continue;
        }
        const rect = el.getBoundingClientRect();
        const ok =
          rect.width > 0 &&
          rect.height > 0 &&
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
      const mask = buildMaskImage(rects, bounds);
      s.maskImage = mask;
      s.webkitMaskImage = mask;

      const pending = pieces.filter((p) => !p.shared).map((p) => p.el);
      if (pending.length) {
        cancelAnimationFrame(armFrame);
        armFrame = requestAnimationFrame(() => {
          armFrame = requestAnimationFrame(() => {
            armFrame = 0;
            if (disposed) return;
            for (const el of pending) {
              if (el.isConnected) el.setAttribute(SHARED_GLASS_ATTR, "");
            }
          });
        });
      }
    };

    const schedule = () => {
      if (!frame && !disposed) frame = requestAnimationFrame(measure);
    };

    // Una pieza que empieza a moverse recupera su desenfoque YA, sin esperar
    // al siguiente fotograma: si no, durante uno se vería fuera de su hueco.
    const onMotionStart = (event) => {
      const target = event.target;
      if (target instanceof Element) {
        if (target.hasAttribute(SHARED_GLASS_ATTR)) target.removeAttribute(SHARED_GLASS_ATTR);
        for (const el of target.querySelectorAll(`[${SHARED_GLASS_ATTR}]`)) {
          el.removeAttribute(SHARED_GLASS_ATTR);
        }
      }
      schedule();
    };

    const resize = new ResizeObserver(schedule);
    resize.observe(root);
    const mutations = new MutationObserver(schedule);
    mutations.observe(root, { childList: true, subtree: true });
    root.addEventListener("animationstart", onMotionStart, true);
    root.addEventListener("transitionrun", onMotionStart, true);
    for (const type of ["animationend", "animationcancel", "transitionend", "transitioncancel"]) {
      root.addEventListener(type, schedule, true);
    }
    // Las entradas hechas con WAAPI no emiten eventos: un repaso al final.
    const settle = window.setTimeout(schedule, 1500);
    schedule();

    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      cancelAnimationFrame(armFrame);
      window.clearTimeout(settle);
      resize.disconnect();
      mutations.disconnect();
      root.removeEventListener("animationstart", onMotionStart, true);
      root.removeEventListener("transitionrun", onMotionStart, true);
      for (const type of ["animationend", "animationcancel", "transitionend", "transitioncancel"]) {
        root.removeEventListener(type, schedule, true);
      }
      for (const el of root.querySelectorAll(`[${SHARED_GLASS_ATTR}]`)) {
        el.removeAttribute(SHARED_GLASS_ATTR);
      }
      hideLayer();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
