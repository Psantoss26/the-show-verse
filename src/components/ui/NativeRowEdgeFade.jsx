"use client";

// /src/components/ui/NativeRowEdgeFade.jsx
// El difuminado lateral de RowEdgeFade para una fila con scroll NATIVO (sin
// Swiper): su único hijo es el contenedor que se desplaza, con tarjetas del
// mismo ancho. Solo mientras la página es estrecha: con el contenedor
// `detail-page` desde 640px la fila es una rejilla y `.sv-row-edge-fade-narrow`
// (globals.css) quita la máscara.

import { useEffect, useRef } from "react";
import { nativeRowGrid, syncRowEdgeFade } from "@/lib/ui/rowEdgeFade";

export default function NativeRowEdgeFade({ itemCount, children }) {
  const ref = useRef(null);

  useEffect(() => {
    const el = ref.current;
    const scroller = el?.firstElementChild;
    if (!scroller) return undefined;
    // Mismas propiedades que lee rowEdgeCuts de un Swiper.
    const row = { translate: 0, destroyed: false };
    const sync = () => {
      row.translate = -scroller.scrollLeft;
      syncRowEdgeFade(el, row);
    };
    // Estilos calculados y no getBoundingClientRect: conservan los decimales y
    // no cuentan la escala de las tarjetas durante su entrada.
    const measure = () => {
      const style = getComputedStyle(scroller);
      const card = scroller.firstElementChild;
      Object.assign(row, nativeRowGrid({
        count: scroller.childElementCount,
        cardWidth: card ? parseFloat(getComputedStyle(card).width) : 0,
        gap: parseFloat(style.columnGap),
        size: parseFloat(style.width),
        scrollable: style.overflowX !== "visible",
      }));
      sync();
    };
    // Avisa también al empezar a observar: es la primera medida.
    const observer = new ResizeObserver(measure);
    observer.observe(scroller);
    scroller.addEventListener("scroll", sync, { passive: true });
    return () => {
      row.destroyed = true;
      observer.disconnect();
      scroller.removeEventListener("scroll", sync);
    };
  }, [itemCount]);

  // flow-root: el margen negativo de .sv-row-edge-fade no se cuela fuera.
  return (
    <div className="flow-root">
      <div ref={ref} className="sv-row-edge-fade sv-row-edge-fade-narrow">
        {children}
      </div>
    </div>
  );
}
