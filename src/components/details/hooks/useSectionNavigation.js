"use client";

// Menú de secciones fijado de la ficha (scroll + sticky + spy).
//
// - `STICKY_TOP`: altura a la que se fija el menú. Sale de
//   `useDetailsStickyTop`, compartido con la ficha de actor para que no puedan
//   separarse, más `--sv-safe-top` (barra de notificaciones de la app de
//   Android, ver `useSafeTopPx`).
// - SECCIÓN ACTIVA, FUERA del estado de la ficha: la cambia el scroll-spy
//   mientras el usuario arrastra. Como estado de la ficha, cada cambio
//   re-renderizaba la ficha ENTERA en mitad del gesto y el desplazamiento iba a
//   tirones. En un almacén externo solo se actualiza el menú
//   (StickySectionMenu). La instantánea de "volver atrás" se anota aquí mismo.
// - Vista lateral de una sección (details/sectionSheet), al pulsar su título:
//   también en un almacén, para que abrirla o cerrarla no repinte la ficha.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DETAILS_STICKY_TOP_DESKTOP,
  DETAILS_STICKY_TOP_MOBILE,
  useSafeTopPx,
} from "@/hooks/useDetailsStickyTop";
import { restoredValue } from "@/lib/details/detailsBackSnapshot";
import { measureWithSectionsRevealed } from "@/lib/details/touchSections";
import { createValueStore } from "@/lib/details/valueStore";
import { hasSectionSheet, openSectionSheet } from "@/lib/details/sectionSheetIds";
import {
  activeSectionFromPositions,
  sectionScrollOffset,
  shouldCorrectSectionScroll,
} from "@/lib/details/sectionNav";

export function useSectionNavigation({
  backSnapshot,
  isMobileViewport,
  sectionItems,
  contentTopRef,
}) {
  const safeTopPx = useSafeTopPx();
  const STICKY_TOP =
    (isMobileViewport ? DETAILS_STICKY_TOP_MOBILE : DETAILS_STICKY_TOP_DESKTOP) +
    safeTopPx;

  const menuStickyRef = useRef(null);
  const sectionElsRef = useRef({});
  const pendingSectionRef = useRef(null);
  const pendingSectionTimerRef = useRef(null);
  const pendingScrollEndCleanupRef = useRef(null);

  const [menuH, setMenuH] = useState(() => restoredValue(backSnapshot, "menuH", 0));

  const activeSectionStore = useMemo(
    () => createValueStore(restoredValue(backSnapshot, "activeSectionId", null)),
    [backSnapshot],
  );
  const sectionSheetStore = useMemo(() => createValueStore(null), []);
  const sectionSheetOpener = useCallback(
    (sectionId) => () => openSectionSheet(sectionSheetStore, sectionId),
    [sectionSheetStore],
  );
  const setActiveSectionId = useCallback(
    (next) => {
      activeSectionStore.set(next);
      // eslint-disable-next-line react-hooks/immutability -- la instantánea de vuelta atrás se escribe a propósito
      backSnapshot.live.activeSectionId = activeSectionStore.get();
    },
    [activeSectionStore, backSnapshot],
  );

  const registerSection = useCallback(
    (sid) => (el) => {
      if (el) sectionElsRef.current[sid] = el;
    },
    [],
  );

  useEffect(() => {
    if (!menuStickyRef.current) return;
    const el = menuStickyRef.current;
    const update = () => setMenuH(el.getBoundingClientRect().height || 0);
    update();
    const ro = new ResizeObserver(() => update());
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const clearPendingScroll = useCallback(() => {
    if (pendingScrollEndCleanupRef.current) {
      pendingScrollEndCleanupRef.current();
      pendingScrollEndCleanupRef.current = null;
    }
    if (pendingSectionTimerRef.current) {
      window.clearTimeout(pendingSectionTimerRef.current);
      pendingSectionTimerRef.current = null;
    }
  }, []);

  const scrollToSection = useCallback(
    // eslint-disable-next-line react-hooks/immutability -- la instantánea de vuelta atrás se escribe a propósito
    (sid) => {
      const el =
        sectionElsRef.current[sid] || document.getElementById(`section-${sid}`);
      if (!el) return;

      const offset = sectionScrollOffset(STICKY_TOP, menuH);
      // Las secciones fuera de la pantalla pueden no estar maquetadas en táctil
      // y medir un alto antiguo: se revelan mientras se mide.
      const y = measureWithSectionsRevealed(
        el,
        () => window.scrollY + el.getBoundingClientRect().top - offset,
      );

      clearPendingScroll();
      pendingSectionRef.current = sid;
      setActiveSectionId(sid);

      const releasePending = () => {
        if (pendingSectionRef.current === sid) {
          pendingSectionRef.current = null;
          setActiveSectionId((prev) => (prev === sid ? prev : sid));
        }
        clearPendingScroll();
      };

      // Las secciones de ENCIMA pueden terminar de pintarse mientras la página
      // baja (rejillas, imágenes, bloques diferidos) y empujar el destino: con
      // un solo scrollTo el usuario se quedaba a cientos de píxeles de la
      // sección. Al acabar cada desplazamiento se vuelve a medir y, si se ha
      // movido, se corrige (ver `shouldCorrectSectionScroll`).
      const settle = (attempt) => {
        clearPendingScroll();
        if (pendingSectionRef.current !== sid) return;
        const drift = el.getBoundingClientRect().top - offset;
        const atBottom =
          window.scrollY + window.innerHeight >=
          document.documentElement.scrollHeight - 2;
        if (shouldCorrectSectionScroll({ attempt, drift, atBottom })) {
          arm(attempt + 1);
          window.scrollTo({
            top: Math.max(0, window.scrollY + drift),
            behavior: "smooth",
          });
          return;
        }
        releasePending();
      };

      const arm = (attempt) => {
        const onEnd = () => settle(attempt);
        // Si el usuario toma el control (rueda, toque, teclado), se acabó
        // corregir: no se pelea con su scroll.
        const onUser = () => releasePending();
        const userEvents = ["wheel", "touchstart", "keydown"];
        window.addEventListener("scrollend", onEnd, { once: true });
        userEvents.forEach((type) =>
          window.addEventListener(type, onUser, { once: true, passive: true }),
        );
        pendingScrollEndCleanupRef.current = () => {
          window.removeEventListener("scrollend", onEnd);
          userEvents.forEach((type) => window.removeEventListener(type, onUser));
        };
        pendingSectionTimerRef.current = window.setTimeout(onEnd, 1800);
      };

      arm(0);
      window.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
    },
    [menuH, STICKY_TOP, setActiveSectionId, clearPendingScroll],
  );

  // Con una vista lateral abierta: una sección con vista cambia de panel; otra
  // cierra el panel y desplaza la página cuando ya no está bloqueada.
  const onSectionMenuChange = useCallback(
    (sid) => {
      if (!sectionSheetStore.get()) {
        scrollToSection(sid);
        return;
      }
      if (hasSectionSheet(sid)) {
        openSectionSheet(sectionSheetStore, sid);
        return;
      }
      sectionSheetStore.set(null);
      requestAnimationFrame(() => scrollToSection(sid));
    },
    [sectionSheetStore, scrollToSection],
  );

  // Scroll-spy: posiciones en coordenadas de documento cacheadas (nunca se
  // mide cada sección en cada fotograma); ResizeObserver y MutationObserver
  // las invalidan cuando contenido asíncrono o el marcador cambian el diseño.
  // eslint-disable-next-line react-hooks/immutability -- la instantánea de vuelta atrás se escribe a propósito
  useEffect(() => {
    if (typeof window === "undefined") return;
    let raf = 0;
    let geometryDirty = true;
    let positions = [];

    const getSectionElements = () =>
      (sectionItems || [])
        .map((x) => x?.id)
        .filter(Boolean)
        .map((sid) => ({
          id: sid,
          el:
            sectionElsRef.current[sid] ||
            document.getElementById(`section-${sid}`),
        }))
        .filter((item) => item.el);

    const updateActiveSection = () => {
      raf = 0;
      if (geometryDirty) {
        geometryDirty = false;
        const scrollY = window.scrollY;
        positions = getSectionElements().map(({ id, el }) => ({
          id,
          top: scrollY + el.getBoundingClientRect().top,
        }));
      }
      if (!positions.length) return;

      const pendingId = pendingSectionRef.current;
      if (pendingId) {
        setActiveSectionId((prev) => (prev === pendingId ? prev : pendingId));
        return;
      }

      const next = activeSectionFromPositions(
        positions,
        window.scrollY,
        sectionScrollOffset(STICKY_TOP, menuH),
      );
      setActiveSectionId((prev) => (prev === next ? prev : next));
    };

    const requestUpdate = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(updateActiveSection);
    };
    const invalidateGeometry = () => {
      geometryDirty = true;
      requestUpdate();
    };
    const observer = new ResizeObserver(invalidateGeometry);
    const container = contentTopRef.current;
    if (container) observer.observe(container);
    const observeSections = () => {
      getSectionElements().forEach(({ el }) => observer.observe(el));
      invalidateGeometry();
    };
    const mutations = new MutationObserver(observeSections);
    if (container) mutations.observe(container, { childList: true, subtree: true });
    observeSections();
    window.addEventListener("scroll", requestUpdate, { passive: true });
    window.addEventListener("resize", invalidateGeometry);

    return () => {
      observer.disconnect();
      mutations.disconnect();
      if (raf) window.cancelAnimationFrame(raf);
      window.removeEventListener("scroll", requestUpdate);
      window.removeEventListener("resize", invalidateGeometry);
      clearPendingScroll();
    };
  }, [sectionItems, menuH, STICKY_TOP, setActiveSectionId, contentTopRef, clearPendingScroll]);

  return {
    STICKY_TOP,
    menuStickyRef,
    menuH,
    activeSectionStore,
    sectionSheetStore,
    sectionSheetOpener,
    registerSection,
    onSectionMenuChange,
  };
}
