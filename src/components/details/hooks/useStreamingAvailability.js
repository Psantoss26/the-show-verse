"use client";

// Dónde ver el título en la ficha: plataformas de JustWatch (con los cines de
// una película en cartelera) y el servidor Plex propio. Cada fuente se guarda en
// sessionStorage (JustWatch 24 h, 6 h con cines; Plex 7 días) y su estado entra
// en la instantánea de vuelta atrás. Devuelve además las listas ya preparadas
// para la fila de plataformas, su modal y el distintivo de la portada.

import { useEffect, useMemo, useState } from "react";
import { restoredValue } from "@/lib/details/detailsBackSnapshot";
import { pickPrimaryProvider } from "@/lib/streaming/platformWordmark";
import { createPlatformItem, dedupeStreamingProviders } from "@/lib/streaming/providers";
import { useLanguage } from "@/lib/language/LanguageProvider";
import { createCinemaPlatformItems, resolveCinemaStatus } from "@/lib/streaming/cinema";
import { fetchStreamingAvailability } from "@/lib/streaming/streamingClient";
import {
  PLEX_CACHE_TTL,
  freshCacheEntry,
  plexCacheKey,
  plexQuery,
  plexUrlFromResponse,
  streamingCacheKey,
  streamingQuery,
  streamingTtlFor,
  withPlexProvider,
} from "@/lib/details/streamingAvailability";

const readCache = (key, ttlFor, label) => {
  try {
    const cached = sessionStorage.getItem(key);
    return cached ? freshCacheEntry(JSON.parse(cached), ttlFor) : null;
  } catch (error) {
    console.error(`Error loading ${label} from cache:`, error);
    return null;
  }
};

export function useStreamingAvailability({ backSnapshot, type, id, endpointType, title, yearIso, imdbId }) {
  // -- JustWatch --
  const [streamingProviders, setStreamingProviders] = useState(() => restoredValue(backSnapshot, "streamingProviders", []));
  const [providersLoading, setProvidersLoading] = useState(() => restoredValue(backSnapshot, "providersLoading", true));
  const [justwatchUrl, setJustwatchUrl] = useState(() => restoredValue(backSnapshot, "justwatchUrl", null));
  const [cinemaInfo, setCinemaInfo] = useState(() => restoredValue(backSnapshot, "cinemaInfo", null)); // Cines (JustWatch) + estreno en España

  // -- Plex --
  const [plexAvailable, setPlexAvailable] = useState(() => restoredValue(backSnapshot, "plexAvailable", false));
  const [plexUrl, setPlexUrl] = useState(() => restoredValue(backSnapshot, "plexUrl", null)); // Enlaces para abrir en Plex (web/app)
  const [plexLoading, setPlexLoading] = useState(() => restoredValue(backSnapshot, "plexLoading", true));

  useEffect(() => {
    if (!title || !id) return;

    const cacheKey = streamingCacheKey(endpointType, id);
    const cached = readCache(cacheKey, streamingTtlFor, "providers");
    if (cached) {
      setStreamingProviders(cached.providers || []);
      setJustwatchUrl(cached.justwatchUrl || null);
      setCinemaInfo(cached.cinema || null);
      setProvidersLoading(false);
      return;
    }

    let cancelled = false;

    (async () => {
      setProvidersLoading(true);
      try {
        const { data: result, fresh } = await fetchStreamingAvailability(
          streamingQuery({ title, endpointType, yearIso, imdbId, id }),
        );
        if (cancelled || !result) return;

        const providers = result.providers || [];
        const nextJustwatchUrl = result.justwatchUrl || null;
        const cinema = result.cinema || null;

        setStreamingProviders(providers);
        setJustwatchUrl(nextJustwatchUrl);
        setCinemaInfo(cinema);

        // Solo se guarda la respuesta real del servidor: una copia sin conexión
        // se pinta pero no se guarda.
        if (fresh) {
          try {
            sessionStorage.setItem(
              cacheKey,
              JSON.stringify({ providers, justwatchUrl: nextJustwatchUrl, cinema, timestamp: Date.now() }),
            );
          } catch (error) {
            console.error("Error saving providers to cache:", error);
          }
        }
      } catch (error) {
        console.error("Error fetching streaming providers:", error);
      } finally {
        if (!cancelled) setProvidersLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [title, id, endpointType, yearIso, imdbId]);

  useEffect(() => {
    if (!title || !id) return;

    const cacheKey = plexCacheKey(endpointType, id);
    const cached = readCache(cacheKey, PLEX_CACHE_TTL, "Plex");
    if (cached) {
      setPlexAvailable(cached.available || false);
      setPlexUrl(cached.plexUrl || null);
      setPlexLoading(false);
      return;
    }

    (async () => {
      setPlexLoading(true);
      try {
        const query = plexQuery({ title, endpointType, yearIso, imdbId, id });
        const response = await fetch(`/api/plex?${query.toString()}`);
        if (!response.ok) return;

        const result = await response.json();
        const available = result.available || false;
        const urls = plexUrlFromResponse(result);

        setPlexAvailable(available);
        setPlexUrl(urls);
        sessionStorage.setItem(cacheKey, JSON.stringify({ available, plexUrl: urls, timestamp: Date.now() }));
      } catch (error) {
        console.error("Error fetching Plex availability:", error);
      } finally {
        setPlexLoading(false);
      }
    })();
  }, [title, id, endpointType, yearIso, imdbId]);

  const language = useLanguage();

  // JustWatch + Plex, sin duplicados y con un máximo de seis.
  const limitedProviders = useMemo(
    () => dedupeStreamingProviders(withPlexProvider(streamingProviders, plexAvailable, plexUrl)).slice(0, 6),
    [streamingProviders, plexAvailable, plexUrl, language],
  );

  const platformItems = useMemo(
    () =>
      limitedProviders
        .map((provider) => createPlatformItem(provider, { endpointType, justwatchUrl, title }))
        .filter((provider) => provider.icon),
    [limitedProviders, endpointType, justwatchUrl, title, language],
  );

  // Cines: el estado (en cartelera / preventa) se calcula aquí con la fecha de
  // hoy, no en el servidor, para que la caché no lo deje desfasado.
  const cinemaStatus = useMemo(
    () => (type === "movie" ? resolveCinemaStatus(cinemaInfo) : null),
    [type, cinemaInfo],
  );

  // Fila de escritorio y modal móvil: primero las cadenas de cine y después
  // el streaming.
  const platformModalItems = useMemo(
    () => [...createCinemaPlatformItems(cinemaStatus, language), ...platformItems],
    [cinemaStatus, platformItems, language],
  );

  // Plataforma principal del distintivo de la portada, según orden de
  // prioridad (Netflix, Prime, Crunchyroll, HBO Max, Disney+, Movistar+).
  const primaryStreamingProvider = useMemo(
    () => pickPrimaryProvider(streamingProviders),
    [streamingProviders],
  );

  return {
    streamingProviders,
    providersLoading,
    justwatchUrl,
    cinemaInfo,
    plexAvailable,
    plexUrl,
    plexLoading,
    platformItems,
    platformModalItems,
    primaryStreamingProvider,
  };
}
