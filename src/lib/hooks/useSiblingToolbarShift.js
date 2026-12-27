"use client";

import { useCallback, useLayoutEffect, useRef } from "react";
import {
  PRESSED_MAX_AGE_MS,
  arriveSiblingToolbar,
  departSiblingToolbar,
} from "@/lib/ui/siblingToolbarShift";

// Pasado este tiempo desde el montaje ya no es la llegada: no se anima.
const LATE_ROW_MS = 300;

// groupId → relevo lanzado por un toque, para que lo retome la página nueva.
const toolbarFlights = new Map();

const timelineNow = () => document.timeline?.currentTime ?? null;

// Relevo de la barra móvil entre páginas hermanas (ver siblingToolbarShift.js).
// `rowRef`: la fila con los `data-sibling-shift`; `pageKey`: el
// `data-section-key` de esta página; `delta`: dónde tiene el selector la
// hermana; `active`: se llegó desde ella. Devuelve el `onClickCapture` de la
// fila, que lanza el relevo al tocar la otra sección.
export function useSiblingToolbarShift(rowRef, { groupId, pageKey, active, delta }) {
  const arrivedRef = useRef(false); // en esta visita
  const fallbackRef = useRef(active); // relevo entero: solo en la primera
  const mountedAtRef = useRef(null);
  const departureRef = useRef(null); // { shift, timer }

  // Sin dependencias: la fila puede montarse un render después (barra detrás
  // de la sesión).
  useLayoutEffect(() => {
    if (arrivedRef.current) return;
    mountedAtRef.current ??= performance.now();
    const row = rowRef.current;
    const late = performance.now() - mountedAtRef.current > LATE_ROW_MS;
    if (!row && !late) return;
    arrivedRef.current = true;
    const fallback = fallbackRef.current;
    fallbackRef.current = false;
    if (row) {
      arriveSiblingToolbar(row, { flights: toolbarFlights, groupId, key: pageKey, delta, now: timelineNow(), fallback });
    }
  });

  // Página oculta (keep-alive) o desmontada: la barra, en su sitio para cuando
  // se vuelva.
  useLayoutEffect(
    () => () => {
      arrivedRef.current = false;
      mountedAtRef.current = null;
      const departure = departureRef.current;
      departureRef.current = null;
      clearTimeout(departure?.timer);
      departure?.shift.cancel();
    },
    [],
  );

  // Mismas condiciones que la pastilla (useSlidingSectionIndicator).
  return useCallback(
    (event) => {
      if (event.defaultPrevented || event.button > 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const key = event.target.closest?.("[data-section-key]")?.getAttribute("data-section-key");
      if (!key || key === pageKey) return;
      const previous = departureRef.current;
      clearTimeout(previous?.timer);
      // Segundo toque en la misma: ya está saliendo, solo se alarga la espera.
      const shift =
        previous?.shift ??
        departSiblingToolbar(rowRef.current, { flights: toolbarFlights, groupId, key, delta, now: timelineNow() });
      if (!shift) return;
      const timer = setTimeout(() => {
        departureRef.current = null;
        shift.revert(timelineNow());
      }, PRESSED_MAX_AGE_MS);
      departureRef.current = { shift, timer };
    },
    [rowRef, groupId, pageKey, delta],
  );
}
