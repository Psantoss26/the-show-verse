"use client";

// Ajustes → Conexiones → Letterboxd.
//
//   - Sincronización por RSS (servidor): al conectar y cada pocas horas trae
//     las entradas nuevas del diario (visionados, rewatches, reseñas con
//     visionado y notas) y las notas editadas de las entradas que siguen en el
//     feed. Solo cubre las últimas ~50 entradas y no detecta eliminaciones.
//   - Historial completo: la exportación oficial de Letterboxd, con la
//     extensión de The Show Verse (la descarga sola con la sesión de este
//     navegador y se repite cada día, ver LetterboxdAutoSync) o subiendo el ZIP.
//   - Envío a Letterboxd (opcional, apagado por defecto): las películas que
//     marques aquí desde que lo actives salen solas a tu Letterboxd con la
//     extensión y la sesión de letterboxd.com (backend/src/lib/letterboxdPush).

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { DownloadCloud, History, Loader2, Puzzle, RefreshCw, Send, Unlink } from "lucide-react";
import {
  detectShowVerseExtension,
  requestLetterboxdPush,
  syncLetterboxdWithExtension,
  writeLastAutoSync,
} from "@/lib/letterboxd/sync";
import LetterboxdSyncConfirmModal from "@/components/settings/LetterboxdSyncConfirmModal";
import { useAuth } from "@/context/AuthContext";

const EXTENSION_INSTALL_URL =
  process.env.NEXT_PUBLIC_NETFLIX_EXTENSION_URL ||
  (process.env.NEXT_PUBLIC_NETFLIX_EXTENSION_ID
    ? `https://chromewebstore.google.com/detail/${process.env.NEXT_PUBLIC_NETFLIX_EXTENSION_ID}`
    : "");

function describeExtensionSync(state) {
  const n = (value) => Number(value || 0).toLocaleString("es-ES");
  if (!state || state.phase === "export") return "Descargando tu exportación de Letterboxd…";
  if (state.phase === "read") return "Leyendo tu historial…";
  if (state.phase === "confirm") return "Esperando tu confirmación…";
  if (state.phase === "preview") {
    return state.total
      ? `Comprobando qué hay nuevo… ${n(state.done)} de ${n(state.total)} películas`
      : "Comprobando qué hay nuevo…";
  }
  if (!state.total) return "Comprobando cambios…";
  return `Importando… ${n(state.done)} de ${n(state.total)} películas`;
}

function formatSyncDate(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

function plural(count, one, many) {
  return `${count} ${count === 1 ? one : many}`;
}

// "3 visionados nuevos, 2 puntuaciones y 1 reseña" (solo lo que haya).
function describeCounts(result) {
  const parts = [
    [result?.history, "visionado nuevo", "visionados nuevos"],
    [result?.ratings, "puntuación", "puntuaciones"],
    [result?.favorites, "favorita", "favoritas"],
    [result?.reviews, "reseña", "reseñas"],
  ]
    .filter(([count]) => Number(count) > 0)
    .map(([count, one, many]) => plural(Number(count), one, many));
  if (!parts.length) return "";
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} y ${parts.at(-1)}`;
}

function describeSync(sync) {
  if (!sync) return "";
  if (!sync.ok) return sync.error || "No se pudo sincronizar.";
  const counts = describeCounts(sync);
  return counts ? `Añadido: ${counts}.` : "Todo al día: no había nada nuevo.";
}

export default function LetterboxdConnectionCard({ className = "", onOpenImport }) {
  const inputId = useId();
  const { user } = useAuth();
  const [connection, setConnection] = useState(null);
  const [username, setUsername] = useState("");
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [hasExtension, setHasExtension] = useState(null);
  const [extSync, setExtSync] = useState(null);
  const autoTriedRef = useRef(false);
  // Aviso antes de sincronizar: { kind, preview } y quién espera la respuesta.
  const [confirmState, setConfirmState] = useState(null);
  const confirmResolveRef = useRef(null);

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
      if (!res.ok) throw new Error(json?.sync?.error || json?.error || "No se pudo completar la acción.");
      return json;
    } catch (err) {
      setError(err?.message || "No se pudo completar la acción.");
      return null;
    } finally {
      setBusy("");
    }
  }, []);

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
        if (json.sync) setMessage(`Conectado. ${describeSync(json.sync)}`);
      }
    },
    [run, username],
  );

  // Primero se simula (nada se escribe) y se avisa de lo que entraría.
  const syncNow = useCallback(async () => {
    const preview = await run("preview", "/api/letterboxd/sync/preview", { method: "POST" });
    if (!preview) return;
    if (!(await askConfirm("rss", preview))) {
      setMessage("Sincronización cancelada: no se ha añadido nada.");
      return;
    }
    const json = await run("sync", "/api/letterboxd/sync", { method: "POST" });
    if (json) setMessage(describeSync(json.sync));
  }, [askConfirm, run]);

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
            ? "Sincronización cancelada: no se ha añadido nada."
            : result.cancelled
              ? "Sincronización interrumpida."
              : result.pending
            ? `Sincronización terminada: ${plural(result.history, "visionado nuevo", "visionados nuevos")}, ${plural(result.ratings, "puntuación", "puntuaciones")}, ${plural(result.reviews || 0, "reseña", "reseñas")}, ${plural(result.favorites || 0, "favorita", "favoritas")} y ${plural(result.watchlist || 0, "pendiente", "pendientes")}.`
            : "Historial completo al día: no había cambios en Letterboxd.",
        );
      } catch (err) {
        setError(err?.message || "No se pudo sincronizar con Letterboxd.");
      } finally {
        setExtSync(null);
      }
    },
    [askConfirm, connection?.username, refreshConnection],
  );

  // Recién conectada y con la extensión en este navegador: se trae todo el
  // historial con la exportación sin esperar (el RSS solo da lo último).
  useEffect(() => {
    if (autoTriedRef.current || !hasExtension || !connection?.connected || connection.extensionSync) return;
    autoTriedRef.current = true;
    void syncWithExtension();
  }, [connection, hasExtension, syncWithExtension]);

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
            ? "Envío a Letterboxd activado: lo que marques desde ahora saldrá solo con la extensión."
            : "Envío a Letterboxd desactivado. Lo pendiente se ha descartado.",
        );
      }
    },
    [run],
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
          ? `${plural(result.sent, "cambio enviado", "cambios enviados")} a Letterboxd${result.failed ? `; ${plural(result.failed, "no se pudo enviar", "no se pudieron enviar")} y se reintentará` : ""}.`
          : result.failed
            ? `${plural(result.failed, "cambio no se pudo enviar", "cambios no se pudieron enviar")}; se reintentará.`
            : "No había nada pendiente de enviar a Letterboxd.",
      );
    } catch (err) {
      setError(err?.message || "No se pudo enviar a Letterboxd.");
    } finally {
      setBusy("");
    }
  }, [refreshConnection, user?.email, user?.id]);

  const disconnect = useCallback(async () => {
    const json = await run("disconnect", "/api/letterboxd/connection", { method: "DELETE" });
    if (json) setMessage("Letterboxd desconectado. Lo ya importado se queda en tu cuenta.");
  }, [run]);

  const connected = Boolean(connection?.connected);
  const extensionDone = connection?.extensionSync || null;
  const extRunning = Boolean(extSync);
  const lastSync = formatSyncDate(connection?.lastSyncedAt);
  const lastResult = connection?.lastResult || null;
  const push = connection?.push || null;
  const pushOn = Boolean(push?.enabled);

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
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Sincronizado
              </span>
            ) : (
              <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-white/5 text-zinc-400">
                Automático
              </span>
            )}
          </div>
          <p className="mt-1 text-xs sm:text-sm text-zinc-400 leading-relaxed">
            {connected ? (
              <>
                Conectado como{" "}
                <a
                  href={`https://letterboxd.com/${connection.username}/`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-bold text-zinc-200 hover:text-white"
                >
                  @{connection.username}
                </a>
                . Tu diario se sincroniza por RSS cada pocas horas
                {lastSync ? ` · última revisión ${lastSync}` : ""}.
              </>
            ) : (
              "Escribe tu usuario y lo que registres en tu diario de Letterboxd llegará solo por RSS: visionados, rewatches, puntuaciones, «me gusta» (a Favoritas) y reseñas. Tu perfil tiene que ser público."
            )}
          </p>
        </div>
      </div>

      {connected && !extRunning && lastResult && !connection?.lastError && (
        <p className="text-xs text-zinc-400">
          <span className="font-bold text-zinc-200">Última revisión del RSS:</span>{" "}
          {describeCounts(lastResult)
            ? `${describeCounts(lastResult)}${lastResult.edited ? ` (${plural(lastResult.edited, "entrada editada", "entradas editadas")})` : ""}.`
            : "sin entradas nuevas."}
        </p>
      )}
      {connected && extRunning && (
        <div className="rounded-2xl bg-white/[0.03] border border-white/5 p-3.5 text-xs" aria-live="polite">
          <p className="flex items-center gap-2 font-bold text-zinc-200">
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-emerald-400" aria-hidden="true" />
            {describeExtensionSync(extSync)}
          </p>
          <progress
            {...(extSync.total ? { value: extSync.done || 0, max: extSync.total } : {})}
            aria-label="Progreso de la sincronización completa"
            className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full accent-emerald-400 [&::-moz-progress-bar]:bg-emerald-400 [&::-webkit-progress-bar]:bg-white/10 [&::-webkit-progress-value]:bg-emerald-400"
          />
          <p className="mt-1.5 text-zinc-500">Con la exportación oficial de Letterboxd. Deja esta página abierta hasta que termine.</p>
        </div>
      )}
      {connected && !extRunning && extensionDone && (
        <p className="text-xs text-zinc-400">
          <span className="font-bold text-emerald-300">Historial completo sincronizado</span>
          {` · ${Number(extensionDone.films || 0).toLocaleString("es-ES")} películas en tu exportación de Letterboxd`}
          {formatSyncDate(extensionDone.finishedAt) ? ` (${formatSyncDate(extensionDone.finishedAt)})` : ""}. Se repite solo cada día al abrir The Show Verse en este navegador.
        </p>
      )}
      {connected && !extRunning && !extensionDone && (
        <div className="rounded-2xl bg-white/[0.03] border border-white/5 p-3.5 text-xs text-zinc-300">
          <p className="font-bold text-zinc-100">
            El RSS solo trae tus últimas ~50 entradas del diario y no incluye la watchlist.
          </p>
          {hasExtension ? (
            <p className="mt-1 leading-relaxed">
              Pulsa <strong className="text-white">Sincronizar todo el historial</strong>: la extensión descargará tu
              exportación oficial de Letterboxd (historial, puntuaciones, reseñas, favoritas y watchlist) con la sesión de
              letterboxd.com de este navegador.
            </p>
          ) : (
            <p className="mt-1 leading-relaxed">
              Para traer todo tu historial y tu watchlist (Pendientes), importa el ZIP de tu exportación o instala la extensión de The Show Verse
              (versión 3.2 o posterior) con la sesión de letterboxd.com iniciada en este navegador.
            </p>
          )}
          {!hasExtension && EXTENSION_INSTALL_URL && (
            <a
              href={EXTENSION_INSTALL_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2.5 inline-flex min-h-9 items-center gap-2 rounded-xl bg-white px-4 font-bold text-black transition hover:bg-zinc-200"
            >
              <Puzzle className="h-4 w-4" aria-hidden="true" />
              Instalar la extensión
            </a>
          )}
        </div>
      )}

      {connected && (
        <div className="rounded-2xl bg-white/[0.03] border border-white/5 p-3.5 text-xs text-zinc-300 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="font-bold text-zinc-100">Enviar también a Letterboxd</p>
            <p className="mt-1 leading-relaxed text-zinc-400">
              Las películas que veas, puntúes, marques como favoritas o añadas a Pendientes aquí, y tus reseñas,
              se registran solas en tu Letterboxd con la extensión y la sesión de letterboxd.com de este navegador.
              Solo películas y solo desde que lo actives.
            </p>
            {pushOn && (
              <p className="mt-1.5 text-zinc-400">
                {push.pending ? `${plural(push.pending, "envío pendiente", "envíos pendientes")}` : "Nada pendiente"}
                {formatSyncDate(push.lastSentAt) ? ` · último envío ${formatSyncDate(push.lastSentAt)}` : ""}
                {push.failed ? ` · ${plural(push.failed, "fallido", "fallidos")}` : ""}
                {!hasExtension && hasExtension !== null ? " · necesita la extensión en este navegador" : ""}
              </p>
            )}
            {pushOn && push.lastError && (
              <p className="mt-1 font-bold text-amber-300/90">Último error: {push.lastError}</p>
            )}
            {pushOn && hasExtension && (
              <button
                type="button"
                data-online-only="true"
                onClick={pushNow}
                disabled={Boolean(busy) || extRunning}
                className="mt-2.5 inline-flex min-h-9 items-center gap-2 rounded-xl bg-white/5 px-4 font-bold text-white transition hover:bg-white/10 disabled:opacity-60"
              >
                {busy === "push-now" ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Send className="h-4 w-4" aria-hidden="true" />
                )}
                {busy === "push-now" ? "Enviando…" : "Enviar ahora"}
              </button>
            )}
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={pushOn}
            aria-label="Enviar a Letterboxd"
            data-online-only="true"
            disabled={Boolean(busy)}
            onClick={() => togglePush(!pushOn)}
            className={`relative mt-0.5 h-7 w-12 shrink-0 rounded-full transition-all duration-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 disabled:cursor-not-allowed disabled:opacity-60 ${
              pushOn ? "bg-emerald-500/80 shadow-[0_0_12px_rgba(16,185,129,0.3)]" : "bg-white/10"
            }`}
          >
            <span
              className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow-md transition-all duration-300 ${pushOn ? "left-6" : "left-1"}`}
            />
          </button>
        </div>
      )}

      {connected ? (
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <button
            type="button"
            data-online-only="true"
            onClick={syncNow}
            disabled={Boolean(busy) || extRunning}
            className="flex-1 inline-flex min-h-10 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-white/5 px-4 text-xs sm:text-sm font-bold text-white transition hover:bg-white/10 disabled:opacity-60"
          >
            {busy === "sync" || busy === "preview" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <RefreshCw className="h-4 w-4" aria-hidden="true" />}
            Sincronizar ahora
          </button>
          {hasExtension && (
            <button
              type="button"
              data-online-only="true"
              onClick={() => syncWithExtension({ full: true, confirm: true })}
              disabled={Boolean(busy) || extRunning}
              className="flex-1 inline-flex min-h-10 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-white/5 px-4 text-xs sm:text-sm font-bold text-white transition hover:bg-white/10 disabled:opacity-60"
            >
              {extRunning ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <History className="h-4 w-4" aria-hidden="true" />}
              Sincronizar todo el historial
            </button>
          )}
          <button
            type="button"
            onClick={onOpenImport}
            className="flex-1 inline-flex min-h-10 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-white/5 px-4 text-xs sm:text-sm font-bold text-white transition hover:bg-white/10"
          >
            <DownloadCloud className="h-4 w-4" aria-hidden="true" />
            Importar ZIP
          </button>
          <button
            type="button"
            data-online-only="true"
            onClick={disconnect}
            disabled={Boolean(busy) || extRunning}
            className="inline-flex min-h-10 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-white/5 px-4 text-xs sm:text-sm font-bold text-red-300 transition hover:bg-red-500/10 disabled:opacity-60"
          >
            {busy === "disconnect" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Unlink className="h-4 w-4" aria-hidden="true" />}
            Desconectar
          </button>
        </div>
      ) : (
        <form onSubmit={connect} className="flex flex-col gap-2 sm:flex-row">
          <label htmlFor={inputId} className="sr-only">
            Usuario de Letterboxd
          </label>
          <div className="flex min-h-10 flex-1 items-center rounded-xl bg-white/5 px-3 focus-within:ring-2 focus-within:ring-emerald-400/60">
            <span className="text-sm text-zinc-500" aria-hidden="true">@</span>
            <input
              id={inputId}
              type="text"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              placeholder="usuario o enlace del perfil"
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
            Conectar
          </button>
          <button
            type="button"
            onClick={onOpenImport}
            className="inline-flex min-h-10 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-white/5 px-4 text-xs sm:text-sm font-bold text-white transition hover:bg-white/10"
          >
            <DownloadCloud className="h-4 w-4" aria-hidden="true" />
            Importar ZIP
          </button>
        </form>
      )}

      {connected && connection?.lastError && !message && !error && (
        <p className="text-xs font-bold text-amber-300/90">Última revisión con error: {connection.lastError}</p>
      )}
      {message && (
        <p className="text-xs font-bold text-emerald-300" aria-live="polite">
          {message}
        </p>
      )}
      {error && (
        <p className="text-xs font-bold text-red-400" role="alert">
          {error}
        </p>
      )}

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
