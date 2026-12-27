"use client";
import { useServerOnline } from "@/context/ServerStatusContext";
import { LIQUID_GLASS_PANEL, LIQUID_GLASS_MODAL_HEADER } from "@/lib/ui/liquidGlass";

import { useEffect, useMemo, useState } from "react";
import useActionModalMotion from "@/hooks/useActionModalMotion";
import useModalGuard from "@/hooks/useModalGuard";
import CalendarPickerModal from "@/components/trakt/CalendarPickerModal";
import ListToggleConfirmModal from "@/components/details/ListToggleConfirmModal";
import {
  completeLocalProgress,
  dismissLocalProgress,
  findLocalProgress,
  getLocalInProgress,
} from "@/lib/api/progressClient";
import { detectionPlatformLabel } from "@/lib/api/detectionsClient";
import { platformIcon } from "@/lib/notifications/alerts";
import OptimizedImage from "@/components/ui/OptimizedImage";
import { cacheAddHistory, clearWatchDerivedCaches } from "@/lib/userLists/optimisticListCache";
import {
  X,
  Plus,
  Pencil,
  Trash2,
  ExternalLink,
  Loader2,
  CalendarDays,
  Check,
  Clock,
  History,
  Eye,
  Hourglass,
} from "lucide-react";
import ModalTitleIcon from "@/components/details/ModalTitleIcon";
import { useLanguage } from "@/lib/language/LanguageProvider";
import { activeLanguage, tr } from "@/lib/language/activeLanguage";

// --- Helpers de Fecha (Mismos que tenías) ---
const todayYmd = () => new Date().toISOString().slice(0, 10);

const isoToYmd = (iso) => {
  if (!iso) return "";
  return String(iso).slice(0, 10);
};

const ymdToDate = (ymd) => {
  if (!ymd) return null;
  const [y, m, d] = String(ymd)
    .split("-")
    .map((x) => Number(x));
  if (!y || !m || !d) return null;
  const dt = new Date(y, m - 1, d);
  return Number.isNaN(dt.getTime()) ? null : dt;
};

const formatYmdHuman = (ymd, { tmdb } = activeLanguage()) => {
  const d = ymdToDate(ymd);
  if (!d) return "—";
  try {
    return d.toLocaleDateString(tmdb, {
      weekday: "short",
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  } catch {
    return ymd;
  }
};

const formatFullWatched = (iso, { tmdb } = activeLanguage()) => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);

  const date = new Intl.DateTimeFormat(tmdb, {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(d);

  const time = new Intl.DateTimeFormat(tmdb, {
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
  return { date, time, full: `${date} · ${time}` };
};

const relativeTime = (iso, { tmdb } = activeLanguage()) => {
  const diffMs = new Date(iso).getTime() - Date.now();
  if (!Number.isFinite(diffMs)) return "";
  const relative = new Intl.RelativeTimeFormat(tmdb, { numeric: "auto" });
  const minutes = Math.round(diffMs / 60_000);
  if (Math.abs(minutes) < 60) return relative.format(minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return relative.format(hours, "hour");
  return relative.format(Math.round(hours / 24), "day");
};

const remainingLabel = (runtimeSeconds, positionSeconds, { t } = activeLanguage()) => {
  const left = Math.round((Number(runtimeSeconds) - Number(positionSeconds)) / 60);
  if (!Number.isFinite(left) || left <= 0 || !(Number(runtimeSeconds) > 0)) return "";
  if (left < 60) return t("Quedan {left} min", { left });
  const hours = Math.floor(left / 60);
  const mins = left % 60;
  return mins ? t("Quedan {hours} h {mins} min", { hours, mins }) : t("Quedan {hours} h", { hours });
};

// Entrada de "Continuar viendo" del título: lo que se está viendo y aún no cuenta
// como visto. Se puede dar por visto (pasa al historial, como al llegar al 90 %)
// o quitar, sin ir a la página "Continuar viendo".
function ProgressEntry({ progress, busy, disabled, error, onComplete, onRemove }) {
  const language = useLanguage();
  const { t } = language;
  const pct = Math.round(Math.min(1, Math.max(0, Number(progress.percent) || 0)) * 100);
  // Con logo de la plataforma, el logo ocupa el hueco del icono y el nombre
  // sobra en el texto; sin logo, icono propio y nombre en el texto.
  const platformName = progress.platform ? detectionPlatformLabel({ platform: progress.platform }) : null;
  const platformSrc = progress.platform ? platformIcon(progress.platform) : null;
  const details = [
    platformSrc ? null : platformName,
    remainingLabel(progress.runtimeSeconds, progress.positionSeconds, language),
    progress.updatedAt ? relativeTime(progress.updatedAt, language) : null,
  ].filter(Boolean);
  return (
    <div className="rounded-3xl bg-emerald-500/10 p-4 shadow-md backdrop-blur-xl">
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          {platformSrc ? (
            <OptimizedImage
              src={platformSrc}
              alt={platformName || ""}
              title={platformName || undefined}
              width={40}
              height={40}
              className="h-10 w-10 shrink-0 rounded-2xl object-contain shadow-[0_2px_8px_rgba(0,0,0,0.45)]"
            />
          ) : (
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-200 backdrop-blur-md">
              <Hourglass className="h-5 w-5" aria-hidden="true" />
            </div>
          )}
          <div className="min-w-0">
            <div className="text-base font-extrabold leading-tight tracking-tight text-white sm:text-lg">
              {t("En curso ·")}{" "}{pct} %
            </div>
            {details.length > 0 && (
              <div className="mt-0.5 truncate text-xs text-white/55">{details.join(" · ")}</div>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            data-online-only="true"
            type="button"
            onClick={onComplete}
            disabled={disabled}
            className="rounded-full p-2 text-white/55 transition hover:bg-emerald-500/15 hover:text-emerald-300 disabled:opacity-50"
            aria-label={t("Marcar como visto")}
            title={t("Marcar como visto")}
          >
            {busy === "complete" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
          </button>
          <button
            data-online-only="true"
            type="button"
            onClick={onRemove}
            disabled={disabled}
            className="rounded-full p-2 text-white/55 transition hover:bg-red-500/15 hover:text-red-300 disabled:opacity-50"
            aria-label={t("Quitar de Continuar viendo")}
            title={t("Quitar de Continuar viendo")}
          >
            {busy === "remove" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
          </button>
        </div>
      </div>
      <div
        className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-label={t("Progreso de reproducción")}
      >
        <div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} />
      </div>
      {error && (
        <p role="alert" className="mt-2 text-xs text-red-300">
          {t(error)}
        </p>
      )}
    </div>
  );
}

const pickHistoryId = (h) => h?.id ?? h?.historyId ?? h?.history_id ?? null;
const pickWatchedAt = (h) =>
  h?.watched_at ?? h?.watchedAt ?? h?.watchedAtIso ?? null;

// ----------------------------
// Componente Principal
// ----------------------------
export default function TraktWatchedModal({
  open,
  onClose,
  traktUrl,
  plays,
  history,
  onAddPlay,
  onUpdatePlay,
  onRemovePlay,
  busy,
  busyKey,
  // Título cuya entrada de "Continuar viendo" se muestra y gestiona aquí:
  // { tmdbId, mediaType: 'movie' | 'tv', season?, episode? } (episodio concreto).
  progressTarget = null,
  // Aviso a la ficha: { type: 'completed', historyItem } | { type: 'removed' }.
  onProgressChange,
}) {
  const language = useLanguage();
  const { t } = language;
  const serverOnline = useServerOnline();
  const isBusy = !!(busy || busyKey);

  // La entrada se guarda con la clave de su título y NO se vacía al cerrar: el
  // modal sigue pintado durante su animación de salida y, si se quitaba aquí,
  // el recuadro de «Continuar viendo» desaparecía de golpe a mitad del cierre.
  // Al abrir otro título no se enseña la del anterior (otra clave).
  const [progressEntry, setProgressEntry] = useState({ key: null, value: null });
  const [progressBusy, setProgressBusy] = useState(""); // "" | "complete" | "remove"
  const [progressError, setProgressError] = useState("");
  const targetTmdbId = progressTarget?.tmdbId ?? null;
  const targetMediaType = progressTarget?.mediaType ?? null;
  const targetSeason = progressTarget?.season ?? null;
  const targetEpisode = progressTarget?.episode ?? null;
  const progressKey = targetTmdbId && targetMediaType
    ? `${targetMediaType}:${targetTmdbId}:${targetSeason ?? ""}:${targetEpisode ?? ""}`
    : null;
  const progress = !open || progressEntry.key === progressKey ? progressEntry.value : null;
  const setProgress = (value) => setProgressEntry((entry) => ({ ...entry, value }));

  useEffect(() => {
    if (!open) return undefined;
    setProgressError("");
    if (!progressKey) {
      setProgressEntry({ key: null, value: null });
      return undefined;
    }
    let abort = false;
    getLocalInProgress().then((rows) => {
      if (abort) return;
      setProgressEntry({
        key: progressKey,
        value: findLocalProgress(rows, {
          tmdbId: targetTmdbId,
          mediaType: targetMediaType,
          season: targetSeason,
          episode: targetEpisode,
        }),
      });
    });
    return () => {
      abort = true;
    };
  }, [open, progressKey, targetTmdbId, targetMediaType, targetSeason, targetEpisode]);

  const runProgressAction = async (action) => {
    const id = progress?.id;
    if (!id || progressBusy || !serverOnline) return;
    setProgressBusy(action);
    setProgressError("");
    const result = action === "complete" ? await completeLocalProgress(id) : await dismissLocalProgress(id);
    setProgressBusy("");
    if (!result) {
      setProgressError(
        action === "complete"
          ? t("No se pudo marcar como visto. Inténtalo de nuevo.")
          : t("No se pudo quitar de Continuar viendo. Inténtalo de nuevo."),
      );
      return;
    }
    clearWatchDerivedCaches();
    // Igual que en "Continuar viendo": el alta optimista del Historial solo sabe
    // de títulos, así que los episodios se verán al recargar el Historial.
    if (action === "complete" && progress.mediaType === "movie") {
      cacheAddHistory({
        type: "movie",
        tmdbId: progress.tmdbId,
        watchedAt: result.watchedAt,
        title: progress.title,
        posterPath: progress.posterPath,
        historyId: result.id,
      });
    }
    setProgress(null);
    onProgressChange?.(action === "complete" ? { type: "completed", historyItem: result } : { type: "removed" });
  };

  // Hooks y lógica (igual que antes)
  const items = useMemo(() => {
    const arr = Array.isArray(history) ? history : [];
    return arr
      .map((h) => {
        const id = pickHistoryId(h);
        const watchedAt = pickWatchedAt(h);
        if (!id || !watchedAt) return null;
        return { id, watchedAt };
      })
      .filter(Boolean)
      .sort((a, b) => new Date(b.watchedAt) - new Date(a.watchedAt));
  }, [history]);

  const [newDate, setNewDate] = useState(todayYmd());
  const [editingId, setEditingId] = useState(null);
  const [editDate, setEditDate] = useState(todayYmd());
  const [calOpen, setCalOpen] = useState(false);
  const [calTarget, setCalTarget] = useState("new"); // 'new' | 'edit'
  const [confirmRemove, setConfirmRemove] = useState(null); // { id, date } del visionado a eliminar

  // Bloqueo de scroll de fondo + cierre con Escape
  useModalGuard({ open, onClose, closeOnBack: true });

  useEffect(() => {
    if (!open) return;
    setNewDate(todayYmd());
    setEditingId(null);
    setEditDate(todayYmd());
    setCalOpen(false);
    setCalTarget("new");
    setConfirmRemove(null);
  }, [open]);

  const actionMotion = useActionModalMotion(open);
  if (!actionMotion.present) return null;

  // Handlers
  const startEdit = (id, watchedAtIso) => {
    setEditingId(id);
    setEditDate(isoToYmd(watchedAtIso) || todayYmd());
  };
  const stopEdit = () => {
    setEditingId(null);
    setEditDate(todayYmd());
  };
  const openCalendarForNew = () => {
    setCalTarget("new");
    setCalOpen(true);
  };
  const openCalendarForEdit = () => {
    setCalTarget("edit");
    setCalOpen(true);
  };
  const onPickCalendar = (ymd) => {
    if (!ymd) return;
    if (calTarget === "edit") setEditDate(ymd);
    else setNewDate(ymd);
    setCalOpen(false);
  };
  const doAdd = async () => {
    if (!newDate || isBusy || !serverOnline) return;
    await onAddPlay?.(newDate);
    setNewDate(todayYmd());
  };
  const doSaveEdit = async () => {
    if (!editingId || !editDate || isBusy || !serverOnline) return;
    await onUpdatePlay?.(editingId, editDate);
    stopEdit();
  };
  // La papelera abre la MISMA confirmación que quitar un título de favoritos
  // (ListToggleConfirmModal); el borrado ocurre al confirmar.
  const doRemove = async () => {
    const id = confirmRemove?.id;
    setConfirmRemove(null);
    if (!id || isBusy || !serverOnline) return;
    await onRemovePlay?.(id);
    if (editingId === id) stopEdit();
  };

  return (
    <div className={`fixed inset-0 z-[10050] flex items-center justify-center p-4 sm:p-6${actionMotion.closing ? " pointer-events-none" : ""}`}>
      {/* Backdrop con Blur y Fade */}
      <div
        ref={actionMotion.backdropRef}
        className="absolute inset-0 bg-black/60 backdrop-blur-lg"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Modal Container */}
      <div
        ref={actionMotion.panelRef}
        className={`relative flex sv-modal-max-h w-full max-w-md flex-col overflow-hidden rounded-[2rem] ${LIQUID_GLASS_PANEL}`}
        role="dialog"
        aria-modal="true"
        aria-label={t("Historial de visionados")}
      >
        {/* Header Premium */}
        <div className={`relative z-10 flex items-start justify-between px-6 py-5 sm:px-7 ${LIQUID_GLASS_MODAL_HEADER}`}>
          <div className="flex min-w-0 items-start gap-3">
            <ModalTitleIcon icon={Eye} tone="green" />
            <div className="min-w-0">
              <h3 className="text-xl font-black text-white drop-shadow-md">
                {t("Historial de Visionado")}
              </h3>
              <div className="flex items-center gap-2 mt-1">
                {/* Indicador de nº de vistas: sin aro. El tinte, el color del
                    texto y el check ya lo identifican; el contorno solo repetía
                    esa información dibujando un canto. */}
                <span className="flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-200 backdrop-blur-md">
                  <Check className="w-3 h-3" />
                  {plays ? t("{plays} Vistas", { plays }) : t("Sin ver")}
                </span>
                {progress && (
                  <span className="flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-200 backdrop-blur-md">
                    <Hourglass className="h-3 w-3" aria-hidden="true" />
                    {t("En curso")}
                  </span>
                )}
                {traktUrl && (
                  <a
                    href={traktUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-1 text-[10px] font-bold text-white/50 transition hover:text-white"
                  >
                    Trakt <ExternalLink className="w-2.5 h-2.5" />
                  </a>
                )}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/5 text-white/70 shadow-sm transition hover:bg-white/10 hover:text-white"
            aria-label={t("Cerrar (Esc)")}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Entre la cabecera y «Registrar nueva vista» quedan 24 px, lo mismo
            que el margen lateral: el `py-5` de la cabecera y 4 px del cuerpo.
            El cuerpo sube 32 px por debajo de la cabecera (`-mt-8`, que es casi
            transparente y va encima con `z-10` para sus clics) y los compensa
            con `pt-9`: así el halo del recuadro, que sobresale por arriba,
            cabe dentro del área con scroll en vez de cortarse en una línea
            recta. La máscara funde esa franja de 32 px: el halo se apaga sin
            borde y el contenido desplazado se desvanece bajo el título. */}
        <div className="sv-modal-scroll-fade [--sv-modal-fade-floor:2rem] -mt-8 flex-1 overflow-y-auto p-6 pt-9 space-y-8">
          {/* SECCIÓN 1: AÑADIR NUEVO (Hero Section) */}
          <div className="relative group">
            <div className="absolute -inset-2 rounded-3xl bg-gradient-to-b from-emerald-400/15 to-transparent opacity-0 blur-lg transition duration-500 group-hover:opacity-100" />
            <div className="relative flex flex-col gap-3 rounded-3xl bg-white/5 p-4 shadow-lg backdrop-blur-xl">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-white/60">
                  {t("Registrar nueva vista")}
                </span>
                {isBusy && (
                  <Loader2 className="w-4 h-4 text-emerald-300 animate-spin" />
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={openCalendarForNew}
                  disabled={isBusy || !serverOnline}
                  className="flex flex-1 items-center gap-3 rounded-2xl bg-white/5 px-4 py-3 text-left backdrop-blur-md shadow-sm transition hover:bg-white/10 disabled:opacity-50"
                >
                  <CalendarDays className="w-5 h-5 text-emerald-200/80" />
                  <div>
                    <div className="text-xs font-medium text-white/45">
                      {t("Fecha")}
                    </div>
                    <div className="text-sm font-bold text-white">
                      {formatYmdHuman(newDate, language)}
                    </div>
                  </div>
                </button>

                <button data-online-only="true"
                  type="button"
                  onClick={doAdd}
                  disabled={isBusy || !serverOnline}
                  className="flex h-[60px] w-[60px] shrink-0 items-center justify-center rounded-full border border-emerald-200/30 bg-emerald-400/90 font-extrabold text-black shadow-[0_10px_30px_-10px_rgba(52,211,153,0.65)] transition-all hover:bg-emerald-300 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
                  aria-label={t("Añadir visionado")}
                >
                  <Plus className="w-6 h-6" />
                </button>
              </div>
            </div>
          </div>

          {/* SECCIÓN 2: HISTORIAL (Timeline) */}
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-white/40" />
              <h4 className="text-xs font-bold uppercase tracking-wider text-white/45">
                {t("Actividad Reciente")}
              </h4>
            </div>

            {progress && (
              <ProgressEntry
                progress={progress}
                busy={progressBusy}
                disabled={Boolean(progressBusy) || isBusy || !serverOnline}
                error={progressError}
                onComplete={() => runProgressAction("complete")}
                onRemove={() => runProgressAction("remove")}
              />
            )}

            {!items.length && progress ? null : !items.length ? (
              <div className="flex flex-col items-center justify-center rounded-3xl bg-white/5 py-8 text-center backdrop-blur-xl">
                <Clock className="mb-2 w-8 h-8 text-white/25" />
                <p className="text-sm text-white/45">
                  {t("No hay registros en el historial.")}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {items.slice(0, 20).map((it) => {
                  const isEditing = editingId === it.id;
                  const { date } = formatFullWatched(it.watchedAt, language);

                  return (
                    <div
                      key={it.id}
                      className={`
                                                relative rounded-3xl p-4 backdrop-blur-xl transition-all duration-300 shadow-md
                                                ${
                                                  isEditing
                                                    ? "bg-yellow-500/10 shadow-[0_0_20px_-5px_rgba(234,179,8,0.3)]"
                                                    : "bg-white/5 hover:bg-white/10"
                                                }
                                            `}
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex items-center gap-4">
                          <div
                            className={`
                                                        w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 backdrop-blur-md
                                                        ${isEditing ? "bg-yellow-400/15 border border-yellow-300/25 text-yellow-200" : "bg-white/5 text-white/45"}
                                                    `}
                          >
                            {isEditing ? (
                              <Pencil className="w-5 h-5" />
                            ) : (
                              <Eye className="w-5 h-5" />
                            )}
                          </div>
                          <div>
                            <div
                              className={`text-base sm:text-lg font-extrabold tracking-tight leading-tight ${isEditing ? "text-yellow-100" : "text-white"}`}
                            >
                              {isEditing ? t("Editando fecha...") : date}
                            </div>
                          </div>
                        </div>

                        {/* Acciones Rápidas (Solo visibles si NO se edita, o si es la fila activa) */}
                        {!isEditing && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => startEdit(it.id, it.watchedAt)}
                              disabled={isBusy || !serverOnline}
                              className="rounded-full p-2 text-white/45 transition hover:bg-white/10 hover:text-white"
                              aria-label={t("Editar")}
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button data-online-only="true"
                              type="button"
                              onClick={() => setConfirmRemove({ id: it.id, date })}
                              disabled={isBusy || !serverOnline}
                              className="rounded-full p-2 text-white/45 transition hover:bg-red-500/15 hover:text-red-300"
                              aria-label={t("Eliminar")}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Editor Inline Expansible */}
                      {isEditing && (
                        <div className="mt-4 pt-4 border-t border-white/10 animate-in slide-in-from-top-2 fade-in">
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={openCalendarForEdit}
                              disabled={isBusy || !serverOnline}
                              className="flex flex-1 items-center justify-between rounded-2xl bg-white/5 px-3 py-2.5 text-sm text-white/85 shadow-sm transition hover:bg-white/10 "
                            >
                              <span className="font-mono">
                                {formatYmdHuman(editDate, language)}
                              </span>
                              <CalendarDays className="w-4 h-4 text-yellow-200" />
                            </button>
                            <button data-online-only="true"
                              type="button"
                              onClick={doSaveEdit}
                              disabled={isBusy || !serverOnline}
                              className="rounded-full border border-yellow-200/30 bg-yellow-300/90 px-4 py-2 text-sm font-bold text-black transition hover:bg-yellow-200 active:scale-95"
                            >
                              {t("Guardar")}
                            </button>
                            <button
                              type="button"
                              onClick={stopEdit}
                              disabled={isBusy || !serverOnline}
                              className="rounded-full bg-white/5 px-3 py-2 text-sm font-bold text-white/60 transition hover:bg-white/10 hover:text-white"
                              aria-label={t("Cancelar")}
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Calendario Modal (Portaled o Overlay) */}
      <CalendarPickerModal
        open={calOpen}
        value={calTarget === "edit" ? editDate : newDate}
        onSelect={onPickCalendar}
        onClose={() => setCalOpen(false)}
        title={calTarget === "edit" ? t("Cambiar fecha") : t("Fecha de visionado")}
      />

      <ListToggleConfirmModal
        open={Boolean(confirmRemove)}
        kind="play"
        active
        itemTitle={confirmRemove?.date || ""}
        subject={tr("este visionado")}
        onConfirm={doRemove}
        onClose={() => setConfirmRemove(null)}
      />
    </div>
  );
}
