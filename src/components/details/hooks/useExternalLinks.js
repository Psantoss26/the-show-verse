"use client";

// Enlaces externos de la ficha. Resuelve vía API las URLs directas (no de
// búsqueda) cuando puede: web oficial de Trakt (pisa la de TMDb), JustWatch
// (con caché en localStorage para que el icono salga al instante) y
// Letterboxd.

import { useEffect, useMemo, useState } from "react";
import {
  restoredValue,
  useRestorableEffect,
} from "@/lib/details/detailsBackSnapshot";
import {
  buildExternalLinks,
  justwatchCacheKey,
  justwatchQuery,
  letterboxdQuery,
  letterboxdUrl as buildLetterboxdUrl,
  normalizeUrl,
  seriesGraphUrl as buildSeriesGraphUrl,
} from "@/lib/details/externalLinks";
import { pickExternalIds } from "@/lib/details/titleExternalLinks";
import { useLanguage } from "@/lib/language/LanguageProvider";

async function fetchResolvedLink(url, { signal } = {}) {
  const r = await fetch(url, { signal, cache: "no-store" });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j?.error || `Request failed: ${r.status}`);
  return j?.url || null;
}

const localStore = () =>
  typeof window === "undefined" ? null : window.localStorage;

export function useExternalLinks({
  backSnapshot,
  type,
  id,
  endpointType,
  data,
  title,
  yearIso,
  watchLink,
  justwatchUrl,
  filmAffinitySearchUrl,
  resolvedImdbId,
  traktDeferredReady,
}) {
  const { lang } = useLanguage();
  const isMovie = endpointType === "movie";
  const seriesGraphUrl = buildSeriesGraphUrl(type, data);

  const [traktHomepage] = useState(() => restoredValue(backSnapshot, "traktHomepage", null));

  const tmdbOfficialSiteUrl = useMemo(
    () => normalizeUrl(data?.homepage),
    [data?.homepage],
  );
  const [officialSiteUrl, setOfficialSiteUrl] = useState(() => restoredValue(backSnapshot, "officialSiteUrl", tmdbOfficialSiteUrl));

  // Reset al cambiar de título (deja el de TMDb como respaldo).
  useRestorableEffect(backSnapshot, "officialSiteReset", () => {
    setOfficialSiteUrl(tmdbOfficialSiteUrl);
  }, [tmdbOfficialSiteUrl, id]);

  const canLoadOfficialSite = endpointType !== "tv" || traktDeferredReady;

  // Web oficial de Trakt: si existe, pisa la de TMDb.
  useRestorableEffect(backSnapshot, "officialSite", () => {
    if (!id) return;
    if (!canLoadOfficialSite) return;

    const ac = new AbortController();
    (async () => {
      try {
        const r = await fetch(
          `/api/trakt/official-site?type=${endpointType}&tmdbId=${encodeURIComponent(id)}`,
          { signal: ac.signal, cache: "no-store" },
        );
        const j = await r.json().catch(() => ({}));
        if (!r.ok) return;
        const u = normalizeUrl(j?.url);
        if (u) setOfficialSiteUrl(u);
      } catch {
        // ignore
      }
    })();
    return () => ac.abort();
  }, [id, endpointType, canLoadOfficialSite]);

  const letterboxdUrl = buildLetterboxdUrl({ isMovie, title, imdbId: resolvedImdbId });

  const [extLinks, setExtLinks] = useState(() => restoredValue(backSnapshot, "extLinks", {
    justwatch: null,
    letterboxd: null,
    loadingJW: false,
    loadingLB: false,
    errorJW: "",
    errorLB: "",
  }));

  const jwCacheKey = useMemo(
    () => justwatchCacheKey(endpointType, id, yearIso),
    [endpointType, id, yearIso],
  );

  // Hidratar desde caché para que el icono salga al instante en visitas
  // posteriores.
  useEffect(() => {
    try {
      const cached = localStore()?.getItem(jwCacheKey);
      if (cached) setExtLinks((p) => ({ ...p, justwatch: cached || null }));
    } catch {}
  }, [jwCacheKey]);

  useEffect(() => {
    // Sin título: estado y caché a cero.
    if (!title) {
      setExtLinks((p) => ({ ...p, justwatch: null, loadingJW: false, errorJW: "" }));
      try {
        localStore()?.removeItem(jwCacheKey);
      } catch {}
      return;
    }

    const ac = new AbortController();
    const run = async () => {
      // Marca la carga pero NO pone justwatch a null (así no parpadea).
      setExtLinks((p) => ({ ...p, loadingJW: true, errorJW: "" }));
      try {
        const resolved = await fetchResolvedLink(
          `/api/links/justwatch?${justwatchQuery({ title, yearIso, watchLink })}`,
          { signal: ac.signal },
        );
        if (ac.signal.aborted) return;
        setExtLinks((p) => ({ ...p, justwatch: resolved || null, loadingJW: false, errorJW: "" }));
        try {
          const store = localStore();
          if (resolved) store?.setItem(jwCacheKey, resolved);
          else store?.removeItem(jwCacheKey);
        } catch {}
      } catch (e) {
        if (ac.signal.aborted) return;
        // Un fallo no borra la caché.
        setExtLinks((p) => ({ ...p, loadingJW: false, errorJW: e?.message || "Error" }));
      }
    };
    run();
    return () => ac.abort();
  }, [title, watchLink, yearIso, jwCacheKey]);

  useEffect(() => {
    if (!title && !resolvedImdbId) {
      setExtLinks((p) => ({ ...p, letterboxd: null, loadingLB: false, errorLB: "" }));
      return;
    }

    const ac = new AbortController();
    const run = async () => {
      setExtLinks((p) => ({ ...p, loadingLB: true, errorLB: "" }));
      try {
        const resolved = await fetchResolvedLink(
          `/api/links/letterboxd?${letterboxdQuery({ imdbId: resolvedImdbId, title })}`,
          { signal: ac.signal },
        );
        setExtLinks((p) => ({ ...p, letterboxd: resolved || null, loadingLB: false }));
      } catch (e) {
        if (ac.signal.aborted) return;
        setExtLinks((p) => ({ ...p, loadingLB: false, errorLB: e?.message || "Error" }));
      }
    };
    run();
    return () => ac.abort();
  }, [title, resolvedImdbId]);

  const jwHref = justwatchUrl || extLinks.justwatch || null;

  // Ids de TMDb para Instagram y Wikipedia (Facebook y X no se usan).
  const titleExternalIds = useMemo(
    () => pickExternalIds(data?.external_ids),
    [data?.external_ids],
  );
  // Wikipedia se resuelve DENTRO del modal de enlaces y del marcador: así su
  // respuesta no vuelve a pintar la ficha entera a mitad de la entrada.
  const wikipediaQuery = useMemo(
    () => ({
      wikidataId: titleExternalIds.wikidataId,
      imdbId: resolvedImdbId || titleExternalIds.imdbId,
      type,
      tmdbId: id,
    }),
    [titleExternalIds, resolvedImdbId, type, id],
  );

  const externalLinks = useMemo(
    () =>
      buildExternalLinks({
        officialSiteUrl,
        justwatchHref: jwHref,
        isMovie,
        letterboxdHref: letterboxdUrl,
        type,
        seriesGraphHref: seriesGraphUrl,
        filmAffinitySearchUrl,
        instagramId: titleExternalIds.instagramId,
      }),
    [
      officialSiteUrl,
      jwHref,
      isMovie,
      letterboxdUrl,
      type,
      seriesGraphUrl,
      filmAffinitySearchUrl,
      titleExternalIds, lang,
    ],
  );

  return {
    externalLinks,
    wikipediaQuery,
    letterboxdUrl,
    traktHomepage,
    officialSiteUrl,
    extLinks,
  };
}
