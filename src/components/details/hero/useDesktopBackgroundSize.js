"use client";

import { useEffect, useState } from "react";
import useDeferredOriginalUpgrade from "./useDeferredOriginalUpgrade";

// Fondo de escritorio progresivo: mostrar w1280 y decodificar la mejora
// original fuera del camino crítico de la navegación.
export default function useDesktopBackgroundSize(path, enabled) {
  const [previewReady, setPreviewReady] = useState(null);
  const [originalReady, setOriginalReady] = useState(null);
  const upgrade = useDeferredOriginalUpgrade({ path, previewLoaded: previewReady === path, enabled });
  useEffect(() => {
    if (!enabled || !path || !matchMedia("(min-width: 640px)").matches) return;
    let cancelled = false;
    const image = new Image();
    image.fetchPriority = "high";
    image.src = `https://image.tmdb.org/t/p/w1280${path}`;
    image.decode().catch(() => {}).then(() => {
      if (!cancelled) setPreviewReady(path);
    });
    return () => { cancelled = true; };
  }, [path, enabled]);
  useEffect(() => {
    if (!enabled || !path || !upgrade) return;
    let cancelled = false;
    const image = new Image();
    image.fetchPriority = "low";
    image.src = `https://image.tmdb.org/t/p/original${path}`;
    image.decode().then(() => {
      if (!cancelled) setOriginalReady(path);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [path, enabled, upgrade]);
  return originalReady === path ? "original" : "w1280";
}
