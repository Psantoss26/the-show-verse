"use client";

import { startTransition, useEffect, useState } from "react";
import { traktGetScoreboard } from "@/lib/api/traktClient";
import {
  getScoreItemKey,
  readScoreCache,
  readScoreCacheEntries,
  shouldRefreshScore,
  writeScoreCache,
} from "@/lib/userLists/listScoreCache";

// Notas de la comunidad de Trakt para agrupar por «Trakt», con la misma caché
// y los mismos lotes que Favoritos: lo que hay en caché sale al momento y lo
// que falta (o caducó) se pide de 4 en 4, aplicándose por lotes.
// `items`: [{ id, media_type }].
export default function useTraktScoreLoader({ items, enabled }) {
  const [scores, setScores] = useState(() => readScoreCache("trakt"));

  useEffect(() => {
    if (!enabled || !items?.length) return undefined;
    let cancelled = false;

    const load = async () => {
      const cachedEntries = readScoreCacheEntries("trakt");
      const next = new Map();
      cachedEntries.forEach((entry, key) => next.set(key, entry.score));
      if (next.size > 0) startTransition(() => setScores(new Map(next)));

      const now = Date.now();
      const toFetch = items.filter((item) => shouldRefreshScore(item, cachedEntries.get(getScoreItemKey(item)), now));
      const refreshed = new Set();
      for (let i = 0; i < toFetch.length && !cancelled; i += 4) {
        const batch = toFetch.slice(i, i + 4);
        const results = await Promise.all(
          batch.map(async (item) => {
            try {
              const data = await traktGetScoreboard({ type: item.media_type, tmdbId: item.id });
              const rating = data?.community?.rating;
              if (typeof rating !== "number" || Number.isNaN(rating) || !rating) return false;
              const key = getScoreItemKey(item);
              next.set(key, rating);
              refreshed.add(key);
              return true;
            } catch {
              return false;
            }
          }),
        );
        if (!cancelled && results.some(Boolean)) startTransition(() => setScores(new Map(next)));
      }
      if (refreshed.size > 0) writeScoreCache("trakt", next, refreshed);
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [items, enabled]);

  return scores;
}
