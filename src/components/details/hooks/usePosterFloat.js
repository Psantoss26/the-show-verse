"use client";

// Flotación 3D continua de la portada del hero, solo en escritorio con ratón
// y sin «reducir movimiento». `(hover: hover) and (pointer: fine)` por sí solo
// detecta "hay ratón", no "es escritorio": en el drawer embebido
// (`/embed/details/...` en un `<iframe>`) el viewport es de móvil pero hay
// ratón, así que también se exige `!isMobileViewport` (mismo criterio que
// `pointerCardHoverEnabled`). El bucle escribe el transform directamente en
// `tiltRef` (sin estado de React) y se reinicia al cambiar `restartKey`.

import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "framer-motion";
import {
  posterFloatTransform,
  stepPosterFloat,
} from "@/lib/details/posterFloat";

export function usePosterFloat({ isMobileViewport, restartKey }) {
  const prefersReducedMotion = useReducedMotion();
  const [enabled, setEnabled] = useState(false);
  const tiltRef = useRef(null);
  // Se conserva entre reinicios: al cambiar de portada vuelve a recta con
  // suavidad en vez de saltar.
  const stateRef = useRef({ rx: 0, ry: 0, s: 1 });

  useEffect(() => {
    if (prefersReducedMotion) {
      setEnabled(false);
      return;
    }
    if (typeof window === "undefined") return;
    const media = window.matchMedia("(hover: hover) and (pointer: fine)");
    const update = () => setEnabled(media.matches && !isMobileViewport);
    update();
    media.addEventListener?.("change", update);
    return () => media.removeEventListener?.("change", update);
  }, [prefersReducedMotion, isMobileViewport]);

  useEffect(() => {
    const el = tiltRef.current;
    if (!enabled) {
      stateRef.current = { rx: 0, ry: 0, s: 1 };
      if (el) el.style.transform = "none";
      return;
    }
    if (!el) return;

    const cur = stateRef.current;
    let raf = 0;
    let startedAt = null;
    let previousTime = null;
    const loop = (now) => {
      startedAt ??= now;
      const delta = previousTime === null ? 0 : now - previousTime;
      previousTime = now;
      stepPosterFloat(cur, (now - startedAt) / 1000, delta);
      el.style.transform = posterFloatTransform(cur);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [enabled, restartKey]);

  return { tiltRef, poster3dEnabled: enabled, prefersReducedMotion };
}
