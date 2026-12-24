"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useIsPresent } from "framer-motion";
import useTrailerAutoDismiss from "@/hooks/useTrailerAutoDismiss";
import {
  PREVIEW_TRAILER_AUTOPLAY_DELAY_MS,
  markPreviewTrailerBroken,
  markPreviewTrailerPlayable,
  peekPreviewTrailer,
  prefetchPreviewTrailer,
  resolvePreviewTrailer,
} from "@/lib/dashboard/previewTrailer";
import {
  getCachedTrailerAspect,
  getTrailerContentAspect,
} from "@/lib/dashboard/trailerAspect";
import { tr } from "@/lib/language/activeLanguage";
import { useLanguage } from "@/lib/language/LanguageProvider";

// Proporción de la imagen útil del tráiler (sin bandas de panorámico) para
// encajarlo con «cover» exacto. Al instante si ya se midió; si no, como mucho
// lo que tarde getTrailerContentAspect (≤ 1,5 s, tapado por el backdrop).
async function measureAspect(video) {
  if (!video?.key) return null;
  const value =
    getCachedTrailerAspect(video.key) ?? (await getTrailerContentAspect(video.key));
  return { key: video.key, value };
}

/**
 * Tráiler con autoplay de las vistas previas del dashboard. La tarjeta de la
 * preview se MONTA al hacer hover, así que montar = empezar el hover:
 *
 *  1. Al montar se empieza a resolver el tráiler (y la API de YouTube), en
 *     paralelo a la espera; antes se pedía cuando vencía el temporizador.
 *  2. Pasados PREVIEW_TRAILER_AUTOPLAY_DELAY_MS se monta el iframe, oculto tras
 *     el backdrop.
 *  3. El backdrop se funde solo cuando el vídeo se reproduce de verdad
 *     (`playing`, ver useTrailerAutoDismiss).
 *  4. Si YouTube no lo deja reproducir, se pasa al siguiente candidato SIN que
 *     se vea (el backdrop sigue cubriendo) y se recuerda entre visitas: la
 *     siguiente vez el tráiler bueno es el único intento.
 *
 *  5. Un iframe que aún no se ve se SUELTA en cuanto el puntero sale de la
 *     tarjeta (`pointerleave` de `[data-preview-tile]`, antes que cualquier
 *     cierre), y al empezar a cerrarse la vista previa (sale de su
 *     <AnimatePresence>) se cancela el autoplay pendiente. Medido en Chrome con
 *     GPU: al iniciarse, el reproductor de YouTube crea un contexto WebGL en una
 *     `requestIdleCallback` que bloquea el proceso de GPU de TODO el navegador
 *     150-200 ms; si coincidía con el cierre (salir ~1 s después de entrar), la
 *     animación se congelaba ~40 fotogramas. Va en OTRO proceso: desmontarlo al
 *     empezar el cierre llegaba tarde (medido: su callback saltó 20 ms después).
 *     Uno que ya se reproduce se deja: ya pasó por ahí y se ve. Si el puntero
 *     vuelve, el autoplay se arma de nuevo.
 *
 *  6. Antes de montar el iframe se mide el formato real de la imagen del
 *     tráiler (lib/dashboard/trailerAspect.js) y se devuelve en
 *     `trailerAspect`: la tarjeta lo encaja con `.sv-preview-trailer-*`, que
 *     llega a los bordes de arriba y abajo sin bandas ni zoom de más. Se mide
 *     ANTES de mostrarlo para que el iframe no cambie de tamaño a la vista.
 *
 * `onBeforeOpen`: lo que la tarjeta cierra al abrir el tráiler (el soundtrack).
 * `season`: el tráiler de esa temporada de la serie (Calendario: la del
 * episodio que se estrena), ver previewTrailer.js.
 */
export default function usePreviewAutoTrailer({
  id,
  mediaType,
  iframeRef,
  season = null,
  autoplay = true,
  onBeforeOpen,
}) {
  const { lang } = useLanguage();
  const [showTrailer, setShowTrailer] = useState(false);
  const [trailer, setTrailer] = useState(null);
  const [trailerLoading, setTrailerLoading] = useState(false);
  const [error, setError] = useState("");
  const [aspect, setAspect] = useState(null);
  const titleRef = useRef({ id, mediaType, season });
  const onBeforeOpenRef = useRef(onBeforeOpen);
  // Fuera de un <AnimatePresence> siempre es true.
  const isPresent = useIsPresent();
  const presentRef = useRef(isPresent);
  useEffect(() => {
    titleRef.current = { id, mediaType, season };
    onBeforeOpenRef.current = onBeforeOpen;
    presentRef.current = isPresent;
  });

  // Otro título en la misma tarjeta: todo de cero.
  useEffect(() => {
    setShowTrailer(false);
    setTrailer(null);
    setTrailerLoading(false);
    setError("");
    if (!id) return;
    prefetchPreviewTrailer(mediaType, id, season);
    // El formato también se adelanta: al vencer la espera suele estar ya.
    resolvePreviewTrailer(mediaType, id, season)
      .then((video) => measureAspect(video))
      .catch(() => {});
  }, [id, mediaType, season]);

  const openTrailer = useCallback(async () => {
    const { id: currentId, mediaType: currentType, season: currentSeason } =
      titleRef.current;
    if (!currentId) return;
    onBeforeOpenRef.current?.();
    setError("");
    // Ya resuelto (lo normal tras la espera): sin pasar por "cargando".
    const known = peekPreviewTrailer(currentType, currentId, currentSeason);
    const knownAspect = known?.key ? getCachedTrailerAspect(known.key) : null;
    if (known && knownAspect) {
      setAspect({ key: known.key, value: knownAspect });
      setTrailer(known);
      setShowTrailer(true);
      return;
    }
    setTrailerLoading(true);
    try {
      const resolved =
        known ||
        (await resolvePreviewTrailer(currentType, currentId, currentSeason));
      const measured = await measureAspect(resolved);
      // La tarjeta cambió de título mientras tanto, o ya se está cerrando.
      if (titleRef.current.id !== currentId || !presentRef.current) return;
      setAspect(measured);
      setTrailer(resolved || null);
      // Sin tráiler no hay aviso: en la preview no tenerlo no es un error.
      setShowTrailer(Boolean(resolved?.key));
    } catch {
      setTrailer(null);
      setShowTrailer(false);
      setError(tr("No se pudo cargar el trailer."));
    } finally {
      setTrailerLoading(false);
    }
  }, [lang]);

  const toggleTrailer = useCallback(
    (event) => {
      event?.stopPropagation?.();
      if (showTrailer) {
        setShowTrailer(false);
        return;
      }
      openTrailer();
    },
    [openTrailer, showTrailer],
  );

  // Autoplay poco después del hover. El cleanup lo cancela si la tarjeta se
  // desmonta antes (el ratón ya se fue). El ref lee el estado al vencer para
  // no reabrir un tráiler que el usuario haya cerrado o abierto a mano.
  const stateRef = useRef({ showTrailer, trailerLoading });
  useEffect(() => {
    stateRef.current = { showTrailer, trailerLoading };
  });
  const userToggledRef = useRef(false);
  // Sube cuando el puntero vuelve tras soltar el iframe: rearma el autoplay.
  const [rearm, setRearm] = useState(0);
  useEffect(() => {
    if (!autoplay || !isPresent) return undefined;
    const timer = window.setTimeout(() => {
      const s = stateRef.current;
      if (!userToggledRef.current && !s.showTrailer && !s.trailerLoading) {
        openTrailer();
      }
    }, PREVIEW_TRAILER_AUTOPLAY_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [autoplay, openTrailer, id, isPresent, rearm]);

  const handleUnavailable = useCallback(() => {
    const { id: currentId, mediaType: currentType, season: currentSeason } =
      titleRef.current;
    const failed = trailer;
    markPreviewTrailerBroken(currentType, currentId, failed, currentSeason).then(async (next) => {
      if (titleRef.current.id !== currentId) return;
      if (next?.key && next.key !== failed?.key) {
        const measured = await measureAspect(next);
        if (titleRef.current.id !== currentId) return;
        // El siguiente, oculto tras el backdrop hasta que se reproduzca.
        setAspect(measured);
        setTrailer(next);
      } else {
        setShowTrailer(false);
      }
    });
  }, [trailer]);

  const handlePlaying = useCallback(() => {
    const { id: currentId, mediaType: currentType, season: currentSeason } =
      titleRef.current;
    markPreviewTrailerPlayable(currentType, currentId, trailer, currentSeason);
  }, [trailer]);

  const { playing: trailerPlaying } = useTrailerAutoDismiss({
    open: showTrailer,
    iframeRef,
    videoKey: trailer?.key,
    onUnavailable: handleUnavailable,
    onPlaying: handlePlaying,
  });

  // Iframe aún tapado por el backdrop: fuera en cuanto el puntero deja la
  // tarjeta, o como tarde al empezar el cierre (ver punto 5 arriba). Sin cambio
  // visible. `about:blank` lo descarga en el acto, sin esperar al render.
  useEffect(() => {
    if (!showTrailer || trailerPlaying) return undefined;
    const tile = iframeRef.current?.closest("[data-preview-tile]");
    if (!tile) return undefined;
    const onLeave = () => {
      if (userToggledRef.current) return;
      if (iframeRef.current) iframeRef.current.src = "about:blank";
      setShowTrailer(false);
      setTrailerLoading(false);
      tile.addEventListener(
        "pointerenter",
        () => {
          if (presentRef.current) setRearm((n) => n + 1);
        },
        { once: true },
      );
    };
    tile.addEventListener("pointerleave", onLeave);
    return () => tile.removeEventListener("pointerleave", onLeave);
  }, [showTrailer, trailerPlaying, trailer?.key, iframeRef]);
  useEffect(() => {
    if (isPresent || trailerPlaying) return;
    setShowTrailer(false);
    setTrailerLoading(false);
  }, [isPresent, trailerPlaying]);

  // Cerrar/abrir a mano cancela el autoplay pendiente.
  const setShowTrailerByUser = useCallback((value) => {
    userToggledRef.current = true;
    setShowTrailer(value);
  }, []);
  const toggleTrailerByUser = useCallback(
    (event) => {
      userToggledRef.current = true;
      toggleTrailer(event);
    },
    [toggleTrailer],
  );

  return {
    trailer,
    showTrailer,
    setShowTrailer: setShowTrailerByUser,
    trailerLoading,
    trailerPlaying,
    trailerError: error,
    // Proporción útil de la imagen (ancho/alto) o null si aún no se sabe.
    trailerAspect:
      trailer?.key && aspect?.key === trailer.key ? aspect.value : null,
    toggleTrailer: toggleTrailerByUser,
  };
}
