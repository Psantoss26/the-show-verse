"use client";

import { useEffect } from "react";
import { listDetailsTargetFromHref } from "@/lib/lists/detailsInitialState";

const HOVER_DWELL_MS = 120;

function listPathFrom(event) {
  const anchor = event.target?.closest?.('a[href*="/lists/"]');
  if (!anchor) return null;
  let url;
  try {
    url = new URL(anchor.href, window.location.href);
  } catch {
    return null;
  }
  if (url.origin !== window.location.origin) return null;
  return listDetailsTargetFromHref(url.pathname) ? url.pathname : null;
}

// El módulo de precarga (arte, API de listas) solo se descarga al usarlo.
function prefetch(path) {
  import("@/lib/lists/detailsPrefetch")
    .then(({ prefetchListDetails }) => prefetchListDetails(path))
    .catch(() => {});
}

/**
 * Empieza a descargar una lista o colección en cuanto se TOCA su enlace, esté
 * donde esté (ficha, Perfil, Social, avisos…), o al dejar el ratón encima o
 * enfocarlo. La página la encuentra ya en camino (waitListDetailsPrefetch) o
 * en caché. El índice de /lists tiene además su propio manejador, inmediato.
 */
export default function ListDetailsPrefetch() {
  useEffect(() => {
    let hoverTimer = 0;
    const onPress = (event) => {
      const path = listPathFrom(event);
      if (path) prefetch(path);
    };
    const onPointerOver = (event) => {
      if (event.pointerType !== "mouse") return;
      window.clearTimeout(hoverTimer);
      const path = listPathFrom(event);
      if (path) hoverTimer = window.setTimeout(() => prefetch(path), HOVER_DWELL_MS);
    };
    document.addEventListener("pointerdown", onPress, { capture: true, passive: true });
    document.addEventListener("focusin", onPress);
    document.addEventListener("pointerover", onPointerOver, { passive: true });
    return () => {
      window.clearTimeout(hoverTimer);
      document.removeEventListener("pointerdown", onPress, { capture: true });
      document.removeEventListener("focusin", onPress);
      document.removeEventListener("pointerover", onPointerOver);
    };
  }, []);
  return null;
}
