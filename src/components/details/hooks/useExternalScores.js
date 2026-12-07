"use client";

// Notas externas (IMDb, Rotten Tomatoes, Metacritic) y premios de la ficha.
// OMDb aporta RT, MC y el resumen de premios, con caché en localStorage; el
// dataset de IMDb aporta la nota y los votos más recientes; TMDb aporta los
// premios detallados para su sección. También resuelve el id de IMDb, que
// usan los enlaces y las notas por temporada.

import { useState } from "react";
import {
  restoredValue,
  useRestorableEffect,
} from "@/lib/details/detailsBackSnapshot";
import { getExternalIds } from "@/lib/api/tmdb";
import { fetchOmdbByImdb } from "@/lib/api/omdb";
import { fetchImdbRatingByImdb } from "@/lib/api/imdbRatings";
import { fetchTmdbAwards } from "@/lib/api/tmdbAwards";
import {
  extractOmdbExtraScores,
  extractOmdbImdbScore,
  pickFresherImdbScore,
  readOmdbCache,
  writeOmdbCache,
} from "@/lib/details/omdbCache";
import { normalizeOmdbAwards } from "@/lib/details/awardsText";
import {
  EMPTY_EXTRAS,
  RESET_SCORES,
  directImdbId,
  extrasFromCache,
  hasCachedScores,
  imdbScoreFromDataset,
  isOmdbCacheComplete,
} from "@/lib/details/externalScores";

export function useExternalScores({ backSnapshot, type, id, endpointType, data }) {
  const [extras, setExtras] = useState(() => restoredValue(backSnapshot, "extras", { ...EMPTY_EXTRAS }));
  const [externalScoresLoading, setExternalScoresLoading] = useState(() => restoredValue(backSnapshot, "externalScoresLoading", true));
  // Arranca en `true`: los premios se piden SIEMPRE al montar, así que desde
  // el primer fotograma el menú puede reservar el hueco de "Premios" en
  // estado de carga, en vez de que aparezca tarde y desplace las demás
  // secciones.
  const [awardsLoading, setAwardsLoading] = useState(() => restoredValue(backSnapshot, "awardsLoading", true));
  // Id de IMDb (directo de TMDb o vía getExternalIds).
  const [resolvedImdbId, setResolvedImdbId] = useState(() => restoredValue(backSnapshot, "resolvedImdbId", null));

  useRestorableEffect(backSnapshot, "externalScores", () => {
    let abort = false;

    const resolveImdbId = async () => {
      const direct = directImdbId(data);
      if (direct) return direct;
      try {
        const ext = await getExternalIds(endpointType, id);
        return ext?.imdb_id || null;
      } catch {
        return null;
      }
    };

    const run = async () => {
      try {
        setExternalScoresLoading(true);
        // Reset suave al cambiar de contenido.
        setExtras((prev) => ({ ...prev, ...RESET_SCORES }));
        setResolvedImdbId(null);

        const imdbId = await resolveImdbId();
        if (abort) return;
        setResolvedImdbId(imdbId || null);
        if (!imdbId) return;

        const cached = readOmdbCache(imdbId);
        if (hasCachedScores(cached) || cached?.awardsFetched) {
          setExtras((prev) => ({ ...prev, ...extrasFromCache(cached) }));
        }
        if (isOmdbCacheComplete(cached)) return;

        // IMDb va por su cuenta y con timeout corto: no espera a OMDb.
        const imdbPromise = (async () => {
          const imdbDataset = await fetchImdbRatingByImdb(imdbId, {
            timeoutMs: cached?.imdbRating != null ? 1200 : 5000,
          });
          if (abort || !imdbDataset) return;
          const score = imdbScoreFromDataset(imdbDataset);
          if (!score) return;

          // Dataset de IMDb frente a lo que ya se muestre (caché u OMDb): la
          // lectura más reciente, no la que llegue la última.
          setExtras((prev) => ({
            ...prev,
            ...pickFresherImdbScore(score, {
              imdbRating: prev.imdbRating,
              imdbVotes: prev.imdbVotes,
            }),
          }));
          writeOmdbCache(imdbId, score);
        })();

        const omdbPromise = (async () => {
          const omdb = await fetchOmdbByImdb(imdbId);
          if (abort || !omdb) return;

          const { rtScore, mcScore } = extractOmdbExtraScores(omdb);
          const { imdbRating: omdbImdbRating, imdbVotes: omdbImdbVotes } =
            extractOmdbImdbScore(omdb);
          const awards = normalizeOmdbAwards(omdb?.Awards);

          setExtras((prev) => ({
            ...prev,
            ...pickFresherImdbScore(
              { imdbRating: prev.imdbRating, imdbVotes: prev.imdbVotes },
              { imdbRating: omdbImdbRating, imdbVotes: omdbImdbVotes },
            ),
            awards,
            rtScore,
            mcScore,
          }));
          writeOmdbCache(imdbId, {
            awards,
            awardsFetched: true,
            rtScore,
            mcScore,
            imdbRating: omdbImdbRating,
            imdbVotes: omdbImdbVotes,
          });
        })();

        await Promise.allSettled([imdbPromise, omdbPromise]);
      } catch {
        if (!abort) {
          setExtras((prev) => ({ ...prev, ...RESET_SCORES }));
          setResolvedImdbId(null);
        }
      } finally {
        if (!abort) setExternalScoresLoading(false);
      }
    };

    run();
    return () => {
      abort = true;
    };
  }, [type, id, data?.imdb_id, data?.external_ids?.imdb_id, endpointType], !externalScoresLoading);

  // Premios detallados de TMDb para su sección.
  useRestorableEffect(backSnapshot, "awards", () => {
    let abort = false;
    setAwardsLoading(true);
    setExtras((prev) => ({ ...prev, awardsDetails: null }));

    const run = async () => {
      try {
        const awardsData = await fetchTmdbAwards(endpointType, id);
        if (abort) return;
        setExtras((prev) => ({ ...prev, awardsDetails: awardsData || null }));
      } finally {
        if (!abort) setAwardsLoading(false);
      }
    };
    run();
    return () => {
      abort = true;
    };
  }, [endpointType, id], !awardsLoading);

  return { extras, externalScoresLoading, awardsLoading, resolvedImdbId };
}
