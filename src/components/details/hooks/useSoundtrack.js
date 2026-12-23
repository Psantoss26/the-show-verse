"use client";

// Soundtrack de la ficha: pide las pistas a /api/soundtrack (en segundo plano
// al poco de entrar, o en primer plano al abrir el reproductor), las hace
// sonar de fondo (modo soundtrack) y guarda en la cuenta la valoración del
// usuario (👍 / 👎 / revertir / ocultar), que cambia lo que se pide.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  restoredValue,
  useRestorableEffect,
} from "@/lib/details/detailsBackSnapshot";
import useAmbientSoundtrack from "@/lib/details/useAmbientSoundtrack";
import { isSoundtrackAutoplayOn, withSoundtrackAutoplay } from "@/lib/soundtrack/autoplayPreference";
import {
  getSoundtrackFeedback,
  withSoundtrackFeedback,
} from "@/lib/soundtrack/soundtrackFeedback";
import {
  EMPTY_SOUNDTRACK_TRACKS,
  SOUNDTRACK_REFETCH_ACTIONS,
  nextSoundtrackFeedback,
  soundtrackRequestKey as buildRequestKey,
  soundtrackRequestParams,
  soundtrackResult,
  soundtrackSearchQuery as buildSearchQuery,
  spotifySearchUrl,
} from "@/lib/details/soundtrack";
import { useLanguage } from "@/lib/language/LanguageProvider";

export function useSoundtrack({
  backSnapshot,
  endpointType,
  id,
  title,
  originalTitle,
  yearIso,
  preferences,
  updatePreference,
  videoModalOpen,
}) {
  const { t } = useLanguage();
  const [soundtrackModalOpen, setSoundtrackModalOpen] = useState(false);
  const [activeSoundtrackId, setActiveSoundtrackId] = useState(null);
  const [soundtrackTracks, setSoundtrackTracks] = useState(() => restoredValue(backSnapshot, "soundtrackTracks", []));
  const [soundtrackLoading, setSoundtrackLoading] = useState(false);
  const [soundtrackResolved, setSoundtrackResolved] = useState(() => restoredValue(backSnapshot, "soundtrackResolved", false));
  const [soundtrackError, setSoundtrackError] = useState(() => restoredValue(backSnapshot, "soundtrackError", ""));
  // Acción del reproductor cuya búsqueda está en curso (el reproductor lo dice
  // en su espera y desactiva el botón mientras tanto).
  const [soundtrackPendingAction, setSoundtrackPendingAction] = useState(null);
  const soundtrackAbortRef = useRef(null);
  const soundtrackInFlightRef = useRef(null);
  const soundtrackLoadedKeyRef = useRef("");

  // Valoración de este título. Los descartes viajan a /api/soundtrack para que
  // busque otra alternativa; "oculto" apaga todo lo del soundtrack en la ficha.
  const soundtrackFeedback = useMemo(
    () => getSoundtrackFeedback(preferences?.uiSettings, endpointType, id),
    [endpointType, id, preferences?.uiSettings],
  );
  const soundtrackHidden = soundtrackFeedback.status === "hidden";
  const soundtrackExcludeKey = soundtrackFeedback.excluded.join(",");
  const soundtrackSearchQuery = useMemo(
    () => buildSearchQuery({ title, yearIso, endpointType, hidden: soundtrackHidden }),
    [endpointType, soundtrackHidden, title, yearIso],
  );
  const soundtrackSpotifySearchUrl = useMemo(
    () => spotifySearchUrl(soundtrackSearchQuery),
    [soundtrackSearchQuery],
  );
  const soundtrackRequestKey = useMemo(
    () => buildRequestKey({ endpointType, id, title, originalTitle, yearIso, excludeKey: soundtrackExcludeKey }),
    [endpointType, id, originalTitle, soundtrackExcludeKey, title, yearIso],
  );

  const loadSoundtrack = useCallback(
    async ({ background = false, force = false } = {}) => {
      if (!soundtrackSearchQuery) {
        setSoundtrackTracks([]);
        setSoundtrackError("");
        setSoundtrackLoading(false);
        setSoundtrackResolved(true);
        return;
      }

      if (
        !force &&
        soundtrackLoadedKeyRef.current === soundtrackRequestKey &&
        soundtrackResolved
      ) {
        return;
      }

      const inFlight = soundtrackInFlightRef.current;
      if (!force && inFlight?.key === soundtrackRequestKey) {
        if (!background) {
          setSoundtrackLoading(true);
          try {
            await inFlight.promise;
          } catch {
            // The original request path owns the visible error state.
          } finally {
            setSoundtrackLoading(false);
          }
        }
        return inFlight.promise.catch(() => undefined);
      }

      if (force) {
        soundtrackAbortRef.current?.abort();
      }

      const controller = new AbortController();
      soundtrackAbortRef.current = controller;

      if (!background) {
        setSoundtrackLoading(true);
      }
      setSoundtrackResolved(false);
      setSoundtrackError("");

      const promise = (async () => {
        const params = soundtrackRequestParams({
          title,
          endpointType,
          originalTitle,
          yearIso,
          id,
          excludeKey: soundtrackExcludeKey,
        });
        const response = await fetch(`/api/soundtrack?${params}`, {
          signal: controller.signal,
          priority: background ? "low" : "high",
        });
        const payload = await response.json();
        if (!response.ok) {
          throw new Error(payload?.error || t("No se pudo cargar el soundtrack"));
        }
        return payload;
      })();

      soundtrackInFlightRef.current = {
        key: soundtrackRequestKey,
        promise,
      };

      try {
        const payload = await promise;
        if (!controller.signal.aborted) {
          const { tracks, error } = soundtrackResult(payload, { excludeKey: soundtrackExcludeKey });
          soundtrackLoadedKeyRef.current = soundtrackRequestKey;
          setSoundtrackTracks(tracks);
          setSoundtrackError(error);
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setSoundtrackTracks([]);
          setSoundtrackError(
            error?.message || t("No se pudo cargar la música del título."),
          );
        }
      } finally {
        if (soundtrackInFlightRef.current?.promise === promise) {
          soundtrackInFlightRef.current = null;
        }
        if (!controller.signal.aborted) {
          if (!background) {
            setSoundtrackLoading(false);
          }
          setSoundtrackResolved(true);
        }
      }
    },
    [
      endpointType,
      id,
      originalTitle,
      soundtrackExcludeKey,
      soundtrackRequestKey,
      soundtrackResolved,
      soundtrackSearchQuery,
      title,
      yearIso, t,
    ],
  );

  const openSoundtrack = useCallback(
    (trackId = null) => {
      setActiveSoundtrackId(trackId);
      setSoundtrackModalOpen(true);
      void loadSoundtrack({ background: false });
    },
    [loadSoundtrack],
  );

  // MODO SOUNDTRACK: la banda sonora suena de fondo al entrar en la ficha. Se
  // pausa con el tráiler o el reproductor completo abiertos (tienen su propio
  // sonido); en el reproductor se activa o desactiva la reproducción
  // automática.
  const soundtrackAutoplayPref = isSoundtrackAutoplayOn(preferences);
  const soundtrackAmbient = useAmbientSoundtrack({
    // Oculto en esta ficha: tampoco suena de fondo.
    tracks: soundtrackHidden ? EMPTY_SOUNDTRACK_TRACKS : soundtrackTracks,
    // Ajustes > Reproducción automática del soundtrack.
    enabled: soundtrackAutoplayPref,
    suspended: soundtrackModalOpen || videoModalOpen,
    resetKey: `${endpointType}:${id}`,
  });

  // Interruptor del reproductor del soundtrack: es la MISMA preferencia que
  // Ajustes, así que los dos siempre dicen lo mismo. Al activarlo se borra
  // además el silencio local que dejaba el altavoz cuando hacía de interruptor
  // (versiones anteriores); si no, seguiría sin sonar sin forma de saber por qué.
  const { setAutoplay: setAmbientAutoplay } = soundtrackAmbient;
  const handleSoundtrackAutoplayChange = useCallback(
    (value) => {
      if (value) setAmbientAutoplay(true);
      if (value === soundtrackAutoplayPref) return;
      updatePreference?.({
        uiSettings: withSoundtrackAutoplay(preferences?.uiSettings, value),
      });
    },
    [preferences?.uiSettings, setAmbientAutoplay, soundtrackAutoplayPref, updatePreference],
  );

  // 👍 / 👎 / revertir / ocultar del reproductor. Se guarda en la cuenta, por
  // título.
  const handleSoundtrackFeedback = useCallback(
    (action) => {
      const next = nextSoundtrackFeedback(soundtrackFeedback, action, soundtrackTracks);
      if (!next) return;
      if (action === "hide") setSoundtrackModalOpen(false);
      if (SOUNDTRACK_REFETCH_ACTIONS.has(action)) {
        setSoundtrackPendingAction(action);
        setActiveSoundtrackId(null);
        setSoundtrackTracks([]);
        setSoundtrackLoading(true);
      }
      updatePreference?.({
        uiSettings: withSoundtrackFeedback(preferences?.uiSettings, endpointType, id, next),
      });
    },
    [endpointType, id, preferences?.uiSettings, soundtrackFeedback, soundtrackTracks, updatePreference],
  );

  // Cambiaron los descartes (👎, revertir o volver a empezar): pedir el
  // soundtrack con la lista nueva, en primer plano si el reproductor está
  // abierto.
  const lastSoundtrackExcludeKeyRef = useRef(soundtrackExcludeKey);
  useEffect(() => {
    if (lastSoundtrackExcludeKeyRef.current === soundtrackExcludeKey) return;
    lastSoundtrackExcludeKeyRef.current = soundtrackExcludeKey;
    if (!soundtrackSearchQuery) {
      setSoundtrackPendingAction(null);
      return;
    }
    void loadSoundtrack({ background: false, force: true }).finally(() =>
      setSoundtrackPendingAction(null),
    );
  }, [loadSoundtrack, soundtrackExcludeKey, soundtrackSearchQuery]);

  // Todo a cero al cambiar de contenido.
  useRestorableEffect(backSnapshot, "soundtrackReset", () => {
    setSoundtrackModalOpen(false);
    setActiveSoundtrackId(null);
    setSoundtrackTracks([]);
    setSoundtrackLoading(false);
    setSoundtrackResolved(false);
    setSoundtrackError("");
    soundtrackLoadedKeyRef.current = "";
    soundtrackInFlightRef.current = null;
    soundtrackAbortRef.current?.abort();
    soundtrackAbortRef.current = null;
  }, [id, endpointType]);

  // Carga en segundo plano al poco de entrar, cuando el navegador esté libre.
  useEffect(() => {
    if (
      !soundtrackSearchQuery ||
      soundtrackResolved ||
      soundtrackTracks.length
    ) {
      return undefined;
    }

    let idleId = null;
    const timer = window.setTimeout(() => {
      if ("requestIdleCallback" in window) {
        idleId = window.requestIdleCallback(
          () => void loadSoundtrack({ background: true }),
          { timeout: 3500 },
        );
      } else {
        void loadSoundtrack({ background: true });
      }
    }, 1400);

    return () => {
      window.clearTimeout(timer);
      if (idleId !== null && "cancelIdleCallback" in window) {
        window.cancelIdleCallback(idleId);
      }
    };
  }, [
    loadSoundtrack,
    soundtrackResolved,
    soundtrackSearchQuery,
    soundtrackTracks.length,
  ]);

  return {
    soundtrackModalOpen,
    setSoundtrackModalOpen,
    activeSoundtrackId,
    soundtrackTracks,
    soundtrackLoading,
    soundtrackResolved,
    soundtrackError,
    soundtrackHidden,
    soundtrackFeedback,
    soundtrackSearchQuery,
    soundtrackSpotifySearchUrl,
    soundtrackAmbient,
    soundtrackPendingAction,
    openSoundtrack,
    handleSoundtrackAutoplayChange,
    handleSoundtrackFeedback,
  };
}
