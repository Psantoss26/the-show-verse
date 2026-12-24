"use client";
import { useEffect, useState } from "react";
import { AlertTriangle, CloudOff, Loader2, RotateCcw } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useServerOnline } from "@/context/ServerStatusContext";
import { PREPARATION_EVENT, runKey } from "@/lib/offline/client";
import { activeLocale, tr } from "@/lib/language/activeLanguage";
import { useLanguage } from "@/lib/language/LanguageProvider";

// `long` para pantallas anchas, `short` para que la fila de móvil no se corte.
const STATUS_TEXT = {
  idle: {
    get long() { return tr("Tus páginas y fichas visitadas se guardan para consultarlas sin servidor"); },
    get short() { return tr("Consulta tus páginas sin servidor"); },
  },
  ready: { get long() { return tr("Copia guardada en este dispositivo"); }, get short() { return tr("Copia guardada"); } },
  preparing: { get long() { return tr("Preparando la copia de tus páginas…"); }, get short() { return tr("Preparando…"); } },
  "storage-full": { get long() { return tr("No hay espacio suficiente en el dispositivo"); }, get short() { return tr("Sin espacio"); } },
  partial: { get long() { return tr("Copia parcial: algunos datos no estaban disponibles"); }, get short() { return tr("Copia parcial"); } },
  interrupted: {
    get long() { return tr("Copia interrumpida: se reanudará donde iba al volver la conexión"); },
    get short() { return tr("Interrumpida"); },
  },
  "no-session": {
    get long() { return tr("Tu sesión ha caducado en este dispositivo: vuelve a iniciarla para actualizar la copia"); },
    get short() { return tr("Sesión caducada"); },
  },
  "no-worker": {
    get long() { return tr("La copia sin conexión no está disponible en este navegador ahora mismo"); },
    get short() { return tr("No disponible"); },
  },
  error: { get long() { return tr("No se pudo actualizar la copia. Inténtalo de nuevo"); }, get short() { return tr("Error al actualizar"); } },
};
const WARNING_PHASES = new Set(["partial", "storage-full", "interrupted", "no-session", "no-worker", "error"]);

const GB = 1024 ** 3;
const MB = 1024 ** 2;
const size = (bytes) => bytes >= GB
  ? `${(bytes / GB).toLocaleString(activeLocale(), { maximumFractionDigits: 1 })} GB`
  : `${Math.round(bytes / MB)} MB`;

/** Qué falta y cuánto ocupa, para que «parcial» o «sin espacio» se entiendan. */
function warningDetail(state) {
  const parts = [];
  if (state?.pagesFailed > 0) {
    parts.push(state.pagesFailed === 1 ? tr("1 página sin guardar") : tr("{pagesFailed} páginas sin guardar", { pagesFailed: state.pagesFailed }));
  }
  if (state?.storage?.quota > 0) parts.push(tr("{value} de {value2} usados", { value: size(state.storage.usage), value2: size(state.storage.quota) }));
  return parts.length ? { long: parts.join(" · "), short: parts[0] } : null;
}

// Fila de Ajustes con el mismo lenguaje que SettingActionRow (panel de cristal,
// icono, título, descripción y acción a la derecha). `panelClassName` recibe la
// superficie de cristal de la página para no duplicar su definición.
export default function OfflineStorageStatus({ panelClassName = "" }) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const online = useServerOnline();
  const [state, setState] = useState(null);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(`showverse:offline:prepared:${user?.id}`) || "null");
      // Una copia empezada y sin terminar manda sobre el resultado anterior.
      const running = user?.id && localStorage.getItem(runKey(user.id));
      if (running) setState({ ...saved, phase: "interrupted" });
      else if (saved) setState({ ...saved, phase: saved.failures?.length ? "partial" : "ready" });
    } catch { /* storage unavailable */ }
    const update = (event) => setState(event.detail);
    window.addEventListener(PREPARATION_EVENT, update);
    return () => window.removeEventListener(PREPARATION_EVENT, update);
  }, [user?.id]);

  const phase = state?.phase;
  const preparing = phase === "preparing";
  const warning = WARNING_PHASES.has(phase);
  const status = STATUS_TEXT[phase] || STATUS_TEXT.idle;
  const updatedAt = state?.updatedAt && !warning && !preparing
    ? new Date(state.updatedAt).toLocaleString(activeLocale(), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
    : null;
  const detail = preparing
    ? { long: t("{completed} pasos completados", { completed: state.completed }), short: `${state.completed}` }
    : updatedAt
      ? { long: t("última el {updatedAt}", { updatedAt }), short: updatedAt }
      : ["partial", "storage-full"].includes(phase)
        ? warningDetail(state)
        : null;
  const Icon = preparing ? Loader2 : warning ? AlertTriangle : CloudOff;

  return (
    <section
      aria-labelledby="offline-storage-title"
      // Misma disposición que SettingActionRow en todos los anchos: acción a la
      // derecha y una sola línea de descripción.
      title={t("Sin servidor podrás consultar tus páginas y las fichas visitadas, pero no hacer cambios.")}
      className={`${panelClassName} rounded-2xl p-4 sm:p-5 flex items-center justify-between gap-4 group`}
    >
      <div className="flex min-w-0 items-center gap-4">
        <div
          className={`h-10 w-10 shrink-0 rounded-xl bg-white/5 p-2.5 group-hover:scale-105 group-hover:bg-white/10 transition-all duration-300 flex items-center justify-center ${
            warning ? "text-amber-400" : "text-emerald-400"
          }`}
        >
          <Icon className={`h-5 w-5 shrink-0 ${preparing ? "animate-spin motion-reduce:animate-none" : ""}`} aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h3 id="offline-storage-title" className="text-sm font-bold text-white tracking-wide">
            {t("Consulta sin conexión")}
          </h3>
          <p className="mt-1 text-xs sm:text-sm text-zinc-400 leading-relaxed truncate max-w-md sm:max-w-xl" role="status">
            <span className="sm:hidden">
              {status.short}
              {detail ? ` · ${detail.short}` : null}
            </span>
            <span className="hidden sm:inline">
              {status.long}
              {detail ? ` · ${detail.long}` : null}
            </span>
          </p>
          {/* Qué páginas faltan: «1 página sin guardar» sin decir cuál no
              permitía saber si era algo importante o una ruta antigua. */}
          {warning && state?.failedPages?.length ? (
            <details className="mt-1 text-xs text-zinc-500">
              <summary className="cursor-pointer select-none text-zinc-400 hover:text-zinc-300">
                {state.failedPages.length === 1 ? t("Ver cuál") : t("Ver cuáles")}
              </summary>
              <ul className="mt-1 space-y-0.5 break-all">
                {state.failedPages.map((page) => <li key={page}>{page}</li>)}
              </ul>
            </details>
          ) : null}
        </div>
      </div>
      <button
        type="button"
        disabled={!online || preparing}
        onClick={() => window.dispatchEvent(new Event("showverse:offline-prepare"))}
        aria-label={t("Actualizar copia sin conexión")}
        className="min-h-9 px-4 shrink-0 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 text-xs sm:text-sm font-bold text-emerald-300 transition-all duration-200 flex items-center justify-center gap-1.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400 disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.98]"
      >
        <RotateCcw className="h-3.5 w-3.5 max-sm:hidden" aria-hidden="true" />
        <span>{t("Actualizar")}</span>
      </button>
    </section>
  );
}
