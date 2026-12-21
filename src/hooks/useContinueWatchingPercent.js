"use client";

import { useCallback, useEffect, useState } from "react";
import { getLocalInProgress } from "@/lib/api/progressClient";
import { continueWatchingPercentFor } from "@/lib/api/continueWatchingPercent";

// % de «Continuar viendo» de una película (`mediaType: "movie"`) o de un
// episodio (`mediaType: "tv"` + season + episode), o null. Para el botón de
// visionado (`continueWatchingPercent` de TraktWatchedControl). Devuelve
// `[percent, clear]`: `clear` lo quita al instante cuando la entrada se da por
// vista o se descarta desde el modal de historial.
export function useContinueWatchingPercent({
  enabled = true,
  tmdbId,
  mediaType,
  season,
  episode,
}) {
  const [percent, setPercent] = useState(null);

  useEffect(() => {
    if (!enabled || tmdbId == null || !mediaType) {
      setPercent(null);
      return undefined;
    }
    let abort = false;
    (async () => {
      const rows = await getLocalInProgress();
      if (abort) return;
      setPercent(continueWatchingPercentFor(rows, { tmdbId, mediaType, season, episode }));
    })();
    return () => {
      abort = true;
    };
  }, [enabled, tmdbId, mediaType, season, episode]);

  const clear = useCallback(() => setPercent(null), []);

  return [percent, clear];
}
