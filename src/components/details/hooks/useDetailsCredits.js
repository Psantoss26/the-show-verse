"use client";

// Créditos de la ficha: director de la película, creadores de la serie y
// reparto de TMDb. Los tres se toman de los datos del servidor cuando vienen
// (`credits` de la película, `created_by` de la serie) y solo si faltan se
// piden al cliente. El reparto de una serie es el agregado de todas las
// temporadas, que no viene en el servidor: la sección arranca en carga para no
// enseñar el de la temporada actual y sustituirlo después. Todo se conserva en
// la instantánea de vuelta atrás y sus cargas no se repiten al volver.

import { useMemo, useState } from "react";
import { restoredValue, useRestorableEffect } from "@/lib/details/detailsBackSnapshot";
import {
  buildCastDataForUI,
  formatCreditNames,
  getMovieDirectorsFromCrew,
  normalizeCastFromTmdb,
  pickCastBase,
  ssrMovieCastFrom,
  tmdbCreditsUrl,
} from "@/lib/details/cast";
import { useLanguage } from "@/lib/language/LanguageProvider";

const TMDB_API_KEY = process.env.NEXT_PUBLIC_TMDB_API_KEY;

export function useDetailsCredits({ backSnapshot, type, id, endpointType, data, castData }) {
  const { t } = useLanguage();
  // -- Director (película): de `data.credits` o, si no viene, de la API --
  const [movieDirector, setMovieDirector] = useState(() => restoredValue(backSnapshot, "movieDirector", () =>
    formatCreditNames(getMovieDirectorsFromCrew(data?.credits?.crew)),
  ));
  const [movieDirectorsCrew, setMovieDirectorsCrew] = useState(() => restoredValue(backSnapshot, "movieDirectorsCrew", () =>
    getMovieDirectorsFromCrew(data?.credits?.crew),
  ));
  const [movieDirectorLoading, setMovieDirectorLoading] = useState(() => restoredValue(backSnapshot, "movieDirectorLoading", false));

  useRestorableEffect(backSnapshot, "movieDirector", () => {
    if (type !== "movie" || !id) {
      setMovieDirectorsCrew([]);
      setMovieDirector(null);
      setMovieDirectorLoading(false);
      return;
    }

    const applyCrew = (crew) => {
      const dirsCrew = getMovieDirectorsFromCrew(crew);
      setMovieDirectorsCrew(dirsCrew);
      setMovieDirector(formatCreditNames(dirsCrew));
    };

    // Con los créditos del servidor no hace falta pedir nada.
    const crew = data?.credits?.crew;
    if (Array.isArray(crew) && crew.length) {
      applyCrew(crew);
      setMovieDirectorLoading(false);
      return;
    }

    const ac = new AbortController();
    let alive = true;
    setMovieDirectorLoading(true);

    (async () => {
      try {
        const res = await fetch(`/api/tmdb/movies/${id}/credits`, {
          signal: ac.signal,
          cache: "no-store",
        });
        const json = await res.json().catch(() => ({}));
        if (!alive) return;
        if (!res.ok) {
          setMovieDirectorsCrew([]);
          setMovieDirector(null);
          setMovieDirectorLoading(false);
          return;
        }
        applyCrew(json?.crew);
      } catch (e) {
        if (alive && e?.name !== "AbortError") {
          setMovieDirectorsCrew([]);
          setMovieDirector(null);
        }
      } finally {
        if (alive) setMovieDirectorLoading(false);
      }
    })();

    return () => {
      alive = false;
      ac.abort();
    };
  }, [type, id, data?.credits?.crew], !movieDirectorLoading);

  // -- Creadores (serie): de `data.created_by` o, si no viene, de la API --
  const [tvCreators, setTvCreators] = useState(() => restoredValue(backSnapshot, "tvCreators", () =>
    Array.isArray(data?.created_by) ? data.created_by : [],
  ));
  const [tvCreatorsLoading, setTvCreatorsLoading] = useState(() => restoredValue(backSnapshot, "tvCreatorsLoading", false));

  useRestorableEffect(backSnapshot, "tvCreators", () => {
    if (type !== "tv" || !id) {
      setTvCreators([]);
      setTvCreatorsLoading(false);
      return;
    }

    const creators = data?.created_by;
    if (Array.isArray(creators) && creators.length) {
      setTvCreators(creators);
      setTvCreatorsLoading(false);
      return;
    }

    const ac = new AbortController();
    let alive = true;
    setTvCreatorsLoading(true);

    (async () => {
      try {
        const res = await fetch(`/api/tmdb/tv/${id}`, {
          signal: ac.signal,
          cache: "no-store",
        });
        const json = await res.json().catch(() => ({}));
        if (!alive) return;
        if (!res.ok) {
          setTvCreators([]);
          setTvCreatorsLoading(false);
          return;
        }
        setTvCreators(Array.isArray(json?.created_by) ? json.created_by : []);
      } catch (e) {
        if (alive && e?.name !== "AbortError") setTvCreators([]);
      } finally {
        if (alive) setTvCreatorsLoading(false);
      }
    })();

    return () => {
      alive = false;
      ac.abort();
    };
  }, [type, id, data?.created_by], !tvCreatorsLoading);

  // -- Reparto de TMDb, en su orden --
  const ssrMovieCast = ssrMovieCastFrom(endpointType, data);
  const [tmdbCast, setTmdbCast] = useState(() => restoredValue(backSnapshot, "tmdbCast", () =>
    ssrMovieCast ? normalizeCastFromTmdb(ssrMovieCast, { isAggregate: false }) : [],
  ));
  const [tmdbCastLoading, setTmdbCastLoading] = useState(() => restoredValue(backSnapshot, "tmdbCastLoading", () =>
    endpointType === "tv" && Boolean(TMDB_API_KEY && id),
  ));
  const [tmdbCastError, setTmdbCastError] = useState(() => restoredValue(backSnapshot, "tmdbCastError", ""));

  useRestorableEffect(backSnapshot, "tmdbCast", () => {
    let ignore = false;
    const ac = new AbortController();

    const fetchCast = async (url, isAggregate) => {
      const r = await fetch(url, { signal: ac.signal, cache: "no-store" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j?.status_message || `TMDb ${r.status}`);
      return normalizeCastFromTmdb(j?.cast, { isAggregate });
    };

    const run = async () => {
      // Sin clave de TMDb se queda el reparto que llega en props.
      if (!TMDB_API_KEY || !id || (endpointType !== "tv" && endpointType !== "movie")) {
        setTmdbCast([]);
        setTmdbCastError("");
        setTmdbCastLoading(false);
        return;
      }

      if (ssrMovieCast) {
        setTmdbCast(normalizeCastFromTmdb(ssrMovieCast, { isAggregate: false }));
        setTmdbCastError("");
        setTmdbCastLoading(false);
        return;
      }

      setTmdbCastLoading(true);
      setTmdbCastError("");

      try {
        let cast;
        if (endpointType === "tv") {
          // El agregado es lo que enseña la web de TMDb; si viene vacío, los
          // créditos de la temporada actual.
          cast = await fetchCast(tmdbCreditsUrl("tv", id, TMDB_API_KEY, { aggregate: true }), true);
          if (!cast.length) cast = await fetchCast(tmdbCreditsUrl("tv", id, TMDB_API_KEY), false);
        } else {
          cast = await fetchCast(tmdbCreditsUrl("movie", id, TMDB_API_KEY), false);
        }
        if (!ignore) setTmdbCast(cast);
      } catch (e) {
        if (!ignore) {
          setTmdbCast([]);
          setTmdbCastError(e?.message || t("Error cargando reparto en TMDb"));
        }
      } finally {
        if (!ignore) setTmdbCastLoading(false);
      }
    };

    run();
    return () => {
      ignore = true;
      ac.abort();
    };
  }, [id, endpointType], !tmdbCastLoading);

  // Reparto Principal: SOLO los intérpretes, en el orden de TMDb. El director o
  // los creadores ya salen en la vista lateral de la sección (pestaña
  // «Equipo»), así que no se repiten delante de los actores.
  const castDataForUI = useMemo(
    () => buildCastDataForUI({ baseCast: pickCastBase(tmdbCast, castData), creativeCredits: [] }),
    [tmdbCast, castData],
  );

  // Reparto de la vista lateral: solo los intérpretes con ficha.
  const sheetCastForUI = useMemo(
    () => pickCastBase(tmdbCast, castData).filter((person) => person?.id && person?.name),
    [tmdbCast, castData],
  );

  const creativeCreditsLoading =
    (type === "movie" && movieDirectorLoading) || (type === "tv" && tvCreatorsLoading);
  const castSectionLoading = creativeCreditsLoading || tmdbCastLoading;

  return {
    movieDirector,
    movieDirectorsCrew,
    movieDirectorLoading,
    tvCreators,
    tvCreatorsLoading,
    tmdbCast,
    tmdbCastLoading,
    tmdbCastError,
    castDataForUI,
    sheetCastForUI,
    castSectionLoading,
  };
}
