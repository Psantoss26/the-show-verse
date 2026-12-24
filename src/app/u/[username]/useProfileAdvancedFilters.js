"use client";

// Filtros avanzados de las secciones de títulos del Perfil (Favoritos,
// Pendientes, Puntuaciones y Vistos), con el MISMO panel que las páginas de
// usuario. Las entradas del Perfil solo traen id, tipo, título y póster: el
// resto (año, géneros, notas, plataformas…) se pide por título como en el
// Historial, y solo al abrir el panel o con algún filtro activo que lo use.
// El Perfil carga por páginas, así que se filtra lo ya cargado.

import { useCallback, useLayoutEffect, useMemo, useState } from "react";
import { useOptionsSheetController } from "@/components/ui/MobileOptionsSheet";
import { useAdvancedFiltersRequested } from "@/components/userLists/AdvancedFilters";
import {
  applyAdvancedFilters,
  collectGenreOptions,
  collectLanguageOptions,
  createDefaultAdvancedFilters,
  getAdvancedFilterNeeds,
  getYearBounds,
  listActiveAdvancedFilters,
  readAdvancedFilters,
  writeAdvancedFilters,
} from "@/lib/userLists/advancedFilters";
import { useCanonicalProviders } from "@/lib/userLists/canonicalProviders";
import { useLazyWatchCountsAndRatings } from "@/lib/hooks/useUserTitleStates";
import { useTitleMetaMap } from "@/lib/tmdb/titleMetaBatch";
import useImdbScoreLoader from "@/hooks/useImdbScoreLoader";
import useTraktScoreLoader from "@/hooks/useTraktScoreLoader";
import { getTitleGroupingNeeds } from "@/lib/userLists/titleGrouping";
import { readScoreCache } from "@/lib/userLists/listScoreCache";
import { useLanguage } from "@/lib/language/LanguageProvider";

const TV_TYPES = new Set(["tv", "show", "season", "episode"]);
const EMPTY = [];

export function profileAdvancedFiltersKey(section) {
  return `showverse:profile:${section}:advancedFilters:v1`;
}

// Clave por título («movie:603» / «tv:1399»), la de title-meta, notas y
// visionados. Los episodios del diario cuentan como su serie.
export function profileTitleKey(item) {
  const id = Number(item?.tmdbId ?? item?.tmdb_id);
  if (!Number.isFinite(id) || id <= 0) return null;
  const type = item?.mediaType ?? item?.media_type ?? item?.type;
  return `${TV_TYPES.has(type) ? "tv" : "movie"}:${id}`;
}

// `grouping` ({ sort, group, subGroup }): el orden y las agrupaciones de
// Favoritos y Pendientes también piden datos por título (notas, plataformas,
// fechas de visionado); solo los que use lo elegido.
export default function useProfileAdvancedFilters({ section, items, enabled, viewerSignedIn, grouping }) {
  const { lang } = useLanguage();
  const storageKey = profileAdvancedFiltersKey(section);
  // Se lee antes del primer pintado (no en el estado inicial) para que el
  // HTML del servidor y el primer render del cliente coincidan.
  const [filters, setFiltersState] = useState(createDefaultAdvancedFilters);
  useLayoutEffect(() => {
    setFiltersState(enabled ? readAdvancedFilters(storageKey) : createDefaultAdvancedFilters());
  }, [enabled, storageKey]);
  const setFilters = useCallback(
    (next) => {
      setFiltersState(next);
      writeAdvancedFilters(storageKey, next);
    },
    [storageKey],
  );

  // Hoja de filtros de la página (móvil) y panel de avanzados: abiertas o
  // cerradas fuera del estado de la sección, sin repintar las tarjetas.
  const pageSheet = useOptionsSheetController();
  const sheet = useOptionsSheetController();
  const requested = useAdvancedFiltersRequested(sheet, pageSheet) && enabled;
  const filterNeeds = getAdvancedFilterNeeds(enabled ? filters : null);
  const groupingNeeds = getTitleGroupingNeeds(enabled && grouping ? grouping : {});
  const needs = {
    ...filterNeeds,
    titleMeta: filterNeeds.titleMeta || groupingNeeds.titleMeta,
    providers: filterNeeds.providers || groupingNeeds.providers,
    imdb: filterNeeds.imdb || groupingNeeds.imdb,
    trakt: filterNeeds.trakt || groupingNeeds.trakt,
    userRatings: filterNeeds.userRatings || groupingNeeds.userRatings,
    watch: filterNeeds.watch || groupingNeeds.watch,
  };

  const sourceItems = enabled && Array.isArray(items) ? items : EMPTY;
  const titleKeys = useMemo(() => {
    const keys = new Set();
    for (const item of sourceItems) {
      const key = profileTitleKey(item);
      if (key) keys.add(key);
    }
    return [...keys];
  }, [sourceItems]);
  const scoreItems = useMemo(
    () =>
      titleKeys.map((key) => {
        const [type, id] = key.split(":");
        return { id: Number(id), media_type: type };
      }),
    [titleKeys],
  );

  const { metaByKey, pending: titleMetaPending, complete: titleMetaComplete } = useTitleMetaMap(titleKeys, {
    enabled:
      requested || needs.genres || needs.tmdb || needs.titleMeta || needs.languages || needs.votes,
  });
  const { watchCounts, watchDates, ratings: userRatings, ready: watchReady } = useLazyWatchCountsAndRatings({
    enabled: viewerSignedIn && (requested || needs.userRatings || needs.watch),
  });
  const { providersByKey, loading: loadingProviders } = useCanonicalProviders(titleKeys, {
    enabled: needs.providers,
  });
  const [imdbScores, setImdbScores] = useState(() => readScoreCache("imdb"));
  useImdbScoreLoader({
    items: scoreItems,
    enabled: needs.imdb,
    frozen: false,
    setImdbScores,
    setLoading: () => {},
  });

  const traktScores = useTraktScoreLoader({ items: scoreItems, enabled: needs.trakt });

  const getYear = useCallback(
    (item) => {
      const year = Number(item?.year || metaByKey.get(profileTitleKey(item))?.year);
      return Number.isFinite(year) && year > 0 ? year : null;
    },
    [metaByKey],
  );
  const yearBounds = useMemo(() => getYearBounds(sourceItems, getYear), [sourceItems, getYear]);
  const genreOptions = useMemo(
    () => collectGenreOptions(titleKeys, (key) => metaByKey.get(key)?.genreIds),
    [titleKeys, metaByKey, lang],
  );
  const languageOptions = useMemo(
    () => collectLanguageOptions(titleKeys, (key) => metaByKey.get(key)?.originalLanguage),
    [titleKeys, metaByKey, lang],
  );
  const activeFilters = useMemo(
    () => (enabled ? listActiveAdvancedFilters(filters, { yearBounds }) : EMPTY),
    [enabled, filters, yearBounds, lang],
  );

  const filterItems = useCallback(
    (list) => {
      if (!enabled || !activeFilters.length) return list;
      const meta = (item) => metaByKey.get(profileTitleKey(item));
      return applyAdvancedFilters(list, filters, {
        yearBounds,
        getYear,
        getGenres: (item) => meta(item)?.genreIds,
        getTmdbRating: (item) => meta(item)?.voteAverage,
        getUserRating: (item) => userRatings.get(profileTitleKey(item)),
        getImdbRating: (item) => imdbScores.get(profileTitleKey(item)),
        getTraktRating: (item) => traktScores.get(profileTitleKey(item)),
        getProviders: (item) => providersByKey.get(profileTitleKey(item)),
        getRuntime: (item) => meta(item)?.runtime,
        getSeriesStatus: (item) => meta(item)?.status,
        getOriginalLanguage: (item) => meta(item)?.originalLanguage,
        getVoteCount: (item) => meta(item)?.voteCount,
        getMediaType: (item) => (profileTitleKey(item)?.startsWith("tv:") ? "tv" : "movie"),
        getWatchCount: (item) => watchCounts.get(profileTitleKey(item)),
        watchReady,
      });
    },
    [
      enabled,
      activeFilters.length,
      filters,
      yearBounds,
      getYear,
      metaByKey,
      userRatings,
      imdbScores,
      traktScores,
      providersByKey,
      watchCounts,
      watchReady, lang,
    ],
  );

  // Lo que comparten el panel lateral y la hoja móvil. Lo que sale de las
  // fichas llega entero: hasta tenerlas todas, esos grupos no se pintan.
  const groupProps = {
    yearBounds: titleMetaComplete ? yearBounds : null,
    genreOptions: titleMetaComplete ? genreOptions : EMPTY,
    languageOptions: titleMetaComplete ? languageOptions : EMPTY,
    // «Mi nota» y «Visto» son del que mira: sin sesión no hay de dónde sacarlos.
    showUserRating: viewerSignedIn,
    showWatched: viewerSignedIn,
    loadingProviders: needs.providers && loadingProviders,
    loadingTitleMeta: titleMetaPending,
  };

  // La agrupación pedida ya tiene sus datos (año, década, género, plataformas,
  // lo visto): hasta entonces la sección mantiene la anterior, para que las
  // tarjetas no entren en «Sin año» y vuelvan a entrar al llegar el dato.
  const groupingReady =
    !(groupingNeeds.titleMeta && !titleMetaComplete) &&
    !(groupingNeeds.providers && loadingProviders) &&
    !((groupingNeeds.userRatings || groupingNeeds.watch) && viewerSignedIn && !watchReady);

  // Datos por título para ordenar y agrupar (accesores de titleGrouping.js).
  const titleData = useMemo(() => {
    const key = profileTitleKey;
    return {
      mediaType: (item) => (key(item)?.startsWith("tv:") ? "tv" : "movie"),
      year: getYear,
      genreIds: (item) => metaByKey.get(key(item))?.genreIds,
      providers: (item) => providersByKey.get(key(item)),
      tmdbRating: (item) => metaByKey.get(key(item))?.voteAverage,
      imdbRating: (item) => imdbScores.get(key(item)),
      traktRating: (item) => traktScores.get(key(item)),
      userRating: (item) => userRatings.get(key(item)),
      watchCount: (item) => watchCounts.get(key(item)),
      watchedAt: (item) => watchDates.get(key(item)),
    };
  }, [getYear, metaByKey, providersByKey, imdbScores, traktScores, userRatings, watchCounts, watchDates]);

  return { enabled, filters, setFilters, sheet, pageSheet, activeFilters, groupProps, filterItems, titleData, groupingReady };
}
