// src/hooks/useCenteredGlyphOffset.js
"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { measureInkCenterShift } from "@/lib/ui/measureGlyphOffset";

const ZERO = { x: 0, top: 0, layerY: 0 };

// Con el texto recto, Chrome lleva la línea base y el contorno de cada cifra al
// píxel entero EN CADA ESCALA: mientras el botón crece en hover (1 → 1,06) la
// cifra saltaba hasta 1 px respecto a él y se deformaba (medido a 1x). Con un
// giro mínimo la dibuja sin ese ajuste y escala pegada al botón. 0,1° son
// ~0,02 px en una cifra: no se ve. Con 0,02° no bastaba, y ni `will-change` ni
// `text-rendering: geometricPrecision` quitaban el salto. Va en una capa que
// llena el botón, NUNCA en el propio texto: ver `CenteredGlyph`.
const UNSNAP = "rotate(0.1deg)";

/**
 * `ref` y `style` (al elemento que contiene el número: un <span> o el grupo
 * número+"%") y `layerStyle` (a la capa que lo contiene y lo centra con
 * flexbox) para que la TINTA del texto quede en el centro de la capa en los dos
 * ejes. Ver `measureInkCenterShift` para el porqué de medir en vez de fijar un
 * ajuste.
 *
 * Se vuelve a medir si cambia `text`, si cambia el tamaño del elemento o del
 * botón (container queries por breakpoint, tamaños `md`/`lg`), y cuando
 * terminan de cargar las fuentes. Empieza sin desplazamiento para que el
 * primer render coincida con el HTML del servidor; `useLayoutEffect` corrige
 * antes de pintar.
 */
export function useCenteredGlyphOffset(text) {
  const ref = useRef(null);
  const [shift, setShift] = useState(ZERO);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !text) {
      setShift(ZERO);
      return undefined;
    }

    const measure = () => {
      // El desplazamiento que la medida ya incluye se lee del DOM, no de lo
      // último que se pidió: si se mide otra vez antes de que React pinte lo
      // pedido, los dos difieren y la cifra acababa sin corregir.
      const applied = {
        x: parseFloat(el.style.left) || 0,
        y: parseFloat(el.style.top) || 0,
      };
      const next = measureInkCenterShift(el, applied);
      if (!next) return;
      setShift((prev) =>
        prev.x === next.x &&
        prev.top === next.top &&
        prev.layerY === next.layerY
          ? prev
          : next,
      );
    };

    measure();

    const ro = new ResizeObserver(measure);
    ro.observe(el);
    if (el.parentElement) ro.observe(el.parentElement);

    let cancelled = false;
    document.fonts?.ready?.then(() => {
      if (!cancelled) measure();
    });

    return () => {
      cancelled = true;
      ro.disconnect();
    };
  }, [text]);

  return {
    ref,
    // La x, por maquetación: su fracción de píxel llega entera al pintado. La
    // de la y no, y va en la capa (ver `splitBaselineShift`).
    style: { position: "relative", left: shift.x, top: shift.top },
    layerStyle: { transform: `translateY(${shift.layerY}px) ${UNSNAP}` },
  };
}
