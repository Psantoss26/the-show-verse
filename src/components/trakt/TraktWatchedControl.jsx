// src/components/trakt/TraktWatchedControl.jsx
"use client";

import { Eye, EyeOff, Hourglass } from "lucide-react";
import LiquidButton from "../ui/LiquidButton";
import { useLanguage } from "@/lib/language/LanguageProvider";

export default function TraktWatchedControl({
  connected,
  watched,
  plays,
  badge, // permite mostrar texto (ej: "47%") en el badge
  busy,
  loading = false,
  pending = false, // lectura inicial: el toque se guarda (ver LiquidButton)
  onOpen,
  // Progreso EXPLÍCITO del episodio/película en curso (ej: "4%"). Cuando se pasa,
  // el botón muestra ese % (con relleno) y aparece activo (verde) SIN depender del
  // estado de "visto" de Trakt. Lo usa "Continuar viendo" para reflejar el avance
  // del episodio/película concretos en el propio botón de visionado.
  progressOverride,
  // Porcentaje (1-99) si el contenido está AHORA en "Continuar viendo". El botón
  // adopta la identidad de "en curso" —icono Hourglass (no MonitorPlay, que es «serie»), en el mismo VERDE
  // que «visto» (el ámbar se confundía con el amarillo de la nota): el reloj de
  // arena es lo que lo distingue, igual que en el modal de episodios— y
  // se llena como una batería hasta ese punto. Tiene prioridad sobre "visto":
  // es el estado actual (también en un revisionado de algo ya visto).
  continueWatchingPercent,
  liquidGlass = false,
}) {
  const { t } = useLanguage();
  // Solo la carga deshabilita el botón. Con una operación en curso (`busy`) se
  // ignora el toque sin `disabled`, que le quitaría el color de «visto» y lo
  // haría parpadear al guardar.
  const disabled = !!loading;
  const visibleWatched = !loading && !!watched;

  const badgeStr = typeof badge === "string" ? badge.trim() : "";
  const isSeries = badgeStr.includes("%");

  const overrideStr =
    typeof progressOverride === "string" ? progressOverride.trim() : "";
  const hasOverride = !loading && overrideStr.includes("%");
  const cwPercent = Number(continueWatchingPercent);
  const isContinueWatching =
    !loading && Number.isFinite(cwPercent) && cwPercent > 0 && cwPercent < 100;

  const playsCount = hasOverride || isContinueWatching
    ? 0
    : !isSeries && visibleWatched && Number(plays || 0) > 0
      ? Number(plays)
      : 0;
  const progressPercent = isContinueWatching
    ? null
    : hasOverride
    ? overrideStr
    : isSeries && visibleWatched && badgeStr
      ? badgeStr
      : null;
  const fillPercentage = isContinueWatching
    ? Math.round(cwPercent)
    : progressPercent
      ? parseInt(progressPercent, 10)
      : undefined;

  // Sin envoltorio: la entrada de la fila en móvil anima a sus hijos directos
  // con `opacity`, y en un <div> alrededor del botón eso apaga su
  // `backdrop-filter` (el cristal salía gris en vez de tomar el color del fondo).
  return (
    <LiquidButton
      liquidGlass={liquidGlass}
      onClick={(event) => {
        if (!busy) onOpen?.(event);
      }}
      disabled={disabled}
      pending={pending}
      active={isContinueWatching || hasOverride || visibleWatched}
      activeColor="green"
      groupId="details-actions"
      loading={loading}
      title={
        loading
          ? t("Cargando estado de Trakt...")
          : isContinueWatching
            ? t("Continuar viendo: {n}%", { n: Math.round(cwPercent) })
            : hasOverride
            ? t("Progreso: {overrideStr}", { overrideStr })
            : !connected
              ? t("Inicia sesión para usar Vistos")
              : visibleWatched
                ? t("Ver historial de vistos (Trakt)")
                : t("Marcar / gestionar vistos (Trakt)")
      }
      playsCount={playsCount}
      progressPercent={progressPercent}
      fillPercentage={fillPercentage}
    >
      {isContinueWatching ? (
        <Hourglass className="w-6 h-6" />
      ) : visibleWatched ? (
        <Eye className="w-6 h-6" />
      ) : (
        <EyeOff className="w-6 h-6" />
      )}
    </LiquidButton>
  );
}
