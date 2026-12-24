"use client";

import { useLanguage } from "@/lib/language/LanguageProvider";
import { msg } from "@/lib/language/translate";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { History, RefreshCw, X } from "lucide-react";
import useActionModalMotion from "@/hooks/useActionModalMotion";
import useModalGuard from "@/hooks/useModalGuard";
import useHeldWhileOpen from "@/hooks/useHeldWhileOpen";
import ModalTitleIcon from "@/components/details/ModalTitleIcon";
import { LIQUID_GLASS_PANEL, LIQUID_GLASS_MODAL_HEADER } from "@/lib/ui/liquidGlass";

const KINDS = {
  rss: {
    title: msg("Traer de Letterboxd"),
    Icon: RefreshCw,
    text: msg("Se leen las últimas entradas de tu diario de Letterboxd y se añade a tu cuenta solo lo que aún no tienes."),
  },
  full: {
    title: msg("Traer de Letterboxd"),
    Icon: History,
    text: msg("Se importa tu exportación completa de Letterboxd y se añade a tu cuenta solo lo que aún no tienes."),
  },
};

const COUNTS = [
  ["history", msg("visionado nuevo"), msg("visionados nuevos")],
  ["ratings", msg("puntuación"), msg("puntuaciones")],
  ["favorites", msg("favorita"), msg("favoritas")],
  ["watchlist", msg("pendiente"), msg("pendientes")],
  ["reviews", msg("reseña"), msg("reseñas")],
];

/**
 * Aviso antes de sincronizar Letterboxd desde Ajustes: qué va a ocurrir y qué
 * entraría (simulado antes, sin escribir nada). Mismo diseño que la
 * confirmación de quitar de favoritos (ListToggleConfirmModal).
 *
 * `kind`: "rss" («Traer ahora» sin extensión) | "full" (con extensión: todo el historial).
 * `preview`: { history, ratings, favorites, watchlist, reviews, titleCount,
 * titles: [{ tmdbId, mediaType, title }], missing }.
 */
export default function LetterboxdSyncConfirmModal({
  open,
  kind: kindProp = "rss",
  username: usernameProp = "",
  preview: previewProp = null,
  onConfirm,
  onClose,
}) {
  const { t, locale } = useLanguage();
  const n = (value) => Number(value || 0).toLocaleString(locale);
  const [portalReady, setPortalReady] = useState(false);
  useEffect(() => setPortalReady(true), []);
  useModalGuard({ open, onClose, closeOnBack: true });
  // Durante la salida se pinta lo que había al cerrar (el padre limpia la simulación).
  const { kind, username, preview } = useHeldWhileOpen(
    { kind: kindProp, username: usernameProp, preview: previewProp },
    open,
  );

  const actionMotion = useActionModalMotion(open);
  if (!actionMotion.present || !portalReady) return null;

  const config = KINDS[kind] || KINDS.rss;
  const counts = COUNTS.filter(([key]) => Number(preview?.[key]) > 0).map(
    ([key, one, many]) => `${n(preview[key])} ${Number(preview[key]) === 1 ? t(one) : t(many)}`,
  );
  const titles = Array.isArray(preview?.titles) ? preview.titles.filter((item) => item?.title) : [];
  const titleCount = Number(preview?.titleCount || 0);
  const more = Math.max(0, titleCount - titles.length);
  const missing = Array.isArray(preview?.missing) ? preview.missing.length : 0;
  const nothing = counts.length === 0;
  const titleId = `letterboxd-sync-confirm-title-${kind}`;
  const textId = `letterboxd-sync-confirm-text-${kind}`;

  return createPortal(
    <div
      data-detail-modal-layer=""
      className={`fixed inset-0 z-[10060] flex items-center justify-center p-4${actionMotion.closing ? " pointer-events-none" : ""}`}
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div
        ref={actionMotion.backdropRef}
        className="absolute inset-0 bg-black/60 backdrop-blur-lg"
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={textId}
        ref={actionMotion.panelRef}
        className={`relative flex max-h-[calc(100dvh-2rem)] w-full max-w-sm flex-col overflow-hidden rounded-[2rem] ${LIQUID_GLASS_PANEL}`}
      >
        <div className={`flex w-full shrink-0 items-center justify-between gap-3 ${LIQUID_GLASS_MODAL_HEADER} p-6`}>
          <div className="flex min-w-0 items-center gap-3">
            <ModalTitleIcon icon={config.Icon} tone="green" />
            <div className="min-w-0">
              <h2
                id={titleId}
                className="bg-gradient-to-r from-white to-zinc-400 bg-clip-text text-xl font-black text-transparent"
              >
                {t(config.title)}
              </h2>
              {username ? (
                <p className="mt-1 truncate text-xs font-medium uppercase tracking-wide text-zinc-500">{t("Letterboxd · {username}", { username })}
                </p>
              ) : null}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/5 text-white/70 shadow-sm transition hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-yellow-400"
            aria-label={t("Cerrar")}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 overflow-y-auto px-6 pb-6 pt-5">
          <div id={textId} className="space-y-3 text-sm leading-relaxed text-zinc-300">
            <p>{t(config.text)}</p>
            {nothing ? (
              <p className="font-bold text-white">{t("No hay nada nuevo: no se añadirá ningún título.")}</p>
            ) : (
              <p>
                <span className="font-bold text-white">{t("Se añadirá:")} </span>
                {counts.length === 1 ? counts[0] : t("{items} y {last}", { items: counts.slice(0, -1).join(", "), last: counts.at(-1) })}.
              </p>
            )}
            <p className="text-xs text-zinc-500">
              {t("Lo que ya tienes no se modifica: las películas ya vistas aquí no reciben visionados de Letterboxd y tus notas y reseñas se respetan.")}
            </p>
          </div>

          {titles.length ? (
            <div className="mt-4">
              <p className="text-[11px] font-bold uppercase tracking-wide text-zinc-500">
                {titleCount === 1 ? t("1 título con novedades") : t("{count} títulos con novedades", { count: n(titleCount) })}
              </p>
              <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto pr-1 text-sm text-white/90">
                {titles.map((item) => (
                  <li key={`${item.mediaType}:${item.tmdbId}`} className="truncate">
                    {item.title}
                    {item.mediaType === "tv" ? <span className="text-zinc-500"> {t("· serie")}</span> : null}
                  </li>
                ))}
                {more ? <li className="text-zinc-500">{t("y {count} más", { count: n(more) })}</li> : null}
              </ul>
            </div>
          ) : null}

          {missing ? (
            <p className="mt-3 text-xs text-amber-300/90">
              {missing === 1
                ? t("1 película no se encontró en TMDb y se quedará fuera.")
                : t("{count} películas no se encontraron en TMDb y se quedarán fuera.", { count: n(missing) })}
            </p>
          ) : null}

          <div className="mt-5 flex gap-2 border-t border-white/10 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-2xl bg-white/[0.08] bg-gradient-to-b from-white/[0.16] to-white/[0.04] py-3 text-xs font-bold uppercase tracking-wide text-white/90 shadow-sm backdrop-blur-xl transition hover:bg-white/[0.14] hover:text-white active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70"
            >
              {t("Cancelar")}
            </button>
            <button
              type="button"
              data-online-only="true"
              onClick={onConfirm}
              autoFocus
              className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-emerald-500/85 bg-gradient-to-b from-emerald-400/90 to-emerald-600/90 py-3 text-xs font-bold uppercase tracking-wide text-white shadow-[0_0_18px_rgba(16,185,129,0.35),inset_0_1px_1px_rgba(255,255,255,0.25)] transition hover:from-emerald-400 hover:to-emerald-500 active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300"
            >
              {nothing ? t("Sincronizar") : t("Añadir")}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
