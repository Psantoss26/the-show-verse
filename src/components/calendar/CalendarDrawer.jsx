"use client";

// Panel lateral del calendario de /history y /calendar.
//
// En escritorio no es un diálogo que tape la página: sin velo y con la página
// usable detrás, para elegir días y ver cómo responde el listado. En pantallas
// anchas la página le deja su hueco (`calendarDrawerDock`), o las columnas del
// fin de semana quedarían debajo. En el teléfono ocupa toda la pantalla.
//
// Se mueve como el resto de paneles laterales (lib/ui/sectionSheetMotion): solo
// `transform`, porque un fundido sobre el panel aplanaría su cristal.

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, X } from "lucide-react";
import useModalGuard from "@/hooks/useModalGuard";
import { useIsMobile } from "@/lib/hooks/useMediaQuery";
import { DETAIL_PANEL_OPEN_EVENT } from "@/lib/ui/detailPanelEvent";
import { LIQUID_GLASS_MODAL_HEADER, LIQUID_GLASS_PANEL } from "@/lib/ui/liquidGlass";
import { SHEET_ENTER, SHEET_EXIT, SHEET_PANEL_FRAMES } from "@/lib/ui/sectionSheetMotion";

const ACCENTS = {
  emerald: { icon: "bg-emerald-500/15 text-emerald-300", focus: "focus-visible:outline-emerald-300" },
  yellow: { icon: "bg-yellow-500/15 text-yellow-300", focus: "focus-visible:outline-yellow-300" },
};

/** Clases de la raíz de la página: aparta el contenido mientras está abierto. */
export const calendarDrawerDock = (open) =>
  `transition-[padding-right] motion-reduce:transition-none ${
    open
      ? "duration-[420ms] ease-[cubic-bezier(0.32,0.72,0,1)] xl:pr-[30rem]"
      : "duration-[260ms] ease-out"
  }`;

export default function CalendarDrawer({
  open,
  onClose,
  // Otro panel del mismo lado que haya que cerrar al abrir este en escritorio.
  onDesktopOpen,
  closeOnEsc = true,
  accent = "emerald",
  children,
}) {
  const tone = ACCENTS[accent] || ACCENTS.emerald;
  const titleId = useId();
  const isMobile = useIsMobile();
  const panelRef = useRef(null);
  // Sigue montado mientras sale.
  const [present, setPresent] = useState(open);
  if (open && !present) setPresent(true);

  useModalGuard({ open, onClose, closeOnEsc, lockScroll: isMobile, closeOnBack: true });

  // La ficha rápida ocupa el mismo sitio: solo uno de los dos a la vez.
  const onCloseRef = useRef(onClose);
  const onDesktopOpenRef = useRef(onDesktopOpen);
  useEffect(() => {
    onCloseRef.current = onClose;
    onDesktopOpenRef.current = onDesktopOpen;
  });
  useEffect(() => {
    if (!open || isMobile) return undefined;
    onDesktopOpenRef.current?.();
    const close = () => onCloseRef.current?.();
    window.addEventListener(DETAIL_PANEL_OPEN_EVENT, close);
    return () => window.removeEventListener(DETAIL_PANEL_OPEN_EVENT, close);
  }, [open, isMobile]);

  // El foco entra en el panel y vuelve al botón al cerrar.
  useEffect(() => {
    if (!open) return undefined;
    const panel = panelRef.current;
    const previous = document.activeElement;
    panel?.focus({ preventScroll: true });
    return () => {
      if (panel?.contains(document.activeElement)) previous?.focus?.({ preventScroll: true });
    };
  }, [open]);

  useLayoutEffect(() => {
    if (!present) return undefined;
    const panel = panelRef.current;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let cancelled = false;
    const done = () => {
      if (!cancelled && !open) setPresent(false);
    };
    if (reduce || !panel?.animate) {
      done();
      return undefined;
    }
    const animation = panel.animate(SHEET_PANEL_FRAMES, {
      ...(open ? SHEET_ENTER : SHEET_EXIT),
      direction: open ? "normal" : "reverse",
      fill: "both",
    });
    animation.finished.then(done, () => {});
    return () => {
      cancelled = true;
      animation.cancel();
    };
  }, [open, present]);

  if (!present) return null;

  return createPortal(
    // `data-detail-modal-layer`: usar el calendario no cuenta como pulsar fuera
    // de una ficha abierta.
    <div
      data-detail-modal-layer=""
      className="pointer-events-none fixed inset-0 z-[10000] flex justify-end overflow-hidden"
      inert={open ? undefined : true}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal={isMobile ? "true" : undefined}
        aria-labelledby={titleId}
        tabIndex={-1}
        data-sv-back-panel=""
        className={`relative flex h-full w-full flex-col overflow-hidden outline-none will-change-transform md:w-[30rem] md:rounded-l-[2rem] ${open ? "pointer-events-auto" : ""} ${LIQUID_GLASS_PANEL}`}
      >
        <header
          className={`flex shrink-0 items-center gap-3 px-5 pb-4 pt-[max(1.25rem,env(safe-area-inset-top))] sm:px-6 sm:pt-6 ${LIQUID_GLASS_MODAL_HEADER}`}
        >
          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${tone.icon}`}>
            <CalendarDays className="h-5 w-5" aria-hidden="true" />
          </span>
          <h2 id={titleId} className="min-w-0 flex-1 truncate text-xl font-black leading-tight text-white">
            Calendario
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar calendario"
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/5 text-white/70 transition hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 ${tone.focus}`}
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-[max(1.5rem,var(--sv-safe-bottom,0px))] pt-4 sm:px-6">
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
}
