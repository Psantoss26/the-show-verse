"use client";

// Controles de la galería «Portadas y fondos» de la ficha: filtros
// de resolución e idioma, menú de resolución, cuántas imágenes se precargan, si
// la fila ya está lista y la barra de pestañas de escritorio (pastilla que se
// desliza y controles que se recolocan con FLIP). Los valores que se
// restauran al volver atrás salen de `backSnapshot`.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { restoredValue } from "@/lib/details/detailsBackSnapshot";
import { createControlsFlip, placeTabPill } from "@/lib/details/artworkRowTransition";

const GALLERY_LANGUAGES = ["es", "en"];

export default function useArtworkGalleryControls({
  artLanguage,
  backSnapshot,
  activeImagesTab,
  setActiveImagesTab,
}) {
  // Filtro de resolución: all | 720p | 1080p | 2k | 4k
  const [imagesResFilter, setImagesResFilter] = useState(() =>
    restoredValue(backSnapshot, "imagesResFilter", "all"),
  );
  // Botones ES/EN marcados. Hasta tocar uno (`null`), solo el del idioma activo
  // de las portadas.
  const [chosenLanguages, setChosenLanguages] = useState(() =>
    restoredValue(backSnapshot, "chosenLanguages", null),
  );
  const artworkLanguages = useMemo(
    () => chosenLanguages ?? GALLERY_LANGUAGES.filter((code) => code === artLanguage),
    [chosenLanguages, artLanguage],
  );
  const toggleArtworkLanguage = (code) =>
    setChosenLanguages(
      artworkLanguages.includes(code)
        ? artworkLanguages.filter((item) => item !== code)
        : [...artworkLanguages, code],
    );
  // Imágenes que se cargan con prioridad (las que caben en la fila).
  const [artworkPreloadCount, setArtworkPreloadCount] = useState(() =>
    restoredValue(backSnapshot, "artworkPreloadCount", 4),
  );
  // La fila ya tiene sus primeras imágenes y se enseña (ver ArtworkRowSwap).
  const [artworkRowReady, setArtworkRowReady] = useState(() =>
    restoredValue(backSnapshot, "artworkRowReady", false),
  );

  // Envoltorio de la sección: el clic fuera cierra los menús y la ficha lo
  // observa para pedir la selección guardada al acercarse.
  const artworkControlsWrapRef = useRef(null);

  // -- Menú de resolución --
  const [resMenuOpen, setResMenuOpen] = useState(false);
  const resMenuRef = useRef(null);
  // ¿Hay algo que cerrar? El cierre al pulsar fuera escucha TODOS los
  // `mousedown` de la página: cerrar lo ya cerrado volvía a ejecutar la ficha
  // entera en cada clic (p. ej. al alternar póster ↔ backdrop, justo antes del
  // morph).
  const artworkMenusOpenRef = useRef(false);
  useEffect(() => {
    artworkMenusOpenRef.current = resMenuOpen;
  }, [resMenuOpen]);

  // Escape o clic/toque fuera del envoltorio cierran el menú.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") setResMenuOpen(false);
    };
    const onDown = (e) => {
      if (!artworkMenusOpenRef.current) return;
      const wrap = artworkControlsWrapRef.current;
      if (wrap && !wrap.contains(e.target)) setResMenuOpen(false);
    };

    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown, { passive: true });
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
    };
  }, []);

  // Clic fuera del propio menú (dentro de la sección) también lo cierra.
  useEffect(() => {
    if (!resMenuOpen) return undefined;
    const onDown = (e) => {
      if (!resMenuRef.current) return;
      if (!resMenuRef.current.contains(e.target)) setResMenuOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [resMenuOpen]);

  // Cambiar de pestaña cierra el menú.
  useEffect(() => {
    setResMenuOpen(false);
  }, [activeImagesTab]);

  // Barra de filtros (escritorio): la pastilla de la pestaña activa se
  // desliza entre botones y, al cambiar de tipo, los controles que se mueven
  // (ES/EN solo existe en Portada, Backdrop y Logo) se deslizan a su sitio en
  // vez de saltar (FLIP: `capture` antes, `play` tras pintar).
  const artworkControlsBarRef = useRef(null);
  const artworkTabsRef = useRef(null);
  const artworkTabPillRef = useRef(null);
  const [artworkControlsFlip] = useState(createControlsFlip);
  const artworkTabPillPlacedRef = useRef(false);

  const selectArtworkTab = (tab) => {
    if (tab === activeImagesTab) return;
    artworkControlsFlip.capture(artworkControlsBarRef.current);
    // La pastilla sale ya, en el clic: el render de la ficha que sigue (~50 ms)
    // no la retrasa.
    placeTabPill(
      artworkTabPillRef.current,
      artworkTabsRef.current?.querySelector(`[data-artwork-tab="${tab}"]`),
    );
    setActiveImagesTab(tab);
  };

  useLayoutEffect(() => {
    artworkControlsFlip.play(artworkControlsBarRef.current);
    const button = artworkTabsRef.current?.querySelector(
      `[data-artwork-tab="${activeImagesTab}"]`,
    );
    placeTabPill(artworkTabPillRef.current, button, {
      animate: artworkTabPillPlacedRef.current,
    });
    if (button?.offsetWidth) artworkTabPillPlacedRef.current = true;
  }, [activeImagesTab, artworkControlsFlip]);

  // La sección se monta al acercarse (después del efecto de arriba) y, oculta
  // en el móvil (`hidden sm:flex`), mide 0: la pastilla se coloca al montar la
  // barra y cada vez que cambia de tamaño, sin animar.
  const artworkTabsObserverRef = useRef(null);
  const setArtworkTabsNode = useCallback((node) => {
    artworkTabsRef.current = node;
    artworkTabsObserverRef.current?.disconnect();
    artworkTabsObserverRef.current = null;
    if (!node) return;
    const place = () => {
      const button = node.querySelector('[data-artwork-tab][aria-pressed="true"]');
      placeTabPill(artworkTabPillRef.current, button, { animate: false });
      if (button?.offsetWidth) artworkTabPillPlacedRef.current = true;
    };
    place();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(place);
    observer.observe(node);
    artworkTabsObserverRef.current = observer;
  }, []);

  return {
    imagesResFilter,
    setImagesResFilter,
    chosenLanguages,
    artworkLanguages,
    toggleArtworkLanguage,
    artworkPreloadCount,
    setArtworkPreloadCount,
    artworkRowReady,
    setArtworkRowReady,
    resMenuOpen,
    setResMenuOpen,
    resMenuRef,
    artworkControlsWrapRef,
    artworkControlsBarRef,
    artworkTabPillRef,
    setArtworkTabsNode,
    selectArtworkTab,
  };
}
