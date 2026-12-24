"use client";

// Calendario de /history y /calendar: panel lateral en escritorio y modal
// centrado en el teléfono.
//
// En escritorio no es un diálogo que tape la página: sin velo y con la página
// usable detrás, para elegir días y ver cómo responde el listado. En pantallas
// anchas la página le deja su hueco (`calendarDrawerDock`), o las columnas del
// fin de semana quedarían debajo. Se mueve como el resto de paneles laterales (lib/ui/sectionSheetMotion): solo
// `transform`, porque un fundido sobre el panel aplanaría su cristal.
//
// En el teléfono es un modal con velo, como los de los botones de acción de las
// fichas: nace del botón pulsado y vuelve a él (useActionModalMotion).

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, X } from "lucide-react";
import useActionModalMotion from "@/hooks/useActionModalMotion";
import useModalGuard from "@/hooks/useModalGuard";
import { useIsMobile } from "@/lib/hooks/useMediaQuery";
import { DETAIL_PANEL_OPEN_EVENT } from "@/lib/ui/detailPanelEvent";
import { LIQUID_GLASS_MODAL_HEADER, LIQUID_GLASS_PANEL } from "@/lib/ui/liquidGlass";
import { SHEET_ENTER, SHEET_EXIT, SHEET_PANEL_FRAMES } from "@/lib/ui/sectionSheetMotion";
import { useLanguage } from "@/lib/language/LanguageProvider";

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

// El foco entra en el panel al abrir y vuelve al botón al cerrar.
function usePanelFocus(open, panelRef) {
  useEffect(() => {
    if (!open) return undefined;
    const panel = panelRef.current;
    const previous = document.activeElement;
    panel?.focus({ preventScroll: true });
    return () => {
      if (panel?.contains(document.activeElement)) previous?.focus?.({ preventScroll: true });
    };
  }, [open, panelRef]);
}

function PanelContent({ titleId, tone, onClose, children }) {
  const { t } = useLanguage();
  return (
    <>
      <header
        className={`flex shrink-0 items-center gap-3 px-4 py-4 md:px-6 md:pt-6 ${LIQUID_GLASS_MODAL_HEADER}`}
      >
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${tone.icon}`}>
          <CalendarDays className="h-5 w-5" aria-hidden="true" />
        </span>
        <h2 id={titleId} className="min-w-0 flex-1 truncate text-xl font-black leading-tight text-white">
          {t("Calendario")}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={t("Cerrar calendario")}
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/5 text-white/70 transition hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 ${tone.focus}`}
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4 pt-4 md:px-6 md:pb-6">
        {children}
      </div>
    </>
  );
}

export default function CalendarDrawer(props) {
  const isMobile = useIsMobile();
  return isMobile ? <CalendarModal {...props} /> : <CalendarSidePanel {...props} />;
}

function CalendarModal({ open, onClose, closeOnEsc = true, accent = "emerald", children }) {
  const titleId = useId();
  const { present, closing, panelRef, backdropRef } = useActionModalMotion(open);

  useModalGuard({ open, onClose, closeOnEsc, lockScroll: true, closeOnBack: true });
  usePanelFocus(open, panelRef);

  if (!present) return null;

  return createPortal(
    <div
      data-detail-modal-layer=""
      className={`fixed inset-0 z-[10000] flex items-center justify-center p-4 ${closing ? "pointer-events-none" : ""}`}
      inert={closing ? true : undefined}
    >
      <div
        ref={backdropRef}
        className="absolute inset-0 bg-black/60 backdrop-blur-lg"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`sv-modal-max-h relative flex w-full max-w-md flex-col overflow-hidden rounded-[2rem] outline-none ${LIQUID_GLASS_PANEL}`}
      >
        <PanelContent titleId={titleId} tone={ACCENTS[accent] || ACCENTS.emerald} onClose={onClose}>
          {children}
        </PanelContent>
      </div>
    </div>,
    document.body,
  );
}

function CalendarSidePanel({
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
  const panelRef = useRef(null);
  // Sigue montado mientras sale.
  const [present, setPresent] = useState(open);
  if (open && !present) setPresent(true);

  useModalGuard({ open, onClose, closeOnEsc, lockScroll: false, closeOnBack: true });

  // La ficha rápida ocupa el mismo sitio: solo uno de los dos a la vez.
  const onCloseRef = useRef(onClose);
  const onDesktopOpenRef = useRef(onDesktopOpen);
  useEffect(() => {
    onCloseRef.current = onClose;
    onDesktopOpenRef.current = onDesktopOpen;
  });
  useEffect(() => {
    if (!open) return undefined;
    onDesktopOpenRef.current?.();
    const close = () => onCloseRef.current?.();
    window.addEventListener(DETAIL_PANEL_OPEN_EVENT, close);
    return () => window.removeEventListener(DETAIL_PANEL_OPEN_EVENT, close);
  }, [open]);

  usePanelFocus(open, panelRef);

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
        aria-labelledby={titleId}
        tabIndex={-1}
        data-sv-back-panel=""
        className={`relative flex h-full w-[30rem] flex-col overflow-hidden rounded-l-[2rem] outline-none will-change-transform ${open ? "pointer-events-auto" : ""} ${LIQUID_GLASS_PANEL}`}
      >
        <PanelContent titleId={titleId} tone={tone} onClose={onClose}>
          {children}
        </PanelContent>
      </div>
    </div>,
    document.body,
  );
}
