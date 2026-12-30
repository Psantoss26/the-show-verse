// src/components/details/modals/VideoModal.jsx
"use client";
import {
  LIQUID_GLASS_PANEL,
  LIQUID_GLASS_MODAL_HEADER,
  LIQUID_GLASS_MODAL_FOOTER,
  LIQUID_GLASS_SURFACE,
} from "@/lib/ui/liquidGlass";
import LiquidGlassOpticalLayers from "@/components/ui/LiquidGlassOpticalLayers";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import useActionModalMotion from "@/hooks/useActionModalMotion";
import Image from "next/image";
import { X, PlayCircle, ChevronLeft, ChevronRight } from "lucide-react";
import { videoEmbedUrl, videoExternalUrl } from "@/lib/details/videos";
import useModalGuard from "@/hooks/useModalGuard";
import { useLanguage } from "@/lib/language/LanguageProvider";

let youtubeIframeApiPromise = null;

function loadYouTubeIframeApi() {
  if (typeof window === "undefined") return Promise.resolve(null);
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (youtubeIframeApiPromise) return youtubeIframeApiPromise;

  youtubeIframeApiPromise = new Promise((resolve) => {
    const previousReady = window.onYouTubeIframeAPIReady;

    window.onYouTubeIframeAPIReady = () => {
      previousReady?.();
      resolve(window.YT);
    };

    const existingScript = document.querySelector(
      'script[src="https://www.youtube.com/iframe_api"]',
    );
    if (existingScript) return;

    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.async = true;
    document.head.appendChild(script);
  });

  return youtubeIframeApiPromise;
}

function getVideoIdentity(video) {
  return video?.site && video?.key ? `${video.site}:${video.key}` : "";
}

function getPlayerEmbedUrl(video) {
  const url = videoEmbedUrl(video, true);
  if (!url || video?.site !== "YouTube") return url;

  const separator = url.includes("?") ? "&" : "?";
  const origin =
    typeof window !== "undefined"
      ? `&origin=${encodeURIComponent(window.location.origin)}`
      : "";

  return `${url}${separator}enablejsapi=1${origin}`;
}

export default function VideoModal({
  open,
  onClose,
  video: videoProp,
  videos = [],
  onVideoChange,
}) {
  const { t, tmdb } = useLanguage();
  // Quien cierra suele vaciar también el vídeo activo en el mismo clic; el
  // último se conserva mientras el panel vuelve al botón (salida animada).
  const [lastVideo, setLastVideo] = useState(videoProp);
  if (videoProp && videoProp !== lastVideo) setLastVideo(videoProp);
  const video = videoProp ?? (open ? null : lastVideo);
  const iframeRef = useRef(null);
  const skippedVideoKeysRef = useRef(new Set());
  const videoKey = getVideoIdentity(video);

  // LISTA ESTABLE de los vídeos reproducibles del título, en el orden que trae
  // quien abre el modal (ya ordenados por relevancia). El vídeo actual NO se
  // mueve al principio: con él delante, cada paso reordenaría la lista y
  // Anterior/Siguiente no volverían al mismo sitio. Solo se antepone si no
  // está en ella (p. ej. un tráiler elegido aparte).
  const orderedVideos = useMemo(() => {
    const seen = new Set();
    const ordered = [];

    for (const candidate of Array.isArray(videos) ? videos : []) {
      const key = getVideoIdentity(candidate);
      if (!key || seen.has(key) || !videoEmbedUrl(candidate, false)) continue;
      seen.add(key);
      ordered.push(candidate);
    }

    if (videoKey && !seen.has(videoKey) && videoEmbedUrl(video, false)) {
      ordered.unshift(video);
    }

    return ordered;
  }, [video, videoKey, videos]);

  const currentIndex = Math.max(
    0,
    orderedVideos.findIndex((candidate) => getVideoIdentity(candidate) === videoKey),
  );
  const total = orderedVideos.length;
  const prevVideo = currentIndex > 0 ? orderedVideos[currentIndex - 1] : null;
  const nextVideo = currentIndex < total - 1 ? orderedVideos[currentIndex + 1] : null;

  // Sentido del último paso: si un vídeo no se puede reproducir, se salta en
  // ese mismo sentido (retroceder a uno roto no debe mandarte hacia delante).
  const directionRef = useRef(1);

  const goToVideo = useCallback(
    (candidate, direction) => {
      if (!candidate) return;
      directionRef.current = direction;
      onVideoChange?.(candidate);
    },
    [onVideoChange],
  );
  const showPrevVideo = useCallback(
    () => goToVideo(prevVideo, -1),
    [goToVideo, prevVideo],
  );
  const showNextVideo = useCallback(
    () => goToVideo(nextVideo, 1),
    [goToVideo, nextVideo],
  );

  // Vídeo que YouTube no deja reproducir (retirado, privado o sin permiso de
  // inserción): el siguiente reproducible en el sentido en que se iba.
  const skipBrokenVideo = useCallback(() => {
    if (!videoKey || total <= 1) return false;

    skippedVideoKeysRef.current.add(videoKey);
    const direction = directionRef.current;

    for (
      let index = currentIndex + direction;
      index >= 0 && index < total;
      index += direction
    ) {
      const candidate = orderedVideos[index];
      const candidateKey = getVideoIdentity(candidate);
      if (!candidateKey || skippedVideoKeysRef.current.has(candidateKey))
        continue;

      onVideoChange?.(candidate);
      return true;
    }

    return false;
  }, [currentIndex, onVideoChange, orderedVideos, total, videoKey]);

  // Flechas del teclado: anterior / siguiente. No cuando se escribe en un
  // campo, ni con el foco dentro del reproductor (el iframe recibe sus teclas,
  // que YouTube usa para avanzar dentro del propio vídeo).
  useEffect(() => {
    if (!open || total <= 1) return undefined;
    const onKeyDown = (event) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey)
        return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
      )
        return;
      if (event.key === "ArrowLeft" && prevVideo) {
        event.preventDefault();
        showPrevVideo();
      } else if (event.key === "ArrowRight" && nextVideo) {
        event.preventDefault();
        showNextVideo();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, total, prevVideo, nextVideo, showPrevVideo, showNextVideo]);

  // Estado local para controlar la animación de montaje si es necesario,
  // pero aquí usaremos clases de Tailwind 'animate-in' para simplicidad.

  useEffect(() => {
    if (!open) {
      skippedVideoKeysRef.current.clear();
      directionRef.current = 1;
    }
  }, [open]);

  useEffect(() => {
    if (!open || !video || video.site !== "YouTube" || !iframeRef.current)
      return;

    let cancelled = false;

    loadYouTubeIframeApi().then((YT) => {
      if (cancelled || !YT?.Player || !iframeRef.current) return;

      new YT.Player(iframeRef.current, {
        events: {
          onError: () => {
            if (!cancelled) skipBrokenVideo();
          },
        },
      });
    });

    return () => {
      cancelled = true;
    };
  }, [open, skipBrokenVideo, video, videoKey]);

  useModalGuard({ open, onClose, closeOnBack: true });

  const actionMotion = useActionModalMotion(open && !!video);

  // El ancho del modal sale del alto disponible (`.sv-video-modal` en
  // globals.css): vídeo 16:9 + cabecera + pie. Cabecera y pie se miden
  // porque el título puede ocupar varias líneas.
  const headerRef = useRef(null);
  const footerRef = useRef(null);
  const { panelRef } = actionMotion;
  useLayoutEffect(() => {
    const panel = panelRef.current;
    const header = headerRef.current;
    const footer = footerRef.current;
    if (!panel || !header || !footer || typeof ResizeObserver === "undefined") {
      return undefined;
    }
    const sync = () => {
      const chrome = header.offsetHeight + footer.offsetHeight;
      panel.style.setProperty("--sv-video-modal-chrome", `${chrome}px`);
    };
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(header);
    observer.observe(footer);
    return () => observer.disconnect();
  }, [panelRef, actionMotion.present, video]);
  if (!actionMotion.present || !video) return null;

  const embed = getPlayerEmbedUrl(video);
  const ext = videoExternalUrl(video);

  return (
    <div className={`fixed inset-0 z-[10000] flex items-center justify-center px-4 py-1 sm:px-6 sm:py-0${actionMotion.closing ? " pointer-events-none" : ""}`}>
      {/* BACKDROP: Estilo cristal con desenfoque + Animación de fade */}
      <div
        ref={actionMotion.backdropRef}
        className="absolute inset-0 bg-black/60 backdrop-blur-lg"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* ENVOLTURA del modal: en ordenador lleva Anterior / Siguiente FUERA
          del panel, a los lados y centrados en su altura. El panel cede a cada
          lado el hueco de los botones (`lg:max-w`) para que no se salgan de la
          pantalla en ventanas estrechas. */}
      <div
        ref={actionMotion.panelRef}
        className={`sv-video-modal relative w-full${
          total > 1 ? " sv-video-modal-steps" : ""
        }`}
      >
      {total > 1 && (
        <>
          <VideoSideButton
            direction="prev"
            target={prevVideo}
            onClick={showPrevVideo}
          />
          <VideoSideButton
            direction="next"
            target={nextVideo}
            onClick={showNextVideo}
          />
        </>
      )}

      {/* MODAL CONTAINER: Liquid Glass */}
      <div
        className={`relative w-full sv-modal-max-h flex flex-col overflow-hidden rounded-[2rem] ${LIQUID_GLASS_PANEL}`}
        role="dialog"
        aria-modal="true"
      >
        {/* CABECERA, la MISMA que la del modal de soundtrack: enlace a la
            fuente (YouTube) a la izquierda en un hueco de 44 px, título
            centrado en mayúsculas pequeñas —entero, en varias líneas si hace
            falta— con el tipo y la posición debajo, y cerrar a la derecha. */}
        <div
          ref={headerRef}
          className={`flex w-full items-center justify-between gap-2 px-6 pt-6 pb-5 sm:px-8 sm:pt-8 sm:pb-6 ${LIQUID_GLASS_MODAL_HEADER}`}
        >
          {ext ? (
            <a
              href={ext}
              target="_blank"
              rel="noreferrer"
              aria-label={t("Ver en {n}", { n: video.site || "YouTube" })}
              title={t("Ver en {n}", { n: video.site || "YouTube" })}
              className="flex h-11 w-11 shrink-0 items-center justify-center transition-transform hover:scale-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white/70"
            >
              <Image
                src="/youtube.webp"
                alt=""
                width={40}
                height={28}
                aria-hidden="true"
                className="h-7 w-auto object-contain drop-shadow-md"
              />
            </a>
          ) : (
            <div className="h-11 w-11 shrink-0" />
          )}

          <div className="flex min-w-0 flex-1 flex-col items-center px-2">
            <h3 className="w-full text-center text-[11px] font-bold uppercase tracking-[0.2em] text-white/80 text-balance [overflow-wrap:anywhere] drop-shadow-sm">
              {video.name || t("Tráiler Oficial")}
            </h3>
            <div
              className="mt-1 text-[10px] font-semibold uppercase text-white/40 tabular-nums"
              aria-live="polite"
            >
              {video.type || t("Vídeo")}
              {total > 1 ? t(" · {n} de {total}", { n: currentIndex + 1, total }) : ""}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/5 text-white/70 hover:bg-white/10 hover:text-white transition shadow-sm"
            aria-label={t("Cerrar (Esc)")}
            title={t("Cerrar (Esc)")}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* VIDEO AREA: Aspect Ratio cinematográfico */}
        <div className="relative w-full aspect-square max-h-[calc(var(--sv-modal-max-h)-11rem)] sm:aspect-video sm:max-h-none bg-black/40 group">
          {embed ? (
            <iframe
              ref={iframeRef}
              key={videoKey}
              src={embed}
              title={video.name || t("Video")}
              allow="autoplay; encrypted-media; picture-in-picture"
              allowFullScreen
              className="absolute inset-0 w-full h-full"
            />
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-zinc-500">
              <PlayCircle className="w-12 h-12 opacity-30 text-white" />
              <p className="text-sm">
                {t("No se puede reproducir el vídeo insertado.")}
              </p>
            </div>
          )}
        </div>

        {/* FOOTER, en UNA fila y con el mismo margen lateral que la cabecera
            (px-6 / sm:px-8; antes 12 px en móvil y quedaba pegado al borde).
            Móvil y tablet: Anterior · fecha · Siguiente (en dos filas no
            cabía: en teléfonos con poco alto útil el modal recortaba la
            segunda). Ordenador (lg): la fecha, y la navegación fuera del panel,
            a los lados. YouTube y la posición («1 de 8») van en la cabecera. */}
        <div
          ref={footerRef}
          className={`flex items-center gap-3 px-6 py-3 sm:px-8 sm:py-6 ${LIQUID_GLASS_MODAL_FOOTER}`}
        >
          {total > 1 && (
            <VideoStepButton
              direction="prev"
              target={prevVideo}
              onClick={showPrevVideo}
            />
          )}

          <div
            className={`min-w-0 flex-1 text-xs font-semibold text-white/50 ${
              total > 1 ? "text-center lg:text-left" : ""
            }`}
          >
            {video.published_at && (
              <div className={total > 1 ? "truncate" : ""}>
                {t("Publicado el")}{" "}
                <span className="text-white/80">
                  {new Date(video.published_at).toLocaleDateString(tmdb, {
                    year: "numeric",
                    month: "long",
                    day: "numeric",
                  })}
                </span>
              </div>
            )}
          </div>

          {total > 1 && (
            <VideoStepButton
              direction="next"
              target={nextVideo}
              onClick={showNextVideo}
            />
          )}

        </div>
      </div>
      </div>
    </div>
  );
}

// Anterior / Siguiente del ORDENADOR: redondos, de cristal y fuera del panel.
// Entran con el modal deslizándose desde su lado; al pasar el ratón crecen y
// el icono empuja hacia su sentido; al pulsar, se hunden. Sin vídeo al que ir
// (primero / último) se apagan encogiendo, sin dejar de ocupar su sitio.
function VideoSideButton({ direction, target, onClick }) {
  const { t } = useLanguage();
  const isPrev = direction === "prev";
  const Icon = isPrev ? ChevronLeft : ChevronRight;
  const label = isPrev ? t("Vídeo anterior") : t("Vídeo siguiente");
  const hint = target?.name ? `${label}: ${target.name}` : label;
  return (
    <div
      className={`absolute top-1/2 z-10 hidden -translate-y-1/2 lg:block ${
        isPrev
          ? "right-full mr-5 animate-in fade-in slide-in-from-right-6"
          : "left-full ml-5 animate-in fade-in slide-in-from-left-6"
      } duration-500 ease-out`}
    >
      <button
        type="button"
        onClick={onClick}
        disabled={!target}
        aria-label={hint}
        title={target ? `${hint} (${isPrev ? "←" : "→"})` : label}
        className={`sv-optical group/step flex h-14 w-14 items-center justify-center rounded-full text-white ${LIQUID_GLASS_SURFACE} transition-[scale,opacity,background-color] duration-300 ease-out hover:scale-110 hover:bg-white/10 active:scale-95 active:duration-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white/70 disabled:pointer-events-none disabled:scale-75 disabled:opacity-0 motion-reduce:transition-none`}
      >
        <LiquidGlassOpticalLayers />
        <Icon
          className={`relative z-10 h-7 w-7 transition-transform duration-300 ease-out motion-reduce:transition-none ${
            isPrev
              ? "-translate-x-px group-hover/step:-translate-x-1"
              : "translate-x-px group-hover/step:translate-x-1"
          }`}
          aria-hidden="true"
        />
      </button>
    </div>
  );
}

// Anterior / Siguiente de MÓVIL Y TABLET: redondos, a los extremos del pie
// (en ordenador van fuera del panel, ver VideoSideButton). El título del
// vídeo al que llevan va en la etiqueta accesible y en el `title`.
function VideoStepButton({ direction, target, onClick }) {
  const { t } = useLanguage();
  const isPrev = direction === "prev";
  const Icon = isPrev ? ChevronLeft : ChevronRight;
  const label = isPrev ? t("Vídeo anterior") : t("Vídeo siguiente");
  const hint = target?.name ? `${label}: ${target.name}` : label;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!target}
      aria-label={hint}
      title={target ? `${hint} (${isPrev ? "←" : "→"})` : label}
      className="sv-optical flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/10 text-white shadow-sm transition-[scale,opacity,background-color] duration-200 hover:bg-white/15 active:scale-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70 disabled:pointer-events-none disabled:opacity-30 lg:hidden"
    >
      <Icon className="h-6 w-6" aria-hidden="true" />
    </button>
  );
}
