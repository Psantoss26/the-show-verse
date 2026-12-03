"use client";

// /src/components/ui/RowEdgeFade.jsx
// Envoltorio de una fila de tarjetas (Swiper) que difumina sus bordes
// laterales mientras corten una tarjeta: el mismo estilo que las filas de las
// fichas (DetailsArrowCarousel, lib/ui/rowEdgeFade.js y .sv-row-edge-fade en
// globals.css), para filas que no pasan por ese carrusel (los dashboards).
//
// No toca las props del Swiper: busca la instancia en el DOM (Swiper la deja
// en `el.swiper`) y se suscribe a sus eventos. Con `enabled` a false el
// envoltorio es un <div> normal con `className`, sin máscara ni eventos, para
// no cambiar el árbol del Swiper (que se volvería a montar) al alternar.

import { useEffect, useRef } from "react";
import { syncRowEdgeFade } from "@/lib/ui/rowEdgeFade";

const SWIPER_EVENTS =
  "setTranslate resize slideChange reachBeginning reachEnd fromEdge update breakpoint lock unlock";

export default function RowEdgeFade({ enabled = true, className = "", children }) {
  const ref = useRef(null);
  const attachedRef = useRef(null);

  // Sin dependencias a propósito: tras cada render se comprueba si el Swiper de
  // dentro cambió (las filas lo vuelven a montar al cambiar su `key`). Los
  // efectos del hijo van antes, así que la instancia ya existe aquí.
  useEffect(() => {
    const el = ref.current;
    const swiper = enabled ? el?.querySelector(".swiper")?.swiper : null;
    const prev = attachedRef.current;
    if (prev?.swiper === swiper) return;
    if (prev) {
      if (!prev.swiper.destroyed) prev.swiper.off(SWIPER_EVENTS, prev.handler);
      attachedRef.current = null;
    }
    if (!enabled) {
      el?.removeAttribute("data-fade-start");
      el?.removeAttribute("data-fade-end");
    }
    if (!swiper || swiper.destroyed) return;
    const handler = () => syncRowEdgeFade(ref.current, swiper);
    swiper.on(SWIPER_EVENTS, handler);
    attachedRef.current = { swiper, handler };
    handler();
  });

  useEffect(
    () => () => {
      const prev = attachedRef.current;
      if (prev && !prev.swiper.destroyed) prev.swiper.off(SWIPER_EVENTS, prev.handler);
      attachedRef.current = null;
    },
    [],
  );

  // Dos capas siempre (el árbol no cambia al alternar): la exterior, con
  // flow-root, impide que el margen negativo de .sv-row-edge-fade colapse con
  // el de la fila y la desplace.
  return (
    <div className={enabled ? `flow-root ${className}` : className}>
      <div
        ref={ref}
        className={enabled ? "sv-row-edge-fade" : undefined}
        style={enabled ? { overflowX: "clip", overflowY: "visible" } : undefined}
      >
        {children}
      </div>
    </div>
  );
}
