"use client";

import { useCallback, useLayoutEffect, useRef, useState } from "react";

// El título del hero mantiene su jerarquía normal cuando cabe en una fila. Si
// no cabe, se compacta un paso medido para compensar la segunda línea sin
// convertirlo en un estilo distinto. La medición se hace con una copia invisible
// sin saltos de línea: el h1 visible sigue usando `text-balance` para repartir
// bien las palabras cuando finalmente se parte.
export default function DetailsHeroTitle({ children }) {
  const titleRef = useRef(null);
  const measureRef = useRef(null);
  const [isCompact, setIsCompact] = useState(false);

  const syncCompactSize = useCallback(() => {
    const titleNode = titleRef.current;
    const measureNode = measureRef.current;
    if (!titleNode || !measureNode) return;

    const availableWidth = titleNode.getBoundingClientRect().width;
    const naturalWidth = measureNode.getBoundingClientRect().width;
    const nextIsCompact = availableWidth > 0 && naturalWidth > availableWidth;

    setIsCompact((current) =>
      current === nextIsCompact ? current : nextIsCompact,
    );
  }, []);

  useLayoutEffect(() => {
    const titleNode = titleRef.current;
    if (!titleNode) return undefined;

    // En móvil el título no se ve (`hidden sm:block`): medirlo forzaba un
    // layout de la ficha entera al montarla, justo al tocar la tarjeta.
    const visibleQuery = window.matchMedia("(min-width: 640px)");
    const syncIfVisible = () => {
      if (visibleQuery.matches) syncCompactSize();
    };

    syncIfVisible();
    const observer = new ResizeObserver(syncIfVisible);
    observer.observe(titleNode);
    visibleQuery.addEventListener("change", syncIfVisible);

    let cancelled = false;
    document.fonts?.ready?.then(() => {
      if (!cancelled) syncIfVisible();
    });

    return () => {
      cancelled = true;
      observer.disconnect();
      visibleQuery.removeEventListener("change", syncIfVisible);
    };
  }, [children, syncCompactSize]);

  return (
    <h1
      ref={titleRef}
      className={`hidden sm:block font-black leading-[1] tracking-tight text-balance text-white drop-shadow-xl mb-3 ${
        isCompact
          ? "text-[2.125rem] md:text-[2.75rem] lg:text-[3.35rem]"
          : "text-4xl md:text-5xl lg:text-6xl"
      }`}
    >
      {children}
      <span
        ref={measureRef}
        aria-hidden="true"
        className="pointer-events-none absolute invisible whitespace-nowrap text-4xl md:text-5xl lg:text-6xl font-black leading-[1] tracking-tight"
      >
        {children}
      </span>
    </h1>
  );
}
