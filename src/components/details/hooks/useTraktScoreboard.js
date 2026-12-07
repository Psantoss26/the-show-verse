"use client";

// Carga del scoreboard de Trakt en la ficha (nota y votos de la comunidad y
// estadísticas de uso). La nota y los votos llegan primero; las estadísticas
// después, sin bloquear la insignia. Parte del prefetch de page.jsx y de la
// caché local (`tsb_<tipo>_<id>`), y al terminar (o al rendirse) activa
// `traktDeferredReady` para que carguen comentarios, listas y sentimiento.
// El estado vive en useTraktCommunity; aquí llegan sus setters. Se restaura
// al volver atrás con la clave "scoreboard" de `backSnapshot`.

import { useRestorableEffect } from "@/lib/details/detailsBackSnapshot";
import { traktGetScoreboard, traktGetStats } from "@/lib/api/traktClient";
import { withTimeout } from "@/lib/details/traktStatus";
import {
  defaultScoreboard,
  hasNumericScoreboardStats,
  hasScoreboardCommunityData,
  hasUsefulScoreboardData,
  mergeScoreboardState,
  parseScoreboardData,
} from "@/lib/details/traktScoreboard";

export function useTraktScoreboard({
  backSnapshot,
  id,
  traktType,
  scoreboardLookupTraktId,
  initialScoreboard,
  tScoreboard,
  setTScoreboard,
  setTraktDeferredReady,
}) {
  // La nota/votos se cargan primero; las stats llegan despues sin bloquear el badge.
  useRestorableEffect(backSnapshot, "scoreboard", () => {
    let ignore = false;

    const hasNumericStats = hasNumericScoreboardStats;
    const cacheKey = `tsb_${traktType}_${id}`;

    const persistScoreboardCache = (payload) => {
      if (!payload?.found || !hasUsefulScoreboardData(payload)) return;
      try {
        localStorage.setItem(
          cacheKey,
          JSON.stringify({
            ...payload,
            loading: false,
            error: "",
          }),
        );
      } catch {}
    };

    const load = async () => {
      const prefetched = parseScoreboardData(initialScoreboard);
      let workingScoreboard = prefetched?.found ? prefetched : null;

      if (workingScoreboard) {
        setTScoreboard((prev) => mergeScoreboardState(prev, workingScoreboard));
      }

      // Si ya tenemos datos completos del prefetch, guardar en cache y salir.
      if (
        workingScoreboard?.found &&
        hasNumericStats(workingScoreboard.stats)
      ) {
        setTraktDeferredReady(true);
        persistScoreboardCache(workingScoreboard);
        return;
      }

      // Restaurar cache local aunque solo traiga rating/votos.
      try {
        const cached = localStorage.getItem(cacheKey);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (parsed?.found && hasUsefulScoreboardData(parsed)) {
            const hydrated = {
              ...parsed,
              loading: true,
              error: "",
            };
            workingScoreboard = mergeScoreboardState(
              workingScoreboard || defaultScoreboard,
              hydrated,
            );
            setTScoreboard((prev) => mergeScoreboardState(prev, hydrated));
          } else {
            setTScoreboard((p) => ({ ...p, loading: true, error: "" }));
          }
        } else if (!workingScoreboard) {
          setTScoreboard((p) => ({ ...p, loading: true, error: "" }));
        }
      } catch {
        if (!workingScoreboard) {
          setTScoreboard((p) => ({ ...p, loading: true, error: "" }));
        }
      }

      // 1) Cargar primero la parte rápida: rating + votos.
      const hasCommunityAlready = hasScoreboardCommunityData(workingScoreboard);
      if (!hasCommunityAlready) {
        try {
          const quick = await withTimeout(
            traktGetScoreboard({
              type: traktType,
              tmdbId: id,
              traktId: scoreboardLookupTraktId || undefined,
              includeStats: false,
            }),
            5000,
          );
          if (ignore) return;

          const quickResult = parseScoreboardData(quick) || defaultScoreboard;
          const hydratedQuick = {
            ...quickResult,
            loading: true,
            error: "",
          };

          workingScoreboard = mergeScoreboardState(
            workingScoreboard || defaultScoreboard,
            hydratedQuick,
          );
          setTScoreboard((prev) => mergeScoreboardState(prev, hydratedQuick));
          persistScoreboardCache(workingScoreboard);
        } catch {}
      }

      // 2) Si ya tenemos stats numéricas, no hace falta pedirlas otra vez.
      if (hasNumericStats(workingScoreboard?.stats)) {
        setTraktDeferredReady(true);
        persistScoreboardCache(workingScoreboard);
        setTScoreboard((prev) => ({
          ...mergeScoreboardState(prev, workingScoreboard),
          loading: false,
          error: "",
        }));
        return;
      }

      // 3) Cargar stats después, con un reintento corto para cold starts en Vercel.
      const statDelays = [0, 1200];
      for (let attempt = 0; attempt < statDelays.length; attempt++) {
        if (ignore) return;
        if (attempt > 0) {
          await new Promise((r) => setTimeout(r, statDelays[attempt]));
          if (ignore) return;
        }
        try {
          const statsR = await withTimeout(
            traktGetStats({
              type: traktType,
              tmdbId: id,
              traktId: scoreboardLookupTraktId || undefined,
            }),
            9000,
          );
          if (ignore) return;

          if (statsR?.found && statsR?.stats) {
            const withStats = {
              ...(workingScoreboard || defaultScoreboard),
              found: true,
              stats: statsR.stats,
              loading: false,
              error: "",
            };
            workingScoreboard = withStats;
            setTScoreboard((prev) => mergeScoreboardState(prev, withStats));
            if (hasNumericStats(withStats.stats)) {
              setTraktDeferredReady(true);
              persistScoreboardCache(withStats);
              return;
            }
          }
        } catch {}
      }

      // Si las stats no llegan, al menos dejamos rating/votos sin bloquear el resto.
      if (!ignore) {
        // Desbloquear datos de comunidad (comentarios, listas, sentimiento)
        // aunque las stats no hayan llegado — no deben depender de ellas.
        setTraktDeferredReady(true);
        setTScoreboard((prev) => ({
          ...mergeScoreboardState(
            prev,
            workingScoreboard || { ...defaultScoreboard, found: false },
          ),
          loading: false,
          error: "",
        }));
      }
    };

    load();
    return () => {
      ignore = true;
    };
  }, [id, traktType, scoreboardLookupTraktId, initialScoreboard], !tScoreboard.loading);
}
