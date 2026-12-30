"use client";
import { LIQUID_GLASS_PANEL } from "@/lib/ui/liquidGlass";


import OptimizedImage from "@/components/ui/OptimizedImage";
import { useEffect, useMemo, useState, useRef } from "react";
import useActionModalMotion from "@/hooks/useActionModalMotion";
import {
  Loader2,
  Music2,
  X,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  ExternalLink,
  CirclePlay,
  ThumbsUp,
  ThumbsDown,
  EyeOff,
  RotateCcw,
  Undo2,
  MoreHorizontal,
} from "lucide-react";
import useModalGuard from "@/hooks/useModalGuard";
import { useServerOnline } from "@/context/ServerStatusContext";
import { useLanguage } from "@/lib/language/LanguageProvider";

function sourceIconPath(source) {
  const key = String(source || "").toLowerCase();
  if (key === "spotify") return "/spotify.png";
  if (key === "itunes") return "/itunes.png";
  if (key === "deezer") return "/deezer.png";
  return "";
}

function SourceLinkIcon({ source, className = "" }) {
  const iconPath = sourceIconPath(source);
  if (iconPath) {
    return (
      <OptimizedImage
        src={iconPath}
        alt=""
        aria-hidden="true"
        decoding="async"
        className={`${className} object-contain`}
      />
    );
  }
  return <ExternalLink className={className} />;
}

// Botón de icono de la fila de controles (sin texto: el nombre va en
// `aria-label` para lectores de pantalla).
function ControlIconButton({ icon: Icon, label, onClick, pressed, disabled = false, busy = false, activeClassName = "" }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-pressed={pressed}
      className={`sv-optical flex h-10 w-10 items-center justify-center rounded-full transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70 disabled:cursor-not-allowed disabled:opacity-40 ${
        pressed && activeClassName
          ? activeClassName
          : "bg-white/5 text-white/65 hover:bg-white/10 hover:text-white"
      }`}
    >
      {busy ? (
        <Loader2 className="h-[18px] w-[18px] animate-spin" aria-hidden="true" />
      ) : (
        <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
      )}
    </button>
  );
}

// Interruptor de reproducción automática: el de Ajustes (ToggleRow) en pequeño,
// con un icono en lugar de texto.
function AutoplaySwitch({ checked, disabled, onChange }) {
  const { t } = useLanguage();
  return (
    <div className="flex items-center gap-2.5">
      <CirclePlay className="h-5 w-5 text-white/60" aria-hidden="true" />
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={t("Reproducción automática al abrir la ficha")}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative h-7 w-12 shrink-0 rounded-full transition-all duration-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 disabled:cursor-not-allowed disabled:opacity-60 ${
          checked
            ? "bg-emerald-500/80 shadow-[0_0_12px_rgba(16,185,129,0.3)]"
            : "bg-white/10"
        }`}
      >
        <span
          aria-hidden="true"
          className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow-md transition-all duration-300 ${
            checked ? "left-6" : "left-1"
          }`}
        />
      </button>
    </div>
  );
}

export default function SoundtrackModal({
  open,
  onClose,
  title,
  tracks = [],
  loading = false,
  error = "",
  initialTrackId = null,
  searchUrl = "",
  // Modo soundtrack de la ficha (useAmbientSoundtrack): si la banda sonora
  // suena sola al abrir una ficha. Con `onAutoplayChange` aparece un
  // interruptor bajo el volumen (es la misma preferencia que Ajustes); sin él
  // (p. ej. desde DetailModal) no se pinta. El altavoz NO la toca: solo
  // silencia este reproductor.
  autoplay = true,
  onAutoplayChange = null,
  // Valoración del soundtrack de este título (src/lib/soundtrack/
  // soundtrackFeedback.js). Con `onFeedback` aparecen 👍 / 👎 / revertir /
  // ocultar:
  //   "confirm"  lo da por bueno (otra vez: lo deja sin valorar);
  //   "dislike"  descarta este resultado y busca otra alternativa;
  //   "undo"     revertir el último 👎: vuelve al soundtrack anterior (solo
  //              con `rejectionCount` > 0);
  //   "hide"     no mostrar el soundtrack de este título;
  //   "reset"    olvidar todos los descartes (cuando ya no quedan alternativas).
  // `pendingAction`: la de esas acciones cuya búsqueda está en curso.
  feedbackStatus = null,
  rejectionCount = 0,
  onFeedback = null,
  pendingAction = null,
}) {
  const { t } = useLanguage();
  const online = useServerOnline();
  const audioRef = useRef(null);

  const trackQueue = useMemo(
    () => tracks.filter((track) => track?.trackName),
    [tracks],
  );
  const playableTracks = useMemo(
    () => trackQueue.filter((track) => track?.previewUrl),
    [trackQueue],
  );

  const [selectedId, setSelectedId] = useState(null);
  const [isPlaying, setIsPlaying] = useState(true);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.3);
  const [isMuted, setIsMuted] = useState(false);
  const showAutoplaySwitch = typeof onAutoplayChange === "function";
  const showFeedback = typeof onFeedback === "function";
  const hasOptions = showAutoplaySwitch || showFeedback;
  // Reproducción automática y valoración van plegadas tras el botón de tres
  // puntos de la fila del volumen, para que el modal no sea tan alto.
  const [optionsOpen, setOptionsOpen] = useState(false);
  const canUndo = showFeedback && rejectionCount > 0;
  const busy = Boolean(pendingAction);

  useEffect(() => {
    const audio = audioRef.current;
    // Al cerrar, la música para ya: el <audio> sigue montado mientras dura la
    // animación de salida (y el modal entero queda montado entre aperturas).
    if (!open) {
      audio?.pause();
      return;
    }
    const initialTrack =
      trackQueue.find((track) => track.id === initialTrackId) || trackQueue[0];
    setSelectedId(initialTrack?.id || null);
    setIsPlaying(Boolean(initialTrack?.previewUrl));
    setProgress(0);
    // Silenciar vale solo para esa vez: al volver a abrir, suena.
    setIsMuted(false);
    setOptionsOpen(false);
    // Reabierto a mitad de la salida: es el mismo <audio>, pausado al cerrar.
    if (audio?.paused && initialTrack?.previewUrl) audio.play().catch(() => {});
  }, [initialTrackId, open, trackQueue]);

  useModalGuard({ open, onClose, closeOnBack: true });

  // Sincronizar volumen e inicializar el reproductor con el volumen correcto
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = isMuted ? 0 : volume;
      audioRef.current.muted = isMuted;
    }
  }, [selectedId, open, volume, isMuted]);

  // Controles del reproductor de audio
  const togglePlay = () => {
    if (!selectedTrack?.previewUrl) return;
    if (audioRef.current) {
      if (isPlaying) audioRef.current.pause();
      else audioRef.current.play();
      setIsPlaying(!isPlaying);
    }
  };

  const handleTimeUpdate = () => {
    if (audioRef.current) {
      setProgress(audioRef.current.currentTime);
    }
  };

  const handleLoadedMetadata = () => {
    if (audioRef.current) {
      audioRef.current.volume = isMuted ? 0 : volume;
      audioRef.current.muted = isMuted;
      setDuration(audioRef.current.duration);
    }
  };

  const handleEnded = () => {
    if (hasNext) {
      goNext();
    } else {
      setIsPlaying(false);
      setProgress(0);
    }
  };

  const handleSeek = (e) => {
    const val = Number(e.target.value);
    if (audioRef.current) {
      audioRef.current.currentTime = val;
      setProgress(val);
    }
  };

  const handleVolumeChange = (e) => {
    const val = Number(e.target.value);
    if (audioRef.current) {
      audioRef.current.volume = val;
      setVolume(val);
      setIsMuted(val === 0);
    }
  };

  const toggleMute = () => {
    if (audioRef.current) {
      const nextMuted = !isMuted;
      audioRef.current.muted = nextMuted;
      setIsMuted(nextMuted);
    }
  };

  const formatTime = (time) => {
    if (!time || isNaN(time)) return "0:00";
    const min = Math.floor(time / 60);
    const sec = Math.floor(time % 60);
    return `${min}:${sec < 10 ? "0" : ""}${sec}`;
  };

  const actionMotion = useActionModalMotion(open);
  if (!actionMotion.present) return null;

  const selectedTrack =
    trackQueue.find((track) => track.id === selectedId) ||
    trackQueue[0] ||
    null;

  const currentIndex = selectedTrack
    ? trackQueue.findIndex((track) => track.id === selectedTrack.id)
    : -1;
  const hasPrev = currentIndex > 0;
  const hasNext = currentIndex >= 0 && currentIndex < trackQueue.length - 1;
  const selectedExternalUrl = selectedTrack?.externalUrl || searchUrl;
  const selectedHasPreview = Boolean(selectedTrack?.previewUrl);

  const goPrev = () => {
    if (!hasPrev) return;
    const prevTrack = trackQueue[currentIndex - 1];
    setSelectedId(prevTrack?.id);
    setIsPlaying(Boolean(prevTrack?.previewUrl));
    setProgress(0);
  };

  const goNext = () => {
    if (!hasNext) return;
    const nextTrack = trackQueue[currentIndex + 1];
    setSelectedId(nextTrack?.id);
    setIsPlaying(Boolean(nextTrack?.previewUrl));
    setProgress(0);
  };

  return (
    <div className={`fixed inset-0 z-[10000] flex items-center justify-center p-4${actionMotion.closing ? " pointer-events-none" : ""}`}>
      <div
        ref={actionMotion.backdropRef}
        className="absolute inset-0 bg-black/60 backdrop-blur-lg"
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        // El reproductor se ajusta al alto disponible sin desplazarse: la
        // portada encoge y los huecos entre bloques se estrechan con el alto
        // de la pantalla (ver el contenedor de la pista). `overflow-y-auto`
        // queda solo como red de seguridad en alturas absurdas.
        ref={actionMotion.panelRef}
        className={`relative flex sv-modal-max-h w-full max-w-[460px] modal-short:max-w-[44rem] flex-col overflow-y-auto overscroll-contain rounded-[2rem] [scrollbar-width:none] ${LIQUID_GLASS_PANEL}`}
        role="dialog"
        aria-modal="true"
        aria-label={t("Soundtrack de {n}", { n: title || "este título" })}
      >
        {loading ? (
          <div className="flex h-96 flex-col items-center justify-center gap-3 text-zinc-400">
            <Loader2 className="h-10 w-10 animate-spin text-yellow-300" />
            <p className="text-base font-medium">
              {pendingAction === "dislike"
                ? t("Buscando otra alternativa...")
                : pendingAction === "undo"
                  ? t("Recuperando el soundtrack anterior...")
                  : t("Buscando música...")}
            </p>
          </div>
        ) : selectedTrack ? (
          // Columna flexible: `min-h-0` deja que encoja al tope del panel y
          // la portada (único bloque con `min-h` bajo) absorbe lo que falte.
          // Huecos y relleno vertical con `clamp(…dvh…)`: anchos en pantallas
          // altas, estrechos en las bajas. En pantalla baja y apaisada
          // (`modal-short:`, móvil en horizontal) no cabe en columna: rejilla
          // de dos columnas, portada a la izquierda y el resto a la derecha
          // (controles y volumen comparten fila).
          <div className="flex min-h-0 w-full flex-col items-center gap-[clamp(0.625rem,2.6dvh,2rem)] px-8 py-[clamp(1.25rem,4dvh,2rem)] modal-short:grid modal-short:grid-cols-[auto_minmax(0,1fr)_auto] modal-short:content-center modal-short:gap-x-5 modal-short:gap-y-1.5 modal-short:px-5 modal-short:py-3">
            {/* --- CABECERA --- */}
            <div className="flex w-full shrink-0 justify-between items-center modal-short:col-span-2 modal-short:col-start-2">
              {selectedExternalUrl ? (
                <a
                  href={selectedExternalUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex h-11 w-11 items-center justify-center transition-transform hover:scale-110 text-white/70 hover:text-white"
                  aria-label={t("Escuchar {n} en {n2}", { n: selectedTrack?.trackName || title || "soundtrack", n2: selectedTrack?.source || "la web" })}
                >
                  <SourceLinkIcon
                    source={selectedTrack?.source}
                    className="h-7 w-7 sm:h-8 sm:w-8 drop-shadow-md"
                  />
                </a>
              ) : (
                <div className="w-11 h-11" />
              )}

              {/* El título de la película o serie se muestra ENTERO: envuelve
                  en varias líneas en vez de recortarse. La columna ocupa el
                  hueco que dejan los dos botones (`flex-1` + `min-w-0`), y el
                  texto parte por palabras; solo un título de una sola palabra
                  larguísima partiría por letras. */}
              <div className="flex min-w-0 flex-1 flex-col items-center px-2">
                <div className="w-full text-[11px] font-bold uppercase tracking-[0.2em] text-white/80 text-center text-balance [overflow-wrap:anywhere] drop-shadow-sm">
                  {title || t("Soundtrack")}
                </div>
                <div className="text-[10px] font-semibold text-white/40 mt-1">
                  {currentIndex + 1}{" "}{t("DE")}{" "}{trackQueue.length}
                </div>
                {playableTracks.length > 0 &&
                  playableTracks.length < trackQueue.length && (
                    <div className="text-[10px] font-semibold text-white/30 mt-0.5">
                      {playableTracks.length}{" "}{t("con preview")}
                    </div>
                  )}
              </div>

              <button
                type="button"
                onClick={onClose}
                className="flex h-11 w-11 items-center justify-center rounded-full bg-white/5 text-white/70 hover:bg-white/10 hover:text-white transition shadow-sm"
                aria-label={t("Cerrar (Esc)")}
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* --- PORTADA --- */}
            {/* Alto propio de 18/20rem que ENCOGE (hasta 3rem) cuando el resto
                no cabe; el cuadrado sigue al alto con `aspect-square`. En
                `modal-short:` ocupa la columna izquierda con el alto del panel. */}
            <div className="flex h-72 min-h-12 w-full shrink justify-center sm:h-80 modal-short:col-start-1 modal-short:row-span-6 modal-short:row-start-1 modal-short:h-[min(20rem,calc(var(--sv-modal-max-h)-1.5rem))] modal-short:w-auto modal-short:self-center">
            <div className="relative h-full aspect-square max-w-full rounded-[clamp(1rem,12%,2.5rem)] overflow-hidden shadow-[0_30px_60px_-15px_rgba(0,0,0,0.9)] transition-transform duration-500 hover:scale-[1.02]">
              {selectedTrack.artworkUrl ? (
                <OptimizedImage
                  src={selectedTrack.artworkUrl}
                  alt={selectedTrack.trackName}
                  decoding="async"
                  fetchPriority="high"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-white/5">
                  <Music2 className="h-1/3 w-1/3 text-yellow-300/50" />
                </div>
              )}
            </div>
            </div>

            {/* --- INFO PISTA --- */}
            <div className="w-full shrink-0 text-center space-y-1 modal-short:col-span-2 modal-short:col-start-2 modal-short:space-y-0">
              <h4 className="text-[clamp(1.25rem,3.4dvh,1.5rem)] leading-tight sm:text-[clamp(1.25rem,3.4dvh,1.875rem)] modal-short:text-base font-black text-white drop-shadow-md text-balance line-clamp-2 [overflow-wrap:anywhere]" title={selectedTrack.trackName}>
                {selectedTrack.trackName}
              </h4>
              {/* Hasta DOS líneas de intérpretes: con una sola se cortaban
                  nombres que caben de sobra, y algunas pistas acreditan a diez
                  o más y empujaban los controles fuera del modal. Pasadas las
                  dos líneas (una en `modal-short:`) se recorta con puntos
                  suspensivos; el nombre completo queda en `title`. El tamaño
                  de letra baja con el alto de la pantalla antes de recortar. */}
              <p className="text-[clamp(0.875rem,2.4dvh,1rem)] sm:text-[clamp(0.875rem,2.4dvh,1.125rem)] modal-short:text-xs modal-short:line-clamp-1 font-medium text-white/70 line-clamp-2 [overflow-wrap:anywhere] drop-shadow-sm" title={selectedTrack.artistName}>
                {selectedTrack.artistName}
              </p>
            </div>

            {selectedHasPreview ? (
              <>
                <audio
                  ref={audioRef}
                  src={selectedTrack.previewUrl}
                  autoPlay
                  preload="metadata"
                  onTimeUpdate={handleTimeUpdate}
                  onLoadedMetadata={handleLoadedMetadata}
                  onEnded={handleEnded}
                  onPlay={() => setIsPlaying(true)}
                  onPause={() => setIsPlaying(false)}
                />

                <div className="w-full shrink-0 flex items-center gap-4 modal-short:col-span-2 modal-short:col-start-2">
                  <span className="text-xs font-semibold text-white/50 w-10 text-right tabular-nums">
                    {formatTime(progress)}
                  </span>
                  <div className="relative flex-1 flex items-center group h-5">
                    <div className="absolute inset-x-0 h-1.5 bg-black/40 backdrop-blur-md rounded-full overflow-hidden pointer-events-none">
                      <div
                        className="h-full bg-gradient-to-r from-white/60 to-white rounded-full transition-all duration-75 shadow-[0_0_10px_rgba(255,255,255,0.5)]"
                        style={{
                          width: `${(progress / (duration || 1)) * 100}%`,
                        }}
                      />
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={duration || 100}
                      value={progress}
                      onChange={handleSeek}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                      aria-label={t("Progreso de la preview")}
                    />
                  </div>
                  <span className="text-xs font-semibold text-white/50 w-10 text-left tabular-nums">
                    {formatTime(duration)}
                  </span>
                </div>
              </>
            ) : (
              <div className="flex w-full shrink-0 flex-col items-center gap-3 rounded-3xl bg-white/5 px-5 py-4 text-center modal-short:col-span-2 modal-short:col-start-2 modal-short:gap-2 modal-short:py-2.5">
                <p className="text-sm font-medium text-white/60">
                  {t("Esta pista no tiene preview disponible.")}
                </p>
                {selectedExternalUrl && (
                  <a
                    href={selectedExternalUrl}
                    target="_blank"
                    rel="noreferrer"
                    className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-bold transition ${
                      selectedTrack?.source === "Spotify"
                        ? "border-[#1DB954]/30 bg-[#1DB954]/15 text-[#1ED760] hover:bg-[#1DB954]/25"
                        : "bg-white/10 text-zinc-200 hover:bg-white/20"
                    }`}
                  >
                    <SourceLinkIcon
                      source={selectedTrack?.source}
                      className="h-4 w-4"
                    />
                    {t("Escuchar en")}{" "}{selectedTrack?.source || t("la web")}
                  </a>
                )}
              </div>
            )}

            {/* --- CONTROLES DE REPRODUCCIÓN --- */}
            <div className="w-full shrink-0 flex items-center justify-center gap-8 modal-short:col-start-2 modal-short:gap-6">
              <button
                type="button"
                onClick={goPrev}
                disabled={!hasPrev}
                className="sv-optical text-white/70 hover:text-white transition disabled:opacity-30 disabled:hover:text-white/70"
              >
                <SkipBack className="w-8 h-8 sm:w-9 sm:h-9 modal-short:h-6 modal-short:w-6 fill-current" />
              </button>

              {selectedHasPreview && (
                <button
                  type="button"
                  onClick={togglePlay}
                  className="sv-optical size-[clamp(3.5rem,10dvh,5rem)] sm:size-[clamp(3.5rem,10dvh,6rem)] modal-short:size-11 rounded-full bg-white/10 backdrop-blur-xl text-white flex items-center justify-center hover:bg-white/20 hover:scale-105 active:scale-95 transition shadow-[0_10px_40px_-10px_rgba(255,255,255,0.2)]"
                  aria-label={t("Reproducir o pausar preview")}
                >
                  {isPlaying ? (
                    <Pause className="size-1/2 fill-current" />
                  ) : (
                    <Play className="size-1/2 fill-current" />
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={goNext}
                disabled={!hasNext}
                className="sv-optical text-white/70 hover:text-white transition disabled:opacity-30 disabled:hover:text-white/70"
              >
                <SkipForward className="w-8 h-8 sm:w-9 sm:h-9 modal-short:h-6 modal-short:w-6 fill-current" />
              </button>
            </div>

            {/* --- VOLUMEN (y botón de más opciones) --- */}
            {(selectedHasPreview || hasOptions) && (
              <div className="w-full shrink-0 flex items-center justify-center gap-4 px-8 modal-short:col-start-3 modal-short:w-auto modal-short:gap-3 modal-short:px-0">
                {selectedHasPreview && (
                  <>
                    <button
                      type="button"
                      onClick={toggleMute}
                      className="sv-optical text-white/60 hover:text-white transition"
                      aria-pressed={isMuted}
                      aria-label={isMuted ? t("Activar el sonido") : t("Silenciar")}
                    >
                      {isMuted || volume === 0 ? (
                        <VolumeX className="w-5 h-5" />
                      ) : (
                        <Volume2 className="w-5 h-5" />
                      )}
                    </button>
                    <div className="relative flex items-center w-28 h-5 group">
                      <div className="absolute inset-x-0 h-1.5 bg-black/40 backdrop-blur-md rounded-full overflow-hidden pointer-events-none">
                        <div
                          className="h-full bg-white/70 group-hover:bg-white rounded-full transition-all duration-75"
                          style={{ width: `${(isMuted ? 0 : volume) * 100}%` }}
                        />
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.01}
                        value={isMuted ? 0 : volume}
                        onChange={handleVolumeChange}
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                      />
                    </div>
                  </>
                )}
                {hasOptions && (
                  <button
                    type="button"
                    onClick={() => setOptionsOpen((v) => !v)}
                    className={`flex h-8 w-8 items-center justify-center rounded-full transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70 ${
                      optionsOpen
                        ? "bg-white/15 text-white"
                        : "text-white/60 hover:bg-white/10 hover:text-white"
                    }`}
                    aria-expanded={optionsOpen}
                    aria-controls="soundtrack-modal-options"
                    aria-label={optionsOpen ? t("Ocultar opciones") : t("Más opciones")}
                  >
                    <MoreHorizontal className="w-5 h-5" aria-hidden="true" />
                  </button>
                )}
              </div>
            )}

            {/* --- REPRODUCCIÓN AUTOMÁTICA Y VALORACIÓN ---
                Solo iconos. Reproducción automática: misma preferencia que
                Ajustes > Reproducción automática del soundtrack. Valoración:
                👍 es correcto · 👎 no lo es, buscar otro · ocultar en esta
                ficha. Fuera del bloque de volumen: se pueden usar aunque la
                pista elegida no tenga preview. Sin servidor no se pueden
                guardar, así que se desactivan (como en Ajustes). */}
            {hasOptions && optionsOpen && (
              <div
                id="soundtrack-modal-options"
                className="flex w-full shrink-0 items-center justify-center gap-4 modal-short:col-span-2 modal-short:col-start-2 animate-in fade-in slide-in-from-top-1 duration-200"
              >
                {showAutoplaySwitch && (
                  <AutoplaySwitch
                    checked={autoplay}
                    disabled={!online}
                    onChange={onAutoplayChange}
                  />
                )}
                {showAutoplaySwitch && showFeedback && (
                  <span aria-hidden="true" className="h-6 w-px bg-white/10" />
                )}
                {showFeedback && (
                  <div className="flex items-center gap-2">
                    <ControlIconButton
                      icon={ThumbsUp}
                      label={t("El soundtrack es correcto")}
                      pressed={feedbackStatus === "confirmed"}
                      activeClassName="bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25"
                      disabled={!online}
                      onClick={() => onFeedback("confirm")}
                    />
                    <ControlIconButton
                      icon={ThumbsDown}
                      label={t("No es el soundtrack correcto: buscar otro")}
                      disabled={!online || busy}
                      busy={pendingAction === "dislike"}
                      onClick={() => onFeedback("dislike")}
                    />
                    {/* Solo tras un 👎: volver al soundtrack anterior si era
                        mejor que el nuevo (o si la búsqueda falló). */}
                    {canUndo && (
                      <ControlIconButton
                        icon={Undo2}
                        label={t("Volver al soundtrack anterior")}
                        disabled={!online || busy}
                        busy={pendingAction === "undo"}
                        onClick={() => onFeedback("undo")}
                      />
                    )}
                    <ControlIconButton
                      icon={EyeOff}
                      label={t("No mostrar el soundtrack de este título")}
                      disabled={!online}
                      onClick={() => onFeedback("hide")}
                    />
                  </div>
                )}
              </div>
            )}

          </div>
        ) : (
          <div className="flex h-[340px] flex-col items-center justify-center gap-3 text-center text-zinc-400 p-6">
            <Music2 className="h-12 w-12 opacity-25" />
            <p className="text-sm">
              {t(error) || t("No se encontraron canciones para este título.")}
            </p>
            {/* Tras un 👎 puede no quedar ninguna alternativa (o fallar la
                búsqueda): volver al soundtrack anterior, empezar de cero
                (olvida todos los descartes) u ocultarlo. */}
            {canUndo && (
              <div className="mt-2 flex items-center gap-2">
                <ControlIconButton
                  icon={Undo2}
                  label={t("Volver al soundtrack anterior")}
                  disabled={!online || busy}
                  onClick={() => onFeedback("undo")}
                />
                <ControlIconButton
                  icon={RotateCcw}
                  label={t("Volver a buscar desde el principio (olvida los descartados)")}
                  disabled={!online || busy}
                  onClick={() => onFeedback("reset")}
                />
                <ControlIconButton
                  icon={EyeOff}
                  label={t("No mostrar el soundtrack de este título")}
                  disabled={!online}
                  onClick={() => onFeedback("hide")}
                />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
