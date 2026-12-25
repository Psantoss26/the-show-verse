"use client";

// Panel de sincronización de streaming DENTRO de la app de Android.
//
// En el navegador, vincular el móvil consiste en generar un token y lanzar un
// deep link con la esperanza de que el sistema abra la app companion. Dentro de
// la app oficial eso sobra: la web habla directamente con el nativo, así que
// aquí se ve el estado real (emparejamiento y permisos concedidos) y cada cosa
// que falta tiene su botón. Es lo que hace que se perciba UNA app y no una web
// metida en una ventana.
//
// Este componente solo se monta si `useAndroidApp()` es cierto; fuera de la app
// la tarjeta de Ajustes sigue funcionando exactamente igual que siempre.

import { useLanguage } from "@/lib/language/LanguageProvider";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  Loader2,
  Pause,
  Play,
  Radar,
  SlidersHorizontal,
} from "lucide-react";

import {
  openAccessibilitySettings,
  openDeviceDetections,
  openNotificationAccessSettings,
  openSyncApp,
  openSyncPanel,
  setAccessibilityDetection,
  setSyncPaused,
} from "@/lib/android/appBridge";

// Con The Show Verse Sync instalada, la app completa le deja la sincronización y
// el registro de detecciones: aquí solo se explica y se lleva a ella.
function DelegadoEnSync({ onPair, pairing, error }) {
  const { t } = useLanguage();
  return (
    <div className="space-y-2 border-t border-white/5 pt-4">
      <div className="flex items-start gap-2.5 rounded-2xl border border-white/5 bg-white/[0.03] p-3">
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-xs font-bold text-white">{t("La sincronización la hace The Show Verse Sync")}</p>
          <p className="mt-0.5 text-[11px] leading-relaxed text-zinc-400">
            {t("Está instalada en este móvil, así que esta app deja de detectar para no duplicar nada. La vinculación, los permisos y el registro de detecciones están en Sync.")}
          </p>
        </div>
      </div>
      {error ? (
        <p className="rounded-xl border border-red-500/20 bg-red-500/5 p-2.5 text-xs text-red-400">
          {t(error)}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="button"
          onClick={openSyncApp}
          className="flex min-h-9 items-center gap-1.5 rounded-lg bg-white/5 px-3.5 text-xs font-bold text-zinc-300 transition hover:bg-white/10"
        >
          {t("Abrir The Show Verse Sync")}
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onPair}
          disabled={pairing}
          className="flex min-h-9 items-center gap-1.5 rounded-lg bg-emerald-500/10 px-3.5 text-xs font-bold text-emerald-200 transition hover:bg-emerald-500/20 disabled:opacity-60"
        >
          {pairing ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : null}
          {t("Vincular Sync")}
        </button>
      </div>
    </div>
  );
}

function Fila({ ok, titulo, detalle, accion, onAccion }) {
  return (
    <div className="flex items-start justify-between gap-3 rounded-2xl border border-white/5 bg-white/[0.03] p-3">
      <div className="flex min-w-0 items-start gap-2.5">
        {ok ? (
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
        ) : (
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
        )}
        <div className="min-w-0">
          <p className="text-xs font-bold text-white">{titulo}</p>
          <p className="mt-0.5 text-[11px] leading-relaxed text-zinc-400">
            {detalle}
          </p>
        </div>
      </div>
      {!ok && accion ? (
        <button
          type="button"
          onClick={onAccion}
          className="min-h-8 shrink-0 rounded-lg bg-emerald-500/15 px-3 text-[11px] font-bold text-emerald-200 transition hover:bg-emerald-500/25"
        >
          {accion}
        </button>
      ) : null}
    </div>
  );
}

// Fila de acción a todo el ancho: la misma forma que el enlace «Detecciones del
// navegador» de la tarjeta web, para que las dos versiones se lean igual. Sin
// flecha cuando no lleva a otra pantalla (pausar/reanudar se hace aquí mismo).
function Accion({ icono: Icono, titulo, detalle, onClick, tono = "normal", flecha = true }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-3 rounded-2xl bg-white/[0.04] p-3 text-left transition hover:bg-white/[0.08] active:bg-white/[0.08] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
    >
      <Icono
        className={`h-5 w-5 shrink-0 ${tono === "aviso" ? "text-amber-400" : "text-emerald-400"}`}
        aria-hidden="true"
      />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold text-white">{titulo}</span>
        <span className="block text-xs leading-relaxed text-zinc-400">{detalle}</span>
      </span>
      {flecha ? (
        <ChevronRight className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden="true" />
      ) : null}
    </button>
  );
}

export default function AndroidSyncPanel({
  status,
  onRefresh,
  onPair,
  pairing,
  error,
}) {
  const { t } = useLanguage();
  const emparejado = !!status?.paired;
  const notificaciones = !!status?.notificationAccess;
  const a11yConcedida = !!status?.accessibilityGranted;
  const a11yActiva = a11yConcedida && !!status?.accessibilityEnabled;
  const pausada = !!status?.paused;
  const pendientes = Number(status?.pendingSyncEvents) || 0;

  if (status?.delegatedToSyncApp) {
    return <DelegadoEnSync onPair={onPair} pairing={pairing} error={error} />;
  }

  return (
    <div className="space-y-2 border-t border-white/5 pt-4">
      <Fila
        ok={emparejado}
        titulo={emparejado ? t("Dispositivo vinculado") : t("Dispositivo sin vincular")}
        detalle={
          emparejado
            ? t("Enviando a {server}.", { server: status?.origin || t("tu servidor") })
            : t("Vincula este móvil para que lo que veas en las apps de streaming llegue a tu historial.")
        }
        accion={pairing ? undefined : t("Vincular")}
        onAccion={onPair}
      />

      <Fila
        ok={notificaciones}
        titulo={t("Acceso a notificaciones")}
        detalle={t("Necesario para leer qué se está reproduciendo en Netflix, Prime Video, Disney+…")}
        accion={t("Conceder")}
        onAccion={openNotificationAccessSettings}
      />

      <Fila
        ok={a11yActiva}
        titulo={t("Detección de fichas (opcional)")}
        detalle={t("Detecta el título que abres en una app de streaming sin darle a reproducir, para ofrecerte su ficha aquí.")}
        accion={a11yConcedida ? t("Activar") : t("Conceder")}
        onAccion={() => {
          if (a11yConcedida) {
            setAccessibilityDetection(true);
            onRefresh?.();
          } else {
            openAccessibilitySettings();
          }
        }}
      />

      {/* ENVÍOS PENDIENTES. El puente ya publicaba este número pero no se
          enseñaba en ninguna parte, y era el único dato que distinguía "ya está
          en tu historial" de "sigue en la cola del móvil": el registro de la app
          dice «Progreso guardado para sincronizar» en cuanto el evento entra en
          la cola local, no cuando el servidor lo acepta. Mientras esto marque 0,
          todo lo detectado ha llegado. */}
      {emparejado && pendientes > 0 ? (
        <p className="flex items-center gap-2 text-[11px] text-amber-400/90">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          {pendientes === 1
            ? t("1 envío pendiente de sincronizar.")
            : t("{n} envíos pendientes de sincronizar.", { n: pendientes })}
        </p>
      ) : null}

      {pairing ? (
        <p className="flex items-center gap-2 text-[11px] text-zinc-400">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          {t("Vinculando este dispositivo…")}
        </p>
      ) : null}

      {error ? (
        <p className="rounded-xl border border-red-500/20 bg-red-500/5 p-2.5 text-xs text-red-400">
          {t(error)}
        </p>
      ) : null}

      {/* ACCIONES. Las tres con la misma forma que «Detecciones del navegador»
          de la web (icono, título con su explicación y flecha), a todo el ancho:
          en una fila con wrap salían de tres estilos distintos y partidas 2+1 en
          el móvil. */}
      <div className="space-y-2 pt-1">
        {emparejado ? (
          <Accion
            icono={Radar}
            titulo={t("Detecciones de este móvil")}
            detalle={t("Revisa lo que ha detectado este móvil y corrige lo que no era.")}
            onClick={openDeviceDetections}
          />
        ) : null}
        <Accion
          icono={SlidersHorizontal}
          titulo={t("Panel de sincronización")}
          detalle={t("Qué apps se sincronizan, acceso rápido y detección de fichas.")}
          onClick={openSyncPanel}
        />
        {emparejado ? (
          <Accion
            icono={pausada ? Play : Pause}
            tono={pausada ? "aviso" : "normal"}
            flecha={false}
            titulo={pausada ? t("Reanudar sincronización") : t("Pausar sincronización")}
            detalle={
              pausada
                ? t("Pausada: lo que veas no se envía a tu historial.")
                : t("Deja de enviar lo que veas hasta que la reanudes.")
            }
            onClick={() => {
              setSyncPaused(!pausada);
              onRefresh?.();
            }}
          />
        ) : null}
      </div>

      <p className="text-[10px] leading-relaxed text-zinc-500">
        {t("Los permisos se conceden en los Ajustes de Android; al volver aquí el estado se actualiza solo.")}
      </p>
    </div>
  );
}
