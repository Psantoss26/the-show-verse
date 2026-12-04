"use client";

import { useLayoutEffect, useRef } from "react";
import { registerCardEntrance } from "@/lib/ui/cardEntranceRegistry";

// Entrada de la tarjeta (fundido + leve escala) con Web Animations, UNA sola vez
// por tarjeta montada.
//
// No se usa la entrada de framer porque se repetía al reordenar: en desarrollo,
// StrictMode (React 19) vuelve a montar los efectos de las tarjetas que cambian
// de sitio y framer, al remontarse, reiniciaba desde sus valores iniciales
// (opacidad 0). La ref sobrevive a ese remontaje, así que aquí no se repite.
// `fill: "backwards"` mantiene la tarjeta oculta durante el retardo escalonado.
export default function useCardEntrance(
  ref,
  { enabled, delayS, durationS, fromTransform, skipOffscreen = false },
) {
  const playedRef = useRef(false);
  useLayoutEffect(() => {
    if (playedRef.current) return;
    playedRef.current = true;
    const el = ref.current;
    if (!enabled || !el) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    // `skipOffscreen`: la tarjeta que monta fuera de la pantalla no se anima
    // (la estimación de cuántas caben no sabe dónde empieza la parrilla).
    if (skipOffscreen) {
      const rect = el.getBoundingClientRect();
      if (rect.top >= window.innerHeight || rect.bottom <= 0) return;
    }
    const animation = el.animate(
      [
        { opacity: 0, transform: fromTransform },
        { opacity: 1, transform: "none" },
      ],
      {
        duration: durationS * 1000,
        delay: delayS * 1000,
        easing: "cubic-bezier(0.25, 0.1, 0.25, 1)",
        fill: "backwards",
      },
    );
    // Si la tarjeta se ha montado por cambiar de grupo, <FlipReorder> la cancela.
    registerCardEntrance(el, animation);
    // Solo al montar: la entrada no depende de cambios posteriores.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
