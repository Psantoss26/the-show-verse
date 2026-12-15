"use client";

import { startTransition, useEffect, useState } from "react";
import { SHEET_ENTER } from "@/lib/ui/sectionSheetMotion";
import { initialStagedCount, nextStagedCount } from "@/lib/ui/stagedList";

// Margen tras la entrada: la página tapada también trabaja al acabar.
const START_MS = SHEET_ENTER.duration + 60;
const STEP_MS = 32;

/**
 * Cuántas filas de una lista de `total` montar ahora: al abrir el panel, las de
 * la primera pantalla; cuando ya ha entrado, el resto por tramos. Una vez
 * completa, sigue completa (cambiar de pestaña o buscar no vuelve a empezar).
 */
export default function useStagedCount(total) {
  const [count, setCount] = useState(() => initialStagedCount(total));
  const done = count === Infinity;
  const [started, setStarted] = useState(false);
  useEffect(() => {
    if (done) return undefined;
    const timer = window.setTimeout(
      () => {
        setStarted(true);
        startTransition(() => setCount(nextStagedCount(count, total)));
      },
      started ? STEP_MS : START_MS,
    );
    return () => window.clearTimeout(timer);
  }, [count, done, started, total]);
  return count;
}
