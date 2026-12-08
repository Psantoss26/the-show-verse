"use client";

import { useEffect, useState } from "react";
import OptimizedImage from "@/components/ui/OptimizedImage";
import useDeferredOriginalUpgrade from "./useDeferredOriginalUpgrade";

// Muestra primero una variante ligera del logo y conserva la calidad original
// como estado final. La original se descarga a baja prioridad después de que
// w500, la página y el hilo principal estén listos, y se intercambia solo cuando
// está cargada y decodificada.
// `onReady`: la primera versión que se pinta ya está cargada Y decodificada
// (la entrada del logo espera a esto: antes se animaba la caja vacía y el
// logo aparecía de golpe a mitad). `onFailed`: no hay ninguna que mostrar.
export default function ProgressiveHeroLogo({ path, title, onReady, onFailed }) {
  const [previewPathLoaded, setPreviewPathLoaded] = useState(null);
  const [previewPathFailed, setPreviewPathFailed] = useState(null);
  const [originalPathReady, setOriginalPathReady] = useState(null);
  const previewLoaded = previewPathLoaded === path;
  const previewFailed = previewPathFailed === path;
  const useOriginal = originalPathReady === path || previewFailed;
  const canStartOriginal = useDeferredOriginalUpgrade({
    path,
    previewLoaded,
  });

  useEffect(() => {
    if (!path || !canStartOriginal || useOriginal) return undefined;

    let cancelled = false;
    const image = new Image();
    image.decoding = "async";
    image.fetchPriority = "low";
    image.onload = async () => {
      try {
        await image.decode?.();
      } catch {
        // La imagen cargada sigue siendo válida aunque decode() no esté disponible.
      }
      if (!cancelled) setOriginalPathReady(path);
    };
    image.src = `https://image.tmdb.org/t/p/original${path}`;

    return () => {
      cancelled = true;
    };
  }, [canStartOriginal, path, useOriginal]);

  if (!path) return null;

  return (
    <OptimizedImage
      src={`https://image.tmdb.org/t/p/${useOriginal ? "original" : "w500"}${path}`}
      alt={title}
      priority={!useOriginal || previewFailed}
      unoptimized
      decoding="async"
      fetchPriority={useOriginal && !previewFailed ? "low" : "high"}
      onLoad={(event) => {
        if (!useOriginal) setPreviewPathLoaded(path);
        if (useOriginal && !previewFailed) return;
        const img = event.currentTarget;
        const done = () => onReady?.(path);
        if (typeof img.decode === "function") img.decode().then(done, done);
        else done();
      }}
      onError={() => {
        // Mantiene el fallback que existía: si TMDb no sirve w500, se prueba la
        // ruta original directamente.
        if (!useOriginal) setPreviewPathFailed(path);
        else if (previewFailed) onFailed?.(path);
      }}
      className="relative z-10 h-auto max-h-24 w-auto max-w-[85%] object-contain drop-shadow-[0_3px_14px_rgba(0,0,0,0.85)]"
    />
  );
}
