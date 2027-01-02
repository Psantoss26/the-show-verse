"use client";

import { useEffect, useState } from "react";
import { shouldRenderAhead } from "@/lib/ui/renderAhead";

// Llama a `grow` mientras el scroll esté cerca del final de lo pintado, sin
// esperar a la entrada ni a tiempo libre (ver renderAhead.js). Devuelve el ref
// del marcador que va justo detrás de la lista. `limit` rearma la comprobación
// tras cada tanda, así que se rellena aunque el dedo ya esté quieto.
export function useRenderAhead({ hasMore, limit, grow }) {
  const [end, setEnd] = useState(null);

  useEffect(() => {
    if (!end || !hasMore) return undefined;
    let frame = 0;
    const check = () => {
      frame = 0;
      // Pantalla conservada pero oculta: no tiene caja que medir.
      if (!end.getClientRects().length) return;
      if (
        shouldRenderAhead({
          scrollY: window.scrollY,
          viewportHeight: window.innerHeight,
          endTop: end.getBoundingClientRect().top,
        })
      ) {
        grow();
      }
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(check);
    };
    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    return () => {
      window.removeEventListener("scroll", schedule);
      window.cancelAnimationFrame(frame);
    };
  }, [end, hasMore, limit, grow]);

  return setEnd;
}
