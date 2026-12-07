"use client";

// Notas por episodio (SeriesGraph) y por temporada (IMDb) de la ficha de una
// serie. Con instantánea de vuelta atrás: al volver a la ficha arranca con lo
// ya cargado y no repite las peticiones.

import { useMemo, useState } from "react";
import {
  restoredValue,
  useRestorableEffect,
} from "@/lib/details/detailsBackSnapshot";
import {
  fetchSeasonRatings,
  missingSeasons,
  pickSeasons,
  readSeasonImdbCache,
  seasonImdbCacheKey,
  seasonNumbersOf,
  seasonStructuresMismatch,
  selectVisibleSeasons,
  seriesGraphSeasonRatingMap,
  writeSeasonImdbCache,
} from "@/lib/details/episodeRatings";

const sessionStore = () =>
  typeof window === "undefined" ? null : window.sessionStorage;

export function useEpisodeRatings({
  backSnapshot,
  type,
  id,
  tmdbSeasons,
  traktSeasons,
  resolvedImdbId,
}) {
  const [ratings, setRatings] = useState(() => restoredValue(backSnapshot, "ratings", null));
  const [ratingsError, setRatingsError] = useState(() => restoredValue(backSnapshot, "ratingsError", null));
  const [ratingsLoading, setRatingsLoading] = useState(() => restoredValue(backSnapshot, "ratingsLoading", false));
  const [seasonImdbRatings, setSeasonImdbRatings] = useState(() => restoredValue(backSnapshot, "seasonImdbRatings", {}));

  // Ratings de episodios desde SeriesGraph (solo series).
  useRestorableEffect(backSnapshot, "episodeRatings", () => {
    let ignore = false;
    async function load() {
      if (type !== "tv") {
        if (!ignore) {
          setRatings(null);
          setRatingsError(null);
          setRatingsLoading(false);
        }
        return;
      }

      if (!ignore) setRatingsError(null);

      setRatingsLoading(true);
      try {
        const res = await fetch(
          `/api/seriesgraph/episode-ratings?tmdbId=${encodeURIComponent(id)}`,
          { cache: "no-store" },
        );
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error);
        if (!ignore) setRatings(json);
      } catch (e) {
        if (!ignore) setRatingsError(e.message);
      } finally {
        if (!ignore) setRatingsLoading(false);
      }
    }
    load();
    return () => {
      ignore = true;
    };
  }, [id, type], !ratingsLoading);

  // TMDb ya llega con la ficha: no esperar al scoreboard ni a Trakt para
  // pintar las temporadas.
  const visibleSeasons = useMemo(
    () => selectVisibleSeasons(tmdbSeasons, traktSeasons),
    [tmdbSeasons, traktSeasons],
  );
  const visibleSeasonNumbers = useMemo(
    () => seasonNumbersOf(visibleSeasons),
    [visibleSeasons],
  );
  const visibleSeasonNumbersKey = visibleSeasonNumbers.join(",");

  // Reparte la media de SeriesGraph por temporada de TMDb. Cubre una
  // temporada absoluta (One Piece) y agrupaciones incompatibles (Gintama).
  const seriesGraphSeasonRatings = useMemo(
    () => seriesGraphSeasonRatingMap(ratings, tmdbSeasons),
    [ratings, tmdbSeasons],
  );
  const seriesGraphStructuresMismatch = useMemo(
    () => seasonStructuresMismatch(ratings, tmdbSeasons),
    [ratings, tmdbSeasons],
  );

  useRestorableEffect(backSnapshot, "seasonImdbRatings", () => {
    if (
      type !== "tv" ||
      !resolvedImdbId ||
      !visibleSeasonNumbers.length ||
      seriesGraphStructuresMismatch
    ) {
      setSeasonImdbRatings({});
      return;
    }

    let ignore = false;
    const controller = new AbortController();
    const cacheKey = seasonImdbCacheKey(id, resolvedImdbId);
    const requested = new Set(visibleSeasonNumbers);

    const run = async () => {
      const cached = readSeasonImdbCache(sessionStore(), cacheKey);
      if (!ignore) setSeasonImdbRatings(pickSeasons(cached, requested));

      const missing = missingSeasons(visibleSeasonNumbers, cached);
      if (!missing.length) return;

      const fetched = await fetchSeasonRatings(
        missing,
        async (seasonNumber) => {
          const params = new URLSearchParams({
            showId: String(id),
            imdbId: resolvedImdbId,
            season: String(seasonNumber),
          });
          const res = await fetch(`/api/ratings/season?${params}`, {
            signal: controller.signal,
            cache: "no-store",
          });
          const json = await res.json().catch(() => ({}));
          return res.ok ? json?.rating : null;
        },
        { isCancelled: () => ignore },
      );

      if (ignore) return;
      const next = { ...cached, ...fetched };
      writeSeasonImdbCache(sessionStore(), cacheKey, next);
      setSeasonImdbRatings(pickSeasons(next, requested));
    };

    run();

    return () => {
      ignore = true;
      controller.abort();
    };
  }, [
    type,
    id,
    resolvedImdbId,
    visibleSeasonNumbersKey,
    visibleSeasonNumbers,
    seriesGraphStructuresMismatch,
  ]);

  return {
    ratings,
    ratingsError,
    ratingsLoading,
    seasonImdbRatings,
    visibleSeasons,
    seriesGraphSeasonRatings,
    seriesGraphStructuresMismatch,
  };
}
