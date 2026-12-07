"use client";

import { useEffect, useState } from "react";

const ORIGINAL_UPGRADE_BLOCKED_CONNECTIONS = new Set([
  "slow-2g",
  "2g",
  "3g",
]);

export function canRequestOriginalWithoutContention() {
  if (typeof navigator === "undefined") return false;
  const connection =
    navigator.connection ||
    navigator.mozConnection ||
    navigator.webkitConnection;

  if (!connection) return true;
  if (connection.saveData) return false;
  return !ORIGINAL_UPGRADE_BLOCKED_CONNECTIONS.has(connection.effectiveType);
}

// Autoriza una mejora no crítica solo cuando la página y la imagen ligera ya
// están listas. En navegadores con requestIdleCallback se espera a un hueco real
// del hilo principal; el fallback se ejecuta después de `load` y conserva la
// petición con prioridad de red baja en el elemento que consume el resultado.
export default function useDeferredOriginalUpgrade({ path, previewLoaded, enabled = true }) {
  const [approvedPath, setApprovedPath] = useState(null);

  useEffect(() => {
    if (!enabled || !path || !previewLoaded || approvedPath === path) {
      return undefined;
    }

    let cancelled = false;
    let idleId = null;
    let fallbackTimer = null;
    let scheduled = false;
    const connection =
      navigator.connection ||
      navigator.mozConnection ||
      navigator.webkitConnection;

    const approve = () => {
      scheduled = false;
      if (
        cancelled ||
        document.visibilityState !== "visible" ||
        !canRequestOriginalWithoutContention()
      ) {
        return;
      }
      setApprovedPath(path);
    };

    const scheduleWhenIdle = () => {
      if (
        cancelled ||
        scheduled ||
        document.visibilityState !== "visible" ||
        !canRequestOriginalWithoutContention()
      ) {
        return;
      }

      scheduled = true;
      if (typeof window.requestIdleCallback === "function") {
        // Sin timeout: una página ocupada no debe forzar esta descarga opcional.
        idleId = window.requestIdleCallback(approve);
      } else {
        // Safari no implementa requestIdleCallback. Al llegar aquí `load` ya ha
        // terminado; el margen adicional evita competir con tareas poscarga.
        fallbackTimer = window.setTimeout(approve, 1500);
      }
    };

    const scheduleAfterLoad = () => {
      if (document.readyState === "complete") scheduleWhenIdle();
    };

    if (document.readyState === "complete") {
      scheduleWhenIdle();
    } else {
      window.addEventListener("load", scheduleAfterLoad, { once: true });
    }
    document.addEventListener("visibilitychange", scheduleWhenIdle);
    connection?.addEventListener?.("change", scheduleWhenIdle);

    return () => {
      cancelled = true;
      window.removeEventListener("load", scheduleAfterLoad);
      document.removeEventListener("visibilitychange", scheduleWhenIdle);
      connection?.removeEventListener?.("change", scheduleWhenIdle);
      if (idleId != null) window.cancelIdleCallback?.(idleId);
      if (fallbackTimer != null) window.clearTimeout(fallbackTimer);
    };
  }, [approvedPath, enabled, path, previewLoaded]);

  return approvedPath === path;
}
