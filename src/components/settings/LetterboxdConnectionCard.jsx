"use client";

// Ajustes → Conexiones → Letterboxd.
//
//   - Sincronización por RSS (servidor): al activarla y cada pocas horas trae
//     las entradas nuevas del diario (visionados, rewatches, reseñas con
//     visionado y notas) y las notas editadas de las entradas que siguen en el
//     feed. Solo cubre las últimas ~50 entradas y no detecta eliminaciones.
//   - Historial completo: la exportación oficial de Letterboxd, con la
//     extensión de The Show Verse (la descarga sola con la sesión de este
//     navegador y se repite cada día, ver LetterboxdAutoSync) o subiendo el ZIP.
//   - Envío a Letterboxd (opcional, apagado por defecto): las películas que
//     marques aquí desde que lo actives salen solas a tu Letterboxd con la
//     extensión y la sesión de letterboxd.com (backend/src/lib/letterboxdPush).
//
// La tarjeta enseña dos filas con su interruptor, como el resto de Ajustes:
// «Traer de Letterboxd» (metadata.pull, apagado al conectar: así, ni el RSS periódico ni la
// exportación diaria traen nada) y «Enviar a Letterboxd» (metadata.push).

import { useLanguage } from "@/lib/language/LanguageProvider";
import { msg } from "@/lib/language/translate";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { ArrowDownToLine, ArrowUpFromLine, DownloadCloud, Loader2, LogIn, Puzzle, RefreshCw, Send, Unlink } from "lucide-react";
import {
  LETTERBOXD_APP_PUSH_EVENT,
  openLetterboxdAppLogin,
  readLetterboxdAppPush,
} from "@/lib/android/appBridge";
import {
  detectShowVerseExtension,
  requestLetterboxdPush,
  syncLetterboxdWithExtension,
  writeLastAutoSync,
} from "@/lib/letterboxd/sync";
import ListToggleConfirmModal from "@/components/details/ListToggleConfirmModal";
import LetterboxdSyncConfirmModal from "@/components/settings/LetterboxdSyncConfirmModal";
import { useAuth } from "@/context/AuthContext";

const EXTENSION_INSTALL_URL =
  process.env.NEXT_PUBLIC_NETFLIX_EXTENSION_URL ||
  (process.env.NEXT_PUBLIC_NETFLIX_EXTENSION_ID
    ? `https://chromewebstore.google.com/detail/${process.env.NEXT_PUBLIC_NETFLIX_EXTENSION_ID}`
    : "");

function describeExtensionSync(state, t, locale) {
  const n = (value) => Number(value || 0).toLocaleString(locale);
  if (!state || state.phase === "export") return t("Descargando tu exportación de Letterboxd…");
  if (state.phase === "read") return t("Leyendo tu historial…");
  if (state.phase === "confirm") return t("Esperando tu confirmación…");
  if (state.phase === "preview") {
    return state.total
      ? t("Comprobando qué hay nuevo… {done} de {total} películas", { done: n(state.done), total: n(state.total) })
      : t("Comprobando qué hay nuevo…");
  }
  if (!state.total) return t("Comprobando cambios…");
  return t("Importando… {done} de {total} películas", { done: n(state.done), total: n(state.total) });
}

function formatSyncDate(value, locale) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

function plural(t, count, one, many) {
  return `${count} ${t(count === 1 ? one : many)}`;
}

// "3 visionados nuevos, 2 puntuaciones y 1 reseña" (solo lo que haya).
function describeCounts(result, t) {
  const parts = [
    [result?.history, msg("visionado nuevo"), msg("visionados nuevos")],
    [result?.ratings, msg("puntuación"), msg("puntuaciones")],
    [result?.favorites, msg("favorita"), msg("favoritas")],
    [result?.reviews, msg("reseña"), msg("reseñas")],
  ]
    .filter(([count]) => Number(count) > 0)
    .map(([count, one, many]) => plural(t, Number(count), one, many));
  if (!parts.length) return "";
  return parts.length === 1 ? parts[0] : t("{list} y {last}", { list: parts.slice(0, -1).join(", "), last: parts.at(-1) });
}

function describeSync(sync, t) {
  if (!sync) return "";
  if (!sync.ok) return t(sync.error || msg("No se pudo sincronizar."));
  const counts = describeCounts(sync, t);
  return counts ? t("Añadido: {counts}.", { counts }) : t("Todo al día: no había nada nuevo.");
}

export default function LetterboxdConnectionCard({ className = "", onOpenImport }) {
  const { t, tmdb } = useLanguage();
  const inputId = useId();
  const { user } = useAuth();
  const [connection, setConnection] = useState(null);
  const [username, setUsername] = useState("");
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [hasExtension, setHasExtension] = useState(null);
  // Dentro de la app de Android, que envía ella misma con su sesión de Letterboxd.
  const [appPush, setAppPush] = useState(null);
  const [extSync, setExtSync] = useState(null);
  const autoTriedRef = useRef(false);
  // Aviso antes de sincronizar: { kind, preview } y quién espera la respuesta.
  const [confirmState, setConfirmState] = useState(null);
  const confirmResolveRef = useRef(null);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

  const askConfirm = useCallback(
    (kind, preview) =>
      new Promise((resolve) => {
        confirmResolveRef.current = resolve;
        setConfirmState({ kind, preview });
      }),
    [],
  );
  const answerConfirm = useCallback((accepted) => {
    const resolve = confirmResolveRef.current;
    confirmResolveRef.current = null;
    setConfirmState(null);
    resolve?.(accepted);
  }, []);
  // Si la tarjeta se desmonta con el aviso abierto, la sincronización no se queda colgada.
  useEffect(() => () => confirmResolveRef.current?.(false), []);

  useEffect(() => {
    let alive = true;
    detectShowVerseExtension().then((present) => {
      if (alive) setHasExtension(present);
    });
    return () => {
      alive = false;
    };
  }, []);

  const refreshConnection = useCallback(async () => {
    const res = await fetch("/api/letterboxd/connection", { cache: "no-store" }).catch(() => null);
    const json = res?.ok ? await res.json().catch(() => null) : null;
    if (json && typeof json.connected === "boolean") setConnection(json);
  }, []);

  // Estado del envío desde la app, al día con cada pasada (también las de
  // segundo plano y el inicio de sesión en Letterboxd).
  useEffect(() => {
    setAppPush(readLetterboxdAppPush());
    const onAppPush = (event) => {
      setAppPush(readLetterboxdAppPush());
      if (Number(event?.detail?.sent) > 0 || Number(event?.detail?.failed) > 0) refreshConnection();
    };
    window.addEventListener(LETTERBOXD_APP_PUSH_EVENT, onAppPush);
    return () => window.removeEventListener(LETTERBOXD_APP_PUSH_EVENT, onAppPush);
  }, [refreshConnection]);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/letterboxd/connection", { cache: "no-store", signal: controller.signal })
      .then((res) => (res.ok ? res.json() : { connected: false }))
      .then((json) => setConnection(json))
      .catch(() => {
        if (!controller.signal.aborted) setConnection({ connected: false });
      });
    return () => controller.abort();
  }, []);

  const run = useCallback(async (kind, url, init) => {
    setBusy(kind);
    setError("");
    setMessage("");
    try {
      const res = await fetch(url, init);
      const json = await res.json().catch(() => ({}));
      if (json && typeof json.connected === "boolean") setConnection(json);
      if (!res.ok) throw new Error(json?.sync?.error || json?.error || t("No se pudo completar la acción."));
      return json;
    } catch (err) {
      setError(err?.message || t("No se pudo completar la acción."));
      return null;
    } finally {
      setBusy("");
    }
  }, [t]);

  const connect = useCallback(
    async (event) => {
      event.preventDefault();
      if (!username.trim()) return;
      const json = await run("connect", "/api/letterboxd/connection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username }),
      });
      if (json) {
        setUsername("");
        setMessage(
          json.sync
            ? `${t("Conectado.")} ${describeSync(json.sync, t)}`
            : t("Conectado. Activa «Traer de Letterboxd» para importar tu diario."),
        );
      }
    },
    [run, t, username],
  );

  // Primero se simula (nada se escribe) y se avisa de lo que entraría.
  const syncNow = useCallback(async () => {
    const preview = await run("preview", "/api/letterboxd/sync/preview", { method: "POST" });
    if (!preview) return;
    if (!(await askConfirm("rss", preview))) {
      setMessage(t("Sincronización cancelada: no se ha añadido nada."));
      return;
    }
    const json = await run("sync", "/api/letterboxd/sync", { method: "POST" });
    if (json) setMessage(describeSync(json.sync, t));
  }, [askConfirm, run, t]);

  // Historial completo con la exportación oficial (extensión).
  const syncWithExtension = useCallback(
    async ({ full = false, confirm = false } = {}) => {
      if (!connection?.username) return;
      setError("");
      setMessage("");
      setExtSync({ phase: "export" });
      writeLastAutoSync();
      try {
        const result = await syncLetterboxdWithExtension({
          username: connection.username,
          full,
          onPhase: (phase, progress) => setExtSync({ phase, ...progress }),
          confirm: confirm
            ? (preview) => {
                setExtSync({ phase: "confirm" });
                return askConfirm("full", preview);
              }
            : undefined,
        });
        await refreshConnection();
        setMessage(
          result.declined
            ? t("Sincronización cancelada: no se ha añadido nada.")
            : result.cancelled
              ? t("Sincronización interrumpida.")
              : result.pending
            ? t("Sincronización terminada: {list} y {last}.", {
                  list: [
                    plural(t, result.history, msg("visionado nuevo"), msg("visionados nuevos")),
                    plural(t, result.ratings, msg("puntuación"), msg("puntuaciones")),
                    plural(t, result.reviews || 0, msg("reseña"), msg("reseñas")),
                    plural(t, result.favorites || 0, msg("favorita"), msg("favoritas")),
                  ].join(", "),
                  last: plural(t, result.watchlist || 0, msg("pendiente"), msg("pendientes")),
                })
            : t("Historial completo al día: no había cambios en Letterboxd."),
        );
      } catch (err) {
        setError(err?.message || t("No se pudo sincronizar con Letterboxd."));
      } finally {
        setExtSync(null);
      }
    },
    [askConfirm, connection?.username, refreshConnection, t],
  );

  // Recién conectada y con la extensión en este navegador: se trae todo el
  // historial con la exportación sin esperar (el RSS solo da lo último).
  useEffect(() => {
    if (autoTriedRef.current || !hasExtension || !connection?.connected || connection.extensionSync) return;
    if (connection.pull?.enabled === false) return;
    autoTriedRef.current = true;
    void syncWithExtension();
  }, [connection, hasExtension, syncWithExtension]);

  const togglePull = useCallback(
    async (enabled) => {
      const json = await run("pull", "/api/letterboxd/connection/pull", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled }),
      });
      if (json) {
        setMessage(
          enabled
            ? json.sync
              ? `${t("Traer de Letterboxd activado.")} ${describeSync(json.sync, t)}`
              : t("Traer de Letterboxd activado: tu diario volverá a llegar solo.")
            : t("Traer de Letterboxd desactivado. Lo ya importado se queda en tu cuenta."),
        );
      }
    },
    [run, t],
  );

  const togglePush = useCallback(
    async (enabled) => {
      const json = await run("push", "/api/letterboxd/connection/push", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled }),
      });
      if (json) {
        setMessage(
          enabled
            ? t("Envío a Letterboxd activado: lo que marques desde ahora saldrá solo con la extensión del navegador o la app de Android.")
            : t("Envío a Letterboxd desactivado. Lo pendiente se ha descartado."),
        );
      }
    },
    [run, t],
  );

  // «Enviar ahora»: la extensión vacía la cola ya, sin esperar a su pasada.
  const pushNow = useCallback(async () => {
    setBusy("push-now");
    setError("");
    setMessage("");
    try {
      const result = await requestLetterboxdPush({ email: user?.email, userId: user?.id });
      await refreshConnection();
      setMessage(
        result.sent
          ? (result.failed
              ? t("{sent} a Letterboxd; {failed} y se reintentará.", {
                  sent: plural(t, result.sent, msg("cambio enviado"), msg("cambios enviados")),
                  failed: plural(t, result.failed, msg("no se pudo enviar"), msg("no se pudieron enviar")),
                })
              : t("{sent} a Letterboxd.", { sent: plural(t, result.sent, msg("cambio enviado"), msg("cambios enviados")) }))
          : result.failed
            ? t("{failed}; se reintentará.", { failed: plural(t, result.failed, msg("cambio no se pudo enviar"), msg("cambios no se pudieron enviar")) })
            : t("No había nada pendiente de enviar a Letterboxd."),
      );
    } catch (err) {
      setError(err?.message || t("No se pudo enviar a Letterboxd."));
    } finally {
      setBusy("");
    }
  }, [refreshConnection, t, user?.email, user?.id]);

  const disconnect = useCallback(async () => {
    const json = await run("disconnect", "/api/letterboxd/connection", { method: "DELETE" });
    if (json) setMessage(t("Letterboxd desconectado. Lo ya importado se queda en tu cuenta."));
  }, [run, t]);

  // «Traer ahora»: con la extensión, el historial completo (incluye lo del
  // RSS); sin ella, solo el RSS.
  const pullNow = useCallback(() => {
    if (hasExtension) return syncWithExtension({ full: true, confirm: true });
    return syncNow();
  }, [hasExtension, syncNow, syncWithExtension]);

  const connected = Boolean(connection?.connected);
  const extensionDone = connection?.extensionSync || null;
  const extRunning = Boolean(extSync);
  const lastSync = formatSyncDate(connection?.lastSyncedAt, tmdb);
  const lastResult = connection?.lastResult || null;
  const push = connection?.push || null;
  const pushOn = Boolean(push?.enabled);
  const pullOn = connection?.pull?.enabled !== false;
  const pulling = extRunning || busy === "sync" || busy === "preview";
  const noExtension = hasExtension === false;
  // Quién puede enviar desde aquí: la extensión de este navegador o la app.
  const canPush = Boolean(hasExtension || appPush);
  const appNeedsLogin = Boolean(appPush) && appPush.loggedIn !== true;

  const rssStatus = connection?.lastError
    ? t("con error: {error}", { error: t(connection.lastError) })
    : lastResult
      ? describeCounts(lastResult, t)
        ? `${describeCounts(lastResult, t)}${lastResult.edited ? ` (${plural(t, lastResult.edited, msg("entrada editada"), msg("entradas editadas"))})` : ""}`
        : t("nada nuevo")
      : "";
  const extDate = formatSyncDate(extensionDone?.finishedAt, tmdb);

  const smallBtn =
    "inline-flex min-h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-white/5 px-3 text-xs font-bold text-white transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-60";
  const linkBtn =
    "inline-flex min-h-8 items-center gap-1.5 text-xs font-bold text-zinc-400 underline-offset-4 transition hover:text-white hover:underline";

  return (
    <div className={`${className} rounded-3xl p-5 sm:p-6 flex flex-col gap-4`}>
      <div className="flex items-start gap-4">
        <div className="shrink-0 h-12 w-12 flex items-center justify-center group-hover:scale-105 transition-all duration-300">
          <img src="/logo-Letterboxd.png" alt="Letterboxd" className="h-8 w-8 object-contain" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-base font-extrabold text-white tracking-wide">Letterboxd</h3>
            {connected ? (
              <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                {t("Conectado")}
              </span>
            ) : (
              <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-white/5 text-zinc-400">
                {t("Sin conectar")}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs sm:text-sm text-zinc-400 leading-relaxed">
            {connected ? (
              <a
                href={`https://letterboxd.com/${connection.username}/`}
                target="_blank"
                rel="noopener noreferrer"
                className="font-bold text-zinc-200 hover:text-white"
              >
                @{connection.username}
              </a>
            ) : (
              <>{t("Tu usuario de Letterboxd")}<span className="hidden sm:inline"> {t("para traer tu diario y, si quieres, enviar lo que marques aquí")}</span>{t(". Perfil público.")}</>
            )}
          </p>
        </div>
        {connected && (
          <button
            type="button"
            data-online-only="true"
            onClick={() => setConfirmDisconnect(true)}
            disabled={Boolean(busy) || extRunning}
            aria-label={t("Desconectar")}
            title={t("Desconectar")}
            className="min-h-10 px-3 sm:px-5 rounded-xl bg-red-500/5 hover:bg-red-500/10 text-xs sm:text-sm font-bold text-red-400 transition flex items-center justify-center gap-2 self-start shrink-0 disabled:opacity-60"
          >
            {busy === "disconnect" ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Unlink className="h-4 w-4 sm:hidden" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">{t("Desconectar")}</span>
          </button>
        )}
      </div>

      {connected ? (
        <div className="overflow-hidden rounded-2xl border border-white/5 bg-white/[0.03] divide-y divide-white/5">
          <SyncRow
            id={`${inputId}-pull`}
            icon={ArrowDownToLine}
            title={t("Traer de Letterboxd")}
            description={<>{t("Visionados, notas y reseñas")}<span className="hidden sm:inline">{t(", «me gusta» y watchlist, sin tocar lo que ya tienes")}</span>.</>}
            checked={pullOn}
            disabled={Boolean(busy) || extRunning}
            onChange={togglePull}
          >
            {extRunning ? (
              <div aria-live="polite">
                <p className="flex items-center gap-2 font-bold text-zinc-200">
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-emerald-400" aria-hidden="true" />
                  {describeExtensionSync(extSync, t, tmdb)}
                </p>
                <progress
                  {...(extSync.total ? { value: extSync.done || 0, max: extSync.total } : {})}
                  aria-label={t("Progreso de la sincronización completa")}
                  className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full accent-emerald-400 [&::-moz-progress-bar]:bg-emerald-400 [&::-webkit-progress-bar]:bg-white/10 [&::-webkit-progress-value]:bg-emerald-400"
                />
                <p className="mt-1.5 text-zinc-500">{t("Deja esta página abierta hasta que termine.")}</p>
              </div>
            ) : pullOn ? (
              <dl className="grid gap-1.5">
                <div>
                  <dt className="inline font-bold text-zinc-300">{t("Diario reciente")}</dt>
                  <dd className="inline text-zinc-500">
                    <span className="hidden sm:inline"> {t("· cada pocas horas")}</span>
                    {lastSync ? ` · ${lastSync}` : ""}
                    {rssStatus ? `: ` : ""}
                    {rssStatus && (
                      <span className={connection?.lastError ? "font-bold text-amber-300/90" : ""}>{rssStatus}</span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="inline font-bold text-zinc-300">{t("Historial completo")}</dt>
                  <dd className="inline text-zinc-500">
                    {extensionDone ? (
                      <>
                        <span className="hidden sm:inline"> {t("· cada día")}</span>
                        {` · ${t("{n} películas", { n: Number(extensionDone.films || 0).toLocaleString(tmdb) })}${extDate ? ` · ${extDate}` : ""}`}
                      </>
                    ) : noExtension ? (
                      t(" · necesita la extensión")
                    ) : (
                      t(" · cada día con la extensión")
                    )}
                  </dd>
                </div>
              </dl>
            ) : null}
            <div className={`${pullOn || extRunning ? "mt-3 " : ""}flex flex-wrap items-center gap-x-4 gap-y-2`}>
              {pullOn && (
                <button
                  type="button"
                  data-online-only="true"
                  onClick={pullNow}
                  disabled={Boolean(busy) || extRunning || hasExtension === null}
                  className={smallBtn}
                >
                  {pulling ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                  {t("Traer ahora")}
                </button>
              )}
              {pullOn && noExtension && EXTENSION_INSTALL_URL && (
                <a href={EXTENSION_INSTALL_URL} target="_blank" rel="noopener noreferrer" className={smallBtn}>
                  <Puzzle className="h-3.5 w-3.5" aria-hidden="true" />
                  {t("Instalar la extensión")}
                </a>
              )}
              <button type="button" onClick={onOpenImport} className={linkBtn}>
                <DownloadCloud className="h-3.5 w-3.5" aria-hidden="true" />
                {t("Subir el ZIP de tu exportación")}
              </button>
            </div>
          </SyncRow>

          <SyncRow
            id={`${inputId}-push`}
            icon={ArrowUpFromLine}
            title={t("Enviar a Letterboxd")}
            description={<>{t("Lo que marques aquí")}<span className="hidden sm:inline">{appPush ? t(", desde esta app") : t(", con la extensión")}{t(". Solo películas")}</span>.</>}
            checked={pushOn}
            disabled={Boolean(busy)}
            onChange={togglePush}
          >
            {pushOn ? (
              <>
                <p className="text-zinc-500">
                  {push.pending ? plural(t, push.pending, msg("envío pendiente"), msg("envíos pendientes")) : t("Nada pendiente")}
                  {formatSyncDate(push.lastSentAt, tmdb) ? ` · ${t("último envío {date}", { date: formatSyncDate(push.lastSentAt, tmdb) })}` : ""}
                  {push.failed ? ` · ${plural(t, push.failed, msg("fallido"), msg("fallidos"))}` : ""}
                  {noExtension && !appPush ? t(" · necesita la extensión") : ""}
                </p>
                {push.lastError && <p className="mt-1 font-bold text-amber-300/90">{t("Último error:")} {t(push.lastError)}</p>}
                {appNeedsLogin ? (
                  <p className="mt-1 font-bold text-amber-300/90">
                    {t("Para enviar desde esta app, inicia sesión en Letterboxd dentro de ella. Después enviará sola lo pendiente, también con la app cerrada.")}
                  </p>
                ) : push.extensionLinked === false && (
                  <p className="mt-1 font-bold text-amber-300/90">
                    {canPush
                      ? appPush
                        ? t("Esta app no está enviando a Letterboxd. Pulsa «Enviar ahora» para vincularla y enviar lo pendiente.")
                        : t("La extensión de este navegador no está enviando a Letterboxd. Pulsa «Enviar ahora» para vincularla y enviar lo pendiente.")
                      : t("Nada está enviando a Letterboxd: ni la extensión del navegador ni la app de Android. Abre The Show Verse en el ordenador con la extensión, o en la app, y pulsa «Enviar ahora».")}
                  </p>
                )}
                {appNeedsLogin && (
                  <button
                    type="button"
                    data-online-only="true"
                    onClick={() => openLetterboxdAppLogin()}
                    disabled={Boolean(busy)}
                    className={`mt-3 ${smallBtn}`}
                  >
                    <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                    {t("Iniciar sesión en Letterboxd")}
                  </button>
                )}
                {canPush && !appNeedsLogin && (push.pending > 0 || push.failed > 0 || push.extensionLinked === false) && (
                  <button
                    type="button"
                    data-online-only="true"
                    onClick={pushNow}
                    disabled={Boolean(busy) || extRunning}
                    className={`mt-3 ${smallBtn}`}
                  >
                    {busy === "push-now" ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Send className="h-3.5 w-3.5" aria-hidden="true" />}
                    {busy === "push-now" ? t("Enviando…") : t("Enviar ahora")}
                  </button>
                )}
              </>
            ) : null}
          </SyncRow>
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          <form onSubmit={connect} className="flex flex-col gap-2 sm:flex-row">
            <label htmlFor={inputId} className="sr-only">
              {t("Usuario de Letterboxd")}
            </label>
            <div className="flex min-h-10 flex-1 items-center rounded-xl bg-white/5 px-3 focus-within:ring-2 focus-within:ring-emerald-400/60">
              <span className="text-sm text-zinc-500" aria-hidden="true">@</span>
              <input
                id={inputId}
                type="text"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                placeholder={t("usuario o enlace del perfil")}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                disabled={!connection || Boolean(busy)}
                className="min-w-0 flex-1 bg-transparent px-1.5 py-2 text-sm text-white placeholder:text-zinc-500 outline-none"
              />
            </div>
            <button
              type="submit"
              data-online-only="true"
              disabled={!connection || Boolean(busy) || !username.trim()}
              className="inline-flex min-h-10 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-white px-5 text-xs sm:text-sm font-bold text-black transition hover:bg-zinc-200 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {busy === "connect" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {t("Conectar")}
            </button>
          </form>
          <button type="button" onClick={onOpenImport} className={`self-start ${linkBtn}`}>
            <DownloadCloud className="h-3.5 w-3.5" aria-hidden="true" />
            {t("¿Prefieres no conectar? Sube el ZIP de tu exportación")}
          </button>
        </div>
      )}

      {message && (
        <p className="text-xs font-bold text-emerald-300" aria-live="polite">
          {t(message)}
        </p>
      )}
      {error && (
        <p className="text-xs font-bold text-red-400" role="alert">
          {t(error)}
        </p>
      )}

      <ListToggleConfirmModal
        open={confirmDisconnect}
        kind="disconnect"
        active
        itemTitle="Letterboxd"
        text={t("¿Seguro que deseas desconectar tu cuenta de Letterboxd? Lo ya importado se queda en tu cuenta.")}
        onClose={() => setConfirmDisconnect(false)}
        onConfirm={() => {
          setConfirmDisconnect(false);
          void disconnect();
        }}
      />
      <LetterboxdSyncConfirmModal
        open={Boolean(confirmState)}
        kind={confirmState?.kind}
        username={connection?.username || ""}
        preview={confirmState?.preview || null}
        onConfirm={() => answerConfirm(true)}
        onClose={() => answerConfirm(false)}
      />
    </div>
  );
}

// Una fila de la tarjeta: icono, título, qué hace y su interruptor, con el
// estado y las acciones de esa dirección debajo. Mismo interruptor que las
// filas de Ajustes (ToggleRow).
function SyncRow({ id, icon: Icon, title, description, checked, disabled, onChange, children }) {
  return (
    <section aria-labelledby={id} className="p-4 sm:p-5 text-xs text-zinc-300">
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-4">
          <div
            className={`h-10 w-10 shrink-0 rounded-xl flex items-center justify-center transition-colors duration-300 ${
              checked ? "bg-emerald-500/10 text-emerald-400" : "bg-white/5 text-zinc-500"
            }`}
          >
            <Icon className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h4 id={id} className="text-sm font-bold text-white tracking-wide">
              {title}
            </h4>
            <p className="mt-0.5 sm:mt-1 text-[11px] sm:text-sm text-zinc-500 sm:text-zinc-400 leading-snug sm:leading-relaxed">{description}</p>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={checked}
          aria-labelledby={id}
          data-online-only="true"
          disabled={disabled}
          onClick={() => onChange(!checked)}
          className={`relative mt-1 h-8 w-14 shrink-0 rounded-full transition-all duration-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 disabled:cursor-not-allowed disabled:opacity-60 ${
            checked ? "bg-emerald-500/80 shadow-[0_0_12px_rgba(16,185,129,0.3)]" : "bg-white/10"
          }`}
        >
          <span
            className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow-md transition-all duration-300 ${checked ? "left-7" : "left-1"}`}
          />
        </button>
      </div>
      {children && <div className="mt-3 sm:pl-14">{children}</div>}
    </section>
  );
}
