"use client";


import CardDeleteButton from "@/components/ui/CardDeleteButton";
import OptimizedImage from "@/components/OptimizedImage";
import LogoutConfirmModal from "@/components/auth/LogoutConfirmModal";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, memo, startTransition } from "react";
import { useDrawerWidth } from "@/lib/ui/drawerWidthVar";
import { createPortal } from "react-dom";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import FadePresence from "@/components/ui/FadePresence";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Film,
  Loader2,
  RotateCcw,
  Search,
  Trash2,
  Tv,
  LayoutList,
  LayoutGrid,
  Filter,
  CheckCircle2,
  Eye,
  Layers,
  Grid3x3,
  ArrowUpDown,
  Calendar,
  CalendarDays,
  X,
  LogOut,
  SlidersHorizontal,
} from "lucide-react";

import {
  traktAuthStatus,
  traktGetHistory,
} from "@/lib/api/traktClient";
import LiquidButton from "@/components/LiquidButton";
import FlipReorder from "@/components/ui/FlipReorder";
import useCardEntrance from "@/hooks/useCardEntrance";
import { useIsHistoryNavigation } from "@/lib/hooks/useIsHistoryNavigation";
import { setLocalStorageItem } from "@/lib/storage/localStorageBudget";
import { pickResponsiveColumns, estimateVisibleCards } from "@/lib/ui/entranceFill";
import { isServerUnavailable } from "@/lib/offline/serverError";
import usePreviewOpen from "@/components/preview/usePreviewOpen";
import useStickyToolbarState from "@/hooks/useStickyToolbarState";
import useModalGuard from "@/hooks/useModalGuard";
import useActionModalMotion from "@/hooks/useActionModalMotion";
import HistorySectionNav from "@/components/HistorySectionNav";
import { useSiblingToolbarShift } from "@/lib/hooks/useSiblingToolbarShift";
import { useSiblingArrival } from "@/lib/hooks/useSiblingArrival";
import { useStatCardsHandoff } from "@/lib/hooks/useStatCardsHandoff";
import { LIQUID_GLASS_PANEL } from "@/lib/ui/liquidGlass";
import { useAuth } from "@/context/AuthContext";
import { useTranslation } from "@/lib/i18n";
import {
  normalizeSearchText,
  titleMatchesQuery,
} from "@/lib/search/titleMatching";
import { useTitleNameSearch } from "@/lib/search/useTitleNameSearch";
import { tmdbImageLangsParam } from "@/lib/tmdb/imageLanguages";
import { pickLadderBackdrop, pickLadderPoster } from "@/lib/details/tmdbImages";
import {
  historyEntryMatchesTarget,
  mergeHistoryTopSnapshot,
  selectHistoryCacheEnvelope,
} from "@/lib/userLists/historyCacheSnapshot";
import { LIST_CHANGED_EVENT } from "@/lib/userLists/optimisticListCache";
import {
  buildSeasonEpisodeMetadata,
  HISTORY_EPISODE_STILL_SIZES,
  historyEpisodeMetadataKey,
  historyEpisodeStillSrc,
  historyEpisodeStillSrcSet,
  readResolvedSeasonMetadata,
} from "@/lib/history/episodeSeasonMetadata";
import { reuseCollapsedEntries } from "@/lib/history/reuseCollapsedEntries";
import HoverExpandCard, { HoverExpandZoom } from "@/components/ui/HoverExpandCard";
import usePageToolbarSearchFit from "@/hooks/usePageToolbarSearchFit";
import { ControlledOptionsSheet, OptionsSheetTrigger, SheetAction, SheetOption, SheetOptionGroup, useInOptionsSheet, useOptionsSheetController } from "@/components/ui/MobileOptionsSheet";
import { ImageModeSegmented, ImageModeSheetGroup } from "@/components/ui/ImageModeSelector";
import PageStatCard from "@/components/ui/PageStatCard";
import UserPageBackdrop from "@/components/ui/UserPageBackdrop";
import UserPageHeading from "@/components/ui/UserPageHeading";
import {
  AdvancedFiltersBadge,
  AdvancedFiltersButton,
  AdvancedFiltersPanel,
  AdvancedFiltersSheetButton,
  useAdvancedFiltersRequested,
} from "@/components/userLists/AdvancedFilters";
import {
  applyAdvancedFilters,
  collectGenreOptions,
  collectLanguageOptions,
  findBulkWatchInstants,
  getWatchTimeParts,
  createDefaultAdvancedFilters,
  getAdvancedFilterNeeds,
  getYearBounds,
  listActiveAdvancedFilters,
  readAdvancedFilters,
  writeAdvancedFilters,
} from "@/lib/userLists/advancedFilters";
import { useCanonicalProviders } from "@/lib/userLists/canonicalProviders";
import useUserTitleStates from "@/lib/hooks/useUserTitleStates";
import { PosterViewerIndicator } from "@/components/social/PosterTile";
import { useTitleMetaMap } from "@/lib/tmdb/titleMetaBatch";
import useImdbScoreLoader from "@/hooks/useImdbScoreLoader";
import { readScoreCache } from "@/lib/userLists/listScoreCache";
import {
  initialHistoryRenderLimit,
  nextHistoryRenderStep,
  shouldPrefetchHistory,
} from "@/lib/userLists/historyRenderWindow";
import useOwnCardPoster, { useOwnCardBackdrop } from "@/lib/hooks/useOwnCardPoster";
import { LIST_ROW_SURFACE, LIST_ROW_SURFACE_HOVER } from "@/lib/ui/listRowSurface";

// Tamaño de TMDb de los pósteres de las tarjetas: el mayor estándar (`w780`),
// el mismo escalón que `w1280` en los backdrops. Antes era `w500` y en
// pantallas de alta densidad se veía blando. No se usa `original` (hasta
// ~2000x3000 y 1-2 MB por póster): en una rejilla de decenas de tarjetas
// frenaría la carga sin ganancia visible al tamaño al que se pintan.
const POSTER_CARD_SIZE = "w780";

const TMDB_API_KEY = process.env.NEXT_PUBLIC_TMDB_API_KEY;
const HISTORY_PAGE_SIZE = 200;
const HISTORY_CACHE_KEY = "showverse:history:items:v4";
const HISTORY_CACHE_TTL_MS = 10 * 60 * 1000;
const RESTORATION_COMPLETE_KEY = "showverse:scroll-restoration-complete";
const RESTORATION_COMPLETE_EVENT = "showverse:scroll-restoration-complete";
const RESTORATION_COMPLETE_MAX_AGE_MS = 30_000;
const RESTORATION_RELEASE_FALLBACK_MS = 5_250;
// Los stills y títulos localizados pertenecen a cada episodio. La caché evita
// repetir consultas de una misma temporada al volver a abrir el modal.
const historySeasonMetadataCache = new Map();

function historyErrorStatus(error) {
  return Number(error?.status || error?.payload?.upstreamStatus || 0);
}

// 401/403: la petición fue RECHAZADA. Puede ser una desconexión real de Trakt…
// o algo pasajero (el access token del backend acaba de caducar y el refresco
// iba en vuelo). Sirve para actualizar el indicador de conexión, NUNCA para
// destruir datos: ver el manejo del error más abajo.
function isTraktAuthError(error) {
  const status = historyErrorStatus(error);
  return status === 401 || status === 403;
}

// 429 y 5xx no dicen nada sobre la sesión: el servicio no está disponible.
function isTraktUnavailableError(error) {
  const status = historyErrorStatus(error);
  return status === 429 || status >= 500;
}

// ----------------------------
// UTILS
// ----------------------------
const pad2 = (n) => String(n).padStart(2, "0");

// Persisted in localStorage (survives across sessions) and served
// stale-while-revalidate: cached items paint instantly on the first visit of a
// new session, then a background refresh replaces them. A hard age cap drops
// data that is too old to be useful.
const HISTORY_CACHE_HARD_MAX_AGE = 1000 * 60 * 60 * 24 * 7; // 7 días
// `localStorage` tiene una cuota pequeña y puede rechazar silenciosamente una
// lista larga. La navegación a DetailsClient ocurre dentro de la misma sesión,
// así que esta copia en memoria es la fuente de verdad para volver a una página
// posterior a la primera; localStorage queda como respaldo entre recargas.
let historySessionCache = null;
// Entradas pintadas al salir de la página (ver historyRenderWindow.js): al
// volver atrás se restauran para que la altura y el scroll coincidan.
let historyRenderLimitMemory = null;
// Última lectura de localStorage ya parseada. La lista puede tener miles de
// entradas y se lee varias veces al montar (estado inicial, efecto y loadAuth):
// si el texto no ha cambiado, no se vuelve a parsear.
let historyCacheParseMemo = { raw: null, parsed: null };

function normalizeHistoryCache(cache) {
  if (!Array.isArray(cache?.items)) return null;

  const age = Date.now() - Number(cache.t || 0);
  if (age < 0 || age > HISTORY_CACHE_HARD_MAX_AGE) return null;

  return {
    items: cache.items,
    hasMore: !!cache.hasMore,
    // Cursor de la SIGUIENTE página a cargar. Se persiste para que, al volver
    // (atrás/adelante), la paginación continúe donde estaba en vez de re-pedir
    // desde la página 1. Cachés antiguas sin este campo → 1 (el dedupe evita
    // duplicados si se re-pide una página ya cargada).
    nextPage: Number(cache.nextPage) > 1 ? Number(cache.nextPage) : 1,
    fresh: age < HISTORY_CACHE_TTL_MS,
  };
}

function readHistoryCache() {
  if (typeof window === "undefined") return null;

  const inMemory = normalizeHistoryCache(historySessionCache);
  try {
    const raw = window.localStorage.getItem(HISTORY_CACHE_KEY);
    if (!raw) return inMemory;
    const parsed =
      historyCacheParseMemo.raw === raw
        ? historyCacheParseMemo.parsed
        : JSON.parse(raw);
    historyCacheParseMemo = { raw, parsed };
    const persisted = normalizeHistoryCache(parsed);
    if (!persisted) {
      window.localStorage.removeItem(HISTORY_CACHE_KEY);
      return inMemory;
    }

    // La copia en memoria protege la restauración de listas largas cuando
    // localStorage se queda sin cuota. No puede ser, sin embargo, una lectura
    // ciega: cacheAddHistory actualiza la copia persistida desde DetailsClient.
    // Con fechas iguales, esa copia contiene la mutación optimista y debe ganar;
    // con una fecha más nueva en memoria, conservamos las páginas adicionales.
    const selected = selectHistoryCacheEnvelope(
      inMemory ? historySessionCache : null,
      parsed,
    );
    historySessionCache = selected;
    return normalizeHistoryCache(selected);
  } catch {
    return inMemory;
  }
}

function writeHistoryCache(items, { hasMore = false, nextPage } = {}) {
  if (typeof window === "undefined") return;

  const snapshot = {
    t: Date.now(),
    items: Array.isArray(items) ? items : [],
    hasMore: !!hasMore,
    // Cursor de la siguiente página (para reanudar la paginación al volver).
    nextPage: Number(nextPage) > 1 ? Number(nextPage) : 1,
  };
  historySessionCache = snapshot;

  try {
    setLocalStorageItem(HISTORY_CACHE_KEY, JSON.stringify(snapshot));
  } catch {}
}

// Totales de todo el historial (el backend los da con la página 1). La lista se
// carga de 200 en 200, así que la cabecera no puede contarlos con lo cargado.
const HISTORY_TOTALS_KEY = "showverse:history:totals:v1";
const HISTORY_TOTALS_FIELDS = ["plays", "titles", "movies", "episodes", "movieTitles", "showTitles"];

function normalizeHistoryTotals(totals) {
  if (!totals || typeof totals !== "object") return null;
  const out = {};
  for (const field of HISTORY_TOTALS_FIELDS) {
    const n = Number(totals[field]);
    if (!Number.isFinite(n) || n < 0) return null;
    out[field] = n;
  }
  return out;
}

function readHistoryTotals() {
  if (typeof window === "undefined") return null;
  try {
    return normalizeHistoryTotals(
      JSON.parse(window.localStorage.getItem(HISTORY_TOTALS_KEY) || "null"),
    );
  } catch {
    return null;
  }
}

function writeHistoryTotals(totals) {
  if (typeof window === "undefined") return;
  try {
    if (totals) {
      setLocalStorageItem(HISTORY_TOTALS_KEY, JSON.stringify(totals));
    } else {
      window.localStorage.removeItem(HISTORY_TOTALS_KEY);
    }
  } catch {}
}

// Resta de los totales las entradas quitadas de la lista cargada. Las vistas
// son exactas; un título solo baja cuando se ha borrado entero (`wholeTitle`),
// porque una reproducción suelta puede tener otras sin cargar.
function subtractRemovedFromTotals(totals, removed, { wholeTitle = false } = {}) {
  if (!totals || !removed.length) return totals;
  const next = { ...totals };
  const removedTitles = new Set();
  for (const item of removed) {
    const type = getItemType(item);
    next.plays -= 1;
    if (type === "movie") next.movies -= 1;
    if (type === "show") next.episodes -= 1;
    removedTitles.add(`${type}:${getTmdbId(item)}`);
  }
  if (wholeTitle) {
    for (const key of removedTitles) {
      if (key.startsWith("movie:")) next.movieTitles -= 1;
      if (key.startsWith("show:")) next.showTitles -= 1;
    }
  }
  for (const field of HISTORY_TOTALS_FIELDS) next[field] = Math.max(0, next[field]);
  next.titles = next.movieTitles + next.showTitles;
  return next;
}

const HISTORY_RENDER_LIMIT_KEY = "showverse:history:renderLimit:v1";

function readHistoryRenderLimit() {
  if (historyRenderLimitMemory != null) return historyRenderLimitMemory;
  try {
    return Number(window.sessionStorage.getItem(HISTORY_RENDER_LIMIT_KEY)) || null;
  } catch {
    return null;
  }
}

function writeHistoryRenderLimit(limit) {
  historyRenderLimitMemory = limit;
  try {
    window.sessionStorage.setItem(HISTORY_RENDER_LIMIT_KEY, String(limit));
  } catch {}
}

function clearHistoryCache() {
  if (typeof window === "undefined") return;
  historySessionCache = null;
  historyCacheParseMemo = { raw: null, parsed: null };
  try {
    window.localStorage.removeItem(HISTORY_CACHE_KEY);
    window.localStorage.removeItem(HISTORY_TOTALS_KEY);
  } catch {}
}

function hasCompletedScrollRestoration() {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.sessionStorage.getItem(RESTORATION_COMPLETE_KEY);
    if (!raw) return false;
    const marker = JSON.parse(raw);
    const age = Date.now() - Number(marker?.at || 0);
    const route = `${window.location.pathname}${window.location.search}`;
    return (
      age >= 0 &&
      age <= RESTORATION_COMPLETE_MAX_AGE_MS &&
      marker?.route === route
    );
  } catch {
    return false;
  }
}

function ymdLocal(date) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

// Formateadores de fecha CREADOS UNA SOLA VEZ (módulo). Construir un
// Intl.DateTimeFormat es CARO (~0,5-2ms en móvil); antes se creaban DOS por
// tarjeta en cada render, y al VOLVER (atrás) se renderizan cientos de tarjetas
// de golpe → segundos de bloqueo del hilo principal justo cuando
// <ScrollRestoration> intenta restaurar la posición. Con los formateadores
// cacheados, `format()` es ~100× más barato y la restauración es inmediata.
const DATE_FMT_MONTH_YEAR = new Intl.DateTimeFormat("es-ES", {
  month: "long",
  year: "numeric",
});
const DATE_FMT_FULL_DAY = new Intl.DateTimeFormat("es-ES", {
  weekday: "long",
  day: "2-digit",
  month: "long",
  year: "numeric",
});
const DATE_FMT_MONTH_SHORT = new Intl.DateTimeFormat("es-ES", {
  month: "short",
});
const DATE_FMT_MONTH_LONG = new Intl.DateTimeFormat("es-ES", {
  month: "long",
});
const DATE_FMT_DAY_NUM = new Intl.DateTimeFormat("es-ES", { day: "numeric" });

function formatDateHeader(date, mode = "day") {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return "";
  if (mode === "year") return String(d.getFullYear());
  if (mode === "month") {
    return DATE_FMT_MONTH_YEAR.format(d);
  }
  return DATE_FMT_FULL_DAY.format(d);
}

function formatWatchedBadgeDate(value) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  const month = DATE_FMT_MONTH_SHORT.format(d)
    .replace(".", "")
    .slice(0, 3)
    .toUpperCase();
  const monthLong = DATE_FMT_MONTH_LONG.format(d);
  const day = DATE_FMT_DAY_NUM.format(d);
  return {
    month,
    day,
    label: `${day} ${monthLong}`,
  };
}

const NO_RATINGS = new Map();

const HISTORY_ADVANCED_FILTERS_KEY = "showverse:history:advancedFilters:v1";

// Clave del TÍTULO de una entrada ("movie:603" / "tv:1396"): los filtros
// avanzados miran la película o la serie, no el episodio.
function getHistoryTitleKey(entry) {
  const id = getTmdbId(entry);
  if (!id) return null;
  return `${getItemType(entry) === "movie" ? "movie" : "tv"}:${id}`;
}

function getItemType(entry) {
  const t = entry?.type;
  if (t === "movie" || t === "show") return t;
  if (t === "tv") return "show";
  if (t === "episode" || t === "episodes") return "show";
  if (entry?.movie) return "movie";
  if (entry?.show) return "show";
  return null;
}

function isEpisodeEntry(entry) {
  const t = entry?.type;
  if (t === "episode" || t === "episodes") return true;
  if (entry?.episode) return true;

  // por si tu API lo aplana:
  const s = entry?.season ?? entry?.season_number ?? entry?.seasonNumber;
  const e = entry?.number ?? entry?.episode_number ?? entry?.episodeNumber;
  return s != null && e != null;
}

function getEpisodeMeta(entry) {
  const seasonRaw =
    entry?.episode?.season ??
    entry?.season ??
    entry?.season_number ??
    entry?.seasonNumber;

  const episodeRaw =
    entry?.episode?.number ??
    entry?.episode?.episode ?? // por si algún mapeo raro
    entry?.number ??
    entry?.episode_number ??
    entry?.episodeNumber;

  if (seasonRaw == null || episodeRaw == null) return null;

  const season = Number(seasonRaw);
  const episode = Number(episodeRaw);
  if (!Number.isFinite(season) || !Number.isFinite(episode)) return null;

  const title =
    entry?.episode?.title ??
    entry?.episodeTitle ??
    entry?.episode?.name ??
    null;

  return { season, episode, title };
}

function loadHistorySeasonMetadata(showId, season) {
  const cacheKey = `${showId}:${season}`;
  const cached = historySeasonMetadataCache.get(cacheKey);
  if (cached) return cached instanceof Promise ? cached : Promise.resolve(cached);

  const request = fetch(
    `/api/tmdb/tv/${encodeURIComponent(showId)}/season/${encodeURIComponent(season)}`,
  )
    .then((response) => (response.ok ? response.json() : null))
    .then((payload) => {
      const metadata = buildSeasonEpisodeMetadata(payload);
      historySeasonMetadataCache.set(cacheKey, metadata);
      return metadata;
    })
    .catch(() => {
      const metadata = new Map();
      historySeasonMetadataCache.set(cacheKey, metadata);
      return metadata;
    });

  historySeasonMetadataCache.set(cacheKey, request);
  return request;
}

function historyGroupSeasons(episodes) {
  return [...new Set((episodes || []).map(getEpisodeMeta).filter(Boolean).map((episode) => episode.season))]
    .sort((a, b) => a - b);
}

// Cuántas miniaturas del modal agrupado se piden de entrada (las que caben en
// el panel sin desplazarse); el resto quedan `lazy`.
const HISTORY_GROUP_EAGER_STILLS = 8;
const warmedHistoryGroups = new Set();

// Adelanta la carga del modal de episodios agrupados: al pasar el ratón,
// enfocar o tocar la tarjeta (antes del clic) se piden los metadatos de sus
// temporadas y se precargan y decodifican las primeras miniaturas con el MISMO
// srcset/sizes que pintará el modal, así el navegador elige el mismo candidato
// y al abrirse ya están en la caché de memoria. Una vez por grupo.
function warmHistoryGroup(entry) {
  if (typeof window === "undefined") return;
  const showId = getTmdbId(entry);
  const episodes = Array.isArray(entry?._group) ? entry._group : [];
  const seasons = historyGroupSeasons(episodes);
  if (!showId || !seasons.length) return;
  const warmKey = `${showId}:${seasons.join(",")}`;
  if (warmedHistoryGroups.has(warmKey)) return;
  warmedHistoryGroups.add(warmKey);

  Promise.all(seasons.map((season) => loadHistorySeasonMetadata(showId, season))).then(
    (results) => {
      const merged = new Map();
      for (const result of results) for (const [key, value] of result) merged.set(key, value);
      let preloaded = 0;
      for (const ep of episodes) {
        if (preloaded >= HISTORY_GROUP_EAGER_STILLS) break;
        const meta = getEpisodeMeta(ep);
        const stillPath =
          (meta && merged.get(historyEpisodeMetadataKey(meta.season, meta.episode))?.stillPath) ||
          ep?.still_path ||
          ep?.stillPath ||
          null;
        const src = historyEpisodeStillSrc(stillPath);
        if (!src) continue;
        preloaded += 1;
        const img = new Image();
        img.decoding = "async";
        img.sizes = HISTORY_EPISODE_STILL_SIZES;
        img.srcset = historyEpisodeStillSrcSet(stillPath);
        img.src = src;
        img.decode?.().catch(() => {});
      }
    },
  );
}

// Devuelve { metadata, ready }. Si las temporadas ya están en la caché (porque
// warmHistoryGroup se adelantó o el modal se abrió antes), el PRIMER render ya
// trae las miniaturas: sin pasar por la tarjeta vacía.
function useHistoryEpisodeMetadata(showId, episodes) {
  const seasonSignature = useMemo(() => historyGroupSeasons(episodes).join(","), [episodes]);
  const seasons = useMemo(
    () => (seasonSignature ? seasonSignature.split(",").map(Number).filter(Number.isInteger) : []),
    [seasonSignature],
  );
  const [state, setState] = useState(() => {
    const resolved = readResolvedSeasonMetadata(historySeasonMetadataCache, showId, seasons);
    return { key: `${showId}|${seasonSignature}`, metadata: resolved || new Map(), ready: !!resolved };
  });
  const stateKey = `${showId}|${seasonSignature}`;

  useEffect(() => {
    if (!showId || !seasons.length) {
      setState({ key: stateKey, metadata: new Map(), ready: true });
      return undefined;
    }
    const resolved = readResolvedSeasonMetadata(historySeasonMetadataCache, showId, seasons);
    if (resolved) {
      setState((prev) =>
        prev.key === stateKey && prev.ready ? prev : { key: stateKey, metadata: resolved, ready: true },
      );
      return undefined;
    }

    let cancelled = false;
    Promise.all(seasons.map((season) => loadHistorySeasonMetadata(showId, season))).then(
      (results) => {
        if (cancelled) return;
        const next = new Map();
        for (const result of results) {
          for (const [key, episodeMetadata] of result) {
            next.set(key, episodeMetadata);
          }
        }
        setState({ key: stateKey, metadata: next, ready: true });
      },
    );

    return () => {
      cancelled = true;
    };
  }, [seasons, showId, stateKey]);

  return state.key === stateKey ? state : { metadata: new Map(), ready: false };
}

// Miniatura (still) de episodio del modal de episodios agrupados y del grupo
// del calendario. Mientras llegan los metadatos o la imagen se ve un hueco con
// la forma de la tarjeta; la imagen entra con un fundido corto cuando YA está
// decodificada (sin fotogramas a medio pintar). Si estaba en caché se pinta
// directamente, sin fundido. El icono de película solo sale si el episodio no
// tiene still o la imagen falla.
function EpisodeStillThumb({ stillPath, pending = false, eager = false, iconClassName = "h-5 w-5" }) {
  const src = historyEpisodeStillSrc(stillPath);
  const imgRef = useRef(null);
  const [status, setStatus] = useState({ src: null, value: "loading" });
  const current = status.src === src ? status.value : "loading";

  useLayoutEffect(() => {
    const img = imgRef.current;
    if (src && img?.complete && img.naturalWidth > 0) {
      setStatus({ src, value: "instant" });
    }
  }, [src]);

  const handleLoad = (e) => {
    const img = e.currentTarget;
    const loadedSrc = src;
    const done = () =>
      setStatus((prev) =>
        prev.src === loadedSrc && prev.value === "instant" ? prev : { src: loadedSrc, value: "loaded" },
      );
    if (typeof img.decode === "function") img.decode().then(done, done);
    else done();
  };

  const shown = current === "loaded" || current === "instant";
  const showIcon = !pending && (!src || current === "error");

  return (
    <>
      <span
        aria-hidden="true"
        className={`absolute inset-0 flex items-center justify-center bg-zinc-900 bg-gradient-to-br from-white/[0.08] via-white/[0.04] to-white/[0.015] text-zinc-700 transition-opacity duration-500 ease-out motion-reduce:transition-none ${
          shown ? "opacity-0" : "opacity-100"
        }`}
      >
        {showIcon && <Film className={iconClassName} aria-hidden="true" />}
      </span>
      {src && current !== "error" && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={imgRef}
          src={src}
          srcSet={historyEpisodeStillSrcSet(stillPath)}
          sizes={HISTORY_EPISODE_STILL_SIZES}
          alt=""
          decoding="async"
          loading={eager ? "eager" : "lazy"}
          fetchPriority={eager ? "high" : undefined}
          onLoad={handleLoad}
          onError={() => setStatus({ src, value: "error" })}
          className={`absolute inset-0 h-full w-full object-cover ${
            current === "instant"
              ? ""
              : "transition-[opacity,transform] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
          } ${shown ? "scale-100 opacity-100" : "scale-[1.04] opacity-0"}`}
        />
      )}
    </>
  );
}

// IMPORTANTE: si es episodio, prioriza el TMDb de la SERIE (show)
function getTmdbId(entry) {
  if (isEpisodeEntry(entry)) {
    return (
      entry?.tmdbId ||
      entry?.show?.ids?.tmdb ||
      entry?.show?.tmdbId ||
      entry?.show_tmdb_id ||
      entry?.tmdb_show_id ||
      // fallback (por si solo llega el del episodio)
      entry?.ids?.tmdb ||
      entry?.episode?.ids?.tmdb ||
      null
    );
  }

  return (
    entry?.tmdbId ||
    entry?.ids?.tmdb ||
    entry?.movie?.ids?.tmdb ||
    entry?.show?.ids?.tmdb ||
    null
  );
}

// Badge “bonito” (chip) con pad y punto
function formatEpisodeBadge(meta) {
  if (!meta) return null;
  return `T${pad2(meta.season)} · E${pad2(meta.episode)}`;
}

// formato para el TÍTULO (sin pad, sin punto)
// Querías: "Juego de tronos T1 E1"
function formatEpisodeInline(meta) {
  if (!meta) return null;
  return `T${meta.season} E${meta.episode}`;
}

// Agrupa episodios consecutivos de la misma serie (mismo tmdbId + poster_path)
function collapseConsecutive(items) {
  if (!items.length) return items;
  const result = [];
  let current = { ...items[0], _group: [items[0]] };

  for (let i = 1; i < items.length; i++) {
    const curr = items[i];
    const currentTmdbId = getTmdbId(current);
    const currTmdbId = getTmdbId(curr);
    const sameShow =
      getItemType(current) === "show" &&
      getItemType(curr) === "show" &&
      currentTmdbId &&
      currentTmdbId === currTmdbId;
    if (sameShow) {
      current._group.push(curr);
    } else {
      result.push(current);
      current = { ...curr, _group: [curr] };
    }
  }
  result.push(current);
  return result;
}

// Obtiene rango de episodios de un grupo colapsado
function getEpisodeRange(group) {
  if (!group || group.length < 2) return null;
  const metas = group.map((e) => getEpisodeMeta(e)).filter(Boolean);
  if (metas.length < 2) return null;
  const seasons = [...new Set(metas.map((m) => m.season))];
  if (seasons.length === 1) {
    const eps = metas.map((m) => m.episode).sort((a, b) => a - b);
    return `T${seasons[0]} E${eps[0]}-E${eps[eps.length - 1]}`;
  }
  const first = metas[0];
  const last = metas[metas.length - 1];
  return `T${first.season}E${first.episode} – T${last.season}E${last.episode}`;
}

function getMainTitle(entry) {
  return (
    entry?.title_es ||
    entry?.show?.title ||
    entry?.movie?.title ||
    entry?.title ||
    "Sin título"
  );
}

function getHistoryId(entry) {
  return entry?.id || entry?.history_id || null;
}

function getOptimisticHistoryMatchKey(entry) {
  const type = getItemType(entry);
  const tmdbId = getTmdbId(entry);
  const watchedAt = String(entry?.watched_at || "");
  const watchedDay = watchedAt.length >= 10 ? watchedAt.slice(0, 10) : "";
  if (!type || !tmdbId || !watchedDay) return null;

  const episode = getEpisodeMeta(entry);
  return [
    type,
    tmdbId,
    watchedDay,
    episode?.season ?? "",
    episode?.episode ?? "",
  ].join(":");
}

function getDetailsHref(entry) {
  const type = getItemType(entry);
  const tmdbId = getTmdbId(entry);
  if (!type || !tmdbId) return null;

  // Película -> details/movie/:id
  if (type === "movie") {
    return `/details/movie/${tmdbId}`;
  }

  // Serie / Episodio -> details/tv/:id ...
  const mediaType = "tv";

  // Si es episodio, manda a la página del episodio
  if (isEpisodeEntry(entry)) {
    const meta = getEpisodeMeta(entry);
    if (meta?.season != null && meta?.episode != null) {
      return `/details/${mediaType}/${tmdbId}/season/${meta.season}/episode/${meta.episode}`;
    }
    // fallback si no tenemos season/episode por algún motivo
    return `/details/${mediaType}/${tmdbId}`;
  }

  // Serie normal -> details/tv/:id
  return `/details/${mediaType}/${tmdbId}`;
}

function HistoryGroupedEpisodesIndicator({ count, compact = false, className = "" }) {
  return (
    <div
      className={`pointer-events-none absolute left-0 top-0 z-30 flex items-center justify-center rounded-br-2xl bg-emerald-500/15 text-emerald-300 shadow-sm backdrop-blur-md sv-history-scroll-glass sv-history-grouped-badge ${compact ? "p-1.5 sm:p-2" : "p-2 sm:p-2.5"} ${className}`}
      aria-hidden="true"
    >
      <div className={`flex items-center font-bold ${compact ? "gap-1 text-[10px] sm:text-xs" : "gap-1 text-xs sm:text-sm"}`}>
        <Layers className={compact ? "h-3.5 w-3.5 sm:h-4 sm:w-4" : "h-4 w-4 sm:h-[18px] sm:w-[18px]"} />
        <span>{count}</span>
      </div>
    </div>
  );
}

// Papelera sobre la tarjeta en modo edición: el indicador común
// `CardDeleteButton` (el de Continuar viendo). Siempre visible en móvil; en
// escritorio, al señalar la tarjeta.
function HistoryCornerIndicator({
  editMode,
  confirmDel,
  onDelete,
  compact = false,
}) {
  if (confirmDel || !editMode) return null;

  return (
    <CardDeleteButton
      data-online-only="true"
      onClick={onDelete}
      label="Borrar del historial"
      size={compact ? "sm" : "md"}
      className={`pointer-events-auto absolute z-20 origin-center transform-gpu scale-100 opacity-100 lg:scale-75 lg:opacity-0 lg:group-hover:scale-100 lg:group-hover:opacity-100 focus-visible:scale-100 focus-visible:opacity-100 ${
        compact ? "right-1.5 top-1.5" : "right-2 top-2"
      }`}
    />
  );
}

function normalizeHistoryResponse(json) {
  if (Array.isArray(json)) return { items: json };
  if (Array.isArray(json?.items)) return { items: json.items };
  return { items: [] };
}

// Intersection Observer hook for lazy loading
function useInView(options = {}) {
  const [isInView, setIsInView] = useState(false);
  const [hasBeenInView, setHasBeenInView] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        const inView = entry.isIntersecting;
        setIsInView(inView);
        if (inView && !hasBeenInView) {
          setHasBeenInView(true);
        }
      },
      { threshold: 0.01, rootMargin: "200px", ...options },
    );

    observer.observe(element);
    return () => observer.disconnect();
  }, [hasBeenInView, options.threshold, options.rootMargin]);

  return { ref, isInView, hasBeenInView };
}

// ----------------------------
// TMDb cache
// ----------------------------
const tmdbCache = new Map();
const tmdbInflight = new Map();
const backdropCache = new Map();
const backdropInflight = new Map();
const posterChoiceCache = new Map();
const posterInFlight = new Map();

function preloadImage(src) {
  return new Promise((resolve) => {
    if (!src) return resolve(false);
    const img = new Image();
    img.onload = () => resolve(true);
    img.onerror = () => resolve(false);
    img.src = src;
  });
}

// Escalera de idioma de toda la app (inglés → español → original → sin
// idioma): lib/tmdb/imageLanguageLadder.
async function fetchBestBackdrop(type, id, originalLanguage) {
  if (!TMDB_API_KEY || !type || !id) return null;
  try {
    const url = `https://api.themoviedb.org/3/${type}/${id}/images?api_key=${TMDB_API_KEY}&${tmdbImageLangsParam(originalLanguage)}`;
    const r = await fetch(url, { cache: "force-cache" });
    if (!r.ok) return null;
    const j = await r.json();
    return pickLadderBackdrop(j?.backdrops, { originalLanguage, minWidth: 1200 })?.file_path || null;
  } catch {
    return null;
  }
}

async function getBestBackdropCached(type, id, originalLanguage) {
  const key = `${type}:${id}`;
  if (backdropCache.has(key)) return backdropCache.get(key);
  if (backdropInflight.has(key)) return backdropInflight.get(key);

  const p = (async () => {
    const chosen = await fetchBestBackdrop(type, id, originalLanguage);
    backdropCache.set(key, chosen || null);
    backdropInflight.delete(key);
    return chosen || null;
  })();

  backdropInflight.set(key, p);
  return p;
}

async function fetchBestPoster(type, id, originalLanguage) {
  if (!TMDB_API_KEY || !type || !id) return null;
  try {
    const url = `https://api.themoviedb.org/3/${type}/${id}/images?api_key=${TMDB_API_KEY}&${tmdbImageLangsParam(originalLanguage)}`;
    const r = await fetch(url, { cache: "force-cache" });
    if (!r.ok) return null;
    const j = await r.json();
    return pickLadderPoster(j?.posters, { originalLanguage })?.file_path || null;
  } catch {
    return null;
  }
}

async function getBestPosterCached(type, id, originalLanguage) {
  const key = `${type}:${id}`;
  if (posterChoiceCache.has(key)) return posterChoiceCache.get(key);
  if (posterInFlight.has(key)) return posterInFlight.get(key);

  const p = (async () => {
    const chosen = await fetchBestPoster(type, id, originalLanguage);
    posterChoiceCache.set(key, chosen || null);
    posterInFlight.delete(key);
    return chosen || null;
  })();

  posterInFlight.set(key, p);
  return p;
}

async function resolveFinalPosterPath({ type, id, entry }) {
  const tmdbType = type === "show" ? "tv" : "movie";
  const key = `${tmdbType}:${id}`;

  if (posterChoiceCache.has(key)) {
    return posterChoiceCache.get(key) || entry?.poster_path || entry?.backdrop_path || null;
  }

  const best = await getBestPosterCached(tmdbType, id, entry?.original_language);
  if (best) return best;

  const tmdb = await fetchTmdbPoster({ type, tmdbId: id });
  return tmdb?.poster_path || entry?.poster_path || entry?.backdrop_path || null;
}

async function fetchTmdbPoster({ type, tmdbId }) {
  const t = type === "show" ? "tv" : "movie";
  const key = `${t}:${tmdbId}`;
  if (tmdbCache.has(key)) return tmdbCache.get(key);
  if (tmdbInflight.has(key)) return tmdbInflight.get(key);

  const p = (async () => {
    if (!TMDB_API_KEY || !tmdbId) return null;
    try {
      const url = `https://api.themoviedb.org/3/${t}/${encodeURIComponent(tmdbId)}?api_key=${TMDB_API_KEY}&language=es-ES`;
      const res = await fetch(url);
      const json = await res.json();
      if (!res.ok) return null;

      const title_es = t === "movie" ? json?.title : json?.name;
      const date = t === "movie" ? json?.release_date : json?.first_air_date;
      const year = date ? String(date).slice(0, 4) : null;

      const out = {
        poster_path: json?.poster_path || null,
        backdrop_path: json?.backdrop_path || null,
        title_es,
        year,
      };
      tmdbCache.set(key, out);
      return out;
    } catch {
      return null;
    } finally {
      tmdbInflight.delete(key);
    }
  })();

  tmdbInflight.set(key, p);
  return p;
}

async function apiPost(url, body) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body || {}),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.message || "Error");
  return json;
}

// ----------------------------
// UI COMPONENTS
// ----------------------------
// Tarjeta de la cabecera: la compartida (mini tarjeta en móvil, la grande
// desde md). Aquí solo se añaden las medidas de escritorio de esta página.
// Mismo ancho de escritorio que las de Continuar viendo: al pasar de una página
// a otra las tarjetas se quedan en su sitio y solo cambia lo de dentro.
function StatCard(props) {
  return <PageStatCard {...props} animateChanges className="md:min-h-[112px] lg:min-h-[120px] lg:w-[132px] lg:flex-none" />;
}

// Dentro de la hoja de filtros móvil (MobileOptionsSheet) el desplegable se
// pinta como un grupo con todas sus opciones a la vista.
function InlineDropdown(props) {
  if (useInOptionsSheet()) {
    return <SheetOptionGroup single label={props.label} icon={props.icon}>{props.children}</SheetOptionGroup>;
  }
  return <InlineDropdownMenu {...props} />;
}

function InlineDropdownMenu({
  label,
  valueLabel,
  icon: Icon,
  children,
  compact = false,
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const buttonRef = useRef(null);
  const menuRef = useRef(null);
  const [menuStyle, setMenuStyle] = useState(null);

  // El menú se RENDERIZA POR PORTAL en <body> con position:fixed calculado desde
  // el botón. Así no lo recorta el stacking context del panel de filtros (el
  // `backdrop-blur` creaba un contexto que ocultaba el `absolute` anterior); el
  // menú queda siempre visible por encima de todo, igual que en Favoritos.
  const updateMenuPosition = useCallback(() => {
    if (!buttonRef.current || typeof window === "undefined") return;
    const rect = buttonRef.current.getBoundingClientRect();
    // EL DESPLEGABLE NO ENCOGE CON SU BOTÓN.
    //
    // Medía justo lo que el disparador, que es lo razonable mientras el botón
    // lleva su rótulo. Pero al estrecharse la barra el botón se queda en un
    // icono (ver `.sv-page-toolbar-*` en globals.css) y el menú heredaba ese
    // ancho: sus opciones se partían en dos líneas o se cortaban. El menú es
    // una capa flotante, no tiene por qué caber en el hueco del botón.
    //
    // Ahora mide lo que su CONTENIDO: antes llevaba un mínimo fijo de 224px
    // (lo que ocupan "Valoración más alta" o "Añadido reciente"), y los menús
    // cortos como "Día / Mes / Año" quedaban mucho más anchos de lo necesario.
    // El tope sigue siendo la ventana, así que en pantallas estrechas manda ella.
    const menuMaxWidth = window.innerWidth - 24;
    // Ancho REAL del menú ya pintado (en la primera llamada aún no existe).
    const measured = menuRef.current?.offsetWidth || rect.width;
    const left = Math.min(
      Math.max(12, rect.left),
      Math.max(12, window.innerWidth - Math.min(measured, menuMaxWidth) - 12),
    );

    const availableBelow = window.innerHeight - rect.bottom - 12;
    const menuMaxHeight = Math.max(64, Math.min(448, availableBelow));
    setMenuStyle({
      position: "fixed",
      top: rect.bottom + 8,
      left,
      // Tan ancho como su contenido (opciones en una línea), nunca más
      // estrecho que su botón y nunca más ancho que la ventana.
      width: "max-content",
      minWidth: rect.width,
      maxWidth: menuMaxWidth,
      maxHeight: menuMaxHeight,
      zIndex: 1000,
    });
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e) => {
      const target = e.target;
      if (ref.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    updateMenuPosition();
    const frame = window.requestAnimationFrame(updateMenuPosition);
    window.addEventListener("resize", updateMenuPosition);
    window.addEventListener("scroll", updateMenuPosition, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", updateMenuPosition);
      window.removeEventListener("scroll", updateMenuPosition, true);
    };
  }, [open, updateMenuPosition]);

  return (
    <div ref={ref} className="relative min-w-0 w-full lg:w-auto lg:shrink">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={compact ? `${label}: ${valueLabel}` : undefined}
        className={`h-11 min-w-0 w-full inline-flex items-center justify-between gap-3 px-4 rounded-2xl transition-[min-width,background-color,color] text-sm lg:w-auto lg:max-w-none bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg text-zinc-200 hover:from-white/15 hover:to-white/10 ${
          compact ? "lg:min-w-0" : "sv-page-toolbar-trigger lg:min-w-[140px]"
        }`}
      >
        <div className="flex min-w-0 items-center gap-2">
          {Icon && <Icon className="w-4 h-4 shrink-0 text-emerald-500" />}
          <span
            aria-hidden={compact}
            className={`sv-page-toolbar-label shrink-0 overflow-hidden whitespace-nowrap text-zinc-500 font-bold text-xs uppercase tracking-wider transition-[max-width,opacity] duration-200 ${
              compact ? "max-w-0 opacity-0" : "max-w-24 opacity-100"
            }`}
          >
            {label}:
          </span>
          <span className="sv-page-toolbar-value min-w-0 truncate font-semibold text-white">
            {valueLabel}
          </span>
        </div>
        <ChevronDown
          className={`w-3.5 h-3.5 shrink-0 text-zinc-500 transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {open && menuStyle && (
              <motion.div
                ref={menuRef}
                initial={{ opacity: 0, y: 8, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.98 }}
                transition={{ duration: 0.16, ease: "easeOut" }}
                className="sv-upage-menu flex flex-col overflow-hidden rounded-2xl bg-black/40 bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-2xl p-2 shadow-2xl"
                style={{
                  ...menuStyle,
                }}
              >
                <div
                  className="min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain [scrollbar-color:#3f3f46_transparent]"
                  style={{ scrollbarWidth: "thin" }}
                >
                  {children({ close: () => setOpen(false) })}
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </div>
  );
}

// Dentro de la hoja de filtros móvil, cada opción es una píldora.
function DropdownItem(props) {
  if (useInOptionsSheet()) {
    return <SheetOption active={props.active} onClick={props.onClick}>{props.children}</SheetOption>;
  }
  return <DropdownMenuItem {...props} />;
}

function DropdownMenuItem({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full px-3 py-2 rounded-xl text-left text-sm transition flex items-center justify-between gap-6
        ${active ? "bg-white/10 text-white font-bold" : "text-zinc-300 hover:bg-white/5 hover:text-white"}`}
    >
      <span className="font-medium whitespace-nowrap">{children}</span>
      {/* El hueco de la marca se reserva SIEMPRE: el menú mide lo que su
          contenido (`max-content`), y así su ancho no cambia según qué opción
          esté elegida ni el texto queda pegado al icono. */}
      {active ? (
        <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-500" />
      ) : (
        <span aria-hidden="true" className="w-4 h-4 shrink-0" />
      )}
    </button>
  );
}

// ----------------------------
// Calendar Panel
// ----------------------------
function buildMonthGrid(year, month, weekStartsOn = 1) {
  const first = new Date(year, month, 1);
  const firstDow = first.getDay();
  const offset = (firstDow - weekStartsOn + 7) % 7;
  const start = new Date(year, month, 1 - offset);
  const weeks = [];
  for (let w = 0; w < 6; w++) {
    const week = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + w * 7 + i);
      week.push(d);
    }
    weeks.push(week);
  }
  return weeks;
}

// Vista de calendario con portadas
function CalendarWithPosters({
  monthDate,
  historyItems,
  onPrev,
  onNext,
  onClose,
}) {
  const year = monthDate.getFullYear();
  const month = monthDate.getMonth();
  const weeks = useMemo(() => buildMonthGrid(year, month, 1), [year, month]);
  const monthLabel = useMemo(
    () => DATE_FMT_MONTH_YEAR.format(monthDate),
    [monthDate],
  );
  const dow = ["L", "M", "X", "J", "V", "S", "D"];
  const [selectedDayKey, setSelectedDayKey] = useState(null);

  // Cerrar drawer al cambiar de mes
  useEffect(() => {
    setSelectedDayKey(null);
  }, [monthDate]);

  // Agrupar items por día
  const itemsByDay = useMemo(() => {
    const map = {};
    historyItems.forEach((item) => {
      const key = ymdLocal(new Date(item?.watched_at || Date.now()));
      if (!map[key]) map[key] = [];
      map[key].push(item);
    });
    return map;
  }, [historyItems]);

  const selectedDayItems = selectedDayKey
    ? itemsByDay[selectedDayKey] || []
    : [];

  const MAX_POSTERS = 8;

  return (
    <div className="flex flex-col h-full gap-2 lg:gap-2.5 relative">
      {/* Header */}
      <div className="flex items-center justify-between bg-zinc-900/40 rounded-xl lg:rounded-2xl px-3 py-2 lg:px-4 lg:py-3 backdrop-blur-sm shrink-0">
        <div className="flex items-center gap-2 lg:gap-3">
          <div className="p-1.5 lg:p-2 bg-emerald-500/10 rounded-lg lg:rounded-xl">
            <Calendar className="w-4 h-4 lg:w-5 lg:h-5 text-emerald-500" />
          </div>
          <div>
            <h2 className="text-lg lg:text-xl font-bold text-white capitalize leading-none">
              {monthLabel}
            </h2>
            <p className="hidden lg:block text-[10px] text-emerald-500/70 mt-0.5">
              Pulsa un día para ver su contenido
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 lg:gap-2">
          <div className="flex gap-1 bg-zinc-900 rounded-lg lg:rounded-xl p-0.5 lg:p-1">
            <button
              onClick={onPrev}
              className="p-1.5 lg:p-2 hover:bg-zinc-800 rounded-md lg:rounded-lg transition text-zinc-300 hover:text-white"
            >
              <ChevronLeft className="w-3.5 h-3.5 lg:w-4 lg:h-4" />
            </button>
            <button
              onClick={onNext}
              className="p-1.5 lg:p-2 hover:bg-zinc-800 rounded-md lg:rounded-lg transition text-zinc-300 hover:text-white"
            >
              <ChevronRight className="w-3.5 h-3.5 lg:w-4 lg:h-4" />
            </button>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 lg:p-2 bg-red-500/10 hover:bg-red-500/20 rounded-lg lg:rounded-xl transition-all text-red-400 hover:text-red-300"
          >
            <X className="w-3.5 h-3.5 lg:w-4 lg:h-4" />
          </button>
        </div>
      </div>

      {/* Días de la semana */}
      <div className="grid grid-cols-7 gap-1 lg:gap-1.5 shrink-0">
        {dow.map((d) => (
          <div
            key={d}
            className="text-center text-[10px] lg:text-xs font-bold text-zinc-400 uppercase tracking-wider py-1 lg:py-1.5 bg-zinc-900/30 rounded-md"
          >
            {d}
          </div>
        ))}
      </div>

      {/* Grid del calendario */}
      <div className="grid grid-cols-7 gap-1 lg:gap-1.5 flex-1 min-h-0">
        {weeks.flat().map((d) => {
          const inMonth = d.getMonth() === month;
          const key = ymdLocal(d);
          const items = key ? itemsByDay[key] || [] : [];
          const isToday = ymdLocal(new Date()) === key;
          const isSelected = key === selectedDayKey;
          const hasItems = inMonth && items.length > 0;
          const visiblePosterCount = Math.min(items.length, MAX_POSTERS);
          // Cada portada conserva el tamaño y la proporción de una tarjeta
          // individual; solo se desplaza para dejar ver que hay una pila.
          const stackCardWidth = "100%";
          const stackCardHeight = "100%";
          const stackStepX =
            visiblePosterCount > 1
              ? 42 / (visiblePosterCount - 1)
              : 0;
          const stackStepY =
            visiblePosterCount > 1 ? 6 / (visiblePosterCount - 1) : 0;

          return (
            <div
              key={d.toISOString()}
              onClick={
                hasItems
                  ? () => setSelectedDayKey(isSelected ? null : key)
                  : undefined
              }
              className={[
                "flex flex-col rounded-lg lg:rounded-xl transition-all relative overflow-visible",
                hasItems ? "cursor-pointer hover:z-10" : "",
                !inMonth
                  ? "bg-zinc-900/10"
                  : isSelected
                    ? "bg-gradient-to-br from-emerald-500/15 to-emerald-600/10 shadow-lg shadow-emerald-500/10"
                    : isToday
                      ? "bg-gradient-to-br from-emerald-500/10 to-emerald-600/5 shadow-lg shadow-emerald-500/10"
                      : hasItems
                        ? "bg-zinc-900/40 hover:bg-zinc-900/60"
                        : "bg-zinc-900/40",
              ].join(" ")}
            >
              {/* Número del día + badge count */}
              <div
                className={[
                  "px-1.5 py-1 lg:px-2 lg:py-1.5 text-xs lg:text-sm font-bold flex items-center justify-between shrink-0",
                  !inMonth
                    ? "text-zinc-700"
                    : isSelected
                      ? "text-emerald-300"
                      : isToday
                        ? "text-emerald-400"
                        : "text-zinc-300",
                ].join(" ")}
              >
                <span>{d.getDate()}</span>
                {hasItems && (
                  <span
                    className={[
                      "text-[9px] lg:text-[10px] px-1.5 py-0.5 rounded-full font-bold",
                      isSelected
                        ? "bg-emerald-500/40 text-emerald-200"
                        : "bg-emerald-500/20 text-emerald-300",
                    ].join(" ")}
                  >
                    {items.length}
                  </span>
                )}
              </div>

              {/* Portadas apiladas */}
              {hasItems && (
                <div
                  className="flex-1 flex items-center justify-center px-1 pb-1 min-h-0 overflow-visible"
                  onMouseMove={(e) => {
                    const wrapper = e.currentTarget.querySelector(
                      "[data-poster-stack]",
                    );
                    if (!wrapper) return;
                    const children = Array.from(wrapper.children);
                    const total = children.length;
                    if (total <= 1) return;
                    const rect = wrapper.getBoundingClientRect();
                    const ratio = Math.max(
                      0,
                      Math.min(1, (e.clientX - rect.left) / rect.width),
                    );
                    const activeIdx = Math.min(
                      Math.floor(ratio * total),
                      total - 1,
                    );
                    const spread = Math.min(16, rect.width / (total + 1));
                    const totalWidth = spread * (total - 1);
                    const startOffset = -totalWidth / 2;
                    children.forEach((child, i) => {
                      const xPos = startOffset + i * spread;
                      if (i === activeIdx) {
                        child.style.zIndex = "20";
                        child.style.transform = `translateX(${xPos}px) translateY(-8px) scale(1.08)`;
                        child.style.opacity = "1";
                        child.style.filter = "brightness(1.1)";
                      } else {
                        child.style.zIndex = String(
                          total - Math.abs(i - activeIdx),
                        );
                        child.style.transform = `translateX(${xPos}px) scale(0.95)`;
                        child.style.opacity = "0.5";
                        child.style.filter = "brightness(0.7)";
                      }
                      child.style.transition = "all 0.2s ease-out";
                    });
                  }}
                  onMouseLeave={(e) => {
                    const wrapper = e.currentTarget.querySelector(
                      "[data-poster-stack]",
                    );
                    if (!wrapper) return;
                    const children = Array.from(wrapper.children);
                    children.forEach((child, i) => {
                      child.style.zIndex = String(children.length - i);
                      child.style.transform = "scale(1)";
                      child.style.opacity = "1";
                      child.style.filter = "brightness(1)";
                      child.style.transition = "all 0.25s ease-out";
                    });
                  }}
                >
                  <div
                    data-poster-stack
                    className="relative w-full max-w-[80px] lg:max-w-[100px] aspect-[2/3]"
                  >
                    {items.slice(0, MAX_POSTERS).map((item, idx) => {
                      return (
                        <div
                          key={`${getTmdbId(item)}-${idx}`}
                          className="absolute left-0 pointer-events-none"
                          style={{
                            width: stackCardWidth,
                            height: stackCardHeight,
                            left: `${idx * stackStepX}%`,
                            top: `${idx * stackStepY}%`,
                            transform: "scale(1)",
                            zIndex: visiblePosterCount - idx,
                            transition: "all 0.25s ease-out",
                          }}
                        >
                          <div className="w-full h-full rounded-card overflow-hidden shadow-xl shadow-black/50">
                            <Poster entry={item} className="w-full h-full" />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Badge +X si hay más del máximo */}
              {hasItems && items.length > MAX_POSTERS && (
                <div className="absolute bottom-1 right-1 bg-gradient-to-br from-emerald-500 to-emerald-600 text-white text-[8px] lg:text-[9px] font-bold px-1 lg:px-1.5 py-0.5 rounded-md shadow-lg z-30 pointer-events-none">
                  +{items.length - MAX_POSTERS}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Drawer lateral: items del día seleccionado */}
      <AnimatePresence>
        {selectedDayKey && (
          <>
            {/* Fondo semitransparente */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="absolute inset-0 z-40 bg-black/40 backdrop-blur-[2px] rounded-2xl"
              onClick={() => setSelectedDayKey(null)}
            />
            {/* Panel drawer */}
            <motion.div
              initial={{ x: "100%", opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: "100%", opacity: 0 }}
              transition={{ duration: 0.3, ease: [0.25, 0.1, 0.25, 1] }}
              className="absolute top-0 right-0 bottom-0 z-50 w-full sm:w-[440px] lg:w-[520px] bg-[#0c0c0c] rounded-r-2xl flex flex-col shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header del drawer */}
              <div className="shrink-0 p-4">
                <div className="flex items-center justify-between mb-1">
                  <h3 className="text-base font-bold text-white capitalize">
                    {formatDateHeader(new Date(selectedDayKey), "day")}
                  </h3>
                  <button
                    onClick={() => setSelectedDayKey(null)}
                    className="p-1.5 hover:bg-white/10 rounded-lg transition"
                  >
                    <X className="w-4 h-4 text-zinc-400" />
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold text-emerald-400 bg-emerald-500/15 px-2 py-0.5 rounded-md">
                    {selectedDayItems.length}{" "}
                    {selectedDayItems.length === 1 ? "visto" : "vistos"}
                  </span>
                </div>
              </div>

              {/* Lista scrollable de items */}
              <div className="flex-1 overflow-y-auto p-3 space-y-1.5 min-h-0">
                <DayItemsList items={selectedDayItems} />
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}

// Grupo colapsado de episodios dentro del drawer del calendario
function CalendarDrawerGroup({ entry, title, type, range }) {
  const [expanded, setExpanded] = useState(false);
  const count = entry._group.length;

  // Metadatos localizados de cada episodio, como en el modal agrupado.
  // Solo se piden al desplegar (showId null mientras está colapsado → sin fetch).
  const { metadata: episodeMetadata, ready: episodeMetadataReady } =
    useHistoryEpisodeMetadata(expanded ? getTmdbId(entry) : null, entry._group);

  return (
    <div className="rounded-xl overflow-hidden">
      {/* Header del grupo */}
      <button
        onClick={() => setExpanded(!expanded)}
        onPointerEnter={() => warmHistoryGroup(entry)}
        onFocus={() => warmHistoryGroup(entry)}
        className="w-full flex items-center gap-3.5 p-2.5 hover:bg-white/5 transition-colors"
      >
        <div className="w-[56px] h-[84px] shrink-0 relative">
          <div className="absolute inset-0 rounded-card overflow-hidden shadow-md">
            <Poster entry={entry} className="w-full h-full" />
          </div>
          <div className="absolute top-1 right-1 z-10 flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-emerald-600 text-white shadow-lg">
            <Layers className="w-3 h-3" />
            {count}
          </div>
        </div>
        <div className="flex-1 min-w-0 text-left">
          <p className="text-[15px] font-bold text-white truncate">{title}</p>
          <div className="flex items-center gap-2 mt-0.5">
            <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300">
              Serie
            </span>
            {range && (
              <span className="text-[10px] font-semibold text-emerald-400">
                {range}
              </span>
            )}
          </div>
        </div>
        <ChevronDown
          className={[
            "w-4 h-4 text-zinc-500 transition-transform shrink-0",
            expanded ? "rotate-180" : "",
          ].join(" ")}
        />
      </button>

      {/* Lista expandida de episodios */}
      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="overflow-hidden"
          >
            <div className="bg-zinc-900/30">
              {entry._group.map((sub, subIdx) => {
                const subMeta = isEpisodeEntry(sub)
                  ? getEpisodeMeta(sub)
                  : null;
                const subHref = getDetailsHref(sub);
                const localizedMetadata = subMeta
                  ? episodeMetadata.get(
                      historyEpisodeMetadataKey(subMeta.season, subMeta.episode),
                    )
                  : null;
                const finalStill =
                  localizedMetadata?.stillPath ||
                  sub?.still_path ||
                  sub?.stillPath ||
                  null;
                const episodeTitle =
                  subMeta?.title || localizedMetadata?.title || null;
                return (
                  <Link
                    // Mismo motivo que en ExpandedGroupView: getHistoryId(sub) puede
                    // repetirse dentro de un grupo, así que se añade el índice para
                    // garantizar una key única.
                    key={`sub-${getHistoryId(sub) ?? "x"}-${subIdx}`}
                    href={subHref || "#"} prefetch
                    className="flex items-center gap-3 px-3 py-2.5 hover:bg-white/5 transition-colors group/sub"
                  >
                    <div className="relative aspect-video w-24 shrink-0 overflow-hidden rounded-card shadow-sm">
                      <EpisodeStillThumb
                        stillPath={finalStill}
                        pending={!finalStill && !episodeMetadataReady}
                        eager={subIdx < HISTORY_GROUP_EAGER_STILLS}
                        iconClassName="h-4 w-4"
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      {subMeta && (
                        <p className="text-[11px] font-bold text-emerald-400">
                          {formatEpisodeBadge(subMeta)}
                        </p>
                      )}
                      {episodeTitle && (
                        <p className="text-[10px] text-zinc-400 truncate">
                          {episodeTitle}
                        </p>
                      )}
                    </div>
                    <ChevronRight className="w-3.5 h-3.5 text-zinc-600 group-hover/sub:text-emerald-500 transition-colors shrink-0" />
                  </Link>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// Cuerpo compartido: lista de los títulos vistos en un día. Colapsa episodios
// consecutivos de la misma serie en un grupo desplegable (CalendarDrawerGroup) y
// muestra películas / episodios sueltos como una fila que enlaza a su ficha.
// Lo usan tanto el drawer del calendario de escritorio (CalendarWithPosters) como
// el modal de día en móvil (MobileDayTitlesModal), para no duplicar el render.
function DayItemsList({ items }) {
  const collapsed = useMemo(() => collapseConsecutive(items), [items]);

  return collapsed.map((entry, idx) => {
    const isGroup = entry._group && entry._group.length > 1;
    const title = getMainTitle(entry);
    const type = getItemType(entry);
    const epMeta = isEpisodeEntry(entry) ? getEpisodeMeta(entry) : null;
    const href = getDetailsHref(entry);

    if (isGroup) {
      const range = getEpisodeRange(entry._group);
      return (
        <CalendarDrawerGroup
          key={`grp-${getTmdbId(entry)}-${idx}`}
          entry={entry}
          title={title}
          type={type}
          range={range}
        />
      );
    }

    return (
      <Link
        key={`item-${getHistoryId(entry) || idx}`}
        href={href || "#"} prefetch
        className="flex items-center gap-3.5 p-2.5 rounded-xl hover:bg-white/5 transition-colors group/row"
      >
        <div className="w-[56px] h-[84px] shrink-0 rounded-card overflow-hidden shadow-md">
          <Poster entry={entry} className="w-full h-full" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-[15px] font-bold text-white truncate group-hover/row:text-emerald-300 transition-colors">
            {title}
          </p>
          <div className="flex items-center gap-2 mt-0.5">
            <span
              className={[
                "text-[9px] font-bold uppercase px-1.5 py-0.5 rounded",
                type === "movie"
                  ? "bg-sky-500/20 text-sky-300"
                  : "bg-purple-500/20 text-purple-300",
              ].join(" ")}
            >
              {type === "movie" ? "Película" : "Serie"}
            </span>
            {type === "show" && epMeta && (
              <span className="text-[10px] font-semibold text-emerald-400">
                {formatEpisodeBadge(epMeta)}
              </span>
            )}
          </div>
          {type === "show" && epMeta?.title && (
            <p className="text-[10px] text-zinc-500 truncate mt-0.5">
              {epMeta.title}
            </p>
          )}
        </div>
        <ChevronRight className="w-4 h-4 text-zinc-600 group-hover/row:text-emerald-500 transition-colors shrink-0" />
      </Link>
    );
  });
}

function CalendarPanel({
  monthDate,
  onPrev,
  onNext,
  countsByDay,
  selectedYmd,
  onSelectYmd,
  onToggleCalendarView,
  showCalendarView,
  // Móvil: si se pasa, pulsar un día ABRE su modal (onDayOpen(key)) en vez de
  // filtrar la lista. En ese modo no hay día "seleccionado" ni botón de vista.
  onDayOpen = null,
  hideViewToggle = false,
  className = "",
}) {
  const year = monthDate.getFullYear();
  const month = monthDate.getMonth();
  const weeks = useMemo(() => buildMonthGrid(year, month, 1), [year, month]);
  const monthLabel = useMemo(
    () => DATE_FMT_MONTH_YEAR.format(monthDate),
    [monthDate],
  );
  const dow = ["L", "M", "X", "J", "V", "S", "D"];

  return (
    <div
      className={`sv-app-flat-glass bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-xl rounded-3xl p-6 sm:p-8 ${
        className || "sticky top-6"
      }`}
    >
      <div className="flex items-center justify-between mb-8">
        <div>
          <h3 className="text-white font-bold capitalize text-2xl tracking-tight">
            {monthLabel}
          </h3>
          <p className="text-sm text-emerald-500/70 mt-1 font-medium">
            {onDayOpen ? "Pulsa un día para ver su contenido" : "Filtrar por día"}
          </p>
        </div>
        <div className="flex gap-2 bg-black/20 rounded-xl p-1.5 shadow-inner">
          <button
            onClick={onPrev}
            className="p-2 hover:bg-white/10 rounded-lg transition text-zinc-300"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button
            onClick={onNext}
            className="p-2 hover:bg-white/10 rounded-lg transition text-zinc-300"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-3 mb-4">
        {dow.map((d) => (
          <div
            key={d}
            className="text-center text-xs font-bold text-zinc-400 uppercase tracking-wider"
          >
            {d}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-3">
        {weeks.flat().map((d) => {
          const inMonth = d.getMonth() === month;
          const key = ymdLocal(d);
          const count = key ? countsByDay[key] || 0 : 0;
          const selected = key && selectedYmd === key;
          const isToday = ymdLocal(new Date()) === key;

          return (
            <button
              key={d.toISOString()}
              onClick={() => {
                if (!key) return;
                if (onDayOpen) onDayOpen(key);
                else onSelectYmd(selected ? null : key);
              }}
              disabled={!inMonth || (onDayOpen && count === 0)}
              className={`aspect-square rounded-xl flex flex-col items-center justify-center relative transition-all duration-200 text-sm font-bold
                ${!inMonth ? "opacity-0 pointer-events-none" : "text-zinc-200"}
                ${
                  selected
                    ? "bg-emerald-500 text-white shadow-lg shadow-emerald-500/20 z-10 scale-110"
                    : isToday
                      ? "bg-white/10 text-white ring-[2.5px] ring-inset ring-emerald-500/95"
                      : "bg-white/5 hover:bg-white/10 hover:text-white hover:scale-105"
                }`}
            >
              <span>{d.getDate()}</span>
              {count > 0 && !selected && (
                <div className="absolute bottom-0.5 w-1.5 h-1.5 rounded-full bg-emerald-500" />
              )}
            </button>
          );
        })}
      </div>

      {selectedYmd && (
        <button
          onClick={() => onSelectYmd(null)}
          className="mt-8 w-full py-3 text-sm font-bold text-emerald-400 hover:text-emerald-300 flex items-center justify-center gap-2 border-t border-white/10 uppercase tracking-wide transition-colors"
        >
          <RotateCcw className="w-4 h-4" /> Ver todo el mes
        </button>
      )}

      {!hideViewToggle && (
        <button
          onClick={onToggleCalendarView}
          className={`mt-6 w-full py-3 text-sm font-bold flex items-center justify-center gap-2 rounded-xl transition-all ${
            showCalendarView
              ? "bg-gradient-to-br from-emerald-500 to-emerald-600 text-white shadow-lg shadow-emerald-500/20"
              : "bg-black/20 text-zinc-200 hover:bg-black/30 hover:text-white border border-white/5"
          }`}
        >
          <Calendar className="w-4 h-4" />{" "}
          {showCalendarView ? "Vista Normal" : "Vista Calendario"}
        </button>
      )}
    </div>
  );
}

// ----------------------------
// History Item Component
// ----------------------------
// La ruta resuelta se guarda con el título al que pertenece (`artKey`) y se
// enseña solo si sigue siendo el de la tarjeta. NO se vacía al repetirse el
// efecto: al volver de una ficha, <Activity> repite los efectos de la página
// y vaciarla pintaba un fotograma el icono de reserva en todas las tarjetas.
function Poster({ entry, className = "" }) {
  const [poster, setPoster] = useState(null);
  const { ref, hasBeenInView } = useInView({
    threshold: 0.01,
    rootMargin: "350px",
  });

  const type = getItemType(entry);
  const id = getTmdbId(entry);
  const artKey = `${type}:${id}`;
  // Portada elegida en la ficha: manda sobre la automática y no pide nada.
  const ownPoster = useOwnCardPoster(type, id);

  useEffect(() => {
    let abort = false;
    if (ownPoster || !hasBeenInView || !type || !id) return;

    const load = async () => {
      const finalPath = await resolveFinalPosterPath({ type, id, entry });
      if (finalPath && !abort) {
        setPoster((prev) =>
          prev?.key === artKey && prev.path === finalPath ? prev : { key: artKey, path: finalPath },
        );
      }
    };

    load();
    return () => {
      abort = true;
    };
  }, [entry, hasBeenInView, type, id, artKey, ownPoster]);

  const posterPath = poster?.key === artKey ? poster.path : null;
  const shownPosterPath = ownPoster || posterPath;
  const src = shownPosterPath
    ? `https://image.tmdb.org/t/p/${POSTER_CARD_SIZE}${shownPosterPath}`
    : null;

  return (
    <div
      ref={ref}
      className={`overflow-hidden shrink-0 relative ${className}`}
    >
      <HistoryArtImage src={src} alt="poster" />
    </div>
  );
}

// Imagen de Poster/Backdrop con su marcador de carga.
//
// SIN FONDO EN LA CAJA. El fondo gris iba antes en la propia caja que recorta
// con esquinas redondeadas: el antialias del recorte lo dejaba asomar bajo la
// imagen y se veía un filo gris claro en los cantos de cada tarjeta. Ahora el
// gris es un marcador aparte que se funde a 0 cuando la imagen está lista, así
// que no queda nada visible debajo.
//
// Entrada fundida (como EpisodeStillThumb): al cargar más tarjetas bajando,
// cada imagen entra con un fundido de 450 ms cuando YA está decodificada, en
// vez de aparecer de golpe. Al volver atrás, si ya estaba en caché al montar
// (imagen retenida), se pinta directamente, sin fundido. Solo opacidad: nada de
// escala en la imagen (se vería borrosa en el zoom del hover, ver
// .sv-crisp-zoom). El icono de «sin imagen» espera un poco antes de salir para
// no parpadear mientras se resuelve la ruta del póster.
const HISTORY_ART_FADE =
  "transition-opacity duration-[450ms] ease-out motion-reduce:transition-none";
const HISTORY_ART_ICON_DELAYED = { animation: "sv-fade-in 300ms ease-out 700ms both" };

function HistoryArtImage({ src, alt }) {
  const imgRef = useRef(null);
  const historyNavigation = useIsHistoryNavigation();
  const [status, setStatus] = useState({ src: null, value: "loading" });
  const current = status.src === src ? status.value : "loading";

  // Solo al volver atrás: ahí la página se pinta estática. Al bajar, aunque la
  // imagen ya esté en caché, entra fundida (el evento load llega igual).
  useLayoutEffect(() => {
    if (!historyNavigation) return;
    const img = imgRef.current;
    if (src && img?.complete && img.naturalWidth > 0) {
      setStatus({ src, value: "instant" });
    }
  }, [historyNavigation, src]);

  const handleLoad = (e) => {
    const img = e.currentTarget;
    const loadedSrc = src;
    const done = () =>
      setStatus((prev) =>
        prev.src === loadedSrc && prev.value === "instant" ? prev : { src: loadedSrc, value: "loaded" },
      );
    if (typeof img.decode === "function") img.decode().then(done, done);
    else done();
  };

  if (!src) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-neutral-900 text-zinc-600">
        <Film className="w-6 h-6" style={HISTORY_ART_ICON_DELAYED} />
      </div>
    );
  }

  const instant = current === "instant";
  const shown = instant || current === "loaded";

  return (
    <>
      <span
        aria-hidden="true"
        className={`absolute inset-0 bg-neutral-900 ${instant ? "" : HISTORY_ART_FADE} ${
          shown ? "opacity-0" : "opacity-100"
        }`}
      />
      <OptimizedImage
        ref={imgRef}
        src={src}
        alt={alt}
        className={`relative w-full h-full object-cover ${instant ? "" : HISTORY_ART_FADE} ${
          shown ? "opacity-100" : "opacity-0"
        }`}
        loading="lazy"
        decoding="async"
        onLoad={handleLoad}
        onError={() => setStatus({ src, value: "loaded" })}
      />
    </>
  );
}

// Misma regla que Poster: la ruta va con su título y no se vacía al repetirse.
function Backdrop({ entry, className = "" }) {
  const [backdrop, setBackdrop] = useState(null);
  const { ref, hasBeenInView } = useInView({
    threshold: 0.01,
    rootMargin: "350px",
  });
  const type = getItemType(entry);
  const id = getTmdbId(entry);
  const artKey = `${type}:${id}`;
  // Backdrop elegido en la ficha (pestaña «Backdrop»): manda y no pide nada.
  const ownBackdrop = useOwnCardBackdrop(type, id);
  const backdropPath = backdrop?.key === artKey ? backdrop.path : null;

  useEffect(() => {
    let abort = false;
    if (ownBackdrop || !hasBeenInView || !type || !id) return;

    const load = async () => {
      const tmdbType = type === "show" ? "tv" : "movie";
      const key = `${tmdbType}:${id}`;
      const fallback = entry?.backdrop_path || entry?.poster_path || null;
      const path = backdropCache.has(key)
        ? backdropCache.get(key) || fallback
        : (await getBestBackdropCached(tmdbType, id, entry?.original_language)) || fallback;
      if (!abort) {
        setBackdrop((prev) =>
          prev?.key === artKey && prev.path === path ? prev : { key: artKey, path },
        );
      }
    };

    load();
    return () => {
      abort = true;
    };
  }, [entry, hasBeenInView, id, type, artKey, ownBackdrop]);

  const shownBackdropPath = ownBackdrop || backdropPath;
  const src = shownBackdropPath
    ? `https://image.tmdb.org/t/p/w1280${shownBackdropPath}`
    : null;

  return (
    <div ref={ref} className={`overflow-hidden relative ${className}`}>
      <HistoryArtImage src={src} alt="backdrop" />
    </div>
  );
}

// Tarjeta modo LISTA
// Clave estable de una tarjeta del historial para <FlipReorder>.
function historyFlipKey(entry) {
  return (
    getHistoryId(entry) || `${getTmdbId(entry)}:${entry?.watched_at ?? ""}`
  );
}

// Entrada de una tarjeta del historial (fundido + leve subida y escala).
//
// Con Web Animations (`useCardEntrance`), no con framer: framer animaba
// `opacity`, `y` y `scale` de cada tarjeta en JavaScript fotograma a
// fotograma y, con `layout`, medía TODAS las tarjetas al montar (layout
// forzado). En la app de Android eso daba un fotograma de ~100 ms al abrir el
// Historial y la cascada iba a ~30 fps, ralentizada. Así corre en el
// compositor. La recolocación al cambiar el orden la anima <FlipReorder>.
//
// Se decide UNA vez, al montar: en navegación de historial (atrás/adelante) no
// se anima, y solo entra en cascada lo que cabe en pantalla.
function useHistoryCardEntrance(ref, entry, { index, totalItems, animateWithin }) {
  const isBackNav = useIsHistoryNavigation();
  const [{ shouldAnimate, animDelay }] = useState(() => ({
    shouldAnimate: !isBackNav && index < Math.max(1, animateWithin),
    animDelay: totalItems > 30 ? Math.min(index * 0.015, 0.25) : index * 0.03,
  }));
  useCardEntrance(ref, {
    enabled: shouldAnimate,
    delayS: animDelay,
    durationS: 0.25,
    fromTransform: "translateY(10px) scale(0.95)",
  });
  return historyFlipKey(entry);
}

const HistoryItemCard = memo(function HistoryItemCard({
  entry,
  busy,
  onRemoveFromHistory,
  index = 0,
  totalItems = 0,
  animateWithin = 24,
  editMode = false,
}) {
  const type = getItemType(entry);

  const epMeta = isEpisodeEntry(entry) ? getEpisodeMeta(entry) : null;
  const baseTitle = getMainTitle(entry);
  const isGroup = entry?._group && entry._group.length > 1;
  const groupCount = isGroup ? entry._group.length : 0;
  const groupRange = isGroup ? getEpisodeRange(entry._group) : null;

  const inlineEp = isGroup
    ? groupRange
    : type === "show" && epMeta
      ? formatEpisodeInline(epMeta)
      : null;

  // AQUÍ está la clave: el título incluye T1 E1
  const title = inlineEp ? `${baseTitle} ${inlineEp}` : baseTitle;

  const watchedDate = formatWatchedBadgeDate(entry?.watched_at);
  const href = useMemo(() => getDetailsHref(entry), [entry]);
  // Al pulsar la tarjeta se abre la ficha rápida (drawer derecho): la del EPISODIO
  // si la entrada es un episodio, o la de la serie/película en otro caso. Sin
  // provider, el <Link> navega con normalidad.
  const previewClick = usePreviewOpen();
  const episodeMetaForPreview = isEpisodeEntry(entry)
    ? getEpisodeMeta(entry)
    : null;
  const onPreviewClick = previewClick(entry, {
    previewId: getTmdbId(entry),
    mediaType: type === "movie" ? "movie" : "tv",
    // Entradas de episodio: abren la preview del EPISODIO (no la de la serie).
    episode:
      episodeMetaForPreview &&
      episodeMetaForPreview.season != null &&
      episodeMetaForPreview.episode != null
        ? {
            showId: getTmdbId(entry),
            seasonNumber: episodeMetaForPreview.season,
            episodeNumber: episodeMetaForPreview.episode,
            name: episodeMetaForPreview.title ?? null,
            showName: entry?.show?.title ?? entry?.showTitle ?? null,
          }
        : undefined,
  });
  const historyId = getHistoryId(entry);
  const [confirmDel, setConfirmDel] = useState(false);
  const [posterSrc, setPosterSrc] = useState(null);
  const [backdropReady, setBackdropReady] = useState(false);
  // La imagen entra fundida cuando el <img> ya está decodificado. Antes se
  // montaba ya con opacidad 1 (backdropReady llegaba a la vez que la ruta), la
  // transición no corría y la imagen aparecía de golpe.
  const [rowArtShownSrc, setRowArtShownSrc] = useState(null);
  const rowArtShown = backdropReady && !!posterSrc && rowArtShownSrc === posterSrc;
  const { ref, hasBeenInView } = useInView({
    threshold: 0.01,
    rootMargin: "300px",
  });

  const handleDeleteClick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setConfirmDel(true);
  };
  const handleConfirm = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    await onRemoveFromHistory?.(entry, { historyId });
  };
  const handleCancel = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setConfirmDel(false);
  };

  // Optimized backdrop loading with Intersection Observer
  useEffect(() => {
    if (!hasBeenInView) return;

    let abort = false;
    const load = async () => {
      const t = getItemType(entry);
      const id = getTmdbId(entry);
      if (!t || !id) return;

      const tmdbType = t === "show" ? "tv" : "movie";
      const key = `${tmdbType}:${id}`;

      // Resolvemos SIEMPRE el backdrop final antes de mostrar nada (sin flash de
      // una imagen que luego se sobreescribe) y con fallback para no dejar la
      // tarjeta vacía.
      let finalPath;
      if (backdropCache.has(key)) {
        finalPath = backdropCache.get(key) || entry?.backdrop_path || entry?.poster_path || null;
      } else {
        const best = await getBestBackdropCached(tmdbType, id, entry?.original_language);
        if (best) {
          finalPath = best;
        } else {
          const r = await fetchTmdbPoster({ type: t, tmdbId: id });
          finalPath = r?.backdrop_path || r?.poster_path || entry?.backdrop_path || entry?.poster_path || null;
        }
      }

      if (finalPath && !abort) {
        const url = `https://image.tmdb.org/t/p/w780${finalPath}`;
        await preloadImage(url);
        if (!abort) {
          setPosterSrc(url);
          setBackdropReady(true);
        }
      }
    };
    load();
    return () => {
      abort = true;
    };
  }, [entry, hasBeenInView]);

  const Content = (
    <div
      className={`relative flex items-center gap-2 sm:gap-6 p-1.5 sm:p-4 pr-12 transition-all ${busy ? "opacity-50 pointer-events-none grayscale" : ""}`}
    >
      <div className="w-[140px] sm:w-[210px] aspect-video rounded-card relative shadow-md shrink-0">
        <div className="absolute inset-0 rounded-[inherit] overflow-hidden">
          <div className="absolute inset-0 w-full h-full">
            <div
              className={`absolute inset-0 flex items-center justify-center bg-zinc-900 transition-opacity duration-[450ms] ease-out motion-reduce:transition-none ${
                rowArtShown ? "opacity-0" : "opacity-100"
              }`}
            >
              <Film className="w-8 h-8 text-zinc-700" />
            </div>

            {posterSrc && (
              <OptimizedImage
                src={posterSrc}
                alt={title}
                loading="lazy"
                decoding="async"
                onLoad={(e) => {
                  const img = e.currentTarget;
                  const loadedSrc = posterSrc;
                  const done = () => setRowArtShownSrc(loadedSrc);
                  if (typeof img.decode === "function") img.decode().then(done, done);
                  else done();
                }}
                className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-[450ms] ease-out motion-reduce:transition-none ${
                  rowArtShown ? "opacity-100" : "opacity-0"
                }`}
              />
            )}
          </div>
          {isGroup && (
            <>
              <div className="absolute inset-x-0 top-0 z-10 h-16 pointer-events-none bg-gradient-to-b from-black/50 via-black/10 to-transparent sm:h-20" />
              <HistoryGroupedEpisodesIndicator count={groupCount} />
            </>
          )}
        </div>
      </div>
      <div className="flex-1 min-w-0 flex flex-col justify-center gap-1.5">
        <div className="flex items-center gap-2">
          <h4 className="text-white font-bold text-base leading-tight truncate transition-colors group-hover:text-emerald-300">
            {title}
          </h4>
        </div>

        {watchedDate && (
          <time
            dateTime={entry?.watched_at || undefined}
            className="text-xs font-semibold leading-tight text-zinc-300"
          >
            {watchedDate.label}
          </time>
        )}

        {(isGroup || (type === "show" && epMeta?.title)) && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-500">
            <span className="truncate max-w-[260px]">
              {isGroup ? `${groupCount} episodios agrupados` : epMeta.title}
            </span>
          </div>
        )}

      </div>

      <HistoryCornerIndicator
        editMode={editMode}
        confirmDel={confirmDel}
        onDelete={handleDeleteClick}
      />

      {/* Confirmación de borrado */}
      <FadePresence
        show={confirmDel}
        className="absolute inset-0 bg-black/95 z-20 flex items-center justify-center px-3 gap-2 rounded-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="text-red-200 text-[10px] sm:text-xs lg:text-sm font-bold tracking-wide">
          ¿Eliminar?
        </span>
        <button
          onClick={handleCancel}
          className="p-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 transition-colors flex items-center justify-center"
          aria-label="Cancelar"
        >
          <X className="w-4 h-4" />
        </button>
        <button
          onClick={handleConfirm}
          className="p-2 rounded-lg bg-red-600 hover:bg-red-500 text-white transition-colors flex items-center justify-center"
          aria-label="Borrar"
        >
          {busy ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Trash2 className="w-4 h-4" />
          )}
        </button>
      </FadePresence>
    </div>
  );

  const flipKey = useHistoryCardEntrance(ref, entry, {
    index,
    totalItems,
    animateWithin,
  });

  if (!href || isGroup)
    return (
      <div
        ref={ref}
        className={`relative overflow-hidden cursor-pointer group ${LIST_ROW_SURFACE} ${LIST_ROW_SURFACE_HOVER}`}
        data-history-card=""
        data-flip-key={flipKey}
      >
        <div className="block">{Content}</div>
      </div>
    );

  return (
    <div
      ref={ref}
      data-history-card=""
      data-flip-key={flipKey}
    >
      <Link
        href={href}
        prefetch
        onClick={onPreviewClick}
        className={`block relative overflow-hidden group ${LIST_ROW_SURFACE} ${LIST_ROW_SURFACE_HOVER}`}
      >
        {Content}
      </Link>
    </div>
  );
});

// Tarjeta modo COMPACT (vista intermedia)
const HistoryCompactCard = memo(function HistoryCompactCard({
  entry,
  favorite = false,
  userRating = null,
  busy,
  onRemoveFromHistory,
  index = 0,
  totalItems = 0,
  animateWithin = 24,
  editMode = false,
  imageMode = "poster",
}) {
  const type = getItemType(entry);
  const isGroup = entry?._group && entry._group.length > 1;
  const groupCount = isGroup ? entry._group.length : 0;
  const href = useMemo(() => getDetailsHref(entry), [entry]);
  // Al pulsar la tarjeta se abre la ficha rápida (drawer derecho): la del EPISODIO
  // si la entrada es un episodio, o la de la serie/película en otro caso. Sin
  // provider, el <Link> navega con normalidad.
  const previewClick = usePreviewOpen();
  const episodeMetaForPreview = isEpisodeEntry(entry)
    ? getEpisodeMeta(entry)
    : null;
  const onPreviewClick = previewClick(entry, {
    previewId: getTmdbId(entry),
    mediaType: type === "movie" ? "movie" : "tv",
    // Entradas de episodio: abren la preview del EPISODIO (no la de la serie).
    episode:
      episodeMetaForPreview &&
      episodeMetaForPreview.season != null &&
      episodeMetaForPreview.episode != null
        ? {
            showId: getTmdbId(entry),
            seasonNumber: episodeMetaForPreview.season,
            episodeNumber: episodeMetaForPreview.episode,
            name: episodeMetaForPreview.title ?? null,
            showName: entry?.show?.title ?? entry?.showTitle ?? null,
          }
        : undefined,
  });
  const historyId = getHistoryId(entry);
  const [confirmDel, setConfirmDel] = useState(false);

  const handleDeleteClick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setConfirmDel(true);
  };
  const handleConfirm = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    await onRemoveFromHistory?.(entry, { historyId });
  };
  const handleCancel = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setConfirmDel(false);
  };

  const disabledCls = busy ? "opacity-60 pointer-events-none grayscale" : "";

  const CardInner = (
    <HoverExpandCard
      cellClassName={imageMode === "backdrop" ? "aspect-video" : "aspect-[2/3]"}
      className={`compact-card group overflow-hidden ${imageMode === "backdrop" ? "rounded-card-video" : "rounded-card-poster"} shadow-md ${disabledCls}`}
      // El contador de episodios agrupados NO crece con la tarjeta: va fuera de
      // ella y solo acompaña a su esquina (ver HoverExpandCard). Fuera, ya no lo
      // recortan las esquinas redondeadas ni lo tapa la confirmación de borrar.
      fixedOverlay={
        isGroup && !confirmDel ? (
          // Caja del tamaño de la tarjeta y con su mismo radio (proporcional):
          // recorta la esquina del contador igual que la de la portada.
          <div
            className={`absolute inset-0 overflow-hidden ${imageMode === "backdrop" ? "rounded-card-video" : "rounded-card-poster"}`}
          >
            <HistoryGroupedEpisodesIndicator count={groupCount} compact />
          </div>
        ) : null
      }
      // Favorito, visto y nota, como en Favoritos. Fuera de la tarjeta para no
      // crecer con ella; con la confirmación de borrar delante, no se pinta.
      bottomOverlay={
        confirmDel ? null : (
          <PosterViewerIndicator
            favorite={favorite}
            watched
            userRating={userRating}
            compactIndicator
            hoverExpand
          />
        )
      }
    >
      <div className="absolute inset-0 rounded-[inherit] overflow-hidden">
        {/* Póster o backdrop, según el modo de imagen (como en Favoritos). */}
        <HoverExpandZoom>
          {imageMode === "backdrop" ? (
            <Backdrop entry={entry} className="w-full h-full" />
          ) : (
            <Poster entry={entry} className="w-full h-full" />
          )}
        </HoverExpandZoom>

        {isGroup && (
          <div className="absolute inset-x-0 top-0 z-10 h-20 pointer-events-none bg-gradient-to-b from-black/50 via-black/10 to-transparent" />
        )}
        {/* Delete confirmation overlay */}
        <FadePresence
          show={confirmDel}
          className="absolute inset-0 bg-black/95 z-30 flex flex-col items-center justify-center p-3 text-center pointer-events-auto"
          onClick={(e) => e.stopPropagation()}
        >
          <p className="text-red-200 text-[11px] sm:text-xs lg:text-sm font-bold mb-2.5 tracking-wide">
            ¿Eliminar del historial?
          </p>
          <div className="flex gap-2 w-full">
            <button
              onClick={handleCancel}
              className="flex-1 p-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 transition-colors flex items-center justify-center"
              aria-label="Cancelar"
            >
              <X className="w-4 h-4" />
            </button>
            <button
              onClick={handleConfirm}
              className="flex-1 p-2 rounded-lg bg-red-600 hover:bg-red-500 text-white transition-colors flex items-center justify-center"
              aria-label="Borrar"
            >
              {busy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Trash2 className="w-4 h-4" />
              )}
            </button>
          </div>
        </FadePresence>
      </div>
      <HistoryCornerIndicator
        editMode={editMode}
        confirmDel={confirmDel}
        onDelete={handleDeleteClick}
        compact
      />
    </HoverExpandCard>
  );

  const shellRef = useRef(null);
  const flipKey = useHistoryCardEntrance(shellRef, entry, {
    index,
    totalItems,
    animateWithin,
  });
  const shellClassName =
    "relative z-0 overflow-visible focus-within:z-[40] hover:z-[50]";

  if (!href || isGroup)
    return (
      <div
        ref={shellRef}
        className={shellClassName}
        data-history-card=""
        data-flip-key={flipKey}
      >
        <div className="block cursor-pointer">{CardInner}</div>
      </div>
    );

  return (
    <div
      ref={shellRef}
      className={shellClassName}
      data-history-card=""
      data-flip-key={flipKey}
    >
      <Link href={href} prefetch onClick={onPreviewClick} className="block">
        {CardInner}
      </Link>
    </div>
  );
});

// Tarjeta modo GRID
const HistoryGridCard = memo(function HistoryGridCard({
  entry,
  favorite = false,
  userRating = null,
  busy,
  onRemoveFromHistory,
  index = 0,
  totalItems = 0,
  animateWithin = 24,
  editMode = false,
  isMobile = false,
  imageMode = "poster",
}) {
  const type = getItemType(entry);

  const epMeta = isEpisodeEntry(entry) ? getEpisodeMeta(entry) : null;
  const baseTitle = getMainTitle(entry);
  const title = baseTitle;

  const episodeTitle = type === "show" && epMeta?.title ? epMeta.title : null;
  const epBadge = type === "show" && epMeta ? formatEpisodeBadge(epMeta) : null;
  const isGroup = entry?._group && entry._group.length > 1;
  const groupCount = isGroup ? entry._group.length : 0;
  const groupRange = isGroup ? getEpisodeRange(entry._group) : null;

  const href = useMemo(() => getDetailsHref(entry), [entry]);
  // Al pulsar la tarjeta se abre la ficha rápida (drawer derecho): la del EPISODIO
  // si la entrada es un episodio, o la de la serie/película en otro caso. Sin
  // provider, el <Link> navega con normalidad.
  const previewClick = usePreviewOpen();
  const episodeMetaForPreview = isEpisodeEntry(entry)
    ? getEpisodeMeta(entry)
    : null;
  const onPreviewClick = previewClick(entry, {
    previewId: getTmdbId(entry),
    mediaType: type === "movie" ? "movie" : "tv",
    // Entradas de episodio: abren la preview del EPISODIO (no la de la serie).
    episode:
      episodeMetaForPreview &&
      episodeMetaForPreview.season != null &&
      episodeMetaForPreview.episode != null
        ? {
            showId: getTmdbId(entry),
            seasonNumber: episodeMetaForPreview.season,
            episodeNumber: episodeMetaForPreview.episode,
            name: episodeMetaForPreview.title ?? null,
            showName: entry?.show?.title ?? entry?.showTitle ?? null,
          }
        : undefined,
  });
  const historyId = getHistoryId(entry);
  const [confirmDel, setConfirmDel] = useState(false);

  const handleDeleteClick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setConfirmDel(true);
  };
  const handleConfirm = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    await onRemoveFromHistory?.(entry, { historyId });
  };
  const handleCancel = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setConfirmDel(false);
  };

  const disabledCls = busy ? "opacity-60 pointer-events-none grayscale" : "";

  const InfoContent = (
    <>
      <h5 className="text-white font-bold text-xs leading-tight line-clamp-2">
        {title}
      </h5>

      <div className="mt-0.5 text-[10px] text-zinc-200/80">
        {isGroup ? (
          <>
            <div className="leading-tight font-medium text-emerald-300/90">
              {groupCount} episodios agrupados
            </div>
            {groupRange && (
              <div className="leading-tight line-clamp-1 text-zinc-200/70">
                {groupRange}
              </div>
            )}
          </>
        ) : type === "show" && (epBadge || episodeTitle) ? (
          <>
            {epBadge && <div className="leading-tight">{epBadge}</div>}
            {episodeTitle && (
              <div className="leading-tight line-clamp-1 text-zinc-200/70">
                {episodeTitle}
              </div>
            )}
          </>
        ) : null}
      </div>
    </>
  );

  const CardInner = (
    <div
      className={[
        // IMPORTANTE: hover SOLO en desktop para evitar "hover pegajoso" en móvil
        `relative ${imageMode === "backdrop" ? "aspect-video rounded-card-video" : "aspect-[2/3] rounded-card-poster"} group group/card overflow-hidden shadow-md`,
        "lg:hover:shadow-emerald-900/20 transition-all sv-card-sheen",
        disabledCls,
      ].join(" ")}
    >
      <div className="absolute inset-0 rounded-[inherit] overflow-hidden">
        {imageMode === "backdrop" ? (
          <Backdrop entry={entry} className="w-full h-full" />
        ) : (
          <Poster entry={entry} className="w-full h-full" />
        )}

        {isGroup && (
          <>
            <div className="absolute inset-x-0 top-0 z-10 h-20 pointer-events-none bg-gradient-to-b from-black/50 via-black/10 to-transparent" />
            <HistoryGroupedEpisodesIndicator count={groupCount} />
          </>
        )}
        <PosterViewerIndicator
          favorite={favorite}
          watched
          userRating={userRating}
        />

        {/* MÓVIL: banda inferior - solo en editMode */}
        {(!isMobile || editMode) && (
          <div
            className={[
              "absolute inset-x-0 bottom-0 z-10 lg:hidden",
              "p-3 pt-10",
              "bg-gradient-to-t from-black/85 via-black/40 to-transparent",
              "pointer-events-none",
              confirmDel ? "opacity-0" : "",
            ].join(" ")}
          >
            {InfoContent}
          </div>
        )}

        {/* Confirmación de borrado */}
        <FadePresence
          show={confirmDel}
          className="absolute inset-0 bg-black/95 z-30 flex flex-col items-center justify-center p-4 text-center"
          onClick={(e) => e.stopPropagation()}
        >
          <p className="text-red-200 text-xs sm:text-sm lg:text-base font-bold mb-3 tracking-wide">
            ¿Eliminar del historial?
          </p>
          <div className="flex gap-2 w-full">
            <button
              onClick={handleCancel}
              className="flex-1 p-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 transition-colors flex items-center justify-center"
              aria-label="Cancelar"
            >
              <X className="w-4 h-4" />
            </button>
            <button
              onClick={handleConfirm}
              className="flex-1 p-2 rounded-lg bg-red-600 hover:bg-red-500 text-white transition-colors flex items-center justify-center"
              aria-label="Borrar"
            >
              {busy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Trash2 className="w-4 h-4" />
              )}
            </button>
          </div>
        </FadePresence>
      </div>
      <HistoryCornerIndicator
        editMode={editMode}
        confirmDel={confirmDel}
        onDelete={handleDeleteClick}
      />
    </div>
  );

  const shellRef = useRef(null);
  const flipKey = useHistoryCardEntrance(shellRef, entry, {
    index,
    totalItems,
    animateWithin,
  });

  if (!href || isGroup)
    return (
      <div
        ref={shellRef}
        data-history-card=""
        data-flip-key={flipKey}
      >
        <div className="block cursor-pointer">{CardInner}</div>
      </div>
    );
  return (
    <div
      ref={shellRef}
      data-history-card=""
      data-flip-key={flipKey}
    >
      <Link href={href} prefetch onClick={onPreviewClick} className="block">
        {CardInner}
      </Link>
    </div>
  );
});

function EpisodeSubItem({
  entry,
  onRemoveFromHistory,
  isBusy,
  stillPath,
  episodeTitle,
  metadataPending = false,
  eagerStill = false,
}) {
  const meta = getEpisodeMeta(entry);
  const resolvedEpisodeTitle = meta?.title || episodeTitle || null;
  const href = getDetailsHref(entry);
  const historyId = getHistoryId(entry);
  const [confirmDel, setConfirmDel] = useState(false);
  // Al pulsar un episodio se abre su PREVIEW (DetailModal drawer), igual que las
  // tarjetas del historial, en vez de navegar a la ficha completa. Al abrirse
  // desde este modal la preview se superpone a él (`overModal`) y, al cerrarla,
  // el modal sigue abierto.
  const previewClick = usePreviewOpen();
  const showTmdbId = getTmdbId(entry);
  const onPreviewClick = previewClick(entry, {
    previewId: showTmdbId,
    mediaType: "tv",
    episode:
      meta && meta.season != null && meta.episode != null
        ? {
            showId: showTmdbId,
            seasonNumber: meta.season,
            episodeNumber: meta.episode,
            name: resolvedEpisodeTitle,
            showName: entry?.show?.title ?? entry?.showTitle ?? null,
          }
        : undefined,
  });

  const handleDeleteClick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setConfirmDel(true);
  };
  const handleConfirm = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    await onRemoveFromHistory?.(entry, { historyId });
  };
  const handleCancel = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setConfirmDel(false);
  };

  return (
    <div className="group/subitem relative overflow-hidden rounded-card border border-white/5 bg-white/[0.02] transition-all duration-300 hover:border-white/10 hover:bg-white/[0.06]">
      <Link
        href={href || "#"} prefetch
        onClick={onPreviewClick}
        className={`flex items-center gap-3 p-3 ${isBusy ? "opacity-50 pointer-events-none" : ""}`}
      >
        <div className="relative aspect-video w-24 shrink-0 overflow-hidden rounded-card border border-white/10 shadow-md sm:w-28">
          <EpisodeStillThumb
            stillPath={stillPath || entry?.still_path || entry?.stillPath || null}
            pending={metadataPending}
            eager={eagerStill}
          />
        </div>
        <div className="flex-1 min-w-0 pr-12 sm:pr-14">
          <p className="text-sm font-bold text-emerald-300 sm:text-[15px]">
            {formatEpisodeBadge(meta)}
          </p>
          <p className="mt-0.5 min-h-[1em] line-clamp-1 text-xs text-zinc-300 sm:text-sm">
            {resolvedEpisodeTitle}
          </p>
        </div>
        <ChevronRight className="w-4 h-4 text-zinc-500 group-hover/subitem:text-emerald-400 transition-colors shrink-0" />
      </Link>

      {!confirmDel && (
        <button
          onClick={handleDeleteClick}
          className="pointer-events-auto absolute right-12 top-1/2 z-20 flex h-9 w-9 -translate-y-1/2 scale-100 items-center justify-center rounded-full bg-white/[0.04] text-white/45 transition-all duration-300 ease-out hover:bg-red-500/15 hover:text-red-300 lg:scale-95 lg:opacity-0 lg:group-hover/subitem:scale-100 lg:group-hover/subitem:opacity-100 sm:right-14"
          aria-label="Borrar del historial"
          title="Borrar del historial"
        >
          <Trash2 className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
        </button>
      )}

      <FadePresence
        show={confirmDel}
        className="absolute inset-0 z-10 flex items-center justify-center gap-3 bg-black/75 px-3 backdrop-blur-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="text-red-200 text-xs sm:text-sm font-bold tracking-wide">
          ¿Eliminar?
        </span>
        <button
          onClick={handleCancel}
          className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/5 text-zinc-300 transition hover:bg-white/10 hover:text-white"
          aria-label="Cancelar"
        >
          <X className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={handleConfirm}
          className="flex h-9 w-9 items-center justify-center rounded-full border border-red-400/30 bg-red-500/20 text-red-200 transition hover:bg-red-500/35 hover:text-white"
          aria-label="Borrar"
        >
          {isBusy ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Trash2 className="w-3.5 h-3.5" />
          )}
        </button>
      </FadePresence>
    </div>
  );
}

// Nace de la tarjeta del grupo pulsada y vuelve a ella al cerrar, como los
// modales de los botones de acción de las fichas (useActionModalMotion). Esta
// envoltura queda montada en cada tarjeta agrupada para poder animar la salida;
// el contenido (y su carga de metadatos) solo existe mientras el modal se ve.
function ExpandedGroupView({ open, entry, onCollapse, onRemoveFromHistory, busyId }) {
  const {
    present: modalPresent,
    closing: modalClosing,
    panelRef: modalPanelRef,
    backdropRef: modalBackdropRef,
  } = useActionModalMotion(open);
  useModalGuard({ open, onClose: onCollapse, closeOnBack: true });
  if (!modalPresent || typeof document === "undefined") return null;
  return (
    <ExpandedGroupPanel
      entry={entry}
      onCollapse={onCollapse}
      onRemoveFromHistory={onRemoveFromHistory}
      busyId={busyId}
      closing={modalClosing}
      panelRef={modalPanelRef}
      backdropRef={modalBackdropRef}
    />
  );
}

function ExpandedGroupPanel({
  entry,
  onCollapse,
  onRemoveFromHistory,
  busyId,
  closing,
  panelRef,
  backdropRef,
}) {
  const drawerWidth = useDrawerWidth();
  const title = getMainTitle(entry);
  const tmdbId = getTmdbId(entry);
  const episodes = Array.isArray(entry?._group) ? entry._group : [];
  const { metadata: episodeMetadata, ready: episodeMetadataReady } =
    useHistoryEpisodeMetadata(tmdbId, episodes);
  const href = tmdbId ? `/details/tv/${tmdbId}` : "#";
  // Pulsar el título/póster de la serie abre su PREVIEW (drawer), no navega.
  const previewClick = usePreviewOpen();
  const onSeriesPreview = previewClick(entry, {
    previewId: tmdbId,
    mediaType: "tv",
  });

  return createPortal(
    <div
      // z-[10000] > z-[9999] de DetailModal: el modal de grupo tapa una preview
      // abierta antes; la que se abre DESDE él sube a z-[10001] (`overModal`) y
      // queda encima. Con el drawer derecho abierto, `right` = ancho del drawer (`useDrawerWidth`)
      // restringe su zona (y su fondo difuminado) al espacio LIBRE a la izquierda,
      // así se centra ahí y NO tapa la preview. Sin drawer es 0px → ventana
      // completa (centrado normal). El cambio de anchura se anima con transition.
      className={`fixed inset-0 z-[10000] flex items-center justify-center p-4 transition-[right] duration-300 ease-out sm:p-6${closing ? " pointer-events-none" : ""}`}
      style={{ right: `${drawerWidth}px` }}
      // Marca de "capa de modal": el drawer derecho de DetailModal se cierra con un
      // listener global de click salvo dentro de `[data-detail-modal-layer]`. Sin
      // esto, cualquier clic en este modal (backdrop o panel) cerraría la preview.
      data-detail-modal-layer=""
      onClick={(e) => e.stopPropagation()}
    >
      <div
        ref={backdropRef}
        className="absolute inset-0 bg-black/60 backdrop-blur-lg"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onCollapse();
        }}
        aria-hidden="true"
      />

      <section
        ref={panelRef}
        className={`relative isolate flex sv-modal-max-h w-full max-w-xl flex-col overflow-hidden rounded-[2rem] ${LIQUID_GLASS_PANEL}`}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="history-grouped-episodes-title"
        aria-describedby="history-grouped-episodes-description"
      >
        <div
          className="pointer-events-none absolute inset-0 -z-10 rounded-[inherit] bg-[radial-gradient(circle_at_12%_0%,rgba(16,185,129,0.12),transparent_34%),linear-gradient(135deg,rgba(255,255,255,0.05),transparent_42%)]"
          aria-hidden="true"
        />

        <header className="flex w-full shrink-0 items-center justify-between gap-4 bg-white/[0.025] px-5 py-4 sm:px-8 sm:pb-6 sm:pt-8">
          <div className="flex min-w-0 items-center gap-3 sm:gap-4">
            <div className="aspect-[2/3] w-10 shrink-0 overflow-hidden rounded-card border border-white/10 shadow-inner sm:w-12">
              <Poster entry={entry} className="w-full h-full" />
            </div>
            <div className="min-w-0">
              <p className="mb-0.5 text-[10px] font-black uppercase tracking-[0.22em] text-emerald-300">
                Serie
              </p>
              <h2
                id="history-grouped-episodes-title"
                className="truncate text-lg font-black tracking-tight text-white sm:text-xl"
              >
                <Link
                  href={href || "#"} prefetch
                  onClick={onSeriesPreview}
                  className="transition-colors hover:text-emerald-300"
                >
                  {title}
                </Link>
              </h2>
              <p
                id="history-grouped-episodes-description"
                className="mt-0.5 text-xs font-medium text-zinc-400 sm:text-sm"
              >
                {episodes.length} episodios agrupados
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCollapse}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 text-white/70 shadow-sm transition hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300"
            title="Cerrar (Esc)"
            aria-label="Cerrar episodios agrupados"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </header>

        <div className="sv-modal-scroll-fade min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain p-5 [scrollbar-color:rgba(255,255,255,0.18)_transparent] [scrollbar-width:thin] sm:px-8 sm:py-6">
          {episodes.map((ep, idx) => {
            const episodeMeta = getEpisodeMeta(ep);
            const localizedMetadata = episodeMeta
              ? episodeMetadata.get(
                  historyEpisodeMetadataKey(
                    episodeMeta.season,
                    episodeMeta.episode,
                  ),
                )
              : null;
            return <EpisodeSubItem
              // `getHistoryId(ep)` puede repetirse dentro de un grupo (para estas
              // entradas coincide con el tmdbId de la serie, igual en todos los
              // episodios), así que se combina con el índice para que la key sea
              // ÚNICA y no dispare el aviso de React de keys duplicadas.
              key={`ep-${getHistoryId(ep) ?? "x"}-${idx}`}
              entry={ep}
              stillPath={localizedMetadata?.stillPath || null}
              episodeTitle={localizedMetadata?.title || null}
              metadataPending={!episodeMetadataReady}
              eagerStill={idx < HISTORY_GROUP_EAGER_STILLS}
              onRemoveFromHistory={onRemoveFromHistory}
              isBusy={busyId === `del:${getHistoryId(ep)}`}
            />;
          })}
        </div>
      </section>
    </div>,
    document.body,
  );
}

// Móvil: modal con los títulos vistos un día concreto. Reutiliza la MISMA
// carcasa visual que el modal de episodios agrupados (ExpandedGroupView):
// panel de cristal líquido redondeado, cabecera + cuerpo scrollable, portal a
// document.body. El contenido es la lista compartida DayItemsList (películas y
// episodios), así que al pulsar un título se abre su ficha.
function MobileDayTitlesModal({ dayKey, items, onClose }) {
  const reduceMotion = useReducedMotion();
  useModalGuard({ open: true, onClose });

  const dateLabel = formatDateHeader(new Date(dayKey), "day");
  const count = items.length;

  return createPortal(
    <motion.div
      // Encima del overlay del calendario (`z-[10000]`), que a su vez va
      // encima del drawer de la ficha.
      className="fixed inset-0 z-[10010] flex items-center justify-center p-4"
      data-detail-modal-layer=""
      onClick={onClose}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduceMotion ? 0 : 0.3 }}
    >
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-lg"
        aria-hidden="true"
      />

      <motion.section
        className={`relative isolate flex sv-modal-max-h w-full max-w-xl flex-col overflow-hidden rounded-[2rem] ${LIQUID_GLASS_PANEL}`}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={`Títulos vistos el ${dateLabel}`}
        initial={reduceMotion ? false : { opacity: 0, scale: 0.95, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.95, y: 10 }}
        transition={{ duration: reduceMotion ? 0 : 0.3, ease: "easeOut" }}
      >
        <div
          className="pointer-events-none absolute inset-0 -z-10 rounded-[inherit] bg-[radial-gradient(circle_at_12%_0%,rgba(16,185,129,0.12),transparent_34%),linear-gradient(135deg,rgba(255,255,255,0.05),transparent_42%)]"
          aria-hidden="true"
        />

        <header className="flex w-full shrink-0 items-center justify-between gap-4 bg-white/[0.025] px-5 py-4 sm:px-8 sm:pb-6 sm:pt-8">
          <div className="min-w-0">
            <p className="mb-0.5 text-[10px] font-black uppercase tracking-[0.22em] text-emerald-300">
              Historial
            </p>
            <h2 className="truncate text-lg font-black capitalize tracking-tight text-white sm:text-xl">
              {dateLabel}
            </h2>
            <p className="mt-0.5 text-xs font-medium text-zinc-400 sm:text-sm">
              {count} {count === 1 ? "visto" : "vistos"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 text-white/70 shadow-sm transition hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300"
            title="Cerrar (Esc)"
            aria-label="Cerrar títulos del día"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </header>

        <div className="sv-modal-scroll-fade min-h-0 flex-1 space-y-1.5 overflow-y-auto overscroll-contain p-4 [scrollbar-color:rgba(255,255,255,0.18)_transparent] [scrollbar-width:thin] sm:px-6 sm:py-5">
          <DayItemsList items={items} />
        </div>
      </motion.section>
    </motion.div>,
    document.body,
  );
}

// Móvil: overlay a pantalla completa con el calendario de días marcados (mismo
// CalendarPanel que en escritorio, pero en modo "abrir día"). Al pulsar un día
// con contenido abre MobileDayTitlesModal encima. Se accede desde el botón del
// menú móvil del Historial.
function MobileCalendarOverlay({
  open,
  onClose,
  monthDate,
  onPrev,
  onNext,
  countsByDay,
  itemsByDay,
}) {
  const reduceMotion = useReducedMotion();
  const [openDayKey, setOpenDayKey] = useState(null);

  // Mientras el modal del día esté abierto, es él quien maneja Esc; así una
  // sola pulsación no cierra a la vez el día y todo el calendario.
  useModalGuard({ open, onClose, closeOnEsc: !openDayKey });

  // Al cambiar de mes, cierra el día abierto (ya no está a la vista).
  useEffect(() => {
    setOpenDayKey(null);
  }, [monthDate]);

  if (!open) return null;

  const dayItems = openDayKey ? itemsByDay[openDayKey] || [] : [];

  return createPortal(
    <>
      <motion.div
        // POR ENCIMA DEL DRAWER DE LA FICHA (`z-[9999]`). Con el calendario
        // lateral retirado por falta de sitio, este overlay se abre desde la
        // barra también en escritorio, y a `z-[120]` quedaba DETRÁS del panel:
        // la parte derecha del calendario no se veía ni se podía pulsar.
        //
        // `data-detail-modal-layer`: el drawer superpuesto se cierra al pulsar
        // fuera de él, y el calendario está fuera; con la marca, usarlo no
        // cierra la ficha que hay abierta.
        data-detail-modal-layer=""
        className="fixed inset-0 z-[10000] flex items-start justify-center overflow-y-auto p-4 sm:p-6"
        onClick={onClose}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: reduceMotion ? 0 : 0.25 }}
      >
        <div
          className="absolute inset-0 bg-black/70 backdrop-blur-md"
          aria-hidden="true"
        />
        <motion.div
          className="relative z-10 my-auto w-full max-w-md"
          onClick={(e) => e.stopPropagation()}
          initial={reduceMotion ? false : { opacity: 0, scale: 0.96, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 12 }}
          transition={{ duration: reduceMotion ? 0 : 0.28, ease: "easeOut" }}
        >
          <CalendarPanel
            monthDate={monthDate}
            onPrev={onPrev}
            onNext={onNext}
            countsByDay={countsByDay}
            selectedYmd={null}
            onSelectYmd={() => {}}
            onDayOpen={setOpenDayKey}
            hideViewToggle
            className="w-full"
          />
        </motion.div>
      </motion.div>

      <AnimatePresence>
        {openDayKey && (
          <MobileDayTitlesModal
            dayKey={openDayKey}
            items={dayItems}
            onClose={() => setOpenDayKey(null)}
          />
        )}
      </AnimatePresence>
    </>,
    document.body,
  );
}

// ----------------------------
// MAIN PAGE
// ----------------------------
// Llegando desde Continuar viendo la fila móvil gana el botón del calendario
// (w-11 + gap-2): el selector viene de 52 px a la derecha y el buscador encoge
// (useSiblingToolbarShift, todo en el compositor).
const CALENDAR_SLOT_SHIFT_PX = 52;

export default function HistoryClient() {
  // Buscador de la barra: con texto si cabe, o solo icono (ver el hook).
  const toolbarSearchFitRef = usePageToolbarSearchFit();
  const { session, account, hydrated: authHydrated, preferences } = useAuth();
  const { t } = useTranslation();
  // Navegación atrás/adelante: al VOLVER sembramos TODO el estado (lista, cursor de
  // página, orden/agrupación/vista) YA en el init de estado —no en un efecto— para
  // que la lista COMPLETA y su layout estén en el DOM en el PRIMER pintado, con la
  // altura correcta cuando <ScrollRestoration> restaura la posición exacta, igual
  // que Favoritos/Pendientes. Es HIDRATACIÓN-SEGURO: el back-nav es un re-montaje de
  // CLIENTE (sin SSR), y en cargas frescas isBackNav=false → mismos valores por
  // defecto que en el servidor (el contenido va oculto tras `hydrated` de todos modos).
  const isBackNav = useIsHistoryNavigation();
  // Llegando desde Continuar viendo la barra no repite su entrada ni se mueve:
  // solo se desliza la pastilla de la sección (HistorySectionNav) y aparece el
  // botón del calendario, que allí no está. Las tarjetas de la cabecera salen
  // quietas desde el primer pintado (en carga hasta tener el historial) para
  // que no empujen la barra al aparecer.
  const fromSibling = useSiblingArrival("history-sections", "history");
  const staticChrome = isBackNav || fromSibling;
  const mobileToolbarRowRef = useRef(null);
  useSiblingToolbarShift(mobileToolbarRowRef, { active: fromSibling, delta: CALENDAR_SLOT_SHIFT_PX });
  // Durante la vuelta bloqueamos el cargador infinito solo hasta que el
  // restaurador global ha fijado el scroll. Después se reactiva para que el
  // usuario pueda seguir recorriendo el historial desde ese mismo punto.
  const [backScrollRestored, setBackScrollRestored] = useState(
    () => !isBackNav || hasCompletedScrollRestoration(),
  );
  // Llegando desde otra página de la app (navegación de cliente) la sesión ya
  // está resuelta al montar: no hay SSR con el que chocar, así que la vista
  // guardada y la caché RECIENTE se leen aquí y la página se pinta en el primer
  // fotograma, como Favoritos o Pendientes. Antes esperaba al efecto de montaje
  // y el primer fotograma era una pantalla negra vacía.
  const [clientArrival] = useState(
    () => !isBackNav && authHydrated && typeof window !== "undefined",
  );
  const [initSnapshot] = useState(() => {
    if ((!isBackNav && !clientArrival) || typeof window === "undefined") return null;
    const read = readHistoryCache();
    // En back-nav se siembra siempre (restaurar el scroll); al entrar, solo si
    // es reciente, igual que el efecto de montaje (sin parpadeo de lo viejo).
    const cache = isBackNav || read?.fresh ? read : null;
    const ls = (k) => {
      try {
        return window.localStorage.getItem(k);
      } catch {
        return null;
      }
    };
    const view = ls("showverse:history:viewMode");
    const grp = ls("showverse:history:groupBy");
    const typ = ls("showverse:history:typeFilter");
    const srt = ls("showverse:history:sortBy");
    const img = ls("showverse:history:gridImageMode");
    return {
      items: cache?.items?.length ? cache.items : null,
      totals: cache?.items?.length ? readHistoryTotals() : null,
      hasMore: !!cache?.hasMore,
      nextPage: cache?.nextPage || 1,
      viewMode:
        view === "list" || view === "grid" || view === "compact" ? view : null,
      groupBy: grp || null,
      typeFilter: typ || null,
      sortBy: srt || null,
      gridImageMode: img === "poster" || img === "backdrop" ? img : null,
    };
  });
  const backNavInit = isBackNav ? initSnapshot : null;
  // Al llegar con la caché reciente, las tarjetas van en un render aparte y
  // diferido (startTransition): el fondo, la cabecera y la barra se pintan en
  // el primer fotograma y el montaje de las tarjetas no congela la página de
  // la que se viene. En back-nav no: la lista tiene que estar ya en el primer
  // fotograma para restaurar el scroll.
  const [listDeferred, setListDeferred] = useState(
    () => clientArrival && !!initSnapshot?.items,
  );
  useEffect(() => {
    if (!listDeferred) return;
    startTransition(() => setListDeferred(false));
  }, [listDeferred]);
  const restoredFromHistoryCacheRef = useRef(!!initSnapshot?.items);
  // Cuántas entradas se pintan (la caché puede tener muchas más): al entrar,
  // siempre la primera tanda; al volver atrás, las que había pintadas.
  const [renderLimit, setRenderLimit] = useState(() =>
    initialHistoryRenderLimit({
      isBackNav: !!backNavInit?.items,
      savedLimit: backNavInit?.items ? readHistoryRenderLimit() : null,
    }),
  );
  useEffect(() => {
    writeHistoryRenderLimit(renderLimit);
  }, [renderLimit]);
  // La caché de Historial contiene el estado visual completo que el usuario dejó
  // antes de abrir una ficha. No la ocultamos detrás de la hidratación global de
  // sesión: esa petición puede tardar varios segundos en móvil, mientras que la
  // caché ya permite restaurar el contenido y el scroll de inmediato.
  const hasBackNavSnapshot = !!backNavInit?.items;

  // En back-nav renderizamos el contenido desde el primer pintado (no hay SSR con el
  // que chocar). En carga fresca sigue oculto hasta el efecto de montaje.
  // Llegando desde Continuar viendo también es una navegación de cliente: se
  // pinta desde el primer render para que la barra no desaparezca un instante.
  const [hydrated, setHydrated] = useState(
    () => !!initSnapshot || fromSibling,
  );
  // BACK-NAV con historial cacheado: sembramos `connected` para que las
  // estadísticas y el resto del layout dependiente de `auth` se pinten YA en el
  // primer frame, con la MISMA altura que al guardar. Sin esto, `auth.connected`
  // llega tras el round-trip de `traktAuthStatus` y las stats aparecían DESPUÉS,
  // desplazando el contenido hacia abajo → el punto restaurado por
  // <ScrollRestoration> quedaba desalineado (peor cuanto más abajo se estaba, por
  // eso fallaba con la carga progresiva). `loadAuth` revalida igual y corrige si
  // el usuario ya no está conectado.
  // Llegando desde Continuar viendo con la sesión propia, `connected` se siembra
  // igual que lo resolvería `loadAuth` (sin red): así la barra y las tarjetas
  // están desde el primer pintado.
  const [auth, setAuth] = useState(() =>
    backNavInit?.items ||
    ((fromSibling || clientArrival) &&
      (session === "showverse" || account?.provider === "showverse"))
      ? { loading: false, connected: true }
      : { loading: true, connected: false },
  );
  // Sin caché reciente que pintar, la carga se ve desde el primer fotograma
  // (lo mismo que haría el efecto de montaje un fotograma después).
  const [loading, setLoading] = useState(
    () => clientArrival && !initSnapshot?.items,
  );
  const [loadingMore, setLoadingMore] = useState(false);
  const [historyLoaded, setHistoryLoaded] = useState(() => !!initSnapshot?.items);
  const [raw, setRaw] = useState(() => initSnapshot?.items || []);
  const [hasMoreHistory, setHasMoreHistory] = useState(
    () => !!initSnapshot?.hasMore,
  );
  const [historyTotals, setHistoryTotals] = useState(
    () => initSnapshot?.totals || null,
  );
  const [historyError, setHistoryError] = useState("");
  // Fallo al pedir la página siguiente: lo ya cargado se queda y el pie
  // ofrece reintentar (no se reintenta solo, para no entrar en bucle).
  const [loadMoreError, setLoadMoreError] = useState(false);
  const [mutatingId, setMutatingId] = useState("");
  const [showDisconnectModal, setShowDisconnectModal] = useState(false);
  // Centinela de la carga progresiva en estado (ref de callback): la lista se
  // monta después del primer render (espera a la sesión) y el efecto que lo
  // observa tiene que volver a ejecutarse cuando aparece.
  const [loadMoreSentinel, setLoadMoreSentinel] = useState(null);
  const loadingHistoryRef = useRef(false);
  const nextHistoryPageRef = useRef(initSnapshot?.nextPage || 1);
  const hasMoreHistoryRef = useRef(!!initSnapshot?.hasMore);

  // UI States
  const [viewMode, setViewModeState] = useState(
    () => initSnapshot?.viewMode || "compact",
  );
  const [gridImageMode, setGridImageMode] = useState(
    () => initSnapshot?.gridImageMode || "poster",
  );
  // Marca si el usuario (o el localStorage propio) ya fijó una vista del Historial,
  // para que la preferencia global NUNCA la sobrescriba al recargar.
  const viewModeUserSetRef = useRef(!!initSnapshot?.viewMode);

  // La preferencia global solo SIEMBRA la vista la primera vez (cuando aún no hay
  // una vista propia del Historial guardada). El valor real ya se restauró desde
  // localStorage en el efecto de hidratación, así que esto no provoca cambios al
  // recargar.
  useEffect(() => {
    if (!hydrated || viewModeUserSetRef.current) return;
    const saved = window.localStorage.getItem("showverse:history:viewMode");
    if (saved === "list" || saved === "grid" || saved === "compact") return;
    if (preferences?.defaultView) setViewModeState(preferences.defaultView);
  }, [hydrated, preferences?.defaultView]);

  const setViewMode = useCallback((mode) => {
    viewModeUserSetRef.current = true;
    setViewModeState(mode);
    if (typeof window !== "undefined") {
      window.localStorage.setItem("showverse:history:viewMode", mode);
    }
  }, []);

  // Por MES por defecto: el historial de alguien que ve series a diario se
  // convierte en decenas de cabeceras de un solo título si se agrupa por día.
  // Al retroceder se respeta lo que estuvieras usando (backNavInit).
  const [groupBy, setGroupBy] = useState(() => initSnapshot?.groupBy || "month");
  const [typeFilter, setTypeFilter] = useState(
    () => initSnapshot?.typeFilter || "all",
  );
  const [sortBy, setSortBy] = useState(() => initSnapshot?.sortBy || "date-desc");
  const [q, setQ] = useState("");
  const [editMode, setEditMode] = useState(false);
  const [monthDate, setMonthDate] = useState(() => {
    const d = new Date();
    d.setDate(1);
    return d;
  });
  const [selectedDay, setSelectedDay] = useState(null);
  // Inicialización SÍNCRONA (no arranca en false y se corrige en un efecto): al
  // VOLVER (back-nav) el layout debe tener ya en el PRIMER frame el modo correcto
  // (móvil/escritorio) para que la altura del documento coincida con la guardada y
  // <ScrollRestoration> restaure la posición exacta en su `scrollTo` SÍNCRONO. Si
  // arrancara en false, el frame 1 pintaría el layout de ESCRITORIO (altura
  // distinta) y haría falta el bucle de reajuste, que en móvil el gesto táctil de
  // "atrás" interrumpe → se quedaba sin restaurar (a diferencia de Favoritos, que
  // no depende de `isMobile`). En carga fresca el contenido va oculto tras
  // `hydrated`, así que no hay desajuste de hidratación.
  const [isMobile, setIsMobile] = useState(() => {
    if (typeof window === "undefined") return false;
    try {
      return window.matchMedia("(max-width: 1024px)").matches;
    } catch {
      return false;
    }
  });
  // Abierta/cerrada fuera del estado de la página: abrir o cerrar la hoja no
  // repinta las tarjetas (ver useOptionsSheetController).
  const filtersSheet = useOptionsSheetController();
  // Filtros avanzados (notas, año, géneros, plataformas): panel lateral en
  // escritorio, dentro de la hoja de filtros en móvil. Todo lo del historial
  // está visto, así que aquí no hay selector de visto.
  const [advancedFilters, setAdvancedFiltersState] = useState(() =>
    readAdvancedFilters(HISTORY_ADVANCED_FILTERS_KEY),
  );
  const advancedSheet = useOptionsSheetController();
  // true desde la primera vez que se abre la hoja de avanzados (ya subida):
  // entonces se piden sus datos.
  const advancedRequested = useAdvancedFiltersRequested(advancedSheet, filtersSheet);
  const setAdvancedFilters = useCallback((next) => {
    setAdvancedFiltersState(next);
    writeAdvancedFilters(HISTORY_ADVANCED_FILTERS_KEY, next);
  }, []);
  const advancedNeeds = getAdvancedFilterNeeds(advancedFilters);
  const filtersRef = useRef(null);
  const { isPinned: filtersPinned } = useStickyToolbarState(filtersRef);
  const [showCalendarView, setShowCalendarView] = useState(false);
  // Móvil: overlay del calendario de días marcados (se abre desde el menú móvil).
  const [mobileCalendarOpen, setMobileCalendarOpen] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState(new Set());

  useEffect(() => {
    if (!isBackNav) {
      setBackScrollRestored(true);
      return undefined;
    }

    const currentRoute = `${window.location.pathname}${window.location.search}`;
    const onRestorationComplete = (event) => {
      if (event.detail?.route === currentRoute) {
        setBackScrollRestored(true);
      }
    };

    window.addEventListener(RESTORATION_COMPLETE_EVENT, onRestorationComplete);
    if (hasCompletedScrollRestoration()) setBackScrollRestored(true);

    return () =>
      window.removeEventListener(
        RESTORATION_COMPLETE_EVENT,
        onRestorationComplete,
      );
  }, [isBackNav]);

  // La restauración global señala su final habitualmente mediante el evento de
  // arriba. Si la ruta no tenía una posición guardada (o esa restauración se
  // cancela antes de iniciar), el evento no existe y no podemos dejar el
  // centinela de paginación bloqueado durante todo el montaje. Un gesto real
  // del usuario prueba que ya quiere navegar el contenido y libera la carga;
  // el límite coincide con la ventana máxima del restaurador como respaldo.
  useEffect(() => {
    if (!isBackNav || backScrollRestored) return undefined;

    const releaseInfiniteScroll = () => setBackScrollRestored(true);
    const releaseTimer = window.setTimeout(
      releaseInfiniteScroll,
      RESTORATION_RELEASE_FALLBACK_MS,
    );

    window.addEventListener("wheel", releaseInfiniteScroll, {
      once: true,
      passive: true,
    });
    window.addEventListener("touchstart", releaseInfiniteScroll, {
      once: true,
      passive: true,
    });
    window.addEventListener("keydown", releaseInfiniteScroll, { once: true });

    return () => {
      window.clearTimeout(releaseTimer);
      window.removeEventListener("wheel", releaseInfiniteScroll);
      window.removeEventListener("touchstart", releaseInfiniteScroll);
      window.removeEventListener("keydown", releaseInfiniteScroll);
    };
  }, [backScrollRestored, isBackNav]);

  const toggleExpandGroup = useCallback((groupKey) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(groupKey)) next.delete(groupKey);
      else next.add(groupKey);
      return next;
    });
  }, []);

  useEffect(() => {
    // Restaura la lista ya cargada (todas las páginas), el flag "hay más" y el
    // cursor de página desde la caché. Al VOLVER (atrás/adelante), esto + saltar el
    // reset-fetch (más abajo) mantiene la lista completa; <ScrollRestoration>
    // devuelve la posición porque la altura del documento vuelve a la de antes.
    // En back-nav la lista ya se sembró en el init de estado (arriba). Aquí solo
    // restauramos en la carga fresca (paint stale-while-revalidate), sin repetirlo.
    if (!restoredFromHistoryCacheRef.current) {
      const cached = readHistoryCache();
      // Solo pintamos la caché AL INSTANTE si es RECIENTE (`fresh`). Si es vieja
      // (p. ej. añadiste algo desde otro dispositivo: tu caché es de la última
      // visita, sin lo nuevo) NO la pintamos: el reset-fetch de abajo trae la lista
      // correcta DE UNA VEZ, evitando el parpadeo de pintar lo viejo y luego
      // insertar lo nuevo con retraso. Igual que Favoritos/Pendientes. (En back-nav
      // la lista SÍ se siembra siempre —arriba— para restaurar el scroll; ahí no
      // hay contenido nuevo que parpadee.)
      if (cached?.fresh && cached.items?.length) {
        setRaw(cached.items);
        setHistoryTotals(readHistoryTotals());
        setHistoryLoaded(true);
        setHasMoreHistory(cached.hasMore);
        hasMoreHistoryRef.current = cached.hasMore;
        nextHistoryPageRef.current = cached.nextPage || 1;
        restoredFromHistoryCacheRef.current = true;
      } else {
        // Caché vieja o ausente: mostramos CARGA hasta que el reset-fetch pinte la
        // lista completa, sin el parpadeo del contenido obsoleto.
        setLoading(true);
      }
    }

    const savedView = window.localStorage.getItem("showverse:history:viewMode");
    if (savedView === "list" || savedView === "grid" || savedView === "compact") {
      setViewModeState(savedView);
      viewModeUserSetRef.current = true;
    }

    const savedGridImageMode = window.localStorage.getItem(
      "showverse:history:gridImageMode",
    );
    if (savedGridImageMode === "poster" || savedGridImageMode === "backdrop") {
      setGridImageMode(savedGridImageMode);
    }

    const savedGroupBy = window.localStorage.getItem(
      "showverse:history:groupBy",
    );
    if (savedGroupBy) setGroupBy(savedGroupBy);

    const savedTypeFilter = window.localStorage.getItem(
      "showverse:history:typeFilter",
    );
    if (savedTypeFilter) setTypeFilter(savedTypeFilter);

    const savedSortBy = window.localStorage.getItem("showverse:history:sortBy");
    if (savedSortBy) setSortBy(savedSortBy);

    setHydrated(true);
  }, []);

  // Persistir estados de UI en localStorage
  useEffect(() => {
    if (!hydrated) return;
    window.localStorage.setItem("showverse:history:groupBy", groupBy);
  }, [groupBy, hydrated]);
  useEffect(() => {
    if (!hydrated) return;
    window.localStorage.setItem("showverse:history:typeFilter", typeFilter);
  }, [hydrated, typeFilter]);
  useEffect(() => {
    if (!hydrated) return;
    window.localStorage.setItem("showverse:history:sortBy", sortBy);
  }, [hydrated, sortBy]);
  useEffect(() => {
    if (!hydrated) return;
    window.localStorage.setItem("showverse:history:gridImageMode", gridImageMode);
  }, [gridImageMode, hydrated]);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 1024px)");
    const apply = () => {
      setIsMobile(!!mq.matches);
    };
    apply();
    mq.addEventListener?.("change", apply);
    return () => mq.removeEventListener?.("change", apply);
  }, []);

  const loadAuth = useCallback(async () => {
    if (session === "showverse" || account?.provider === "showverse") {
      setAuth({ loading: false, connected: true });
      return;
    }

    // Si había historial cacheado, el usuario estaba conectado a Trakt en la
    // visita anterior (más recientemente en back-nav, ya sembrado en `auth`
    // para pintar la lista al instante). Sirve de señal para no fiarse a la
    // primera de una respuesta "no conectado".
    const hadCachedConnection = !!readHistoryCache()?.items?.length;

    try {
      let st = await traktAuthStatus();

      // Igual que la hidratación de la sesión propia (ver AuthContext,
      // "carrera de refresco concurrente"): si HABÍA conexión cacheada pero la
      // comprobación fresca dice que no, puede ser un falso negativo
      // transitorio (p. ej. el token de Trakt refrescándose a la vez desde
      // otra pestaña/petición). Antes se creía a la primera respuesta y, si
      // era ese falso negativo, sustituía el historial YA restaurado
      // (posición de scroll incluida) por el aviso de "Inicia sesión" -- en
      // móvil, con peor red, este caso era mucho más frecuente. Reintentamos
      // unas veces (sin tocar lo que ya se ve en pantalla) antes de
      // desconectar de verdad.
      if (
        hadCachedConnection &&
        !st?.unavailable &&
        !(st?.connected && !st?.degraded)
      ) {
        const delays = [500, 1200, 2500];
        for (let i = 0; i < delays.length; i += 1) {
          await new Promise((resolve) => window.setTimeout(resolve, delays[i]));
          st = await traktAuthStatus();
          if (st?.connected && !st?.degraded) break;
        }
      }

      // SERVIDOR CAÍDO (5xx → `unavailable`): no podemos verificar Trakt. Si hay
      // historial cacheado el usuario estaba conectado → mantenemos `connected`
      // para mostrarlo offline (en vez del prompt de login).
      if (st?.unavailable) {
        setAuth({ loading: false, connected: hadCachedConnection });
      } else {
        setAuth({ loading: false, connected: !!st?.connected && !st?.degraded });
      }
    } catch (error) {
      // Error de RED (offline total): igual, conservar conexión si hay caché.
      if (isServerUnavailable(error) && hadCachedConnection) {
        setAuth({ loading: false, connected: true });
      } else {
        setAuth({ loading: false, connected: false });
      }
    }
  }, [account?.provider, session]);

  const loadHistory = useCallback(
    async ({ reset = true, refreshTop = false } = {}) => {
      if (loadingHistoryRef.current) return;

      // `refreshTop`: revalidación NO destructiva de la página 1 (carga fresca).
      // Fusiona novedades por arriba CONSERVANDO todas las páginas ya cargadas por
      // la carga progresiva (sin tocar cursor ni `hasMore`), para que lo cargado
      // persista entre visitas y no haya que recargarlo cada vez que se accede.
      const pageToLoad = reset || refreshTop ? 1 : nextHistoryPageRef.current;
      if (!reset && !refreshTop && !hasMoreHistoryRef.current) return;

      loadingHistoryRef.current = true;
      if (!refreshTop) {
        setLoadMoreError(false);
        if (reset) {
          setHistoryError("");
          setLoading(true);
        } else {
          // Página siguiente: en segundo plano, sin el giro global del botón
          // de refrescar ni el estado de carga de la lista; solo el pie dice
          // «Cargando más...». Lo normal es que llegue antes de hacer falta.
          setLoadingMore(true);
        }
      }

      try {
        const json = await traktGetHistory({
          type: "all",
          page: pageToLoad,
          limit: HISTORY_PAGE_SIZE,
          enrich: false,
        });
        const { items } = normalizeHistoryResponse(json);
        const sorted = [...items].sort(
          (a, b) => new Date(b?.watched_at) - new Date(a?.watched_at),
        );
        if (pageToLoad === 1) {
          // Sin totales (respaldo de Trakt) la cabecera cuenta lo cargado.
          const totals = normalizeHistoryTotals(json?.totals);
          setHistoryTotals(totals);
          writeHistoryTotals(totals);
        }

        if (refreshTop) {
          const freshHasMore =
            typeof json?.pagination?.hasMore === "boolean"
              ? json.pagination.hasMore
              : items.length >= HISTORY_PAGE_SIZE;
          // Fusiona la página 1 fresca con lo cacheado (solo añade lo nuevo por
          // arriba); conserva cursor/hasMore y TODAS las páginas ya cargadas.
          // Si el pintado inicial contenía una entrada optimista, la sustituimos
          // por su registro canónico para no duplicarla tras la revalidación.
          setRaw((prev) => {
            const merged = mergeHistoryTopSnapshot(prev, sorted, {
              idOf: getHistoryId,
              optimisticKeyOf: getOptimisticHistoryMatchKey,
              freshHasMore,
            });
            const nextItems = merged.sort(
              (a, b) => new Date(b?.watched_at) - new Date(a?.watched_at),
            );
            writeHistoryCache(nextItems, {
              hasMore: hasMoreHistoryRef.current,
              nextPage: nextHistoryPageRef.current,
            });
            return nextItems;
          });
          return;
        }

        const nextHasMore =
          typeof json?.pagination?.hasMore === "boolean"
            ? json.pagination.hasMore
            : items.length >= HISTORY_PAGE_SIZE;

        nextHistoryPageRef.current = pageToLoad + 1;
        hasMoreHistoryRef.current = nextHasMore;
        setHasMoreHistory(nextHasMore);

        setRaw((prev) => {
          if (reset) {
            writeHistoryCache(sorted, {
              hasMore: nextHasMore,
              nextPage: nextHistoryPageRef.current,
            });
            return sorted;
          }

          const seen = new Set((prev || []).map((x) => String(getHistoryId(x))));
          const merged = [...(prev || [])];
          for (const item of sorted) {
            const id = String(getHistoryId(item));
            if (!seen.has(id)) {
              seen.add(id);
              merged.push(item);
            }
          }
          const nextItems = merged.sort(
            (a, b) => new Date(b?.watched_at) - new Date(a?.watched_at),
          );
          writeHistoryCache(nextItems, {
            hasMore: nextHasMore,
            nextPage: nextHistoryPageRef.current,
          });
          return nextItems;
        });
      } catch (error) {
        // Refresco en segundo plano (refreshTop): si falla, conservamos lo cacheado
        // sin tocar nada (no vaciar, no error visible).
        if (refreshTop) return;
        if (!reset) {
          // Página siguiente: lo ya cargado se queda; el pie ofrece reintentar.
          if (
            isTraktAuthError(error) &&
            !isServerUnavailable(error) &&
            !isTraktUnavailableError(error)
          ) {
            setAuth({ loading: false, connected: false });
          }
          setLoadMoreError(true);
          return;
        }
        // SERVIDOR CAÍDO (5xx/429/red, túnel con el NAS apagado): NO desconectar ni
        // borrar la caché. Conservamos lo cacheado (sembrado al montar) para seguir
        // usando el historial offline.
        if (isServerUnavailable(error) || isTraktUnavailableError(error)) {
          // Red caída, 429 o 5xx: no dicen nada del historial del usuario.
          setHistoryError("");
        } else if (isTraktAuthError(error)) {
          // NUNCA borrar aquí.
          //
          // Antes, un 401/403 hacía `setRaw([])` + `clearHistoryCache()`. Ese
          // rechazo NO prueba que Trakt esté desconectado: basta con que el
          // access token del backend acabara de caducar con el refresco en
          // vuelo. El resultado era "No se encontraron resultados" con la
          // sesión iniciada, y como además se borraba la caché, recargar
          // tampoco lo recuperaba. El indicador de conexión sí se actualiza (lo
          // confirma /api/trakt/auth/status, que es la fuente autoritativa);
          // los datos se quedan donde están, y si el rechazo era pasajero
          // reaparecen en el siguiente refresco.
          setAuth({ loading: false, connected: false });
          setHistoryError("");
        } else {
          setHistoryError("No se pudo cargar el historial.");
        }
        if (reset) {
          hasMoreHistoryRef.current = false;
        }
      } finally {
        loadingHistoryRef.current = false;
        if (!refreshTop) {
          setLoading(false);
          setLoadingMore(false);
        }
        setHistoryLoaded(true);
      }
    },
    [],
  );

  // Limpieza propia antes de cerrar sesión (ver LogoutConfirmModal): que el
  // historial de esta cuenta no quede en la caché del navegador.
  const clearHistoryBeforeLogout = useCallback(() => {
    clearHistoryCache();
  }, []);

  useEffect(() => {
    loadAuth();
  }, [loadAuth]);

  // DetailModal y DetailsClient pueden borrar una reproducción concreta o todo
  // el historial de una película/serie mientras esta página permanece montada
  // en segundo plano. Aplicamos la misma baja a `raw` inmediatamente; si la
  // página estaba desmontada, readHistoryCache recuperará esta mutación desde
  // localStorage al volver.
  useEffect(() => {
    const onHistoryChange = (event) => {
      const detail = event?.detail;
      if (
        detail?.added !== false ||
        !Array.isArray(detail?.listTypes) ||
        !detail.listTypes.includes("history")
      ) {
        return;
      }

      const removed = [];
      setRaw((previous) => {
        const nextItems = (previous || []).filter((item) => {
          const keep =
            detail.historyId != null
              ? String(getHistoryId(item)) !== String(detail.historyId)
              : !historyEntryMatchesTarget(item, detail);
          if (!keep) removed.push(item);
          return keep;
        });
        if (nextItems.length === previous.length) return previous;
        writeHistoryCache(nextItems, {
          hasMore: hasMoreHistoryRef.current,
          nextPage: nextHistoryPageRef.current,
        });
        return nextItems;
      });
      if (removed.length) {
        setHistoryTotals((totals) => {
          const next = subtractRemovedFromTotals(totals, removed, {
            wholeTitle: detail.historyId == null,
          });
          writeHistoryTotals(next);
          return next;
        });
      }
    };

    window.addEventListener(LIST_CHANGED_EVENT, onHistoryChange);
    return () => window.removeEventListener(LIST_CHANGED_EVENT, onHistoryChange);
  }, []);

  useEffect(() => {
    if (auth.loading || !auth.connected) return;
    // Al VOLVER (atrás/adelante) con la lista ya cargada desde caché NO reseteamos
    // a la página 1: eso encogería la lista y rompería la restauración de scroll.
    // La paginación continúa desde el cursor restaurado y <ScrollRestoration>
    // devuelve la posición porque la altura del documento vuelve a ser la de antes.
    // En BACK-NAV con lista cacheada no tocamos nada (restauración de scroll
    // intacta). En carga FRESCA con lista cacheada revalidamos SOLO la página 1 de
    // forma NO destructiva (`refreshTop`): añade novedades por arriba y conserva
    // TODAS las páginas ya cargadas → persisten entre visitas sin recargarlas.
    if (restoredFromHistoryCacheRef.current) {
      if (!isBackNav) loadHistory({ refreshTop: true });
      return;
    }
    loadHistory({ reset: true });
  }, [auth.loading, auth.connected, loadHistory, isBackNav]);

  const removeFromHistory = useCallback(async (_entry, { historyId }) => {
    if (!historyId) return;
    setMutatingId(`del:${historyId}`);
    try {
      await apiPost("/api/trakt/history/remove", { ids: [historyId] });
      const removed = [];
      setRaw((prev) => {
        const nextItems = (prev || []).filter((x) => {
          const keep = String(getHistoryId(x)) !== String(historyId);
          if (!keep) removed.push(x);
          return keep;
        });
        writeHistoryCache(nextItems, {
          hasMore: hasMoreHistoryRef.current,
          nextPage: nextHistoryPageRef.current,
        });
        return nextItems;
      });
      if (removed.length) {
        setHistoryTotals((totals) => {
          const next = subtractRemovedFromTotals(totals, removed);
          writeHistoryTotals(next);
          return next;
        });
      }
    } catch {
      // noop
    } finally {
      setMutatingId("");
    }
  }, []);

  // También por el nombre en inglés y en español de la película o la serie
  // (llegan al escribir).
  const titleNamesVersion = useTitleNameSearch(raw, q);

  // Datos por TÍTULO para los filtros avanzados: las entradas solo traen el
  // año. Géneros y nota TMDb (title-meta por lotes), IMDb, mis notas y
  // plataformas se piden solo al abrir los filtros o con alguno activo.
  // Solo la hoja de filtros avanzados: la de filtros de la página no enseña
  // nada de esto, y pedirlo al abrirla repintaba la página a mitad de su
  // animación.
  const advancedPanelShown = advancedRequested;
  const historyTitleKeys = useMemo(() => {
    const keys = new Set();
    for (const entry of raw || []) {
      const key = getHistoryTitleKey(entry);
      if (key) keys.add(key);
    }
    return [...keys];
  }, [raw]);
  const historyScoreItems = useMemo(
    () =>
      historyTitleKeys.map((key) => {
        const [type, id] = key.split(":");
        return { id: Number(id), media_type: type };
      }),
    [historyTitleKeys],
  );
  const { metaByKey: titleMetaByKey, pending: titleMetaPending, complete: titleMetaComplete } = useTitleMetaMap(
    historyTitleKeys,
    {
      enabled:
        advancedPanelShown ||
        advancedNeeds.genres ||
        advancedNeeds.tmdb ||
        advancedNeeds.titleMeta ||
        advancedNeeds.languages ||
        advancedNeeds.votes,
    },
  );
  // Favoritos y notas de la píldora de las tarjetas (y del filtro por mi nota).
  const { ratings: userRatings, favorites } = useUserTitleStates({
    skipWatchCounts: true,
    skipWatchlist: true,
  });
  // Los filtros solo las miran si hacen falta: así su llegada no rehace la lista.
  const filterRatings =
    advancedPanelShown || advancedNeeds.userRatings ? userRatings : NO_RATINGS;
  const { providersByKey, loading: loadingProviders } = useCanonicalProviders(
    historyTitleKeys,
    { enabled: advancedNeeds.providers },
  );
  const [imdbScores, setImdbScores] = useState(() => readScoreCache("imdb"));
  useImdbScoreLoader({
    items: historyScoreItems,
    enabled: advancedNeeds.imdb,
    frozen: false,
    setImdbScores,
    setLoading: () => {},
  });
  const getEntryYear = useCallback(
    (entry) => {
      const year = Number(
        entry?.year || titleMetaByKey.get(getHistoryTitleKey(entry))?.year,
      );
      return Number.isFinite(year) && year > 0 ? year : null;
    },
    [titleMetaByKey],
  );
  const advancedYearBounds = useMemo(
    () => getYearBounds(raw || [], getEntryYear),
    [raw, getEntryYear],
  );
  // Un título cuenta una vez por género, aunque tenga muchos visionados.
  const advancedGenreOptions = useMemo(
    () =>
      collectGenreOptions(
        historyTitleKeys,
        (key) => titleMetaByKey.get(key)?.genreIds,
      ),
    [historyTitleKeys, titleMetaByKey],
  );
  const advancedLanguageOptions = useMemo(
    () =>
      collectLanguageOptions(
        historyTitleKeys,
        (key) => titleMetaByKey.get(key)?.originalLanguage,
      ),
    [historyTitleKeys, titleMetaByKey],
  );
  // Día y hora de cada visionado; los marcados en bloque no cuentan.
  const bulkWatchInstants = useMemo(() => findBulkWatchInstants(raw || []), [raw]);
  const activeAdvancedFilters = useMemo(
    () =>
      listActiveAdvancedFilters(advancedFilters, {
        yearBounds: advancedYearBounds,
      }),
    [advancedFilters, advancedYearBounds],
  );
  // Lo que comparten el panel lateral y la hoja móvil.
  const advancedGroupProps = {
    // Lo que sale de las fichas de los títulos llega entero: hasta tenerlas
    // todas, la sección no se pinta (luego entra desplegándose) en vez de
    // ir creciendo y reordenándose por lotes.
    yearBounds: titleMetaComplete ? advancedYearBounds : null,
    genreOptions: titleMetaComplete ? advancedGenreOptions : [],
    languageOptions: titleMetaComplete ? advancedLanguageOptions : [],
    showWatched: false,
    showWatchTime: true,
    loadingProviders: advancedNeeds.providers && loadingProviders,
    loadingTitleMeta: titleMetaPending,
  };

  const searchFiltered = useMemo(() => {
    const needle = normalizeSearchText(q);
    return (raw || []).filter((e) => {
      const t = getItemType(e);
      if (typeFilter === "movies" && t !== "movie") return false;
      if (typeFilter === "shows" && t !== "show") return false;
      const d = new Date(e?.watched_at);
      if (Number.isNaN(d.getTime())) return false;
      if (selectedDay && ymdLocal(d) !== selectedDay) return false;
      if (needle) {
        if (!titleMatchesQuery(e, needle)) return false;
      }
      return true;
    });
    // titleNamesVersion: recalcular al llegar los nombres en inglés y español.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [raw, q, typeFilter, selectedDay, titleNamesVersion]);

  const filtered = useMemo(
    () =>
      applyAdvancedFilters(searchFiltered, advancedFilters, {
        yearBounds: advancedYearBounds,
        getYear: getEntryYear,
        getGenres: (entry) =>
          titleMetaByKey.get(getHistoryTitleKey(entry))?.genreIds,
        getTmdbRating: (entry) =>
          titleMetaByKey.get(getHistoryTitleKey(entry))?.voteAverage,
        getUserRating: (entry) => filterRatings.get(getHistoryTitleKey(entry)),
        getImdbRating: (entry) => imdbScores.get(getHistoryTitleKey(entry)),
        getProviders: (entry) => providersByKey.get(getHistoryTitleKey(entry)),
        getRuntime: (entry) =>
          titleMetaByKey.get(getHistoryTitleKey(entry))?.runtime,
        getSeriesStatus: (entry) =>
          titleMetaByKey.get(getHistoryTitleKey(entry))?.status,
        getOriginalLanguage: (entry) =>
          titleMetaByKey.get(getHistoryTitleKey(entry))?.originalLanguage,
        getVoteCount: (entry) =>
          titleMetaByKey.get(getHistoryTitleKey(entry))?.voteCount,
        getMediaType: (entry) =>
          getItemType(entry) === "movie" ? "movie" : "tv",
        getWatchParts: (entry) =>
          getWatchTimeParts(entry?.watched_at, {
            bulk: bulkWatchInstants.has(entry?.watched_at),
          }),
      }),
    [
      searchFiltered,
      advancedFilters,
      advancedYearBounds,
      getEntryYear,
      titleMetaByKey,
      filterRatings,
      imdbScores,
      providersByKey,
      bulkWatchInstants,
    ],
  );

  const sorted = useMemo(() => {
    const items = [...filtered];

    if (sortBy === "date-desc") {
      return items.sort(
        (a, b) => new Date(b?.watched_at) - new Date(a?.watched_at),
      );
    }
    if (sortBy === "date-asc") {
      return items.sort(
        (a, b) => new Date(a?.watched_at) - new Date(b?.watched_at),
      );
    }
    if (sortBy === "title-asc") {
      return items.sort((a, b) => {
        const titleA = getMainTitle(a).toLowerCase();
        const titleB = getMainTitle(b).toLowerCase();
        return titleA.localeCompare(titleB);
      });
    }
    if (sortBy === "title-desc") {
      return items.sort((a, b) => {
        const titleA = getMainTitle(a).toLowerCase();
        const titleB = getMainTitle(b).toLowerCase();
        return titleB.localeCompare(titleA);
      });
    }

    return items;
  }, [filtered, sortBy]);

  const stats = useMemo(() => {
    // Con páginas sin cargar, la cabecera usa los totales del backend; con todo
    // cargado (o con búsqueda o día elegido) cuenta la lista.
    if (
      historyTotals &&
      hasMoreHistory &&
      !normalizeSearchText(q) &&
      !selectedDay &&
      !activeAdvancedFilters.length
    ) {
      if (typeFilter === "movies") {
        return {
          plays: historyTotals.movies,
          unique: historyTotals.movieTitles,
          movies: historyTotals.movies,
          shows: 0,
        };
      }
      if (typeFilter === "shows") {
        return {
          plays: historyTotals.episodes,
          unique: historyTotals.showTitles,
          movies: 0,
          shows: historyTotals.episodes,
        };
      }
      return {
        plays: historyTotals.plays,
        unique: historyTotals.titles,
        movies: historyTotals.movies,
        shows: historyTotals.episodes,
      };
    }
    const plays = filtered.length;
    const uniqSet = new Set();
    let movies = 0;
    let shows = 0;
    for (const e of filtered) {
      const t = getItemType(e);
      if (t === "movie") movies++;
      if (t === "show") shows++;
      const id = getTmdbId(e) || `${t}:${getMainTitle(e)}`;
      uniqSet.add(String(id));
    }
    return { plays, unique: uniqSet.size, movies, shows };
  }, [
    filtered,
    historyTotals,
    hasMoreHistory,
    q,
    selectedDay,
    typeFilter,
    activeAdvancedFilters.length,
  ]);

  // Tarjetas de la cabecera. Llegando desde Continuar viendo, su primer
  // pintado son las de allí y se relevan, animadas, por estas
  // (useStatCardsHandoff + `animateChanges` de StatCard).
  const headerStatCards = useStatCardsHandoff("history-sections", "history", [
    { label: "Vistos", value: stats.plays, loading: !historyLoaded, icon: CheckCircle2, iconKey: "check", colorClass: "text-emerald-400" },
    { label: "Títulos", value: stats.unique, loading: !historyLoaded, icon: LayoutList, iconKey: "layout-list", colorClass: "text-purple-400" },
    { label: "Películas", value: stats.movies, loading: !historyLoaded, icon: Film, iconKey: "film", colorClass: "text-sky-400" },
    { label: "Episodios", value: stats.shows, loading: !historyLoaded, icon: Tv, iconKey: "tv", colorClass: "text-pink-400" },
  ].map((card) => ({ ...card, swapGroup: "history" })));

  const countsByDay = useMemo(() => {
    const m = {};
    for (const e of raw || []) {
      const w = e?.watched_at;
      if (!w) continue;
      const k = ymdLocal(new Date(w));
      if (!k) continue;
      m[k] = (m[k] || 0) + 1;
    }
    return m;
  }, [raw]);

  // Items agrupados por día para el modal del calendario móvil. Misma fuente que
  // countsByDay (raw), así un día con punto verde siempre tiene contenido.
  const itemsByDay = useMemo(() => {
    const m = {};
    for (const e of raw || []) {
      const w = e?.watched_at;
      if (!w) continue;
      const k = ymdLocal(new Date(w));
      if (!k) continue;
      if (!m[k]) m[k] = [];
      m[k].push(e);
    }
    return m;
  }, [raw]);

  // Solo se pinta la ventana actual (ver historyRenderWindow.js); el resto de
  // lo cargado espera en memoria y se revela al bajar, sin red.
  const visibleSorted = useMemo(
    () => (sorted.length > renderLimit ? sorted.slice(0, renderLimit) : sorted),
    [sorted, renderLimit],
  );
  const canRevealMore = sorted.length > renderLimit;
  const showLoadMoreSentinel = hasMoreHistory || canRevealMore;

  // Carga progresiva (mismo patrón que las secciones del Perfil):
  // - Con el centinela a 800 px del final se monta la siguiente tanda pequeña
  //   de lo ya cargado, en baja prioridad (startTransition) para no frenar el
  //   desplazamiento.
  // - La página siguiente se pide en segundo plano mucho antes: cuando el
  //   centinela está a 4000 px y queda menos de una página cargada sin pintar. Así, al llegar
  //   al final, ya está ahí: sin parón ni salto.
  // Al volver desde una ficha se deja INACTIVA hasta que ScrollRestoration
  // fija la posición guardada, para no cambiar la altura mientras tanto.
  const availableCount = sorted.length;
  useEffect(() => {
    if (
      (isBackNav && !backScrollRestored) ||
      !auth.connected ||
      !historyLoaded ||
      !showLoadMoreSentinel ||
      loading ||
      historyError
    ) {
      return undefined;
    }

    const sentinel = loadMoreSentinel;
    if (!sentinel) return undefined;
    const canFetch = () => !loadMoreError && !loadingHistoryRef.current;

    const revealObserver = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        const step = nextHistoryRenderStep({
          renderLimit,
          availableCount,
          hasMoreRemote: hasMoreHistoryRef.current,
        });
        if (step.type === "reveal") {
          revealObserver.disconnect();
          startTransition(() => setRenderLimit(step.limit));
        }
        if (step.prefetch && canFetch()) loadHistory({ reset: false });
      },
      { threshold: 0.01, rootMargin: "0px 0px 800px" },
    );
    const prefetchObserver = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        if (
          !shouldPrefetchHistory({
            renderLimit,
            availableCount,
            hasMoreRemote: hasMoreHistoryRef.current,
          }) ||
          !canFetch()
        ) {
          return;
        }
        prefetchObserver.disconnect();
        loadHistory({ reset: false });
      },
      { threshold: 0, rootMargin: "0px 0px 4000px" },
    );

    revealObserver.observe(sentinel);
    prefetchObserver.observe(sentinel);
    return () => {
      revealObserver.disconnect();
      prefetchObserver.disconnect();
    };
    // renderLimit / availableCount / loadingMore: tras revelar una tanda o
    // llegar una página se vuelve a observar; si el centinela sigue dentro
    // del margen, el observador nuevo avisa de nuevo.
  }, [
    auth.connected,
    availableCount,
    backScrollRestored,
    showLoadMoreSentinel,
    historyLoaded,
    historyError,
    isBackNav,
    loadHistory,
    loading,
    loadingMore,
    loadMoreError,
    loadMoreSentinel,
    renderLimit,
  ]);

  // Botón «Cargar más» / «Reintentar cargar más» del pie: lo mismo que el
  // centinela, pero inmediato.
  const loadMoreNow = useCallback(() => {
    const step = nextHistoryRenderStep({
      renderLimit,
      availableCount,
      hasMoreRemote: hasMoreHistoryRef.current,
    });
    if (step.type === "reveal") setRenderLimit(step.limit);
    if (step.prefetch && !loadingHistoryRef.current) loadHistory({ reset: false });
  }, [availableCount, loadHistory, renderLimit]);

  const grouped = useMemo(() => {
    const map = new Map();
    for (const e of visibleSorted) {
      const d = new Date(e?.watched_at);
      if (Number.isNaN(d.getTime())) continue;
      let key;
      if (groupBy === "year") key = `${d.getFullYear()}-01-01`;
      else if (groupBy === "month")
        key = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-01`;
      else key = ymdLocal(d);
      if (!key) continue;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(e);
    }
    const keys = Array.from(map.keys()).sort(
      (a, b) => new Date(b).getTime() - new Date(a).getTime(),
    );
    return keys.map((k) => ({
      key: k,
      date: new Date(k),
      items: map.get(k) || [],
    }));
  }, [visibleSorted, groupBy]);

  // Agrupar episodios consecutivos de la misma serie. collapseConsecutive crea
  // un objeto nuevo por tarjeta en cada cálculo: sin reutilizar el anterior
  // cuando su grupo no cambia, cargar la tanda siguiente al deslizar volvía a
  // renderizar TODAS las tarjetas ya pintadas (su memo nunca acertaba) y el
  // desplazamiento táctil daba tirones de cientos de ms en la APK.
  const collapsedEntryCacheRef = useRef(new Map());
  const groupedWithCollapse = useMemo(() => {
    const previous = collapsedEntryCacheRef.current;
    const next = new Map();
    const result = grouped.map((g) => ({
      ...g,
      collapsedItems: reuseCollapsedEntries(
        collapseConsecutive(g.items),
        previous,
        next,
        getHistoryId,
      ),
    }));
    collapsedEntryCacheRef.current = next;
    return result;
  }, [grouped]);

  // Índice GLOBAL de cada tarjeta (para la cascada continua tarjeta-a-tarjeta,
  // igual que Favoritos) y su total, en vez de reiniciar el índice por grupo/día.
  const historyCardOrder = useMemo(() => {
    const offsets = [];
    let acc = 0;
    for (const g of groupedWithCollapse) {
      offsets.push(acc);
      acc += g.collapsedItems.length;
    }
    return { offsets, total: acc };
  }, [groupedWithCollapse]);

  // Las tarjetas solo leen el total al montar (`> 30` → cascada más corta).
  // Se acota para que no cambie con cada tanda cargada y no rompa su memo.
  const historyStaggerTotal = Math.min(historyCardOrder.total, 31);

  // Firma del ORDEN visible para <FlipReorder> (grupo de cada tarjeta incluido).
  // Cargar la página siguiente solo AÑADE al final: si la firma nueva empieza
  // por la anterior se conserva la anterior, para no medir todas las tarjetas
  // en cada tanda (nada se recoloca).
  const nextFlipOrderKey = useMemo(
    () =>
      groupedWithCollapse
        .map((g) => `${g.key}:${g.collapsedItems.map(historyFlipKey).join(",")}`)
        .join("|"),
    [groupedWithCollapse],
  );
  const [historyFlipOrderKey, setHistoryFlipOrderKey] =
    useState(nextFlipOrderKey);
  if (
    nextFlipOrderKey !== historyFlipOrderKey &&
    (!historyFlipOrderKey || !nextFlipOrderKey.startsWith(historyFlipOrderKey))
  ) {
    setHistoryFlipOrderKey(nextFlipOrderKey);
  }

  // Nº de tarjetas a animar = las que caben en pantalla en la vista actual.
  const historyEntranceCount =
    typeof window === "undefined"
      ? 40
      : viewMode === "list"
        ? Math.min(120, (Math.ceil(window.innerHeight / 130) + 2) * pickResponsiveColumns({ base: 1, xl: 2 }))
        : estimateVisibleCards({
            columns: pickResponsiveColumns(
              viewMode === "grid"
                ? gridImageMode === "backdrop"
                  ? { base: 1, sm: 2, lg: 3 }
                  : { base: 3, sm: 4, md: 5, lg: 6 }
                : gridImageMode === "backdrop"
                  ? { base: 2, sm: 3, md: 4 }
                  : { base: 4, sm: 5, md: 6, lg: 7, xl: 8 },
            ),
            aspect: gridImageMode === "backdrop" ? 0.5625 : 1.5,
          });

  // Resetear expansiones cuando cambian filtros/ordenación/datos
  useEffect(() => {
    setExpandedGroups(new Set());
  }, [sorted, groupBy, typeFilter, q, selectedDay]);

  // En una vuelta desde DetailsClient damos prioridad al snapshot local. Cuando
  // AuthContext termine de revalidar, los guards normales siguen corrigiendo la
  // vista si la sesión ya no existe; durante la revalidación no sustituimos la
  // lista por una pantalla vacía.
  if (!hydrated || (!authHydrated && !hasBackNavSnapshot)) {
    return <div className="min-h-screen bg-black" />;
  }

  if (
    (!session || !account) &&
    !(hasBackNavSnapshot && !authHydrated)
  ) {
    return (
      <div className="min-h-screen bg-black text-zinc-100 font-sans selection:bg-emerald-500/30 pb-20">
        <UserPageBackdrop variant="history" />

        <div className="relative z-10 max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-8 sm:pt-8 lg:py-12">
          <motion.header
            className="mb-8"
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: "easeOut" }}
          >
            <UserPageHeading
              eyebrow="REGISTRO"
              title="Historial"
              swapGroup="history-sections"
              swapIndex={0}
              accent="emerald"
              description="Registro cronológico de todo lo que has visto."
            />
          </motion.header>

          <div className="flex items-center justify-center py-12 lg:py-24">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="max-w-[380px] w-full flex flex-col items-center justify-center px-6 py-10 bg-zinc-950/40 border border-white/10 rounded-[2.5rem] text-center shadow-[0_30px_80px_rgba(0,0,0,0.8),inset_0_1px_1px_rgba(255,255,255,0.15)] backdrop-blur-3xl"
            >
              <div className="relative mb-4 flex h-24 w-48 items-center justify-center mx-auto">
                <img
                  src="/logo-TSV-sinFondo.png"
                  alt="The Show Verse"
                  className="h-full w-auto object-contain scale-[1.6]"
                />
              </div>
              <h2 className="text-2xl font-black text-white tracking-tight drop-shadow-md mb-2">
                Inicia sesión
              </h2>
              <p className="text-zinc-400 text-xs font-medium max-w-sm mb-6 leading-relaxed">
                Inicia sesión para ver tu historial de visualizaciones.
              </p>
              <Link
                href="/login?next=/history"
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 via-indigo-500 to-emerald-500 hover:from-sky-400 hover:via-indigo-400 hover:to-emerald-400 text-white font-extrabold uppercase tracking-widest text-xs transition-all active:scale-[0.98] shadow-[0_4px_20px_rgba(99,102,241,0.25)] hover:shadow-[0_4px_25px_rgba(99,102,241,0.45)] cursor-pointer"
              >
                Iniciar sesión
              </Link>
            </motion.div>
          </div>
        </div>
      </div>
    );
  }

  const showLoginPrompt = !auth.loading && !auth.connected;

  return (
    <div className="min-h-screen bg-black text-zinc-100 font-sans selection:bg-emerald-500/30">
      <UserPageBackdrop variant="history" />

      <div className="relative z-10 max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-8 sm:pt-8 lg:py-12">
        {/* Header */}
        <motion.header
          className="mb-6 lg:mb-10"
          initial={staticChrome ? false : { opacity: 0, transform: "translateY(-20px)" }}
          animate={{ opacity: 1, transform: "translateY(0px)", transitionEnd: { transform: "none" } }}
          transition={{ duration: 0.5, ease: "easeOut" }}
        >
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
            <UserPageHeading
              eyebrow="REGISTRO"
              title="Historial"
              swapGroup="history-sections"
              swapIndex={0}
              accent="emerald"
              animate={!staticChrome}
              description="Registro cronológico de todo lo que has visto."
              actions={
                auth.connected && (historyLoaded || fromSibling) && (
                  <div className="flex items-center gap-2">
                    <motion.div
                      initial={staticChrome ? false : { opacity: 0, transform: "scale(0.8)" }}
                      animate={{ opacity: 1, transform: "scale(1)", transitionEnd: { transform: "none" } }}
                      transition={{ duration: 0.4, delay: 0.3 }}
                    >
                      <LiquidButton
                        onClick={() => loadHistory()}
                        disabled={loading}
                        loading={loading}
                        activeColor="green"
                        groupId="history-header-actions"
                        title="Sincronizar"
                        liquidGlass
                      >
                        <RotateCcw
                          className={`w-5 h-5 ${loading ? "animate-spin" : ""}`}
                        />
                      </LiquidButton>
                    </motion.div>

                    <motion.div
                      initial={staticChrome ? false : { opacity: 0, transform: "scale(0.8)" }}
                      animate={{ opacity: 1, transform: "scale(1)", transitionEnd: { transform: "none" } }}
                      transition={{ duration: 0.4, delay: 0.4 }}
                    >
                      <LiquidButton
                        onClick={() => setShowDisconnectModal(true)}
                        disabled={loading}
                        loading={loading}
                        activeColor="red"
                        groupId="history-header-actions"
                        title="Cerrar sesión"
                        aria-label="Cerrar sesión"
                        liquidGlass
                        className="!text-red-400 hover:!text-red-300"
                      >
                        <LogOut className="w-5 h-5" />
                      </LiquidButton>
                    </motion.div>
                  </div>
                )
              }
            />

            {/* Solo estadísticas a la derecha */}
            {auth.connected && (historyLoaded || fromSibling) && (
              <motion.div
                className="grid grid-cols-4 gap-2 md:gap-4 w-full lg:w-auto lg:flex lg:justify-end"
                initial={staticChrome ? false : { opacity: 0, transform: "translateY(20px)" }}
                animate={{ opacity: 1, transform: "translateY(0px)", transitionEnd: { transform: "none" } }}
                transition={{ duration: 0.5, delay: 0.3 }}
              >
                {headerStatCards.map((card, index) => (
                  <motion.div
                    key={index}
                    initial={staticChrome ? false : { opacity: 0, transform: "scale(0.9)" }}
                    animate={{ opacity: 1, transform: "scale(1)", transitionEnd: { transform: "none" } }}
                    transition={staticChrome ? { duration: 0 } : { duration: 0.4, delay: 0.5 + index * 0.1 }}
                    className="w-full min-w-0"
                  >
                    <StatCard {...card} swapIndex={index} />
                  </motion.div>
                ))}
              </motion.div>
            )}
          </div>
        </motion.header>

        {/* Layout Principal.

            El envoltorio existe para poder CONSULTAR su ancho: el calendario
            lateral se declaraba con `xl:`, que mira el VIEWPORT, así que con el
            drawer acoplado seguía pintándose aunque a la página ya no le
            quedaran los 380px de la columna — y se montaba encima del
            contenido. Un elemento no puede consultarse a sí mismo y aquí hay
            que cambiar las columnas de la propia rejilla, de ahí el div. */}
        <div className="sv-history-layout-scope">
        <div
          // Las dos columnas las pone `.sv-history-layout--calendar` en
          // globals.css, con el MISMO umbral que muestra el calendario lateral
          // y oculta su botón en la barra: nunca se ven los dos a la vez.
          className={`sv-history-layout grid grid-cols-1 ${auth.connected && !showCalendarView ? "sv-history-layout--calendar" : ""} gap-8 items-start`}
        >
          {/* Izquierda */}
          <motion.div
            className="space-y-6 min-w-0"
            initial={staticChrome ? false : { opacity: 0, transform: "translateX(-20px)" }}
            animate={{ opacity: 1, transform: "translateX(0px)", transitionEnd: { transform: "none" } }}
            transition={
              staticChrome ? { duration: 0 } : { duration: 0.5, delay: 0.3 }
            }
          >
            {auth.connected && (
              <motion.div
                ref={filtersRef}
                data-menu-pinned={filtersPinned}
                className={`sticky top-[var(--sv-page-sticky-top)] z-[70] space-y-3 mb-3 sm:top-[calc(5rem+var(--sv-safe-top,0px))] lg:mb-6 ${
                  staticChrome ? "transition-none" : "transition-all duration-300"
                }`}
                initial={staticChrome ? false : { opacity: 0, transform: "translateY(10px)" }}
                animate={{ opacity: 1, transform: "translateY(0px)", transitionEnd: { transform: "none" } }}
                transition={
                  staticChrome ? { duration: 0 } : { duration: 0.4, delay: 0.5 }
                }
              >
                {/* Mobile: búsqueda + botón de la hoja de filtros
                    (MobileOptionsSheet). */}
                <div data-history-mobile-toolbar="" className="relative z-10 lg:hidden">
                  <div ref={mobileToolbarRowRef} className="relative flex gap-2">
                  <div className="relative min-w-0 flex-1">
                    {/* Cristal del buscador en capa aparte: en el relevo desde
                        Continuar viendo se recorta (clip-path) en vez de
                        animar el ancho. */}
                    <span
                      aria-hidden="true"
                      data-sibling-shift="glass"
                      className="pointer-events-none absolute inset-0 rounded-2xl bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg"
                    />
                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-emerald-500 z-10 pointer-events-none" />
                    <input
                      value={q}
                      onChange={(e) => setQ(e.target.value)}
                      placeholder="Buscar..."
                      className="relative w-full h-11 rounded-2xl pl-10 pr-10 py-2.5 text-sm transition-all focus:outline-none focus:ring-2 focus:ring-emerald-500/50 placeholder:text-zinc-400 bg-transparent text-white"
                    />
                    {q && (
                      <button
                        onClick={() => setQ("")}
                        className="absolute right-3 top-1/2 -translate-y-1/2 p-1 hover:bg-zinc-800 rounded-md transition-colors"
                      >
                        <X className="w-3.5 h-3.5 text-zinc-500" />
                      </button>
                    )}
                  </div>
                  <div className="flex shrink-0 gap-2">
                  <HistorySectionNav className="h-11 shrink-0" data-sibling-shift="follow" />
                  {/* Llegando desde Continuar viendo (que no lo tiene) el botón
                      ya ocupa su sitio y aparece mientras el selector se aparta. */}
                  <div className="h-11 shrink-0" data-sibling-shift="fade-in">
                  <button
                    type="button"
                    onClick={() => setMobileCalendarOpen(true)}
                    aria-label="Abrir calendario"
                    className="h-11 w-11 shrink-0 flex items-center justify-center rounded-2xl transition-all bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg text-zinc-200 hover:bg-black/30"
                  >
                    <CalendarDays className="w-4 h-4" />
                  </button>
                  </div>
                  <OptionsSheetTrigger
                    controller={filtersSheet}
                    aria-label="Filtros y vista"
                    className={(open) =>
                      `relative h-11 w-11 shrink-0 flex items-center justify-center rounded-2xl transition-all bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg ${
                      open
                        ? "text-emerald-400 shadow-[0_0_15px_rgba(16,185,129,0.3)]"
                        : "text-zinc-200 hover:bg-black/30"
                    }`
                    }
                  >
                    <SlidersHorizontal className="w-4 h-4" />
                    {activeAdvancedFilters.length ? (
                      <span className="absolute -right-1 -top-1">
                        <AdvancedFiltersBadge
                          count={activeAdvancedFilters.length}
                          accent="emerald"
                        />
                      </span>
                    ) : null}
                  </OptionsSheetTrigger>
                  </div>
                </div>

                <ControlledOptionsSheet
                  controller={filtersSheet}
                  accent="emerald"
                  headerAction={
                    <AdvancedFiltersSheetButton
                      count={activeAdvancedFilters.length}
                      accent="emerald"
                      onClick={() => {
                        filtersSheet.close();
                        advancedSheet.open();
                      }}
                    />
                  }
                >
                  <InlineDropdown
                    label="Tipo"
                    valueLabel={
                      typeFilter === "all"
                        ? "Todo"
                        : typeFilter === "movies"
                          ? "Películas"
                          : "Series"
                    }
                    icon={Filter}
                  >
                    {({ close }) => (
                      <>
                        <DropdownItem
                          active={typeFilter === "all"}
                          onClick={() => {
                            setTypeFilter("all");
                            close();
                          }}
                        >
                          Todo
                        </DropdownItem>
                        <DropdownItem
                          active={typeFilter === "movies"}
                          onClick={() => {
                            setTypeFilter("movies");
                            close();
                          }}
                        >
                          Películas
                        </DropdownItem>
                        <DropdownItem
                          active={typeFilter === "shows"}
                          onClick={() => {
                            setTypeFilter("shows");
                            close();
                          }}
                        >
                          Series
                        </DropdownItem>
                      </>
                    )}
                  </InlineDropdown>
                  <InlineDropdown
                    label="Ordenar"
                    valueLabel={
                      sortBy === "date-desc"
                        ? "Más reciente"
                        : sortBy === "date-asc"
                          ? "Más antiguo"
                          : sortBy === "title-asc"
                            ? "A-Z"
                            : "Z-A"
                    }
                    icon={ArrowUpDown}
                  >
                    {({ close }) => (
                      <>
                        <DropdownItem
                          active={sortBy === "date-desc"}
                          onClick={() => {
                            setSortBy("date-desc");
                            close();
                          }}
                        >
                          Más reciente
                        </DropdownItem>
                        <DropdownItem
                          active={sortBy === "date-asc"}
                          onClick={() => {
                            setSortBy("date-asc");
                            close();
                          }}
                        >
                          Más antiguo
                        </DropdownItem>
                        <DropdownItem
                          active={sortBy === "title-asc"}
                          onClick={() => {
                            setSortBy("title-asc");
                            close();
                          }}
                        >
                          Título A-Z
                        </DropdownItem>
                        <DropdownItem
                          active={sortBy === "title-desc"}
                          onClick={() => {
                            setSortBy("title-desc");
                            close();
                          }}
                        >
                          Título Z-A
                        </DropdownItem>
                      </>
                    )}
                  </InlineDropdown>
                  <InlineDropdown
                    label="Agrupar"
                    // Con el botón de borrar al lado no cabe el rótulo:
                    // icono y valor, como en la barra de escritorio.
                    compact
                    valueLabel={
                      groupBy === "day"
                        ? "Día"
                        : groupBy === "month"
                          ? "Mes"
                          : "Año"
                    }
                    icon={Calendar}
                  >
                    {({ close }) => (
                      <>
                        <DropdownItem
                          active={groupBy === "day"}
                          onClick={() => {
                            setGroupBy("day");
                            close();
                          }}
                        >
                          Día
                        </DropdownItem>
                        <DropdownItem
                          active={groupBy === "month"}
                          onClick={() => {
                            setGroupBy("month");
                            close();
                          }}
                        >
                          Mes
                        </DropdownItem>
                        <DropdownItem
                          active={groupBy === "year"}
                          onClick={() => {
                            setGroupBy("year");
                            close();
                          }}
                        >
                          Año
                        </DropdownItem>
                      </>
                    )}
                  </InlineDropdown>
                  <SheetOptionGroup label="Vista" icon={LayoutGrid}>
                    <SheetOption icon={LayoutList} active={viewMode === "list"} onClick={() => setViewMode("list")}>
                      Lista
                    </SheetOption>
                    <SheetOption icon={Grid3x3} active={viewMode === "compact"} onClick={() => setViewMode("compact")}>
                      Compacta
                    </SheetOption>
                    <SheetOption icon={LayoutGrid} active={viewMode === "grid"} onClick={() => setViewMode("grid")}>
                      Cuadrícula
                    </SheetOption>
                  </SheetOptionGroup>
                  {(viewMode === "grid" || viewMode === "compact") && (
                    <ImageModeSheetGroup value={gridImageMode} onChange={setGridImageMode} />
                  )}
                  <SheetOptionGroup label="Acciones" layout="stack">
                    <SheetAction
                      icon={editMode ? X : Trash2}
                      tone={editMode ? "default" : "danger"}
                      onClick={() => {
                        setEditMode(!editMode);
                        filtersSheet.close();
                      }}
                    >
                      {editMode ? "Salir del modo borrar" : "Borrar registros"}
                    </SheetAction>
                  </SheetOptionGroup>
                </ControlledOptionsSheet>
                <AdvancedFiltersPanel
                  controller={advancedSheet}
                  accent="emerald"
                  activeFilters={activeAdvancedFilters}
                  resultCount={null}
                  filters={advancedFilters}
                  onChange={setAdvancedFilters}
                  {...advancedGroupProps}
                />
                </div>

                {/* Desktop: Una sola fila con todo */}
                <div ref={toolbarSearchFitRef} className="sv-page-toolbar hidden lg:flex gap-3 relative z-10">
                  <HistorySectionNav className="shrink-0" />
                  {/* Con el calendario lateral retirado por falta de sitio, su
                      acceso pasa a la barra, igual que en móvil. Solo existe
                      cuando hay calendario lateral que sustituir. */}
                  {auth.connected && !showCalendarView && (
                  <button
                    type="button"
                    onClick={() => setMobileCalendarOpen(true)}
                    aria-label="Abrir calendario"
                    className="sv-history-calendar-trigger h-11 w-11 shrink-0 items-center justify-center rounded-2xl transition-all bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg text-zinc-200 hover:bg-black/30"
                  >
                    <CalendarDays className="w-4 h-4" />
                  </button>
                  )}
                  <div className="sv-page-toolbar-search relative flex-1">
                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-emerald-500 z-10 pointer-events-none" />
                    <input
                      value={q}
                      onChange={(e) => setQ(e.target.value)}
                      placeholder="Buscar por título..."
                      className="w-full h-11 rounded-2xl pl-10 pr-10 py-2.5 text-sm transition-all focus:outline-none focus:ring-2 focus:ring-emerald-500/50 placeholder:text-zinc-400 bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg text-white"
                    />
                    {q && (
                      <button
                        onClick={() => setQ("")}
                        className="absolute right-3 top-1/2 -translate-y-1/2 p-1 hover:bg-zinc-800 rounded-md transition-colors"
                      >
                        <X className="w-3.5 h-3.5 text-zinc-500" />
                      </button>
                    )}
                  </div>

                  <InlineDropdown
                    label="Tipo"
                    valueLabel={
                      typeFilter === "all"
                        ? "Todo"
                        : typeFilter === "movies"
                          ? "Películas"
                          : "Series"
                    }
                    icon={Filter}
                    compact
                  >
                    {({ close }) => (
                      <>
                        <DropdownItem
                          active={typeFilter === "all"}
                          onClick={() => {
                            setTypeFilter("all");
                            close();
                          }}
                        >
                          Todo
                        </DropdownItem>
                        <DropdownItem
                          active={typeFilter === "movies"}
                          onClick={() => {
                            setTypeFilter("movies");
                            close();
                          }}
                        >
                          Películas
                        </DropdownItem>
                        <DropdownItem
                          active={typeFilter === "shows"}
                          onClick={() => {
                            setTypeFilter("shows");
                            close();
                          }}
                        >
                          Series
                        </DropdownItem>
                      </>
                    )}
                  </InlineDropdown>

                  <InlineDropdown
                    label="Agrupar"
                    valueLabel={
                      groupBy === "day"
                        ? "Día"
                        : groupBy === "month"
                          ? "Mes"
                          : "Año"
                    }
                    icon={Layers}
                    compact
                  >
                    {({ close }) => (
                      <>
                        <DropdownItem
                          active={groupBy === "day"}
                          onClick={() => {
                            setGroupBy("day");
                            close();
                          }}
                        >
                          Día
                        </DropdownItem>
                        <DropdownItem
                          active={groupBy === "month"}
                          onClick={() => {
                            setGroupBy("month");
                            close();
                          }}
                        >
                          Mes
                        </DropdownItem>
                        <DropdownItem
                          active={groupBy === "year"}
                          onClick={() => {
                            setGroupBy("year");
                            close();
                          }}
                        >
                          Año
                        </DropdownItem>
                      </>
                    )}
                  </InlineDropdown>

                  <InlineDropdown
                    label="Ordenar"
                    valueLabel={
                      sortBy === "date-desc"
                        ? "Más reciente"
                        : sortBy === "date-asc"
                          ? "Más antiguo"
                          : sortBy === "title-asc"
                            ? "A-Z"
                            : "Z-A"
                    }
                    icon={ArrowUpDown}
                    compact
                  >
                    {({ close }) => (
                      <>
                        <DropdownItem
                          active={sortBy === "date-desc"}
                          onClick={() => {
                            setSortBy("date-desc");
                            close();
                          }}
                        >
                          Más reciente
                        </DropdownItem>
                        <DropdownItem
                          active={sortBy === "date-asc"}
                          onClick={() => {
                            setSortBy("date-asc");
                            close();
                          }}
                        >
                          Más antiguo
                        </DropdownItem>
                        <DropdownItem
                          active={sortBy === "title-asc"}
                          onClick={() => {
                            setSortBy("title-asc");
                            close();
                          }}
                        >
                          Título A-Z
                        </DropdownItem>
                        <DropdownItem
                          active={sortBy === "title-desc"}
                          onClick={() => {
                            setSortBy("title-desc");
                            close();
                          }}
                        >
                          Título Z-A
                        </DropdownItem>
                      </>
                    )}
                  </InlineDropdown>

                  <AdvancedFiltersButton
                    controller={advancedSheet}
                    count={activeAdvancedFilters.length}
                    accent="emerald"
                  />

                  <div className="flex rounded-2xl p-1 h-11 items-center shrink-0 bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg">
                    <button
                      onClick={() => setViewMode("list")}
                      className={`px-3 h-full rounded-xl text-sm font-bold transition-all flex items-center gap-2 ${
                        viewMode === "list"
                          ? "bg-gradient-to-br from-emerald-500 to-emerald-600 text-white shadow-lg shadow-emerald-500/20"
                          : "text-zinc-400 hover:text-white hover:bg-white/10"
                      }`}
                    >
                      <LayoutList className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => setViewMode("compact")}
                      className={`px-3 h-full rounded-xl text-sm font-bold transition-all flex items-center gap-2 ${
                        viewMode === "compact"
                          ? "bg-gradient-to-br from-emerald-500 to-emerald-600 text-white shadow-lg shadow-emerald-500/20"
                          : "text-zinc-400 hover:text-white hover:bg-white/10"
                      }`}
                    >
                      <Grid3x3 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => setViewMode("grid")}
                      className={`px-3 h-full rounded-xl text-sm font-bold transition-all flex items-center gap-2 ${
                        viewMode === "grid"
                          ? "bg-gradient-to-br from-emerald-500 to-emerald-600 text-white shadow-lg shadow-emerald-500/20"
                          : "text-zinc-400 hover:text-white hover:bg-white/10"
                      }`}
                    >
                      <LayoutGrid className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Imagen de las tarjetas, junto a la vista (como Favoritos). */}
                  {(viewMode === "grid" || viewMode === "compact") && (
                    <ImageModeSegmented
                      value={gridImageMode}
                      onChange={setGridImageMode}
                    />
                  )}

                  <button
                    onClick={() => setEditMode(!editMode)}
                    title={editMode ? "Salir del modo borrar" : "Borrar registros"}
                    aria-label={editMode ? "Salir del modo borrar" : "Borrar registros"}
                    aria-pressed={editMode}
                    className={`h-11 w-11 rounded-2xl text-sm font-bold transition-all flex items-center justify-center shrink-0 bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg ${
                      editMode
                        ? "text-red-400 shadow-[0_0_15px_rgba(239,68,68,0.3)]"
                        : "text-zinc-200 hover:bg-black/30"
                    }`}
                  >
                    {editMode ? (
                      <X className="w-4 h-4" />
                    ) : (
                      <Trash2 className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </motion.div>
            )}

            {showLoginPrompt ? (
              <div className="flex items-center justify-center py-12 lg:py-24">
                <motion.div
                  initial={{ opacity: 0, transform: "translateY(20px)" }}
                  animate={{ opacity: 1, transform: "translateY(0px)", transitionEnd: { transform: "none" } }}
                  className="max-w-[380px] w-full flex flex-col items-center justify-center px-6 py-10 bg-zinc-950/40 border border-white/10 rounded-[2.5rem] text-center shadow-[0_30px_80px_rgba(0,0,0,0.8),inset_0_1px_1px_rgba(255,255,255,0.15)] backdrop-blur-3xl"
                >
                  <div className="relative mb-4 flex h-24 w-48 items-center justify-center mx-auto">
                    <img
                      src="/logo-TSV-sinFondo.png"
                      alt="The Show Verse"
                      className="h-full w-auto object-contain scale-[1.6]"
                    />
                  </div>
                  <h2 className="text-2xl font-black text-white tracking-tight drop-shadow-md mb-2">
                    Inicia sesión
                  </h2>
                  <p className="text-zinc-400 text-xs font-medium max-w-sm mb-6 leading-relaxed">
                    Inicia sesión para ver tu historial de visualizaciones.
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      window.location.assign(
                        "/login?next=/history",
                      )
                    }
                    className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 via-indigo-500 to-emerald-500 hover:from-sky-400 hover:via-indigo-400 hover:to-emerald-400 text-white font-extrabold uppercase tracking-widest text-xs transition-all active:scale-[0.98] shadow-[0_4px_20px_rgba(99,102,241,0.25)] hover:shadow-[0_4px_25px_rgba(99,102,241,0.45)] cursor-pointer"
                  >
                    Iniciar sesión
                  </button>
                </motion.div>
              </div>
            ) : listDeferred || (!historyLoaded && loading) ? null : historyLoaded &&
              filtered.length === 0 &&
              !loading ? (
              <motion.div
                className="py-24 text-center border border-dashed border-zinc-800 rounded-3xl bg-zinc-900/20"
                initial={{ opacity: 0, transform: "scale(0.95)" }}
                animate={{ opacity: 1, transform: "scale(1)", transitionEnd: { transform: "none" } }}
                transition={{ duration: 0.4 }}
              >
                <LayoutList className="w-16 h-16 text-zinc-800 mx-auto mb-4" />
                <p className="text-zinc-500 font-medium">
                  {historyError || "No se encontraron resultados."}
                </p>
                {historyError && (
                  <button
                    onClick={() => loadHistory({ reset: true })}
                    className="mt-4 text-emerald-500 text-sm font-bold hover:underline"
                  >
                    Reintentar
                  </button>
                )}
                {q && (
                  <button
                    onClick={() => setQ("")}
                    className="mt-4 text-emerald-500 text-sm font-bold hover:underline"
                  >
                    Limpiar búsqueda
                  </button>
                )}
                {activeAdvancedFilters.length > 0 && (
                  <button
                    onClick={() =>
                      setAdvancedFilters(createDefaultAdvancedFilters())
                    }
                    className="mt-4 ml-4 text-emerald-500 text-sm font-bold hover:underline"
                  >
                    Quitar filtros avanzados
                  </button>
                )}
              </motion.div>
            ) : (
              <FlipReorder
                className="space-y-8"
                orderKey={historyFlipOrderKey}
                itemSelector="[data-history-card]"
              >
                {groupedWithCollapse.map((g, groupIndex) => {
                  // Índice global de la primera tarjeta de este grupo → cascada
                  // continua tarjeta-a-tarjeta en toda la lista (como Favoritos).
                  const baseIndex = historyCardOrder.offsets[groupIndex] ?? 0;
                  // Favorito y nota del título (en episodios, los de la serie).
                  // Sueltos y no en un objeto, para no romper el `memo`.
                  const viewerProps = (entry) => {
                    const key = getHistoryTitleKey(entry);
                    return {
                      favorite: favorites.has(key),
                      userRating: userRatings.get(key) ?? null,
                    };
                  };
                  const renderItems = (
                    CardComponent,
                    entry,
                    idx,
                    extraProps = {},
                  ) => {
                    const isCollapsed = entry._group && entry._group.length > 1;
                    const collapseKey = `${g.key}:${getTmdbId(entry)}:${idx}`;
                    const isExpanded = expandedGroups.has(collapseKey);

                    if (isCollapsed) {
                      return (
                        <div
                          key={`group:${collapseKey}`}
                          className="relative cursor-pointer"
                        >
                          <div
                            data-action-modal-origin=""
                            // Adelanta metadatos y miniaturas del modal en
                            // cuanto se apunta o toca la tarjeta.
                            onPointerEnter={() => warmHistoryGroup(entry)}
                            onPointerDown={() => warmHistoryGroup(entry)}
                            onFocus={() => warmHistoryGroup(entry)}
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              toggleExpandGroup(collapseKey);
                            }}
                            className="block"
                          >
                            <CardComponent
                              entry={entry}
                              busy={false}
                              index={baseIndex + idx}
                              totalItems={historyStaggerTotal}
                              animateWithin={historyEntranceCount}
                              editMode={editMode}
                              isMobile={isMobile}
                              {...extraProps}
                            />
                          </div>
                          <ExpandedGroupView
                            open={isExpanded}
                            entry={entry}
                            onCollapse={() => toggleExpandGroup(collapseKey)}
                            onRemoveFromHistory={removeFromHistory}
                            busyId={mutatingId}
                          />
                        </div>
                      );
                    }

                    // Item normal (sin grupo o grupo de 1)
                    return (
                      <CardComponent
                        key={
                          getHistoryId(entry) ||
                          `${getTmdbId(entry)}:${entry?.watched_at}:${idx}`
                        }
                        entry={entry}
                        busy={mutatingId === `del:${getHistoryId(entry)}`}
                        onRemoveFromHistory={removeFromHistory}
                        index={baseIndex + idx}
                        totalItems={historyStaggerTotal}
                        animateWithin={historyEntranceCount}
                        editMode={editMode}
                        isMobile={isMobile}
                        {...extraProps}
                      />
                    );
                  };

                  return (
                    // El grupo (cabecera de día + rejilla) NO se anima como bloque:
                    // sus tarjetas entran una a una (cascada global), como Favoritos.
                    <div key={g.key}>
                      <div className="flex items-center gap-3 py-1.5 sm:py-4 mb-2">
                        <div className="h-px flex-1 bg-gradient-to-r from-transparent via-emerald-500/40 to-emerald-500/15" />
                        <div className="relative overflow-hidden inline-flex max-w-[80%] items-center gap-2 rounded-xl bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg sv-history-scroll-glass shadow-lg px-4 py-1.5 text-xs sm:text-sm">
                          <span className="relative z-10 truncate font-black uppercase tracking-wide text-emerald-100 drop-shadow-sm">
                            {formatDateHeader(g.date, groupBy)}
                          </span>
                          <span className="relative z-10 shrink-0 text-[10px] font-bold text-emerald-300/80">
                            {g.items.length}{" "}
                            {g.items.length === 1 ? "visto" : "vistos"}
                          </span>
                        </div>
                        <div className="h-px flex-1 bg-gradient-to-l from-transparent via-emerald-500/40 to-emerald-500/15" />
                      </div>

                      {viewMode === "grid" ? (
                        // `key` con el modo de imagen: al cambiar póster ↔
                        // backdrop la rejilla se monta de nuevo y las tarjetas
                        // repiten su entrada, como en Favoritos (sin ella se
                        // reutilizaban y solo cambiaban de forma, de golpe).
                        <div
                          key={`grid-${gridImageMode}`}
                          className={`grid gap-3 ${gridImageMode === "backdrop" ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3" : "grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6"}`}
                        >
                          {g.collapsedItems.map((entry, idx) =>
                            renderItems(HistoryGridCard, entry, idx, {
                              ...viewerProps(entry),
                              imageMode: gridImageMode,
                            }),
                          )}
                        </div>
                      ) : viewMode === "compact" ? (
                        // Mismo modo de imagen que la vista de tarjetas y mismas
                        // columnas en backdrop que el compacto de Favoritos;
                        // `key` para que la entrada se repita al cambiarlo.
                        <div
                          key={`compact-${gridImageMode}`}
                          className={`compact-cards-grid grid gap-2 ${
                            gridImageMode === "backdrop"
                              ? "grid-cols-2 sm:grid-cols-3 md:grid-cols-4"
                              : "grid-cols-4 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-7 xl:grid-cols-8"
                          }`}
                        >
                          {g.collapsedItems.map((entry, idx) =>
                            renderItems(HistoryCompactCard, entry, idx, {
                              ...viewerProps(entry),
                              imageMode: gridImageMode,
                            }),
                          )}
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                          {g.collapsedItems.map((entry, idx) =>
                            renderItems(HistoryItemCard, entry, idx),
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* Pie de altura fija (como el del Perfil): cambiar de estado no
                    mueve la lista. Es también el centinela de la carga. */}
                {showLoadMoreSentinel && (
                  <div
                    ref={setLoadMoreSentinel}
                    className="flex min-h-14 w-full items-center justify-center py-3"
                    aria-live="polite"
                  >
                    {loadingMore ? (
                      <span className="inline-flex items-center gap-2 text-sm font-bold text-zinc-300">
                        <Loader2 className="w-4 h-4 animate-spin text-emerald-400" aria-hidden="true" />
                        Cargando más...
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={loadMoreNow}
                        disabled={loading}
                        className="rounded-full px-4 py-2 text-sm font-bold text-emerald-300 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70 disabled:opacity-50"
                      >
                        {loadMoreError ? "Reintentar cargar más" : "Cargar más"}
                      </button>
                    )}
                  </div>
                )}

                {historyError && (
                  <div className="flex flex-col items-center justify-center gap-3 py-8">
                    <p className="text-sm text-red-300">{historyError}</p>
                    {hasMoreHistory && (
                      <button
                        type="button"
                        onClick={() => loadHistory({ reset: false })}
                        disabled={loadingMore || loading}
                        className="text-sm font-bold text-emerald-300 transition hover:text-white disabled:opacity-50"
                      >
                        Reintentar
                      </button>
                    )}
                  </div>
                )}
              </FlipReorder>
            )}
          </motion.div>

          {/* Derecha: Calendario (Solo visible en desktop y cuando no está en vista calendario) */}
          {auth.connected && !showCalendarView && (
            <motion.div
              // Visible solo si la zona mide al menos 64rem (ver globals.css).
              className="sv-history-calendar space-y-6 sticky top-20"
              // Llegando desde Continuar viendo (o volviendo atrás) sale quieto
              // con la barra y la columna izquierda, sin esperar a su entrada.
              initial={staticChrome ? false : { opacity: 0, transform: "translateX(20px)" }}
              animate={{ opacity: 1, transform: "translateX(0px)", transitionEnd: { transform: "none" } }}
              transition={
                staticChrome ? { duration: 0 } : { duration: 0.5, delay: 0.4 }
              }
            >
              <CalendarPanel
                monthDate={monthDate}
                onPrev={() =>
                  setMonthDate(
                    (d) => new Date(d.getFullYear(), d.getMonth() - 1, 1),
                  )
                }
                onNext={() =>
                  setMonthDate(
                    (d) => new Date(d.getFullYear(), d.getMonth() + 1, 1),
                  )
                }
                countsByDay={countsByDay}
                selectedYmd={selectedDay}
                onSelectYmd={setSelectedDay}
                onToggleCalendarView={() =>
                  setShowCalendarView(!showCalendarView)
                }
                showCalendarView={showCalendarView}
              />
            </motion.div>
          )}
        </div>
        </div>
      </div>

      {/* Modal de Vista de Calendario.
          En un PORTAL y por ENCIMA del drawer de la ficha (`z-[9999]`): a
          `z-[100]` y dentro de la página quedaba detrás del panel lateral y no
          se veía. `data-detail-modal-layer` evita que usarlo cierre la ficha
          superpuesta, que se cierra al pulsar fuera de ella. */}
      {typeof document !== "undefined" &&
        createPortal(
      <AnimatePresence>
        {showCalendarView && (
          <motion.div
            data-detail-modal-layer=""
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
            className="fixed inset-0 z-[10000] flex items-center justify-center p-2 lg:p-3 bg-black/90 backdrop-blur-md"
            onClick={() => setShowCalendarView(false)}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 10 }}
              transition={{ duration: 0.3, ease: [0.25, 0.1, 0.25, 1] }}
              className="w-full max-w-[1900px] h-[98vh] flex flex-col bg-[#0a0a0a] rounded-2xl lg:rounded-3xl shadow-2xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex-1 flex flex-col p-3 lg:p-4 min-h-0">
                <CalendarWithPosters
                  monthDate={monthDate}
                  historyItems={filtered}
                  onPrev={() =>
                    setMonthDate(
                      (d) => new Date(d.getFullYear(), d.getMonth() - 1, 1),
                    )
                  }
                  onNext={() =>
                    setMonthDate(
                      (d) => new Date(d.getFullYear(), d.getMonth() + 1, 1),
                    )
                  }
                  onClose={() => setShowCalendarView(false)}
                />
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>,
          document.body,
        )}

      {/* Móvil: overlay del calendario de días marcados (solo móvil) */}
      <AnimatePresence>
        {mobileCalendarOpen && (
          <MobileCalendarOverlay
            open
            onClose={() => setMobileCalendarOpen(false)}
            monthDate={monthDate}
            onPrev={() =>
              setMonthDate(
                (d) => new Date(d.getFullYear(), d.getMonth() - 1, 1),
              )
            }
            onNext={() =>
              setMonthDate(
                (d) => new Date(d.getFullYear(), d.getMonth() + 1, 1),
              )
            }
            countsByDay={countsByDay}
            itemsByDay={itemsByDay}
          />
        )}
      </AnimatePresence>

      {/* Confirmación de cierre de sesión (común a las páginas de usuario). */}
      <LogoutConfirmModal
        open={showDisconnectModal}
        onClose={() => setShowDisconnectModal(false)}
        onBeforeLogout={clearHistoryBeforeLogout}
      />
    </div>
  );
}
