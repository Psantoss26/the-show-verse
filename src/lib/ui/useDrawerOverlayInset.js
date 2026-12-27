"use client";

import { useLayoutEffect, useRef } from "react";
import { syncTransitionsWithPanel } from "./drawerContentFlip";
import { useDrawerWidth } from "./drawerWidthVar";
import { SHEET_ENTER, SHEET_EXIT } from "./sectionSheetMotion";

// HUECO QUE UN OVERLAY A PANTALLA COMPLETA DEJA AL PANEL LATERAL.
//
// El overlay (con `transition-[right]` en sus clases) termina donde empieza el
// panel. Al abrirse o cerrarse este, el borde del overlay viaja con su mismo
// reloj, duración y curva: con los suyos propios se separaba del panel y dejaba
// ver una franja de página sin oscurecer. Con movimiento reducido el panel salta
// sin animarse: el overlay lleva `motion-reduce:transition-none`, porque hasta una
// transición de 0,01 ms pinta un fotograma en la posición anterior.
export default function useDrawerOverlayInset() {
  const ref = useRef(null);
  const width = useDrawerWidth();
  const previousWidth = useRef(width);

  useLayoutEffect(() => {
    const opening = previousWidth.current === 0 && width > 0;
    const closing = previousWidth.current > 0 && width === 0;
    previousWidth.current = width;
    if (!ref.current || (!opening && !closing)) return;
    syncTransitionsWithPanel(
      [ref.current],
      ["right"],
      opening ? SHEET_ENTER : SHEET_EXIT,
    );
  }, [width]);

  return { ref, style: { right: `${width}px` } };
}
