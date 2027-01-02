"use client";

import { useEffect, useMemo, useState } from "react";
import { httpError, loadWithRetry } from "@/lib/ui/viewerActionState";

const BATCH_SIZE = 100;

export function titleStateKey(item) {
  return `${item?.mediaType === "tv" ? "tv" : "movie"}:${Number(item?.tmdbId)}`;
}

function normalizeItems(items) {
  const unique = new Map();
  for (const item of Array.isArray(items) ? items : []) {
    const tmdbId = Number(item?.tmdbId);
    const mediaType = item?.mediaType === "tv" ? "tv" : item?.mediaType === "movie" ? "movie" : null;
    if (!Number.isInteger(tmdbId) || tmdbId <= 0 || !mediaType) continue;
    unique.set(`${mediaType}:${tmdbId}`, { tmdbId, mediaType });
  }
  return [...unique.values()];
}

// Estados privados del visor para los títulos que se están mostrando en un
// perfil. Las peticiones se agrupan para no consultar una vez por tarjeta.
// `initialStates` siembra el primer render (p. ej. la ficha recuperada al
// volver atrás) y la consulta lo actualiza por encima.
export function useViewerTitleStates(items, enabled = true, initialStates = null) {
  const requestedItems = useMemo(() => normalizeItems(items), [items]);
  const [states, setStates] = useState(() => initialStates || {});

  useEffect(() => {
    if (!enabled || !requestedItems.length) return undefined;
    const controller = new AbortController();
    const { signal } = controller;

    // Cada lote se pinta en cuanto llega y se reintenta por su cuenta: uno que
    // falle no deja sin estado a los demás.
    for (let index = 0; index < requestedItems.length; index += BATCH_SIZE) {
      const batch = requestedItems.slice(index, index + BATCH_SIZE);
      loadWithRetry(async () => {
        const response = await fetch("/api/backend/items/states", {
          method: "POST",
          cache: "no-store",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ items: batch }),
          signal,
        });
        if (!response.ok) throw httpError(response.status);
        const payload = await response.json();
        if (!payload?.states || typeof payload.states !== "object") throw new Error("states");
        return payload.states;
      }, { signal }).then(
        (loaded) => setStates((prev) => ({ ...prev, ...loaded })),
        // Abortada o sin permiso: se conservan los estados ya cargados.
        () => {},
      );
    }

    return () => controller.abort();
  }, [enabled, requestedItems]);

  return states;
}
