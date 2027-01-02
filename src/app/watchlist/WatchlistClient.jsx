// src/app/watchlist/WatchlistClient.jsx
"use client";
import { fetchTmdbImages } from "@/lib/tmdb/imageRequests";
import { pickLadderBackdrop, pickLadderPoster } from "@/lib/details/tmdbImages";
import { readClientLanguage } from "@/lib/language/languageCookiesClient";
import DropdownPresence from "@/components/ui/DropdownPresence";
import LogoutConfirmModal from "@/components/auth/LogoutConfirmModal";

import OptimizedImage from "@/components/ui/OptimizedImage";
import useGroupScoresOnDemand from "@/hooks/useGroupScoresOnDemand";
import GroupScoreStats from "@/components/ui/GroupScoreStats";
import GroupSurface from "@/components/ui/GroupSurface";
import { useRenderAhead } from "@/lib/hooks/useRenderAhead";
import useImageLoadReady from "@/lib/hooks/useImageLoadReady";
import {
  useEffect,
  useState,
  useMemo,
  useRef,
  useCallback,
  startTransition,
  memo,
} from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { TitleRow } from "@/components/details/sectionSheet/SectionSheetRows";
import LoginRequiredScreen from "@/components/auth/LoginRequiredScreen";
import { motion, MotionConfig, useReducedMotion } from "framer-motion";
import useStickyGroup from "@/lib/hooks/useStickyGroup";
import { useAuth } from "@/context/AuthContext";
import { useTranslation } from "@/lib/i18n";
import { getWatchProviders } from "@/lib/api/tmdb";
import { traktGetScoreboard } from "@/lib/api/traktClient";
import {
  Bookmark,
  Film,
  ChevronDown,
  ChevronUp,
  ArrowUpDown,
  Grid2X2,
  LayoutGrid,
  List,
  Search,
  X,
  Filter,
  SlidersHorizontal,
  Layers3,
  ListTree,
  MoreHorizontal,
  RotateCcw,
  LogOut,
  MonitorPlay,
} from "lucide-react";
import MenuCheckMark from "@/components/ui/MenuCheckMark";
import LiquidButton from "@/components/ui/LiquidButton";
import { useHydrationReady } from "@/lib/hooks/useHydrationReady";
import {
  useIsHistoryNavigation,
  useBackNavOrderFreeze,
} from "@/lib/hooks/useIsHistoryNavigation";
import { useStableState } from "@/lib/hooks/useStableState";
import {
  estimateUserPageEntranceCount,
} from "@/lib/ui/entranceFill";
import { LIST_CHANGED_EVENT } from "@/lib/userLists/optimisticListCache";
import { readCachedUserId } from "@/lib/auth/currentUser";
import { setLocalStorageItem } from "@/lib/storage/localStorageBudget";
import {
  mergePendingTmdbListItems,
  prunePendingListChanges,
} from "@/lib/userLists/pendingListAdditions";
import {
  resolveUserListInitialSnapshot,
  shouldPreserveAddedOrderSnapshot,
  reconcileAddedOrderSnapshot,
  userListItemKey,
} from "@/lib/userLists/backNavigationSnapshot";
import {
  isServerUnavailable,
  isUnavailableStatus,
} from "@/lib/offline/serverError";
import usePreviewOpen from "@/components/preview/usePreviewOpen";
import useStickyToolbarState from "@/hooks/useStickyToolbarState";
import { titleMatchesQuery } from "@/lib/search/titleMatching";
import { useTitleNameSearch } from "@/lib/search/useTitleNameSearch";
import { LIQUID_GLASS_HOVER_PILL_CLIP, LIQUID_GLASS_PANEL } from "@/lib/ui/liquidGlass";
import { compareImdbRatings } from "@/lib/userLists/imdbRatingSort";
import HoverExpandCard, {
  HOVER_OVERLAY_SHOW,
  HoverExpandZoom,
} from "@/components/ui/HoverExpandCard";
import FlipReorder from "@/components/ui/FlipReorder";
import useImdbScoreLoader from "@/hooks/useImdbScoreLoader";
import useCardEntrance from "@/hooks/useCardEntrance";
import useLayoutThrottledValue from "@/hooks/useLayoutThrottledValue";
import {
  fetchImdbScoresForItems,
  getScoreItemKey,
  readScoreCache,
  readScoreCacheEntries,
  shouldRefreshScore,
  writeScoreCache,
} from "@/lib/userLists/listScoreCache";
import usePageToolbarSearchFit from "@/hooks/usePageToolbarSearchFit";
import { ImageModeSheetGroup } from "@/components/ui/ImageModeSelector";
import GroupingProgress from "@/components/ui/GroupingProgress";
import { ControlledOptionsSheet, OptionsSheetTrigger, SheetOption, SheetOptionCollapse, SheetOptionGroup, useInOptionsSheet, useOptionsSheetController } from "@/components/ui/MobileOptionsSheet";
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
import { FilterPresetsButton, FilterPresetsPanel, FilterPresetsTrigger } from "@/components/userLists/FilterPresets";
import {
  applyAdvancedFilters,
  buildWatchCountGroupMeta,
  collectGenreOptions,
  collectLanguageOptions,
  createDefaultAdvancedFilters,
  getAdvancedFilterNeeds,
  getYearBounds,
  listActiveAdvancedFilters,
  readAdvancedFilters,
  sortWatchCountGroups,
  writeAdvancedFilters,
} from "@/lib/userLists/advancedFilters";
import { useTitleMetaMap } from "@/lib/tmdb/titleMetaBatch";
import {
  useLazyWatchCountsAndRatings,
  userTitleKey,
} from "@/lib/hooks/useUserTitleStates";
import useUserDetailsSequenceSource from "@/lib/navigation/useUserDetailsSequenceSource";
import { useOwnCardImage } from "@/lib/hooks/useOwnCardPoster";
import { entryAnimationsSettled } from "@/lib/ui/entryAnimationsSettled";
import { GROUP_STICKY_TOP_CLASS } from "@/lib/ui/groupStickyTop";
import { tr } from "@/lib/language/activeLanguage";
import { useLanguage } from "@/lib/language/LanguageProvider";

// Tamaño de TMDb de los pósteres de las tarjetas: el mayor estándar (`w780`),
// el mismo escalón que `w1280` en los backdrops. Antes era `w500` y en
// pantallas de alta densidad se veía blando. No se usa `original` (hasta
// ~2000x3000 y 1-2 MB por póster): en una rejilla de decenas de tarjetas
// frenaría la carga sin ganancia visible al tamaño al que se pintan.
const POSTER_CARD_SIZE = "w780";

// ================== UTILS & CACHE ==================

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.05,
    },
  },
};

const cardVariants = {
  hidden: { opacity: 0, y: 20 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.3, ease: "easeOut" },
  },
};
const WATCHLIST_VIEW_MODES = new Set(["list", "grid", "compact"]);

// Sin vista guardada: la cuadrícula compacta, la que más títulos pone por fila.
function readInitialWatchlistViewMode() {
  if (typeof window === "undefined") return "compact";
  const saved = window.localStorage.getItem("showverse:watchlist:viewMode");
  return WATCHLIST_VIEW_MODES.has(saved) ? saved : "compact";
}

function readInitialWatchlistImageMode() {
  if (typeof window === "undefined") return "poster";
  const saved = window.localStorage.getItem("showverse:watchlist:imageMode");
  return saved === "backdrop" ? "backdrop" : "poster";
}

const WATCHLIST_INITIAL_RENDER_LIMIT = 24;
const WATCHLIST_RENDER_CHUNK_SIZE = 36;

// Cambiar de modo de vista rehace el interior de TODAS las tarjetas pintadas.
// Con la lista entera en el DOM eso tarda cientos de milisegundos en aplicarse;
// Historial se siente instantáneo porque pinta pocas. Aquí se aplica el modo
// nuevo solo a lo que se ve y el resto vuelve a entrar por tandas en tiempo
// libre, con el mismo mecanismo de la carga inicial. Esto cuenta cuántas
// tarjetas hay que conservar para que no se abra un hueco ni salte el scroll.
function countWatchlistCardsInView() {
  if (typeof document === "undefined") return null;
  const cards = document.querySelectorAll("[data-watchlist-card]");
  if (!cards.length) return null;
  const bottom = window.innerHeight * 1.5;
  let count = 0;
  for (const card of cards) {
    if (card.getBoundingClientRect().top > bottom) break;
    count += 1;
  }
  return count;
}

function scheduleWatchlistRenderChunk(callback) {
  if (typeof window === "undefined") return null;
  if ("requestIdleCallback" in window) {
    return window.requestIdleCallback(callback, { timeout: 220 });
  }
  return window.setTimeout(callback, 48);
}

function cancelWatchlistRenderChunk(handle) {
  if (typeof window === "undefined" || handle == null) return;
  if ("cancelIdleCallback" in window) {
    window.cancelIdleCallback(handle);
    return;
  }
  window.clearTimeout(handle);
}

// TMDb Genre mappings
const MOVIE_GENRES = {
  get 28() { return tr("Acción"); },
  get 12() { return tr("Aventura"); },
  get 16() { return tr("Animación"); },
  get 35() { return tr("Comedia"); },
  get 80() { return tr("Crimen"); },
  get 99() { return tr("Documental"); },
  18: "Drama",
  get 10751() { return tr("Familiar"); },
  get 14() { return tr("Fantasía"); },
  get 36() { return tr("Historia"); },
  get 27() { return tr("Terror"); },
  get 10402() { return tr("Música"); },
  get 9648() { return tr("Misterio"); },
  10749: "Romance",
  get 878() { return tr("Ciencia ficción"); },
  get 10770() { return tr("Película de TV"); },
  get 53() { return tr("Suspense"); },
  get 10752() { return tr("Bélica"); },
  37: "Western",
};

const TV_GENRES = {
  get 10759() { return tr("Acción y aventura"); },
  get 16() { return tr("Animación"); },
  get 35() { return tr("Comedia"); },
  get 80() { return tr("Crimen"); },
  get 99() { return tr("Documental"); },
  18: "Drama",
  get 10751() { return tr("Familiar"); },
  get 10762() { return tr("Infantil"); },
  get 9648() { return tr("Misterio"); },
  get 10763() { return tr("Noticias"); },
  10764: "Reality",
  get 10765() { return tr("Ciencia ficción y fantasía"); },
  get 10766() { return tr("Telenovela"); },
  10767: "Talk show",
  get 10768() { return tr("Bélica y política"); },
  37: "Western",
};

const posterChoiceCache = new Map();
const posterInFlight = new Map();

const backdropChoiceCache = new Map();
const backdropInFlight = new Map();

const WATCHLIST_CACHE_KEY = "showverse:watchlist:items:v3";
const WATCHLIST_CACHE_TTL_MS = 10 * 60 * 1000;
// v7: el póster elegido es el PRIMERO de TMDb en su idioma (antes, el más votado).
// v8: en español, el arte de España antes que el de otros países.
const IMAGE_CHOICE_CACHE_KEY = "showverse:watchlist:image-choices:v8";
const IMAGE_CHOICE_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const PROVIDER_CACHE_KEY = "showverse:watch-providers:ES:v3";
const PROVIDER_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const PLEX_LIBRARY_INDEX_CACHE_KEY = "showverse:plex-library-index:v1";
const PLEX_LIBRARY_INDEX_CACHE_TTL_MS = 30 * 60 * 1000;

const WATCHLIST_ADVANCED_FILTERS_KEY = "showverse:watchlist:advancedFilters:v1";

const TARGET_PROVIDER_ORDER = new Map([
  ["netflix", 1],
  ["prime", 2],
  ["hbo-max", 3],
  ["crunchyroll", 4],
  ["movistar", 5],
  ["disney", 6],
  ["plex", 7],
]);

// Persisted in localStorage (survives across sessions) and served
// stale-while-revalidate: cached watchlist paints instantly on the first visit
// of a new session, then a background refresh updates it. A hard age cap drops
// data that is too old to be useful.
const WATCHLIST_CACHE_HARD_MAX_AGE = 1000 * 60 * 60 * 24 * 7; // 7 días

function readWatchlistCache() {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(WATCHLIST_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed?.items)) return null;
    // La caché es GLOBAL (una sola clave). Solo se usa si pertenece a la cuenta
    // ACTUAL: sin esto, al cambiar de usuario la restauración "atrás" pintaba la
    // lista del usuario anterior. Formato viejo sin `owner` → se descarta (una vez).
    const currentUserId = readCachedUserId();
    const owner = parsed.owner != null ? String(parsed.owner) : null;
    if (!currentUserId || owner !== currentUserId) return null;
    const age = Date.now() - Number(parsed.t || 0);
    if (age > WATCHLIST_CACHE_HARD_MAX_AGE) {
      window.localStorage.removeItem(WATCHLIST_CACHE_KEY);
      return null;
    }
    return {
      items: mergePendingTmdbListItems(parsed.items, "watchlist"),
      fresh: age < WATCHLIST_CACHE_TTL_MS,
    };
  } catch {
    return null;
  }
}

function writeWatchlistCache(items) {
  if (typeof window === "undefined") return;
  try {
    setLocalStorageItem(
      WATCHLIST_CACHE_KEY,
      JSON.stringify({
        t: Date.now(),
        owner: readCachedUserId(),
        items: Array.isArray(items) ? items : [],
      }),
    );
  } catch {}
}

function readProvidersCache() {
  if (typeof window === "undefined") return new Map();
  try {
    const raw = window.localStorage.getItem(PROVIDER_CACHE_KEY);
    if (!raw) return new Map();
    const parsed = JSON.parse(raw);
    const now = Date.now();
    const cache = new Map();

    Object.entries(parsed).forEach(([key, entry]) => {
      if (
        Array.isArray(entry?.providers) &&
        entry.t &&
        now - entry.t < PROVIDER_CACHE_TTL_MS
      ) {
        cache.set(key, entry.providers);
      }
    });

    return cache;
  } catch {
    return new Map();
  }
}

function writeProvidersCache(providersMap) {
  if (typeof window === "undefined") return;
  try {
    const now = Date.now();
    const data = {};
    providersMap.forEach((providers, key) => {
      data[key] = {
        providers: Array.isArray(providers) ? providers : [],
        t: now,
      };
    });
    window.localStorage.setItem(PROVIDER_CACHE_KEY, JSON.stringify(data));
  } catch (e) {
    console.warn("Failed to write provider cache:", e);
  }
}

function buildImg(path, size = "w500") {
  return `https://image.tmdb.org/t/p/${size}${path}`;
}

function clampNumber(v) {
  return typeof v === "number" && !Number.isNaN(v) ? v : null;
}

function normText(s) {
  return String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

function resolveItemType(item) {
  return item?.media_type || (item?.title ? "movie" : "tv");
}

function getProviderMediaKey(item) {
  return `${resolveItemType(item)}:${item?.id}`;
}

function providerGroupKey(provider) {
  return `provider-${provider?.platform_key ?? normText(provider?.provider_name)}`;
}

const WATCHLIST_GROUP_OPTIONS = [
  { key: "none", get label() { return tr("Sin agrupar"); }, get itemLabel() { return tr("Sin agrupar"); } },
  { key: "year", get label() { return tr("Año"); }, get itemLabel() { return tr("Por año"); } },
  { key: "decade", get label() { return tr("Década"); }, get itemLabel() { return tr("Por década"); } },
  { key: "genre", get label() { return tr("Género"); }, get itemLabel() { return tr("Por género"); } },
  { key: "provider", get label() { return tr("Plataformas"); }, get itemLabel() { return tr("Por plataforma"); } },
  { key: "tmdb_rating", label: "TMDb", get itemLabel() { return tr("Puntuación TMDb"); } },
  { key: "imdb_rating", label: "IMDb", get itemLabel() { return tr("Puntuación IMDb"); } },
  { key: "trakt_rating", label: "Trakt", get itemLabel() { return tr("Puntuación Trakt"); } },
  { key: "watch_count", get label() { return tr("Veces vista"); }, get itemLabel() { return tr("Por veces vista"); } },
];

function getGroupOptionLabel(key) {
  return (
    WATCHLIST_GROUP_OPTIONS.find((option) => option.key === key)?.label ||
    tr("Sin agrupar")
  );
}

// La subagrupación ya no va en este valor: tiene su propio botón.
function getGroupingValueLabel(groupBy) {
  if (groupBy === "none") return tr("Sin agrupar");
  return getGroupOptionLabel(groupBy);
}

function getSubGroupingValueLabel(subGroupBy) {
  if (!subGroupBy || subGroupBy === "none") return tr("Ninguna");
  return getGroupOptionLabel(subGroupBy);
}

function getCompactGroupOptionLabel(key) {
  const labels = {
    none: tr("Sin"),
    year: tr("Año"),
    decade: tr("Déc"),
    genre: tr("Gén"),
    provider: "Plat",
    tmdb_rating: "TMDb",
    imdb_rating: "IMDb",
    trakt_rating: "Trakt",
    watch_count: "Vist",
  };
  return labels[key] || getGroupOptionLabel(key);
}

function getCompactGroupingValueLabel(groupBy) {
  if (groupBy === "none") return tr("Sin agr.");
  return getCompactGroupOptionLabel(groupBy);
}

function getCompactSubGroupingValueLabel(subGroupBy) {
  if (!subGroupBy || subGroupBy === "none") return "Ning.";
  return getCompactGroupOptionLabel(subGroupBy);
}

function formatRatingBucketLabel(bucket) {
  return Number.isInteger(bucket) ? `${bucket}` : bucket.toFixed(1);
}

function ratingRangeMeta(rating, emptyKey, emptyLabel, step = 0.5, offset = 0) {
  const numericRating = Number(rating);
  if ((!Number.isFinite(numericRating) || numericRating <= 0) && emptyKey) {
    return { key: emptyKey, label: emptyLabel };
  }
  const normalized = Math.max(0, Math.min(10, numericRating || 0));
  const maxBucket = Math.max(0, 10 - step + offset);
  const rawBucket =
    Math.floor((normalized - offset + Number.EPSILON) / step) * step + offset;
  const bucket =
    Math.round(Math.max(0, Math.min(maxBucket, rawBucket)) * 10) / 10;
  const next = Math.min(10, bucket + step);
  return {
    key: bucket.toString(),
    label: `${formatRatingBucketLabel(bucket)} - ${formatRatingBucketLabel(next)}`,
  };
}

function buildWatchlistGroupMetas(
  item,
  groupBy,
  {
    imdbScores,
    traktScores,
    providersByItem,
    watchCounts,
    ratingStep = 0.5,
    ratingOffset = 0,
  },
) {
  if (groupBy === "none") return [];

  if (groupBy === "watch_count") {
    return [
      buildWatchCountGroupMeta(
        item,
        watchCounts?.get(userTitleKey(resolveItemType(item), item.id)) || 0,
      ),
    ];
  }

  if (groupBy === "genre") {
    const type = item.media_type || (item.title ? "movie" : "tv");
    const genreMap = type === "movie" ? MOVIE_GENRES : TV_GENRES;
    const genreIds = item.genre_ids || [];
    if (genreIds.length === 0)
      return [{ key: "no_genre", label: tr("Sin género") }];
    return genreIds.map((genreId) => ({
      key: String(genreId),
      label: genreMap[genreId] || tr("Género {genreId}", { genreId }),
    }));
  }

  if (groupBy === "provider") {
    const providers = providersByItem.get(getProviderMediaKey(item));
    if (!providers)
      return [{ key: "loading_providers", label: tr("Cargando plataformas...") }];
    if (providers.length === 0)
      return [{ key: "no_provider", label: tr("Sin plataforma disponible") }];
    return providers.map((provider) => ({
      key: providerGroupKey(provider),
      label: provider.provider_name,
    }));
  }

  if (groupBy === "year") {
    const year = (item.release_date || item.first_air_date || "").slice(0, 4);
    return [{ key: year || "Sin año", label: year || tr("Sin año") }];
  }

  if (groupBy === "decade") {
    const year = (item.release_date || item.first_air_date || "").slice(0, 4);
    if (!year) return [{ key: "Sin década", label: tr("Sin década") }];
    const decade = Math.floor(parseInt(year) / 10) * 10;
    return [{ key: decade.toString(), label: `${decade}s` }];
  }

  if (groupBy === "tmdb_rating") {
    return [
      ratingRangeMeta(
        item.vote_average,
        "no_tmdb",
        tr("Sin puntuación TMDb"),
        ratingStep,
        ratingOffset,
      ),
    ];
  }

  if (groupBy === "imdb_rating") {
    return [
      ratingRangeMeta(
        imdbScores.get(getScoreItemKey(item)),
        "no_imdb",
        tr("Sin puntuación IMDb"),
        ratingStep,
        ratingOffset,
      ),
    ];
  }

  if (groupBy === "trakt_rating") {
    return [
      ratingRangeMeta(
        traktScores.get(getScoreItemKey(item)),
        "no_trakt",
        tr("Sin puntuación Trakt"),
        ratingStep,
        ratingOffset,
      ),
    ];
  }

  return [];
}

function isRatingGroupKey(groupBy) {
  return (
    groupBy === "tmdb_rating" ||
    groupBy === "imdb_rating" ||
    groupBy === "trakt_rating"
  );
}

function createWatchlistGroupStats() {
  return {
    // `missing`: títulos sin nota conocida de la fuente (ni «sin nota»
    // confirmado); con alguno, la cabecera ofrece calcularla a mano.
    tmdb: { sum: 0, count: 0, avg: 0, missing: 0 },
    imdb: { sum: 0, count: 0, avg: 0, missing: 0 },
    trakt: { sum: 0, count: 0, avg: 0, missing: 0 },
  };
}

// TMDb: la nota viene con el título (`vote_average`); si no la trae, la que se
// calculó a mano (`tmdbScores`).
const watchlistHasTmdbVote = (item) => item?.vote_average != null;

function addWatchlistGroupStats(stats, item, imdbScores, traktScores, tmdbScores) {
  const key = getScoreItemKey(item);
  const tmdbRating = watchlistHasTmdbVote(item) ? item.vote_average : tmdbScores.get(key);
  if (!watchlistHasTmdbVote(item) && !tmdbScores.has(key)) stats.tmdb.missing++;
  if (tmdbRating) {
    stats.tmdb.sum += tmdbRating;
    stats.tmdb.count++;
  }
  const imdbRating = imdbScores.get(key);
  if (!imdbScores.has(key)) stats.imdb.missing++;
  if (imdbRating) {
    stats.imdb.sum += imdbRating;
    stats.imdb.count++;
  }
  const traktRating = traktScores.get(key);
  if (!traktScores.has(key)) stats.trakt.missing++;
  if (traktRating) {
    stats.trakt.sum += traktRating;
    stats.trakt.count++;
  }
}

function finalizeWatchlistGroupStats(stats) {
  for (const stat of Object.values(stats)) {
    if (stat.count > 0) stat.avg = stat.sum / stat.count;
  }
}

function sortWatchlistGroups(groupsArray, groupBy) {
  if (groupBy === "year" || groupBy === "decade") {
    groupsArray.sort((a, b) => {
      if (a.key === "Sin año" || a.key === "Sin década") return 1;
      if (b.key === "Sin año" || b.key === "Sin década") return -1;
      return parseInt(b.key) - parseInt(a.key);
    });
  } else if (groupBy.includes("rating")) {
    groupsArray.sort((a, b) => {
      const aNoRating = ["no_tmdb", "no_imdb", "no_trakt"].includes(a.key);
      const bNoRating = ["no_tmdb", "no_imdb", "no_trakt"].includes(b.key);
      if (aNoRating && !bNoRating) return 1;
      if (!aNoRating && bNoRating) return -1;
      if (aNoRating && bNoRating) return 0;
      return parseFloat(b.key) - parseFloat(a.key);
    });
  } else if (groupBy === "genre") {
    groupsArray.sort((a, b) => {
      if (a.key === "no_genre") return 1;
      if (b.key === "no_genre") return -1;
      return a.label.localeCompare(b.label);
    });
  } else if (groupBy === "watch_count") {
    sortWatchCountGroups(groupsArray);
  } else if (groupBy === "provider") {
    groupsArray.sort((a, b) => {
      const aSpecial = ["loading_providers", "no_provider"].includes(a.key);
      const bSpecial = ["loading_providers", "no_provider"].includes(b.key);
      if (aSpecial && !bSpecial) return 1;
      if (!aSpecial && bSpecial) return -1;
      return a.label.localeCompare(b.label);
    });
  }
  return groupsArray;
}

function buildSmartWatchlistRatingSubgroups(items, subGroupBy, groupContext) {
  const subgroups = new Map();
  const context = { ...groupContext, ratingStep: 1, ratingOffset: 0 };

  for (const item of items) {
    const [meta] = buildWatchlistGroupMetas(item, subGroupBy, context);
    if (!meta) continue;
    if (!subgroups.has(meta.key)) {
      subgroups.set(meta.key, {
        key: meta.key,
        label: meta.label,
        items: [],
      });
    }
    subgroups.get(meta.key).items.push(item);
  }

  return sortWatchlistGroups(Array.from(subgroups.values()), subGroupBy);
}

function canonicalPlatformFromProvider(provider) {
  const id = Number(provider?.provider_id);
  const name = normText(provider?.provider_name);

  if (id === 8 || name.includes("netflix")) {
    return {
      platform_key: "netflix",
      provider_id: 8,
      provider_name: "Netflix",
      logo_path: provider?.logo_path || "/t2yyOv40HZeVlLjYsCsPHnWLk4W.jpg",
    };
  }

  if (
    id === 119 ||
    name.includes("amazon prime video") ||
    name === "prime video"
  ) {
    return {
      platform_key: "prime",
      provider_id: 119,
      provider_name: "Amazon Prime Video",
      logo_path: provider?.logo_path || "/pvske1MyAoymrs5bguRfVqYiM9a.jpg",
    };
  }

  if (id === 384 || id === 1899 || name === "max" || name.includes("hbo max")) {
    return {
      platform_key: "hbo-max",
      provider_id: 1899,
      provider_name: "HBO Max",
      logo_path: provider?.logo_path || "/jbe4gVSfRlbPTdESXhEKpornsfu.jpg",
    };
  }

  if (id === 283 || name.includes("crunchyroll")) {
    return {
      platform_key: "crunchyroll",
      provider_id: 283,
      provider_name: "Crunchyroll",
      logo_path: provider?.logo_path || "/8Gt1iClBlzTeQs8WQm8UrCoIxnQ.jpg",
    };
  }

  if (id === 149 || id === 2241 || name.includes("movistar")) {
    return {
      platform_key: "movistar",
      provider_id: 2241,
      provider_name: "Movistar +",
      logo_path: provider?.logo_path || "/jse4MOi92Jgetym7nbXFZZBI6LK.jpg",
    };
  }

  if (id === 337 || name.includes("disney")) {
    return {
      platform_key: "disney",
      provider_id: 337,
      provider_name: "Disney +",
      logo_path: provider?.logo_path || "/7rwgEs15tFwyR9NPQ5vpzxTj19Q.jpg",
    };
  }

  return null;
}

function getCanonicalProviders(providers = [], plexAvailable = false) {
  const byPlatform = new Map();

  for (const provider of Array.isArray(providers) ? providers : []) {
    const canonical = canonicalPlatformFromProvider(provider);
    if (!canonical || byPlatform.has(canonical.platform_key)) continue;
    byPlatform.set(canonical.platform_key, {
      ...canonical,
      display_priority:
        TARGET_PROVIDER_ORDER.get(canonical.platform_key) ?? 9999,
    });
  }

  if (plexAvailable) {
    byPlatform.set("plex", {
      platform_key: "plex",
      provider_id: "plex",
      provider_name: tr("Servidor Plex"),
      logo_path: "/logo-Plex.png",
      display_priority: TARGET_PROVIDER_ORDER.get("plex") ?? 9999,
      isPlex: true,
    });
  }

  return Array.from(byPlatform.values()).sort(
    (a, b) => (a.display_priority ?? 9999) - (b.display_priority ?? 9999),
  );
}

function readPlexLibraryIndexCache() {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(PLEX_LIBRARY_INDEX_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      !Array.isArray(parsed?.keys) ||
      !parsed.t ||
      Date.now() - parsed.t > PLEX_LIBRARY_INDEX_CACHE_TTL_MS
    ) {
      return null;
    }
    return new Set(parsed.keys);
  } catch {
    return null;
  }
}

function writePlexLibraryIndexCache(index) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      PLEX_LIBRARY_INDEX_CACHE_KEY,
      JSON.stringify({ t: Date.now(), keys: Array.from(index || []) }),
    );
  } catch {}
}

async function fetchPlexLibraryIndex() {
  const cached = readPlexLibraryIndexCache();
  if (cached) return cached;

  try {
    const response = await fetch("/api/plex/library?limit=10000", {
      cache: "force-cache",
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.available || !Array.isArray(data.items)) {
      return new Set();
    }

    const index = new Set();
    for (const item of data.items) {
      const tmdbId = Number(item?.tmdbId || 0);
      const tmdbType =
        item?.tmdbType || (item?.type === "movie" ? "movie" : "tv");
      if (Number.isFinite(tmdbId) && tmdbId > 0 && tmdbType) {
        index.add(`${tmdbType}:${tmdbId}`);
      }
    }

    writePlexLibraryIndexCache(index);
    return index;
  } catch {
    return new Set();
  }
}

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
  if (!process.env.NEXT_PUBLIC_TMDB_API_KEY || !type || !id) return null;
  try {
    const j = await fetchTmdbImages(type, id, { originalLanguage });
    if (!j) return null;
    return pickLadderBackdrop(j?.backdrops, { originalLanguage, artLanguage: readClientLanguage().art, minWidth: 1200 })?.file_path || null;
  } catch {
    return null;
  }
}

async function getBestBackdropCached(type, id, originalLanguage) {
  const key = `${type}:${id}`;
  if (backdropChoiceCache.has(key)) return backdropChoiceCache.get(key);
  if (backdropInFlight.has(key)) return backdropInFlight.get(key);

  const p = (async () => {
    const chosen = await fetchBestBackdrop(type, id, originalLanguage);
    backdropChoiceCache.set(key, chosen || null);
    backdropInFlight.delete(key);
    return chosen || null;
  })();

  backdropInFlight.set(key, p);
  return p;
}

async function fetchBestPoster(type, id, originalLanguage) {
  if (!process.env.NEXT_PUBLIC_TMDB_API_KEY || !type || !id) return null;
  try {
    const j = await fetchTmdbImages(type, id, { originalLanguage });
    if (!j) return null;
    return pickLadderPoster(j?.posters, { originalLanguage, artLanguage: readClientLanguage().art })?.file_path || null;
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

// Purga las versiones ANTERIORES de la caché de elecciones.
//
// Subir la versión de la clave es como invalidamos elecciones ya guardadas
// (p. ej. al arreglar la persistencia, o para descartar backdrops sin idioma
// elegidos por una versión antigua del selector). El efecto secundario es que la
// clave vieja se queda huérfana en localStorage PARA SIEMPRE, y estos blobs
// crecen con cada título visitado. Al ir ya por la tercera versión, esto limpia
// cualquier `…:image-choices:vN` que no sea la actual.
function pruneOldImageChoiceCaches() {
  if (typeof window === "undefined") return;
  try {
    const prefix = IMAGE_CHOICE_CACHE_KEY.replace(/:v\d+$/, ":v");
    for (let i = window.localStorage.length - 1; i >= 0; i -= 1) {
      const key = window.localStorage.key(i);
      if (!key || key === IMAGE_CHOICE_CACHE_KEY) continue;
      if (key.startsWith(prefix)) window.localStorage.removeItem(key);
    }
  } catch {
    // localStorage no disponible
  }
}

function readImageChoiceCache() {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(IMAGE_CHOICE_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    return parsed;
  } catch {
    return {};
  }
}

function getStoredImageChoice(kind, key) {
  const cache = readImageChoiceCache();
  const entry = cache[`${kind}:${key}`];
  if (!entry?.path) return null;
  if (Date.now() - Number(entry.t || 0) > IMAGE_CHOICE_CACHE_TTL_MS)
    return null;
  return entry.path;
}

function writeImageChoice(kind, key, path) {
  if (typeof window === "undefined" || !path) return;
  try {
    const cache = readImageChoiceCache();
    cache[`${kind}:${key}`] = { path, t: Date.now() };
    window.localStorage.setItem(IMAGE_CHOICE_CACHE_KEY, JSON.stringify(cache));
  } catch {}
}

function getCachedSmartPosterUrl(item, mode = "poster") {
  const type = item.media_type || (item.title ? "movie" : "tv");
  const id = item.id;
  const key = `${type}:${id}`;

  if (mode === "backdrop") {
    const cachedBackdrop = backdropChoiceCache.has(key)
      ? backdropChoiceCache.get(key)
      : null;
    const storedBackdrop = getStoredImageChoice("backdrop", key);
    // Selector ya resuelto en esta sesión sin backdrop en inglés (null): el
    // efecto acabaría usando el del propio item, así que se usa ya y la
    // tarjeta no pasa por placeholder + fundido cada vez que se vuelve.
    const resolvedFallback = backdropChoiceCache.has(key)
      ? item.backdrop_path || item.poster_path || null
      : null;
    const path = cachedBackdrop || storedBackdrop || resolvedFallback;
    return path ? buildImg(path, "w1280") : null;
  }

  const cachedPoster = posterChoiceCache.has(key)
    ? posterChoiceCache.get(key)
    : null;
  const storedPoster = getStoredImageChoice("poster", key);
  // Igual que arriba: elección ya resuelta a null → póster del propio item.
  const resolvedFallback = posterChoiceCache.has(key)
    ? item.poster_path || item.backdrop_path || null
    : null;
  const path = cachedPoster || storedPoster || resolvedFallback;
  return path ? buildImg(path, POSTER_CARD_SIZE) : null;
}

function SmartPoster({ item, title, mode = "poster" }) {
  const type = item.media_type || (item.title ? "movie" : "tv");
  const id = item.id;
  const imageKey = `${type}:${id}`;
  const originalLanguage = item.original_language;
  const fallbackKey = `${mode}:${type}:${id}`;
  const fallbackPathRef = useRef(null);
  if (fallbackPathRef.current?.key !== fallbackKey) {
    fallbackPathRef.current = {
      key: fallbackKey,
      path:
        mode === "backdrop"
          ? item.backdrop_path || item.poster_path || null
          : item.poster_path || item.backdrop_path || null,
    };
  }
  // Portada (o, en modo backdrop, backdrop) elegida en la ficha: manda sobre
  // la automática y no pide nada.
  const ownImage = useOwnCardImage(type, id, mode);
  const ownPosterUrl = ownImage
    ? buildImg(ownImage, mode === "backdrop" ? "w1280" : POSTER_CARD_SIZE)
    : null;
  const initialSrc = ownPosterUrl || getCachedSmartPosterUrl(item, mode);

  const [src, setSrc] = useState(initialSrc);
  const { imgRef, onLoad, ready, instant } = useImageLoadReady(src);

  useEffect(() => {
    let abort = false;

    const cachedUrl = ownPosterUrl || getCachedSmartPosterUrl(item, mode);
    if (cachedUrl) {
      setSrc(cachedUrl);
      return () => {
        abort = true;
      };
    }

    setSrc(null);

    const load = async () => {
      if (mode === "backdrop") {
        const bestBackdrop = await getBestBackdropCached(type, id, originalLanguage);
        const finalPath = bestBackdrop || fallbackPathRef.current?.path || null;
        const url = finalPath ? buildImg(finalPath, "w1280") : null;
        if (url) await preloadImage(url);
        if (!abort) {
          // Persistimos SOLO la elección real del selector, nunca el fallback.
          // `finalPath` puede ser `item.backdrop_path`, el backdrop por defecto
          // de TMDb (normalmente textless): si el selector fallaba una vez, ese
          // textless quedaba grabado 7 días y el efecto de arriba corta antes de
          // reintentar, así que la tarjeta se quedaba sin idioma de forma
          // permanente. Pasando `bestBackdrop` (null si falló) no se graba nada
          // y la siguiente visita vuelve a intentarlo.
          writeImageChoice("backdrop", imageKey, bestBackdrop);
          setSrc(url);
        }
        return;
      }

      const best = await getBestPosterCached(type, id, originalLanguage);
      const finalPath = best || fallbackPathRef.current?.path || null;
      const url = finalPath ? buildImg(finalPath, POSTER_CARD_SIZE) : null;
      if (url) await preloadImage(url);
      if (!abort) {
        writeImageChoice("poster", imageKey, best);
        setSrc(url);
      }
    };

    load();
    return () => {
      abort = true;
    };
  }, [mode, type, id, imageKey, originalLanguage, ownPosterUrl]);

  return (
    <div className="relative w-full h-full">
      <div
        className={`absolute inset-0 flex flex-col items-center justify-center bg-neutral-900 ${
          instant ? "" : "transition-opacity duration-300"
        } ${ready ? "opacity-0" : "opacity-100"}`}
      >
        {/* El icono entra con retraso (`starting:`): si la portada sale de
            caché en unos ms no llega a asomar y no se ve parpadear. */}
        <Film className="w-8 h-8 text-neutral-700 transition-opacity duration-200 delay-200 starting:opacity-0" />
      </div>

      {src ? (
        <OptimizedImage
          ref={imgRef}
          src={src}
          alt={title}
          loading="lazy"
          decoding="async"
          onLoad={onLoad}
          className={`absolute inset-0 w-full h-full object-cover ${
            instant ? "" : "transition-opacity duration-300"
          } ${ready ? "opacity-100" : "opacity-0"}`}
        />
      ) : null}
    </div>
  );
}

function GroupDivider({
  title,
  stats,
  count,
  total,
  groupBy,
  forceSticky = false,
  disableStickyAnimation = false,
  hasPreviousGroup = false,
  hasNextGroup = false,
  onPreviousGroup,
  onNextGroup,
  onDemand = null,
}) {
  const { t } = useLanguage();
  // El divisor es sticky y entra animándose: al retroceder eso recoloca la
  // lista. Se consulta aquí porque este componente vive FUERA del cliente
  // principal y no recibe `isBackNav` por props.
  const isBackNav = useIsHistoryNavigation();
  const pct = total > 0 ? Math.round((count / total) * 100) : 0;
  const reduceMotion = useReducedMotion();
  const skipMotion = isBackNav || disableStickyAnimation || reduceMotion;
  const { ref, isSticky } = useStickyGroup(false, forceSticky);

  const renderSticky = isSticky || forceSticky;
  const stickyTransitionClass =
    skipMotion
      ? "transition-none"
      : "transition-[color,background-color,box-shadow] duration-[340ms] ease-[cubic-bezier(0.22,1,0.36,1)]";

  return (
    <MotionConfig
      reducedMotion={skipMotion ? "always" : "user"}
      transition={{
        layout: skipMotion
          ? { duration: 0 }
          : { type: "spring", stiffness: 380, damping: 38, mass: 1 },
        opacity: { duration: skipMotion ? 0 : 0.18 },
      }}
    >
    <motion.div
      ref={ref}
      layoutRoot
      data-group-divider
      data-group-still={skipMotion || undefined}
      // Fijada bajo el navbar: sus superficies pasan al cristal del
      // navbar (regla `[data-menu-pinned]` en globals.css).
      data-menu-pinned={renderSticky}
      data-sv-pinned-bar
      className={`sticky z-[60] ${hasPreviousGroup ? "my-4 sm:my-6" : "mt-2 mb-4 sm:mt-0 sm:mb-6"} -mx-2 px-2 sm:mx-0 sm:px-0 ${skipMotion ? "transition-none" : "transition-[top] duration-[180ms] ease-[cubic-bezier(0.16,1,0.3,1)]"} ${GROUP_STICKY_TOP_CLASS}`}
      // Solo opacidad al entrar: trasladar este nodo alteraría la medición
      // del punto de acople. Al retroceder no se anima.
      initial={skipMotion ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={
        skipMotion ? { duration: 0 } : { duration: 0.24, ease: "easeOut" }
      }
    >
      <motion.div layout="position" className="flex min-w-0 items-center gap-3 lg:gap-4">
        <motion.div layout="position" className="relative isolate min-w-0 flex-1">
          {/* Glass changes size without scaling (GroupSurface.jsx). */}
          <GroupSurface
            skipMotion={skipMotion}
            className={`bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg ${stickyTransitionClass} ${renderSticky ? "shadow-md" : "shadow-xl"}`}
          />
          <motion.div layout="position"
            className={`relative z-10 px-3 sm:px-6 flex items-center justify-between gap-3 sm:gap-6 ${stickyTransitionClass} ${renderSticky ? "py-2 sm:py-1.5" : "py-2.5 sm:py-5"}`}
          >
            <motion.div layout="position" className="flex items-center gap-2 sm:gap-4 min-w-0 flex-1">
              <motion.div layout
                className={`bg-gradient-to-b from-blue-500 to-cyan-600 shadow-[0_0_15px_rgba(59,130,246,0.4)] shrink-0 ${stickyTransitionClass} ${renderSticky ? "w-2 h-2 rounded-full" : "w-1 sm:w-1.5 h-6 sm:h-8 rounded-full"}`}
              />

              {/* Fijada, el título se encoge con una escala (globals.css,
                  .sv-group-compact-title), sin cambiar la letra ni la
                  maquetación. La escala va en un hijo sin motion: framer
                  pisaría el transform; el envoltorio sí sigue a la barra roja. */}
              <motion.div layout="position" className="flex min-w-0 flex-1">
              <div
                data-compact={renderSticky || undefined}
                className="sv-group-compact-title min-w-0 flex-1 flex items-center gap-x-2 sm:gap-x-3"
              >
                <h2
                  data-group-title
                  className="min-w-0 truncate text-lg font-black leading-tight tracking-tight text-white drop-shadow-md sm:text-[1.75rem] lg:text-[2.25rem] lg:leading-10"
                >
                  {title}
                </h2>

                {/* Solo si cabe sin acercarse a las medias (GroupScoreStats). */}
                <div data-group-meta className="flex shrink-0">
                  <div className="flex items-center gap-x-2 whitespace-nowrap text-sm font-bold text-zinc-300 sm:gap-x-3 sm:text-base">
                    <span aria-hidden="true" className="h-1 w-1 rounded-full bg-zinc-500" />
                    <span><span className="text-white tabular-nums">{count}</span> {t("items")}</span>
                    <span aria-hidden="true" className="h-1 w-1 rounded-full bg-zinc-500" />
                    <span className="text-white tabular-nums">{pct}%</span>
                  </div>
                </div>
              </div>
              </motion.div>
            </motion.div>

            <GroupScoreStats stats={stats} compact={renderSticky} onDemand={onDemand} />
          </motion.div>
        </motion.div>
        <motion.div layout
          className={`hidden shrink-0 lg:flex overflow-hidden rounded-2xl bg-gradient-to-br from-white/10 to-white/5 p-1 backdrop-blur-lg ${stickyTransitionClass} ${renderSticky ? "shadow-md" : "shadow-xl"} ${
            renderSticky ? "flex-row gap-1" : "flex-col gap-1"
          }`}
        >
          <motion.button layout
            type="button"
            onClick={onPreviousGroup}
            disabled={!hasPreviousGroup}
            aria-label={t("Ir a la agrupación anterior")}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full text-zinc-200 transition-[color,background-color,opacity] duration-200 hover:bg-blue-500/15 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400 disabled:pointer-events-none disabled:opacity-35"
          >
            <ChevronUp className="h-5 w-5" />
          </motion.button>
          <motion.button layout
            type="button"
            onClick={onNextGroup}
            disabled={!hasNextGroup}
            aria-label={t("Ir a la siguiente agrupación")}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full text-zinc-200 transition-[color,background-color,opacity] duration-200 hover:bg-blue-500/15 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400 disabled:pointer-events-none disabled:opacity-35"
          >
            <ChevronDown className="h-5 w-5" />
          </motion.button>
        </motion.div>
      </motion.div>
    </motion.div>
    </MotionConfig>
  );
}

// ================== UI COMPONENTS ==================
// Dentro de la hoja de filtros móvil (MobileOptionsSheet) el desplegable se
// pinta como un grupo con todas sus opciones a la vista.
// `collapsed` (true/false): el desplegable aparece y desaparece («Subagrupar»,
// solo con una agrupación puesta); plegado sin salto en la barra y en la hoja.
function InlineDropdown(props) {
  if (useInOptionsSheet()) {
    const group = (
      <SheetOptionGroup single label={props.label} icon={props.icon}>{props.children}</SheetOptionGroup>
    );
    if (props.collapsed === undefined) return group;
    return <SheetOptionCollapse open={!props.collapsed}>{group}</SheetOptionCollapse>;
  }
  return <InlineDropdownMenu {...props} />;
}

function InlineDropdownMenu({
  label,
  valueLabel,
  mobileValueLabel,
  compactMobile = false,
  icon: Icon,
  children,
  // Progreso ({ done, total }) de lo que muestra el botón (la agrupación).
  progress = null,
  // Botón que aparece y desaparece (ver `data-toolbar-collapse`).
  collapsed,
}) {
  const [open, setOpen] = useState(false);
  // Plegado no puede quedarse con su menú abierto.
  if (collapsed && open) setOpen(false);
  const ref = useRef(null);
  const buttonRef = useRef(null);
  const menuRef = useRef(null);
  const [menuStyle, setMenuStyle] = useState(null);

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
    return () => {
      document.removeEventListener("pointerdown", onDown);
    };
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
    <div
      ref={ref}
      className="relative min-w-0 w-full lg:w-auto lg:shrink"
      data-toolbar-collapse={
        collapsed === undefined ? undefined : collapsed ? "closed" : "open"
      }
    >
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        tabIndex={collapsed ? -1 : undefined}
        className="h-11 min-w-0 w-full inline-flex items-center justify-between gap-3 px-4 rounded-2xl transition text-sm sv-page-toolbar-trigger lg:min-w-[140px] lg:w-auto lg:max-w-none bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg text-zinc-200 hover:from-white/15 hover:to-white/10"
      >
        <div className="flex min-w-0 items-center gap-2">
          {Icon && <Icon className="w-4 h-4 text-blue-500" />}
          <span
            className={`sv-page-toolbar-label text-zinc-500 font-bold sv-cap-text text-xs uppercase tracking-wider ${
              compactMobile ? "hidden sm:inline" : ""
            }`}
          >
            {label}:
          </span>
          <span className="sv-cap-text sv-page-toolbar-value hidden min-w-0 truncate font-semibold text-white sm:inline lg:overflow-visible lg:whitespace-nowrap">
            {valueLabel}
          </span>
          <span className="sv-cap-text sv-page-toolbar-value min-w-0 truncate font-semibold text-white sm:hidden">
            {mobileValueLabel || valueLabel}
          </span>
        </div>
        {progress ? (
          <GroupingProgress
            progress={progress}
            className="-mr-1"
            ringClassName="h-4 w-4 text-blue-500"
          />
        ) : null}
        <ChevronDown
          className={`w-3.5 h-3.5 shrink-0 text-zinc-500 transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {typeof document !== "undefined" &&
        createPortal(
          <DropdownPresence
            show={open && menuStyle}
            ref={menuRef}
            className="sv-upage-menu flex flex-col overflow-hidden rounded-2xl bg-black/40 bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-2xl p-2 shadow-2xl"
            style={menuStyle}
          >
            <div
              className="min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain"
            >
              {children({ close: () => setOpen(false) })}
            </div>
          </DropdownPresence>,
          document.body,
        )}
    </div>
  );
}

// Dentro de la hoja de filtros móvil, cada opción es una píldora.
function DropdownItem(props) {
  if (useInOptionsSheet()) {
    return (
      <SheetOption
        active={props.active}
        onClick={props.onClick}
        trailing={
          props.progress ? (
            <GroupingProgress progress={props.progress} textClassName="text-[11px] opacity-70" />
          ) : null
        }
      >
        {props.children}
      </SheetOption>
    );
  }
  return <DropdownMenuItem {...props} />;
}

// `progress` ({ done, total }): la agrupación elegida aún espera datos
// (plataformas, notas): su marca pasa a ser el anillo de progreso.
function DropdownMenuItem({ active, onClick, children, progress = null }) {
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
      {progress ? (
        <GroupingProgress progress={progress} ringClassName="h-4 w-4 text-blue-500" />
      ) : (
        <MenuCheckMark active={active} className="text-blue-500" />
      )}
    </button>
  );
}

function GroupingDropdownContent({
  groupBy,
  onGroupChange,
  close,
  // Progreso por clave de agrupación mientras llegan sus datos.
  progressByKey = null,
}) {
  const { t } = useLanguage();
  // En la hoja móvil el grupo ya lleva su título («Agrupar»).
  const inSheet = useInOptionsSheet();

  return (
    <>
      {inSheet ? null : (
        <div className="px-3 pb-1 pt-2 text-[10px] font-black uppercase tracking-[0.18em] text-zinc-500">
          {t("Agrupación")}
        </div>
      )}
      {WATCHLIST_GROUP_OPTIONS.map((option) => (
        <DropdownItem
          key={option.key}
          active={groupBy === option.key}
          progress={groupBy === option.key ? progressByKey?.[option.key] : null}
          onClick={() => {
            onGroupChange(option.key);
            close();
          }}
        >
          {option.itemLabel}
        </DropdownItem>
      ))}
    </>
  );
}

// Menú del botón «Subagrupar», que aparece al poner una agrupación. No ofrece la agrupación ya elegida.
function SubGroupingDropdownContent({
  groupBy,
  subGroupBy,
  onSubGroupChange,
  close,
  progressByKey = null,
}) {
  const { t } = useLanguage();
  const subgroupOptions = WATCHLIST_GROUP_OPTIONS.filter(
    (option) => option.key !== "none" && option.key !== groupBy,
  );
  const inSheet = useInOptionsSheet();

  return (
    <>
      {inSheet ? null : (
        <div className="px-3 pb-1 pt-2 text-[10px] font-black uppercase tracking-[0.18em] text-zinc-500">
          {t("Subagrupación")}
        </div>
      )}
      <DropdownItem
        active={!subGroupBy || subGroupBy === "none"}
        onClick={() => {
          onSubGroupChange("none");
          close();
        }}
      >
        {t("Sin subagrupación")}
      </DropdownItem>
      {subgroupOptions.map((option) => (
        <DropdownItem
          key={option.key}
          active={subGroupBy === option.key}
          progress={subGroupBy === option.key ? progressByKey?.[option.key] : null}
          onClick={() => {
            onSubGroupChange(option.key);
            close();
          }}
        >
          {option.itemLabel}
        </DropdownItem>
      ))}
    </>
  );
}

function SubGroupDivider({ title, count }) {
  return (
    <div className="flex items-center gap-3 py-1.5 sm:py-2">
      <div className="h-px flex-1 bg-gradient-to-r from-transparent via-blue-500/40 to-blue-500/15" />
      <div className="relative overflow-hidden inline-flex max-w-[70%] items-center gap-2 rounded-xl bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg px-3 py-1 text-xs sm:text-sm">
        <span className="relative z-10 truncate font-black uppercase tracking-wide text-blue-100 drop-shadow-sm">
          {title}
        </span>
        <span className="relative z-10 shrink-0 text-[10px] font-bold text-blue-300/80">
          {count}
        </span>
      </div>
      <div className="h-px flex-1 bg-gradient-to-l from-transparent via-blue-500/40 to-blue-500/15" />
    </div>
  );
}

function TvGlyph({ className = "" }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="2" y="7" width="20" height="15" rx="2" />
      <path d="m17 2-5 5-5-5" />
    </svg>
  );
}

// ================== CARD COMPONENTS ==================
function WatchlistHoverIndicator({
  type,
  tmdbScore,
  imdbScore,
  compact = false,
  // Dentro de `fixedOverlay` de HoverExpandCard (fuera de la tarjeta).
  inOverlay = false,
}) {
  const normalizedTmdbScore = Number(tmdbScore);
  const normalizedImdbScore = Number(imdbScore);
  const hasTmdbScore =
    Number.isFinite(normalizedTmdbScore) && normalizedTmdbScore > 0;
  const hasImdbScore =
    Number.isFinite(normalizedImdbScore) && normalizedImdbScore > 0;
  const itemClassName = compact ? "h-7 w-8" : "h-9 w-10";
  const iconClassName = compact ? "h-4 w-4" : "h-5 w-5";
  const scoreClassName = compact ? "h-7 w-8 text-base" : "h-9 w-10 text-xl";

  return (
    <div
      className={`pointer-events-none absolute ${compact ? "bottom-1.5 px-1" : "bottom-2 px-1.5"} left-1/2 z-20 hidden -translate-x-1/2 scale-95 opacity-0 items-center overflow-hidden rounded-full ${LIQUID_GLASS_PANEL} text-white ${LIQUID_GLASS_HOVER_PILL_CLIP} transition-[opacity,translate,scale] duration-[var(--sv-collapse-ms,360ms)] ease-[var(--sv-collapse-ease,cubic-bezier(0.4,0,0.2,1))] motion-reduce:transition-none lg:flex ${inOverlay ? HOVER_OVERLAY_SHOW : "lg:group-hover:duration-[360ms] lg:group-hover:ease-[cubic-bezier(0.22,1,0.36,1)] lg:group-hover:scale-100 lg:group-hover:opacity-100"} will-change-transform transform-gpu`}
      aria-hidden="true"
    >
      <span
        className={`flex ${itemClassName} shrink-0 items-center justify-center ${type === "movie" ? "text-sky-400" : "text-violet-400"}`}
      >
        {type === "movie" ? (
          <Film className={iconClassName} />
        ) : (
          <MonitorPlay className={iconClassName} />
        )}
      </span>
      {hasTmdbScore ? (
        <span
          className={`flex ${scoreClassName} shrink-0 items-center justify-center font-black leading-none tabular-nums text-sky-400`}
        >
          {normalizedTmdbScore.toFixed(1)}
        </span>
      ) : null}
      {hasImdbScore ? (
        <span
          className={`flex ${scoreClassName} shrink-0 items-center justify-center font-black leading-none tabular-nums text-amber-300`}
        >
          {normalizedImdbScore.toFixed(1)}
        </span>
      ) : null}
    </div>
  );
}

const WatchlistCard = memo(function WatchlistCard({
  item,
  index = 0,
  totalItems = 0,
  animateWithin = 24,
  viewMode = "grid",
  imageMode = "poster",
  imdbScore: initialImdbScore,
}) {
  const { t } = useLanguage();
  const type = item.media_type || (item.title ? "movie" : "tv");
  const title = item.title || item.name || t("Sin título");
  const year =
    item.release_date?.slice(0, 4) || item.first_air_date?.slice(0, 4) || "";
  const [imdbScore, setImdbScore] = useState(initialImdbScore);
  const [loadingScores, setLoadingScores] = useState(false);

  // Sync scores from parent when they arrive progressively
  useEffect(() => {
    if (initialImdbScore !== undefined && initialImdbScore !== null) {
      setImdbScore(initialImdbScore);
    }
  }, [initialImdbScore]);

  const href =
    type === "movie" ? `/details/movie/${item.id}` : `/details/tv/${item.id}`;

  // Al pulsar la tarjeta se abre la ficha rápida (drawer desde la derecha) en vez
  // de navegar. Sin provider, el <Link> navega con normalidad.
  const previewClick = usePreviewOpen();
  const onPreviewClick = previewClick(item, { mediaType: type });

  // Determine which image mode to use based on viewMode and imageMode preference
  const effectiveImageMode = viewMode === "list" ? "backdrop" : imageMode;

  // Dynamic aspect ratio based on image mode
  const aspectRatio =
    effectiveImageMode === "backdrop" ? "aspect-[16/9]" : "aspect-[2/3]";
  // Radio proporcional al tamaño de la tarjeta (ver `rounded-card-poster` en globals.css).
  const cardRadius =
    effectiveImageMode === "backdrop" ? "rounded-card-video" : "rounded-card-poster";

  // Load scores on hover if not in cache
  const handleHover = useCallback(async () => {
    if (loadingScores || imdbScore) return;

    setLoadingScores(true);

    try {
      const itemId = getScoreItemKey(item);

      // Load IMDb score if not available
      if (!imdbScore) {
        const cachedImdb = readScoreCache("imdb");
        if (cachedImdb.has(itemId)) {
          setImdbScore(cachedImdb.get(itemId));
        } else {
          try {
            const batchScores = await fetchImdbScoresForItems([item]);
            const imdbRating = batchScores?.items[itemId]?.rating;

            if (imdbRating) {
              const numRating = Number(imdbRating);
              if (Number.isFinite(numRating) && numRating > 0) {
                setImdbScore(numRating);
                writeScoreCache(
                  "imdb",
                  new Map([[itemId, numRating]]),
                  new Set([itemId]),
                );
              }
            }
          } catch (err) {
            console.warn(`Failed to fetch IMDb score for ${item.id}:`, err);
          }
        }
      }
    } finally {
      setLoadingScores(false);
    }
  }, [imdbScore, loadingScores, item]);

  // En navegación de historial (atrás/adelante) NO se anima la entrada: la página
  // debe verse estática, tal cual estaba antes de salir.
  const isBackNav = useIsHistoryNavigation();
  // Se anima todo lo que cabe en pantalla en la vista actual (no un tope fijo).
  //
  // La entrada se decide UNA vez, al montar, con el índice de ese momento, y se
  // juega UNA sola vez (ver `useCardEntrance`). Antes era la entrada de framer
  // (`initial`/`animate`) y se repetía al reordenar: la tarjeta volvía a
  // fundirse desde opacidad 0 mientras se desplazaba, semitransparente, y
  // parecía aparecer en vez de moverse.
  const [{ shouldAnimate, animDelay }] = useState(() => ({
    shouldAnimate: !isBackNav && index < Math.max(1, animateWithin),
    animDelay: totalItems > 30 ? Math.min(index * 0.015, 0.25) : index * 0.03,
  }));
  const shellRef = useRef(null);
  useCardEntrance(shellRef, {
    enabled: shouldAnimate,
    delayS: animDelay,
    durationS: viewMode === "list" || viewMode === "compact" ? 0.25 : 0.2,
    fromTransform:
      viewMode === "list" || viewMode === "compact"
        ? "translateY(10px) scale(0.95)"
        : "scale(0.95)",
  });
  // La recolocación al cambiar el orden la anima <FlipReorder> por esta clave.
  const flipKey = `${type}-${item.id}`;
  const shellClassName =
    "relative z-0 overflow-visible focus-within:z-[40] hover:z-[50]";

  if (viewMode === "list") {
    return (
      <div
        ref={shellRef}
        className={shellClassName}
        data-flip-key={flipKey}
        data-watchlist-card=""
      >
        {/* La misma fila que la vista de lista de listas y colecciones
            (TitleRow), con el backdrop 16:9 en lugar del póster, a su tamaño de
            siempre (180 px; 280 px desde sm). */}
        <TitleRow
          item={item}
          mediaType={type}
          href={href}
          prefetch={false}
          onClick={onPreviewClick}
          title={title}
          year={year}
          showImdb
          imdbRating={imdbScore}
          showTitleMeta
          media={
            <SmartPoster item={item} title={title} mode={effectiveImageMode} />
          }
          // El tamaño de backdrop de siempre de estas páginas.
          mediaClassName="aspect-video w-[180px] sm:w-[280px] rounded-card shadow-md"
          className="relative overflow-hidden"
          surface="card"
        />
      </div>
    );
  }

  if (viewMode === "compact") {
    return (
      <div
        ref={shellRef}
        className={shellClassName}
        data-flip-key={flipKey}
        data-watchlist-card=""
      >
        <Link
          href={href}
          prefetch={false}
          onClick={onPreviewClick}
          className="block"
        >
          <HoverExpandCard
            cellClassName={aspectRatio}
            className={`group overflow-hidden ${cardRadius} shadow-md`}
            onMouseEnter={handleHover}
            // Fuera de la tarjeta: dentro heredaba su escala y crecía al
            // cerrarse (la tarjeta pasa a su tamaño de reposo con escala).
            overlayAnchor="bottom"
            fixedOverlay={
              <WatchlistHoverIndicator
                type={type}
                tmdbScore={item.vote_average}
                imdbScore={imdbScore}
                compact
                inOverlay
              />
            }
          >
            <HoverExpandZoom>
              <SmartPoster item={item} title={title} mode={effectiveImageMode} />
            </HoverExpandZoom>
          </HoverExpandCard>
        </Link>
      </div>
    );
  }

  // Grid mode
  return (
    <div ref={shellRef} data-flip-key={flipKey} data-watchlist-card="">
      <Link
        href={href}
        prefetch={false}
        onClick={onPreviewClick}
        className="block"
      >
        <div
          className={`relative ${aspectRatio} group ${cardRadius} overflow-hidden shadow-md lg:hover:shadow-blue-900/20 transition-shadow duration-300 sv-card-sheen`}
          onMouseEnter={handleHover}
        >
          <SmartPoster item={item} title={title} mode={effectiveImageMode} />
          <WatchlistHoverIndicator
            type={type}
            tmdbScore={item.vote_average}
            imdbScore={imdbScore}
          />
        </div>
      </Link>
    </div>
  );
}, areWatchlistCardPropsEqual);

// `index`, `totalItems` y `animateWithin` solo deciden la entrada, que se fija al
// montar. Ignorarlos evita volver a renderizar CADA tarjeta al reordenar (todas
// cambian de índice): con cientos de tarjetas ese render bloqueaba el hilo
// principal justo cuando debía empezar la recolocación.
function areWatchlistCardPropsEqual(prev, next) {
  return (
    prev.item === next.item &&
    prev.viewMode === next.viewMode &&
    prev.imageMode === next.imageMode &&
    prev.imdbScore === next.imdbScore
  );
}

// ================== MAIN COMPONENT ==================
export default function WatchlistClient() {
  const { lang } = useLanguage();
  // Buscador de la barra: con texto si cabe, o solo icono (ver el hook).
  const toolbarSearchFitRef = usePageToolbarSearchFit();
  const {
    session,
    account,
    hydrated,
    updatePreference,
    authenticated,
  } = useAuth();
  const { t } = useTranslation();
  const isBackNav = useIsHistoryNavigation();
  const reduceMotion = useReducedMotion();
  // Read each persistent cache only once on mount. These JSON.parse and build
  // Maps from localStorage; calling them several times (watchlist x2,
  // providers x2) blocked the first render and added a perceptible delay to the
  // route transition into this page.
  const [initialCache] = useState(() => ({
    watchlist: readWatchlistCache(),
    providers: readProvidersCache(),
  }));
  const { hasBackNavigationSnapshot, shouldRestoreSnapshot } =
    resolveUserListInitialSnapshot(initialCache.watchlist, isBackNav);
  // El SERVIDOR no ve sessionStorage/localStorage, así que nunca detecta la
  // vuelta atrás ni la caché: siempre pinta el hueco negro de más abajo. Si el
  // CLIENTE sí las detecta en su primer render, los dos árboles no coinciden y
  // React descarta el HTML recibido y reconstruye la página entera (error de
  // hidratación). Durante ese primer render se pinta lo mismo que el servidor y
  // la instantánea entra en el siguiente, que React programa de inmediato.
  const hydrationReady = useHydrationReady();
  const paintsBackNavigationSnapshot =
    hasBackNavigationSnapshot && hydrationReady;
  // En una entrada normal solo pintamos caché RECIENTE (`fresh`, < TTL). Al
  // retroceder restauramos también una instantánea válida más antigua: es la vista
  // que el usuario acaba de dejar y permite recuperar contenido + scroll antes de
  // que terminen la hidratación de sesión y la revalidación habitual.
  const [loading, setLoading] = useState(() => !shouldRestoreSnapshot);
  const [logoutLoading, setLogoutLoading] = useState(false);
  const [items, setItems] = useStableState(() =>
    shouldRestoreSnapshot ? initialCache.watchlist.items : [],
  );
  const [imdbScores, setImdbScores] = useStableState(() => readScoreCache("imdb"));
  const [traktScores, setTraktScores] = useStableState(() => readScoreCache("trakt"));
  // Notas de TMDb calculadas a mano para títulos que no traen `vote_average`.
  const [tmdbScores, setTmdbScores] = useStableState(() => readScoreCache("tmdb"));
  // Lo que recoloca tarjetas (ordenar y agrupar) llega por lotes: se aplica como
  // mucho una vez por recolocación animada (ver layoutThrottle.js), para que
  // <FlipReorder> no corte cada movimiento a mitad y las tarjetas no salten.
  const layoutImdbScores = useLayoutThrottledValue(imdbScores);
  const layoutTraktScores = useLayoutThrottledValue(traktScores);
  const [providersByItem, setProvidersByItem] = useStableState(
    () => initialCache.providers,
  );
  // El agrupado debe reaccionar a cada lote de plataformas. Mantener una copia
  // inicial congelada hacía que la primera visita se quedara en “Cargando
  // plataformas…” hasta recargar y leer la caché ya persistida.
  const layoutProvidersByItem = useLayoutThrottledValue(providersByItem);
  const [loadingImdb, setLoadingImdb] = useState(false);
  const [loadingTrakt, setLoadingTrakt] = useState(false);
  const [loadingProviders, setLoadingProviders] = useState(false);
  // Progreso ({ done, total }) de cada carga, para el menú «Agrupar».
  const [providerProgress, setProviderProgress] = useState(null);
  const [imdbProgress, setImdbProgress] = useState(null);
  const [traktProgress, setTraktProgress] = useState(null);

  // Render the cards in chunks: only the first batch mounts on the initial
  // render, so navigating into the page commits cheaply (instant redirect) while
  // those first cards animate in immediately — same fluid entrance as the other
  // pages. The remaining cards fill in during idle time. Starts small on every
  // mount, so the entrance feels consistent every visit.
  // Al VOLVER (atrás/adelante) se renderiza todo de golpe (sin trocear) para que
  // la altura sea correcta al instante y el scroll se restaure sin saltos.
  //
  // La primera tanda cubre TODA la pantalla (las mismas tarjetas que se animan,
  // con su margen): con el tope fijo de 24, en pantallas grandes o en la vista
  // compacta lo que pasaba de la tercera fila esperaba a la siguiente tanda y
  // aparecía de golpe, sin animación.
  const [renderLimit, setRenderLimit] = useState(() =>
    isBackNav
      ? Number.MAX_SAFE_INTEGER
      : Math.max(
          WATCHLIST_INITIAL_RENDER_LIMIT,
          estimateUserPageEntranceCount({
            viewMode: readInitialWatchlistViewMode(),
            imageMode: readInitialWatchlistImageMode(),
          }),
        ),
  );

  // Filter states with localStorage persistence
  const [viewMode, setViewModeState] = useState(readInitialWatchlistViewMode);

  // Al cambiar de modo, encoge la ventana de render a lo que se ve, para que el
  // modo nuevo se aplique al instante (decenas de tarjetas en vez de cientos).
  const shrinkRenderWindowToView = useCallback(() => {
    const inView = countWatchlistCardsInView();
    if (inView == null) return;
    setRenderLimit((prev) =>
      Math.max(
        WATCHLIST_INITIAL_RENDER_LIMIT,
        Math.min(prev, inView + WATCHLIST_RENDER_CHUNK_SIZE),
      ),
    );
  }, []);

  const setViewMode = useCallback(
    (mode) => {
      shrinkRenderWindowToView();
      setViewModeState(mode);
      if (typeof window !== "undefined") {
        window.localStorage.setItem("showverse:watchlist:viewMode", mode);
      }
      if (authenticated) {
        updatePreference({ defaultView: mode });
      }
    },
    [authenticated, updatePreference, shrinkRenderWindowToView],
  );

  const [typeFilter, setTypeFilter] = useState(() => {
    if (typeof window === "undefined") return "all";
    const saved = window.localStorage.getItem("showverse:watchlist:typeFilter");
    return saved || "all";
  });

  // Orden por AÑADIDO RECIENTE por defecto: lo último que apuntas para ver es
  // lo que quieres encontrar arriba.
  //
  // La clave lleva sufijo `:v2` a propósito. El valor se persiste en cuanto se
  // monta la página, así que TODO el que la haya abierto alguna vez tiene
  // guardado el antiguo "title-asc" sin haberlo elegido nunca, y ese valor
  // ganaría al nuevo valor por defecto. Con una clave nueva, el cambio se nota;
  // quien sí había elegido un orden lo pierde una vez, y solo una.
  const [sortBy, setSortBy] = useState(() => {
    if (typeof window === "undefined") return "added-desc";
    const saved = window.localStorage.getItem("showverse:watchlist:sortBy:v2");
    return saved || "added-desc";
  });

  const [imageMode, setImageModeState] = useState(readInitialWatchlistImageMode);

  const setImageMode = useCallback(
    (mode) => {
      shrinkRenderWindowToView();
      setImageModeState(mode);
    },
    [shrinkRenderWindowToView],
  );

  const [groupBy, setGroupBy] = useState(() => {
    if (typeof window === "undefined") return "none";
    const saved = window.localStorage.getItem("showverse:watchlist:groupBy");
    return saved || "none";
  });

  const [subGroupBy, setSubGroupBy] = useState(() => {
    if (typeof window === "undefined") return "none";
    const saved = window.localStorage.getItem("showverse:watchlist:subGroupBy");
    return saved || "none";
  });

  const [q, setQ] = useState("");
  // Abierta/cerrada fuera del estado de la página: abrir o cerrar la hoja no
  // repinta las tarjetas (ver useOptionsSheetController).
  const filtersSheet = useOptionsSheetController();
  // Filtros avanzados (notas, año, géneros, plataformas, visto): panel lateral
  // en escritorio, dentro de la hoja de filtros en móvil.
  const [advancedFilters, setAdvancedFiltersState] = useState(() =>
    readAdvancedFilters(WATCHLIST_ADVANCED_FILTERS_KEY),
  );
  const advancedSheet = useOptionsSheetController();
  const presetsSheet = useOptionsSheetController();
  // true desde la primera vez que se abre la hoja de avanzados (ya subida):
  // entonces se piden sus datos.
  const advancedRequested = useAdvancedFiltersRequested(advancedSheet, filtersSheet);
  const setAdvancedFilters = useCallback((next) => {
    setAdvancedFiltersState(next);
    writeAdvancedFilters(WATCHLIST_ADVANCED_FILTERS_KEY, next);
  }, []);
  const advancedNeeds = getAdvancedFilterNeeds(advancedFilters);
  // Pendientes no pinta visionados ni notas propias: se piden solo para los
  // filtros avanzados (al abrirlos o si hay alguno guardado) y para agrupar
  // por veces vista.
  const {
    watchCounts,
    ratings: userRatings,
    ready: watchCountsReady,
  } = useLazyWatchCountsAndRatings({
    enabled:
      advancedRequested ||
      advancedNeeds.watch ||
      advancedNeeds.userRatings ||
      groupBy === "watch_count" ||
      subGroupBy === "watch_count",
  });
  const filtersRef = useRef(null);
  const { isPinned: filtersPinned } = useStickyToolbarState(filtersRef);
  // La entrada (cabecera, cifras y barra) va en CSS: con framer, que anima en JS
  // y avanza como mucho 40 ms por fotograma, la primera visita de la sesión iba
  // a cámara lenta. Las clases se quitan al terminar (ver entryAnimationsSettled).
  const [pageEntry, setPageEntry] = useState(() => !isBackNav);
  const headerRef = useRef(null);
  // Hasta que la sesión está lista no hay cabecera que esperar.
  useEffect(() => {
    if (!pageEntry || !headerRef.current) return undefined;
    let cancelled = false;
    entryAnimationsSettled([headerRef.current, filtersRef.current]).then(() => {
      if (!cancelled) setPageEntry(false);
    });
    return () => {
      cancelled = true;
    };
  }, [pageEntry, hydrated, session, account]);
  const tmdbLogoutInFlightRef = useRef(false);

  // Limpieza única al montar: descarta las versiones antiguas de la caché de
  // elecciones, que quedarían huérfanas en localStorage tras subir la clave.
  useEffect(() => {
    pruneOldImageChoiceCaches();
  }, []);

  // La vista de lista enseña la nota de IMDb en cada fila (TitleRow).
  const needsImdbScores =
    advancedNeeds.imdb ||
    viewMode === "list" ||
    groupBy === "imdb_rating" ||
    subGroupBy === "imdb_rating" ||
    sortBy === "rating-asc" ||
    sortBy === "rating-desc";
  const needsTraktScores =
    advancedNeeds.trakt ||
    groupBy === "trakt_rating" ||
    subGroupBy === "trakt_rating";
  // Las fuentes que la página no carga por defecto se calculan a mano por
  // agrupación (TMDb solo falta en títulos sin `vote_average`).
  const { getGroupOnDemand } = useGroupScoresOnDemand({
    imdb: needsImdbScores ? null : { scores: imdbScores, setScores: setImdbScores },
    trakt: needsTraktScores ? null : { scores: traktScores, setScores: setTraktScores },
    tmdb: { scores: tmdbScores, setScores: setTmdbScores },
  });

  // Al VOLVER (atrás/adelante) el orden se mantiene CONGELADO —tal cual lo dejó el
  // usuario— hasta que cambie la ordenación: se saltan los refrescos asíncronos de
  // puntuaciones que reordenarían el listado.
  const freezeOrder = useBackNavOrderFreeze(
    `${sortBy}|${groupBy}|${subGroupBy}`,
  );
  const [preserveAddedOrderSnapshot] = useState(() =>
    shouldPreserveAddedOrderSnapshot({
      hasBackNavigationSnapshot,
      sortBy,
    }),
  );

  // Persist filter states
  useEffect(() => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem("showverse:watchlist:typeFilter", typeFilter);
  }, [typeFilter]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem("showverse:watchlist:sortBy:v2", sortBy);
  }, [sortBy]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem("showverse:watchlist:imageMode", imageMode);
  }, [imageMode]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem("showverse:watchlist:groupBy", groupBy);
  }, [groupBy]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem("showverse:watchlist:subGroupBy", subGroupBy);
  }, [subGroupBy]);

  const handleGroupChange = useCallback(
    (nextGroupBy) => {
      setGroupBy(nextGroupBy);
      if (nextGroupBy === "none" || nextGroupBy === subGroupBy) {
        setSubGroupBy("none");
      }
    },
    [subGroupBy],
  );

  const handleSubGroupChange = useCallback(
    (nextSubGroupBy) => {
      setSubGroupBy(nextSubGroupBy === groupBy ? "none" : nextSubGroupBy);
    },
    [groupBy],
  );

  // Cierre de sesión con confirmación (común a las páginas de usuario, ver
  // LogoutConfirmModal). Antes de salir se cierra también la sesión HEREDADA de
  // TMDb (cookie tmdb_session_id) y se vacía la página; mientras tanto se ignoran
  // las cargas que lleguen tarde. Si TMDb falla, la sesión se cierra igual.
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const prepareTmdbLogout = useCallback(async () => {
    tmdbLogoutInFlightRef.current = true;
    setLogoutLoading(true);
    try {
      await fetch("/auth/tmdb/logout", { method: "POST", cache: "no-store" });
    } catch {
      /* la cookie heredada caduca sola; no impide cerrar la sesión */
    }
      setItems([]);
      setLoading(false);
  }, []);

  // Load watchlist
  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    const shouldIgnoreExpectedLogoutError = () =>
      cancelled || controller.signal.aborted || tmdbLogoutInFlightRef.current;

    const loadWatchlist = async () => {
      if (!session || !account?.id) {
        setLoading(false);
        return;
      }

      try {
        setLoading(items.length === 0);
        const response = await fetch("/api/tmdb/account/watchlist", {
          signal: controller.signal,
        });

        if (shouldIgnoreExpectedLogoutError()) return;

        if (!response.ok) {
          // NUNCA vaciar la lista porque una petición falle.
          //
          // Aquí estaba el fallo de «aparece "No se encontraron ..." aunque la
          // sesión siga iniciada»: un 401 vaciaba la lista. Y ese 401 no
          // significa que el usuario no tenga nada: la ruta intenta primero el
          // backend y, si esa llamada no sale bien (p. ej. el access token
          // acaba de caducar y el refresco va en vuelo), cae a TMDb y responde
          // 401 NO_SESSION al no haber cookie de TMDb. Reproducido: un solo 401
          // pasaba de 321 tarjetas a 0, con la lista intacta en la caché.
          //
          // Solo una respuesta CORRECTA define la lista. Una lista realmente
          // vacía llega como 200 con `[]` y se maneja en el camino de éxito.
          if (shouldIgnoreExpectedLogoutError()) return;
          const cached = readWatchlistCache();
          if (cached?.items?.length) {
            setItems((prev) => (prev.length ? prev : cached.items));
          }
          if (!isUnavailableStatus(response.status)) {
            console.error("API error:", response.status, response.statusText);
          }
          return;
        }

        const text = await response.text();
        if (shouldIgnoreExpectedLogoutError()) return;
        if (!text) {
          // Cuerpo vacío = respuesta rota, no "el usuario no tiene nada".
          console.error("Empty response from API");
          const cached = readWatchlistCache();
          if (cached?.items?.length) {
            setItems((prev) => (prev.length ? prev : cached.items));
          }
          return;
        }

        const data = JSON.parse(text);
        const watchlist = data?.watchlist || [];

        // Add index for sorting by added date (most recent first from API)
        const freshWatchlistWithIndex = watchlist.map((item, index) => ({
          ...item,
          _addedIndex: index,
        }));
        prunePendingListChanges(
          "watchlist",
          new Set(freshWatchlistWithIndex.map(userListItemKey)),
        );
        const watchlistWithIndex = mergePendingTmdbListItems(
          freshWatchlistWithIndex,
          "watchlist",
        );

        // Load namespaced cached scores before rendering grouped views.
        // Missing IMDb/Trakt scores stay in their explicit "Sin puntuación"
        // bucket until the real provider score arrives.
        const cachedImdb = readScoreCache("imdb");
        if (cachedImdb.size > 0) setImdbScores(cachedImdb);
        const cachedTrakt = readScoreCache("trakt");
        if (cachedTrakt.size > 0) setTraktScores(cachedTrakt);

        // Conserva el orden ya visible durante la vuelta, pero reconcilia las
        // altas/bajas ocurridas desde una ficha: sin esto, los pendientes
        // añadidos (que van al principio en added-desc) o quitados quedaban
        // invisibles hasta recargar. La reconciliación mantiene la posición de
        // los que siguen y coloca los nuevos en el extremo reciente.
        if (preserveAddedOrderSnapshot) {
          setItems((prev) =>
            reconcileAddedOrderSnapshot(
              prev,
              watchlistWithIndex,
              userListItemKey,
            ),
          );
        } else {
          setItems(watchlistWithIndex);
        }
        writeWatchlistCache(watchlistWithIndex);
      } catch (error) {
        if (shouldIgnoreExpectedLogoutError() || error?.name === "AbortError") {
          return;
        }
        console.error("Error loading watchlist:", error);
        // Error de RED (servidor apagado): conservamos/recuperamos la caché en vez
        // de vaciar, para seguir mostrando la lista offline.
        if (isServerUnavailable(error)) {
          const cached = readWatchlistCache();
          if (cached?.items?.length) {
            setItems((prev) => (prev.length ? prev : cached.items));
          }
        }
        // Cualquier otro error (JSON ilegible, etc.) tampoco significa que la
        // lista esté vacía: se conserva lo que hubiera.
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadWatchlist();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [session, account, preserveAddedOrderSnapshot]);

  // Cambios en vivo desde una ficha / DetailModal (p. ej. quitar de Pendientes
  // desde el drawer abierto sobre esta misma página): se refleja al instante.
  useEffect(() => {
    const onChange = (event) => {
      const detail = event?.detail;
      if (
        !detail ||
        !Array.isArray(detail.listTypes) ||
        !detail.listTypes.includes("watchlist")
      )
        return;
      const tmdbId = Number(detail.tmdbId);
      if (!Number.isFinite(tmdbId)) return;
      const matches = (it) => {
        const raw = it?.media_type || (it?.title ? "movie" : "tv");
        const mt = raw === "tv" || raw === "show" ? "tv" : "movie";
        return Number(it?.id) === tmdbId && mt === detail.mediaType;
      };
      setItems((prev) => {
        const exists = prev.some(matches);
        if (!detail.added)
          return exists ? prev.filter((it) => !matches(it)) : prev;
        if (exists || !detail.item) return prev;
        return [detail.item, ...prev];
      });
    };
    window.addEventListener(LIST_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(LIST_CHANGED_EVENT, onChange);
  }, []);

  // Notas de IMDb (ordenar por valoración / agrupar por IMDb): ver el hook,
  // compartido con Favoritos.
  useImdbScoreLoader({
    items,
    enabled: needsImdbScores,
    frozen: freezeOrder,
    setImdbScores,
    setLoading: setLoadingImdb,
    setProgress: setImdbProgress,
  });

  // Prefetch Trakt scores in background (non-blocking)
  useEffect(() => {
    if (items.length === 0) return;
    if (!needsTraktScores) return;
    // Al volver (atrás) con el orden congelado: no refrescar puntuaciones (ver arriba).
    if (freezeOrder) return;

    let cancelled = false;

    const loadTraktScores = async () => {
      const cachedEntries = readScoreCacheEntries("trakt");
      const scores = new Map();
      cachedEntries.forEach((entry, id) => {
        scores.set(id, entry.score);
      });

      if (scores.size > 0) {
        startTransition(() => setTraktScores(new Map(scores)));
      }

      const now = Date.now();
      const itemsToFetch = items.filter((item) =>
        shouldRefreshScore(item, cachedEntries.get(getScoreItemKey(item)), now),
      );

      if (itemsToFetch.length === 0) {
        setLoadingTrakt(false);
        setTraktProgress(null);
        return;
      }

      setLoadingTrakt(true);
      setTraktProgress({ done: 0, total: itemsToFetch.length });

      try {
        let fetchedCount = 0;
        const refreshedIds = new Set();
        const batchSize = 4;

        const processItem = async (item) => {
          const type = item.media_type || (item.title ? "movie" : "tv");

          try {
            const traktData = await traktGetScoreboard({
              type,
              tmdbId: item.id,
            });
            const rating = traktData?.community?.rating;
            if (!rating || typeof rating !== "number" || isNaN(rating)) {
              return false;
            }

            const scoreKey = getScoreItemKey(item);
            scores.set(scoreKey, rating);
            refreshedIds.add(scoreKey);
            fetchedCount++;
            return true;
          } catch (err) {
            console.warn(`[Trakt] Failed to fetch score for ${item.id}:`, err);
            return false;
          }
        };

        for (let i = 0; i < itemsToFetch.length; i += batchSize) {
          if (cancelled) break;

          const batch = itemsToFetch.slice(i, i + batchSize);
          const results = await Promise.all(batch.map(processItem));
          const hasBatchUpdates = results.some(Boolean);
          const done = Math.min(i + batchSize, itemsToFetch.length);

          if (!cancelled) {
            startTransition(() => {
              if (hasBatchUpdates) setTraktScores(new Map(scores));
              setTraktProgress({ done, total: itemsToFetch.length });
            });
          }
          if (hasBatchUpdates && !cancelled) {
            await new Promise((resolve) => setTimeout(resolve, 0));
          }
        }

        if (!cancelled && fetchedCount > 0) {
          writeScoreCache("trakt", scores, refreshedIds);
        }
      } catch (error) {
        console.error("Error loading Trakt scores:", error);
      } finally {
        if (!cancelled) {
          setLoadingTrakt(false);
          setTraktProgress(null);
        }
      }
    };

    loadTraktScores();
    return () => {
      cancelled = true;
    };
  }, [items, needsTraktScores, freezeOrder]);

  // Filter and sort. También por el nombre en inglés y en español (llegan al escribir).
  const titleNamesVersion = useTitleNameSearch(items, q);
  const searchFiltered = useMemo(() => {
    const needle = normText(q);
    return items.filter((item) => {
      const type = item.media_type || (item.title ? "movie" : "tv");
      if (typeFilter === "movies" && type !== "movie") return false;
      if (typeFilter === "shows" && type !== "tv") return false;
      if (needle) {
        if (!titleMatchesQuery(item, needle)) return false;
      }
      return true;
    });
    // titleNamesVersion: recalcular al llegar los nombres en inglés y español.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, q, typeFilter, titleNamesVersion]);

  // Límites de la barra de año y géneros: de toda la lista, no de lo filtrado,
  // para que elegir un filtro no encoja los demás.
  const advancedYearBounds = useMemo(() => getYearBounds(items), [items]);
  const advancedGenreOptions = useMemo(() => collectGenreOptions(items), [items, lang]);
  // Idioma original y votos no vienen en la lista (duración y estado sí, casi
  // siempre): salen de la ficha de cada título (title-meta por lotes), al
  // abrir los filtros para ofrecer los idiomas o con alguno activo.
  const advancedTitleKeys = useMemo(
    () => items.map((item) => getScoreItemKey(item)),
    [items],
  );
  const { metaByKey: titleMetaByKey, pending: titleMetaPending, complete: titleMetaComplete } =
    useTitleMetaMap(advancedTitleKeys, {
      enabled:
        advancedRequested ||
        advancedNeeds.titleMeta ||
        advancedNeeds.languages ||
        advancedNeeds.votes,
    });
  const advancedLanguageOptions = useMemo(
    () =>
      collectLanguageOptions(
        items,
        (item) =>
          item.original_language ||
          titleMetaByKey.get(getScoreItemKey(item))?.originalLanguage,
      ),
    [items, titleMetaByKey, lang],
  );
  const activeAdvancedFilters = useMemo(
    () =>
      listActiveAdvancedFilters(advancedFilters, {
        yearBounds: advancedYearBounds,
      }),
    [advancedFilters, advancedYearBounds, lang],
  );

  // Lo que comparten el panel lateral y la hoja móvil.
  const advancedGroupProps = {
    yearBounds: advancedYearBounds,
    genreOptions: advancedGenreOptions,
    // Lo que sale de las fichas de los títulos llega entero: hasta tenerlas
    // todas, la sección no se pinta (luego entra desplegándose) en vez de
    // ir creciendo y reordenándose por lotes.
    languageOptions: titleMetaComplete ? advancedLanguageOptions : [],
    showTrakt: true,
    showRelease: true,
    loadingProviders: advancedNeeds.providers && loadingProviders,
    loadingTitleMeta: titleMetaPending,
  };

  const filtered = useMemo(() => {
    const titleKey = (item) => userTitleKey(resolveItemType(item), item.id);
    return applyAdvancedFilters(searchFiltered, advancedFilters, {
      yearBounds: advancedYearBounds,
      getUserRating: (item) => userRatings.get(titleKey(item)),
      getImdbRating: (item) => layoutImdbScores.get(getScoreItemKey(item)),
      getProviders: (item) =>
        layoutProvidersByItem.get(getProviderMediaKey(item)),
      getWatchCount: (item) => watchCounts.get(titleKey(item)),
      watchReady: watchCountsReady,
      getTraktRating: (item) => layoutTraktScores.get(getScoreItemKey(item)),
      getRuntime: (item) =>
          item.runtimeMins ?? titleMetaByKey.get(getScoreItemKey(item))?.runtime,
      getSeriesStatus: (item) =>
        item.status || titleMetaByKey.get(getScoreItemKey(item))?.status,
      getOriginalLanguage: (item) =>
        item.original_language ||
        titleMetaByKey.get(getScoreItemKey(item))?.originalLanguage,
      getVoteCount: (item) =>
        item.vote_count ?? titleMetaByKey.get(getScoreItemKey(item))?.voteCount,
    });
  }, [
    searchFiltered,
    advancedFilters,
    advancedYearBounds,
    userRatings,
    layoutImdbScores,
    layoutProvidersByItem,
    watchCounts,
    watchCountsReady,
    layoutTraktScores,
    titleMetaByKey, lang,
  ]);

  const sorted = useMemo(() => {
    const arr = [...filtered];
    if (sortBy === "title-asc") {
      return arr.sort((a, b) => {
        const titleA = (a.title || a.name || "").toLowerCase();
        const titleB = (b.title || b.name || "").toLowerCase();
        return titleA.localeCompare(titleB);
      });
    }
    if (sortBy === "title-desc") {
      return arr.sort((a, b) => {
        const titleA = (a.title || a.name || "").toLowerCase();
        const titleB = (b.title || b.name || "").toLowerCase();
        return titleB.localeCompare(titleA);
      });
    }
    if (sortBy === "rating-desc" || sortBy === "rating-asc") {
      const direction = sortBy === "rating-desc" ? "desc" : "asc";
      return arr.sort((a, b) =>
        compareImdbRatings(
          layoutImdbScores.get(getScoreItemKey(a)),
          layoutImdbScores.get(getScoreItemKey(b)),
          direction,
        ),
      );
    }
    if (sortBy === "added-desc") {
      // Most recent added first (lower index = more recent)
      return arr.sort((a, b) => (a._addedIndex || 0) - (b._addedIndex || 0));
    }
    if (sortBy === "added-asc") {
      // Oldest added first (higher index = older)
      return arr.sort((a, b) => (b._addedIndex || 0) - (a._addedIndex || 0));
    }
    return arr;
  }, [filtered, sortBy, layoutImdbScores]);

  // Plataformas: para agrupar por ellas o filtrar por disponibilidad. Al
  // filtrar se piden las de toda la búsqueda (no solo lo ya filtrado): un
  // título sin plataformas conocidas no pasa el filtro y nunca se pediría.
  const providerSourceItems = advancedNeeds.providers ? searchFiltered : sorted;
  useEffect(() => {
    if (
      (groupBy !== "provider" &&
        subGroupBy !== "provider" &&
        !advancedNeeds.providers) ||
      providerSourceItems.length === 0
    )
      return;

    let cancelled = false;

    const loadProviders = async () => {
      const cachedProviders = readProvidersCache();
      const providerMap = new Map(cachedProviders);

      const itemsToFetch = providerSourceItems.filter(
        (item) => !providerMap.has(getProviderMediaKey(item)),
      );

      if (cachedProviders.size > 0) {
        startTransition(() => setProvidersByItem(new Map(providerMap)));
      }

      if (itemsToFetch.length === 0) {
        setLoadingProviders(false);
        setProviderProgress(null);
        return;
      }

      setLoadingProviders(true);
      setProviderProgress({ done: 0, total: itemsToFetch.length });

      try {
        const plexIndexPromise = fetchPlexLibraryIndex();
        const batchSize = 12;

        for (let i = 0; i < itemsToFetch.length; i += batchSize) {
          if (cancelled) break;

          const batch = itemsToFetch.slice(i, i + batchSize);
          const providerResultsPromise = Promise.all(
            batch.map(async (item) => {
              const type = resolveItemType(item);
              const key = getProviderMediaKey(item);

              try {
                const data = await getWatchProviders(type, item.id, "ES");
                return { key, data };
              } catch (err) {
                console.warn(`Failed to fetch providers for ${key}:`, err);
                return { key, data: null };
              }
            }),
          );
          const [providerResults, plexIndex] = await Promise.all([
            providerResultsPromise,
            plexIndexPromise,
          ]);
          const results = providerResults.map(({ key, data }) => ({
            key,
            providers: getCanonicalProviders(
              data?.providers || [],
              plexIndex.has(key),
            ),
          }));

          results.forEach(({ key, providers }) => {
            providerMap.set(key, providers);
          });

          if (!cancelled) {
            const done = Math.min(i + batchSize, itemsToFetch.length);
            startTransition(() => {
              setProvidersByItem(new Map(providerMap));
              setProviderProgress({ done, total: itemsToFetch.length });
            });
            writeProvidersCache(providerMap);
            await new Promise((resolve) => setTimeout(resolve, 0));
          }
        }
      } finally {
        if (!cancelled) {
          setLoadingProviders(false);
          setProviderProgress(null);
        }
      }
    };

    loadProviders();

    return () => {
      cancelled = true;
    };
  }, [groupBy, subGroupBy, advancedNeeds.providers, providerSourceItems]);

  const stats = useMemo(() => {
    let movies = 0;
    let shows = 0;
    for (const item of filtered) {
      const type = item.media_type || (item.title ? "movie" : "tv");
      if (type === "movie") movies++;
      else shows++;
    }
    return { total: filtered.length, movies, shows };
  }, [filtered]);

  // Grouping logic (sin user_rating)
  const grouped = useMemo(() => {
    if (groupBy === "none") return null;

    const groups = new Map();
    const groupContext = {
      imdbScores: layoutImdbScores,
      traktScores: layoutTraktScores,
      providersByItem: layoutProvidersByItem,
      watchCounts,
    };

    for (const item of sorted) {
      const metas = buildWatchlistGroupMetas(item, groupBy, groupContext);
      for (const meta of metas) {
        if (!groups.has(meta.key)) {
          groups.set(meta.key, {
            key: meta.key,
            label: meta.label,
            items: [],
            stats: createWatchlistGroupStats(),
            subgroups: null,
          });
        }

        const group = groups.get(meta.key);
        group.items.push(item);
        addWatchlistGroupStats(
          group.stats,
          item,
          layoutImdbScores,
          layoutTraktScores,
          tmdbScores,
        );
      }
    }

    for (const group of groups.values()) {
      finalizeWatchlistGroupStats(group.stats);

      if (subGroupBy && subGroupBy !== "none") {
        if (isRatingGroupKey(subGroupBy)) {
          group.subgroups = buildSmartWatchlistRatingSubgroups(
            group.items,
            subGroupBy,
            groupContext,
          );
        } else {
          const subgroups = new Map();

          for (const item of group.items) {
            const [meta] = buildWatchlistGroupMetas(
              item,
              subGroupBy,
              groupContext,
            );
            if (!meta) continue;
            if (!subgroups.has(meta.key)) {
              subgroups.set(meta.key, {
                key: meta.key,
                label: meta.label,
                items: [],
              });
            }
            subgroups.get(meta.key).items.push(item);
          }

          group.subgroups = sortWatchlistGroups(
            Array.from(subgroups.values()),
            subGroupBy,
          );
        }
      }
    }

    return sortWatchlistGroups(Array.from(groups.values()), groupBy);
  }, [
    sorted,
    groupBy,
    subGroupBy,
    layoutImdbScores,
    layoutTraktScores,
    tmdbScores,
    layoutProvidersByItem,
    watchCounts,
    loadingProviders, lang,
  ]);

  // Anterior/Siguiente de la ficha recorre la página en el orden en que se
  // ve (orden, filtros y grupos), también las tarjetas aún sin montar.
  const detailsSequenceHrefs = useMemo(() => {
    const hrefOf = (item) =>
      `/details/${item.media_type || (item.title ? "movie" : "tv")}/${item.id}`;
    if (!grouped) return sorted.map(hrefOf);
    return grouped.flatMap((group) =>
      group.subgroups?.length
        ? group.subgroups.flatMap((subgroup) => subgroup.items.map(hrefOf))
        : group.items.map(hrefOf),
    );
  }, [grouped, sorted]);
  const detailsSequenceRef = useUserDetailsSequenceSource(detailsSequenceHrefs);

  const renderedSorted = useMemo(
    () => sorted.slice(0, renderLimit),
    [sorted, renderLimit],
  );
  // Firma del ORDEN visible (incluido el grupo de cada título): cuando cambia,
  // <FlipReorder> anima la recolocación de las tarjetas a la vista. No depende
  // de `renderLimit`: completar la lista por tandas no recoloca nada.
  const flipOrderKey = useMemo(() => {
    const keysOf = (list) => list.map(getScoreItemKey).join(",");
    if (!grouped) return keysOf(sorted);
    return grouped
      .map((group) =>
        group.subgroups?.length
          ? `${group.key}:${group.subgroups
              .map((subgroup) => `${subgroup.key}=${keysOf(subgroup.items)}`)
              .join(";")}`
          : `${group.key}:${keysOf(group.items)}`,
      )
      .join("|");
  }, [grouped, sorted]);

  // Un título puede pertenecer a varias plataformas (o géneros/subgrupos). El
  // límite incremental ha de contar cada tarjeta que se va a pintar, no solo
  // los títulos únicos, para que los grupos situados al final no queden vacíos.
  const renderableItemCount = useMemo(() => {
    if (!grouped) return sorted.length;
    return grouped.reduce((total, group) => {
      if (!group.subgroups?.length) return total + group.items.length;
      return (
        total +
        group.subgroups.reduce(
          (subgroupTotal, subgroup) => subgroupTotal + subgroup.items.length,
          0,
        )
      );
    }, 0);
  }, [grouped, sorted.length]);

  // Only start expanding the render window AFTER the entrance animation of the
  // first batch has finished, so growing the list never interrupts (and janks)
  // that animation or the navbar selector transition. Until then the page just
  // shows the first cards animating in, exactly like History / In-Progress.
  const [canExpandRender, setCanExpandRender] = useState(false);
  useEffect(() => {
    // Montar más tarjetas durante la entrada le quitaba fotogramas.
    if (pageEntry) return undefined;
    const t = window.setTimeout(() => setCanExpandRender(true), 450);
    return () => window.clearTimeout(t);
  }, [pageEntry]);

  // Grow the render window up to the full list during idle time, so the rest of
  // the cards appear shortly after the (cheap, fast) first paint.
  useEffect(() => {
    if (!canExpandRender || renderLimit >= renderableItemCount) return;
    const handle = scheduleWatchlistRenderChunk(() => {
      setRenderLimit((prev) =>
        Math.min(prev + WATCHLIST_RENDER_CHUNK_SIZE, renderableItemCount),
      );
    });
    return () => cancelWatchlistRenderChunk(handle);
  }, [canExpandRender, renderLimit, renderableItemCount]);

  // Lo anterior completa la lista sin prisa; si el usuario baja antes, las
  // tandas se adelantan para que el scroll no haga tope.
  const growRenderWindow = useCallback(() => {
    setRenderLimit((prev) =>
      Math.min(prev + WATCHLIST_RENDER_CHUNK_SIZE, renderableItemCount),
    );
  }, [renderableItemCount]);
  const renderEndRef = useRenderAhead({
    hasMore: renderLimit < renderableItemCount,
    limit: renderLimit,
    grow: growRenderWindow,
  });

  const groupSectionRefs = useRef(new Map());
  const forcedStickyTimerRef = useRef(null);
  const [forcedStickyGroupKey, setForcedStickyGroupKey] = useState(null);

  useEffect(() => {
    return () => {
      if (forcedStickyTimerRef.current) {
        window.clearTimeout(forcedStickyTimerRef.current);
      }
    };
  }, []);

  const setGroupSectionRef = useCallback((key, node) => {
    if (!key) return;
    if (node) groupSectionRefs.current.set(key, node);
    else groupSectionRefs.current.delete(key);
  }, []);

  const scrollGroupIntoStickyPosition = useCallback((groupKey) => {
    if (typeof window === "undefined" || window.innerWidth < 1024) return;

    const target = groupSectionRefs.current.get(groupKey);
    if (!target) return;

    const divider = target.querySelector("[data-group-divider]");
    const targetRect = target.getBoundingClientRect();
    const targetTop = window.scrollY + targetRect.top;
    const dividerMarginTop = divider
      ? Number.parseFloat(window.getComputedStyle(divider).marginTop) || 0
      : 0;
    // El punto de acople sale del CSS: en móvil depende de la altura de la
    // barra superior (zona segura, app de Android sin barra de estado).
    const stickyTop = divider
      ? Number.parseFloat(window.getComputedStyle(divider).top) || 108
      : window.innerWidth >= 1024 ? 136 : 108;
    const activationBias = 4;

    setForcedStickyGroupKey(groupKey);
    if (forcedStickyTimerRef.current) {
      window.clearTimeout(forcedStickyTimerRef.current);
    }
    forcedStickyTimerRef.current = window.setTimeout(() => {
      setForcedStickyGroupKey((currentKey) =>
        currentKey === groupKey ? null : currentKey,
      );
      forcedStickyTimerRef.current = null;
    }, 900);

    window.scrollTo({
      top: Math.max(
        0,
        targetTop + dividerMarginTop - stickyTop + activationBias,
      ),
      behavior: "smooth",
    });
  }, []);

  const scrollToNextGroup = useCallback(
    (currentKey) => {
      if (typeof window === "undefined" || window.innerWidth < 1024) return;
      if (!grouped?.length) return;

      const currentIndex = grouped.findIndex(
        (group) => group.key === currentKey,
      );
      const nextGroup = grouped[currentIndex + 1];
      if (!nextGroup) return;

      scrollGroupIntoStickyPosition(nextGroup.key);
    },
    [grouped, scrollGroupIntoStickyPosition],
  );

  const scrollToPreviousGroup = useCallback(
    (currentKey) => {
      if (typeof window === "undefined" || window.innerWidth < 1024) return;
      if (!grouped?.length) return;

      const currentIndex = grouped.findIndex(
        (group) => group.key === currentKey,
      );
      const previousGroup = grouped[currentIndex - 1];
      if (!previousGroup) return;

      scrollGroupIntoStickyPosition(previousGroup.key);
    },
    [grouped, scrollGroupIntoStickyPosition],
  );

  // Progreso de los datos que necesita la agrupación elegida (menú «Agrupar»).
  const groupingProgressByKey = {
    provider: loadingProviders ? providerProgress : null,
    imdb_rating: loadingImdb ? imdbProgress : null,
    trakt_rating: loadingTrakt ? traktProgress : null,
  };
  // Cada botón («Agrupar», «Subagrupar») lleva el progreso de lo suyo.
  const groupProgress =
    groupBy === "none" ? null : groupingProgressByKey[groupBy] || null;
  const subGroupProgress =
    groupBy === "none" || !subGroupBy || subGroupBy === "none"
      ? null
      : groupingProgressByKey[subGroupBy] || null;

  const scoreLoadingLabel =
    loadingImdb && loadingTrakt
      ? tr("Actualizando puntuaciones de IMDb y Trakt...")
      : loadingImdb
        ? tr("Actualizando puntuaciones de IMDb...")
        : tr("Actualizando puntuaciones de Trakt...");

  const getMediaKey = (item) => `${resolveItemType(item)}-${item.id}`;
  const getItemsGridClass = (withTopMargin = false) => {
    const hoverBleedSpace = withTopMargin
      ? " -mx-3 overflow-visible px-3 pb-6 lg:-mx-5 lg:px-5 lg:pb-8"
      : "";
    if (viewMode === "list") {
      return `grid grid-cols-1 xl:grid-cols-2 gap-4${withTopMargin ? " mt-3" : ""}${hoverBleedSpace}`;
    }
    if (viewMode === "compact") {
      const compactCols =
        imageMode === "backdrop"
          ? "grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 xl:grid-cols-4"
          : "grid-cols-4 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-7 xl:grid-cols-8";
      return `grid gap-2 ${compactCols}${withTopMargin ? " mt-3" : ""}${hoverBleedSpace}`;
    }
    const gridCols =
      imageMode === "backdrop"
        ? "grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-3 xl:grid-cols-3"
        : "grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-6";
    return `grid gap-3 ${gridCols}${withTopMargin ? " mt-3" : ""}${hoverBleedSpace}`;
  };

  // Nº de tarjetas a animar a la entrada = las que caben en pantalla en la vista
  // actual (mismas columnas que la rejilla). Sustituye al tope fijo de 24.
  const entranceVisibleCount = estimateUserPageEntranceCount({ viewMode, imageMode });

  if (!hydrated && !paintsBackNavigationSnapshot) {
    return <div className="min-h-screen bg-black" />;
  }

  if ((!session || !account) && !(paintsBackNavigationSnapshot && !hydrated)) {
    return (
      <LoginRequiredScreen
        theme="blue"
        eyebrow={tr("POR VER")}
        title={tr("Pendientes")}
        description={tr("Títulos guardados para ver más tarde.")}
        message={tr("Inicia sesión para ver y gestionar tu lista de títulos pendientes.")}
        next="/watchlist"
      />
    );
  }

  return (
    <div className="min-h-screen bg-black text-zinc-100 font-sans selection:bg-blue-500/30">
      <UserPageBackdrop variant="watchlist" />

      <div
        ref={detailsSequenceRef}
        data-user-details-sequence
        className="relative z-10 max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-8 sm:pt-8 lg:py-12"
      >
        {/* Header */}
        <header ref={headerRef} className={`mb-6 sm:mb-10${pageEntry ? " sv-section-header-in" : ""}`}>
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
            <UserPageHeading
              eyebrow={tr("POR VER")}
              title={tr("Pendientes")}
              accent="blue"
              animate={pageEntry && !reduceMotion}
              description={tr("Títulos guardados para ver más tarde.")}
              actions={
                <div className="flex items-center gap-2">
                  <div
                    className={pageEntry ? "sv-section-action-in" : undefined}
                    style={pageEntry ? { "--sv-enter-delay": "300ms" } : undefined}
                  >
                    <LiquidButton
                      onClick={() => window.location.reload()}
                      disabled={loading}
                      loading={loading}
                      activeColor="blue"
                      groupId="watchlist-header-actions"
                      title={tr("Sincronizar lista")}
                      liquidGlass
                    >
                      <RotateCcw
                        className={`w-5 h-5 ${loading ? "animate-spin" : ""}`}
                      />
                    </LiquidButton>
                  </div>

                  <div
                    className={pageEntry ? "sv-section-action-in" : undefined}
                    style={pageEntry ? { "--sv-enter-delay": "400ms" } : undefined}
                  >
                    <LiquidButton
                      onClick={() => setShowLogoutModal(true)}
                      disabled={loading || logoutLoading}
                      loading={loading || logoutLoading}
                      activeColor="red"
                      groupId="watchlist-header-actions"
                      title={tr("Cerrar sesión")}
                      aria-label={tr("Cerrar sesión")}
                      liquidGlass
                      className="!text-red-400 hover:!text-red-300"
                    >
                      <LogOut className="w-5 h-5" />
                    </LiquidButton>
                    <LogoutConfirmModal
                      open={showLogoutModal}
                      onClose={() => setShowLogoutModal(false)}
                      onBeforeLogout={prepareTmdbLogout}
                    />
                  </div>
                </div>
              }
            />

              <div
                className={`flex gap-2 md:gap-4 w-full lg:w-auto justify-center lg:justify-end${pageEntry ? " sv-section-stats-in" : ""}`}
              >
                <div
                  className={`min-w-0 flex-1 lg:flex-none${pageEntry ? " sv-section-stat-in" : ""}`}
                  style={pageEntry ? { "--sv-enter-delay": "500ms" } : undefined}
                >
                  <PageStatCard
                    loading={loading}
                    label="Total"
                    value={stats.total}
                    icon={Bookmark}
                    colorClass="text-blue-400"
                    iconClassName="fill-blue-400"
                  />
                </div>
                <div
                  className={`min-w-0 flex-1 lg:flex-none${pageEntry ? " sv-section-stat-in" : ""}`}
                  style={pageEntry ? { "--sv-enter-delay": "600ms" } : undefined}
                >
                  <PageStatCard
                    loading={loading}
                    label={tr("Películas")}
                    value={stats.movies}
                    icon={Film}
                    colorClass="text-sky-400"
                  />
                </div>
                <div
                  className={`min-w-0 flex-1 lg:flex-none${pageEntry ? " sv-section-stat-in" : ""}`}
                  style={pageEntry ? { "--sv-enter-delay": "700ms" } : undefined}
                >
                  <PageStatCard
                    loading={loading}
                    label={tr("Series")}
                    value={stats.shows}
                    icon={TvGlyph}
                    colorClass="text-purple-400"
                    iconClassName="text-purple-400"
                  />
                </div>
              </div>
          </div>
        </header>

        {/* Filters */}
        <div
          ref={filtersRef}
          data-menu-pinned={filtersPinned}
          data-grouped={groupBy !== "none" ? "" : undefined}
          data-sv-pinned-bar
          className={`${pageEntry ? "sv-section-toolbar-in " : ""}sticky top-[var(--sv-page-sticky-top)] z-[70] space-y-1 ${isBackNav ? "transition-none" : "transition-all duration-300"} sm:top-[calc(5rem+var(--sv-safe-top,0px))] ${
            // Con agrupación, el margen de la primera cabecera se funde con
            // este (colapso de márgenes): el hueco hasta ella es solo este.
            groupBy === "none" ? "mb-6 sm:mb-5 lg:mb-6" : "mb-2 sm:mb-3"
          }`}
        >
          {/* Mobile: search + toggle */}
          <div className="relative z-10 flex gap-2 lg:hidden">
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-blue-500 z-10 pointer-events-none" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={tr("Buscar...")}
                className="w-full h-11 rounded-2xl pl-10 pr-10 py-2.5 text-sm transition-all focus:outline-none focus:ring-2 focus:ring-blue-500/50 placeholder:text-zinc-400 bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg text-white"
              />
              {q && (
                <button
                  onClick={() => setQ("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 hover:bg-white/10 rounded-md transition-colors"
                >
                  <X className="w-3.5 h-3.5 text-zinc-400 hover:text-white" />
                </button>
              )}
            </div>
            <FilterPresetsTrigger controller={presetsSheet} accent="blue" />
            <OptionsSheetTrigger
              controller={filtersSheet}
              aria-label={tr("Filtros y vista")}
              className={(open) =>
                `relative h-11 w-11 shrink-0 flex items-center justify-center rounded-2xl transition-all bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg ${
                open
                  ? "text-blue-400 shadow-[0_0_15px_rgba(59,130,246,0.3)]"
                  : "text-zinc-200 hover:bg-black/30"
              }`
              }
            >
              <SlidersHorizontal className="w-4 h-4 text-[#3b82f6]" />
              {activeAdvancedFilters.length ? (
                <span className="absolute -right-1 -top-1">
                  <AdvancedFiltersBadge
                    count={activeAdvancedFilters.length}
                    accent="blue"
                  />
                </span>
              ) : null}
            </OptionsSheetTrigger>
          </div>

          <ControlledOptionsSheet
            controller={filtersSheet}
            accent="blue"
            headerAction={
              <AdvancedFiltersSheetButton
                count={activeAdvancedFilters.length}
                accent="blue"
                onClick={() => {
                  filtersSheet.close();
                  advancedSheet.open();
                }}
              />
            }
          >
            <InlineDropdown
              label={tr("Tipo")}
              valueLabel={
                typeFilter === "all"
                  ? tr("Todo")
                  : typeFilter === "movies"
                    ? tr("Películas")
                    : tr("Series")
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
                    {tr("Todo")}
                  </DropdownItem>
                  <DropdownItem
                    active={typeFilter === "movies"}
                    onClick={() => {
                      setTypeFilter("movies");
                      close();
                    }}
                  >
                    {tr("Películas")}
                  </DropdownItem>
                  <DropdownItem
                    active={typeFilter === "shows"}
                    onClick={() => {
                      setTypeFilter("shows");
                      close();
                    }}
                  >
                    {tr("Series")}
                  </DropdownItem>
                </>
              )}
            </InlineDropdown>
            <InlineDropdown
              label={tr("Orden")}
              valueLabel={
                sortBy === "title-asc"
                  ? "A-Z"
                  : sortBy === "title-desc"
                    ? "Z-A"
                    : sortBy === "rating-desc"
                      ? tr("Mejor")
                      : sortBy === "rating-asc"
                        ? tr("Peor")
                        : sortBy === "added-desc"
                          ? tr("Reciente")
                          : sortBy === "added-asc"
                            ? tr("Antiguo")
                            : "A-Z"
              }
              icon={ArrowUpDown}
            >
              {({ close }) => (
                <>
                  <DropdownItem
                    active={sortBy === "title-asc"}
                    onClick={() => {
                      setSortBy("title-asc");
                      close();
                    }}
                  >
                    {tr("Título A-Z")}
                  </DropdownItem>
                  <DropdownItem
                    active={sortBy === "title-desc"}
                    onClick={() => {
                      setSortBy("title-desc");
                      close();
                    }}
                  >
                    {tr("Título Z-A")}
                  </DropdownItem>
                  <DropdownItem
                    active={sortBy === "rating-desc"}
                    onClick={() => {
                      setSortBy("rating-desc");
                      close();
                    }}
                  >
                    {tr("Valoración ↓")}
                  </DropdownItem>
                  <DropdownItem
                    active={sortBy === "rating-asc"}
                    onClick={() => {
                      setSortBy("rating-asc");
                      close();
                    }}
                  >
                    {tr("Valoración ↑")}
                  </DropdownItem>
                  <DropdownItem
                    active={sortBy === "added-desc"}
                    onClick={() => {
                      setSortBy("added-desc");
                      close();
                    }}
                  >
                    {tr("Añadido reciente")}
                  </DropdownItem>
                  <DropdownItem
                    active={sortBy === "added-asc"}
                    onClick={() => {
                      setSortBy("added-asc");
                      close();
                    }}
                  >
                    {tr("Añadido antiguo")}
                  </DropdownItem>
                </>
              )}
            </InlineDropdown>
            <InlineDropdown
              label={tr("Agrupar")}
              valueLabel={getGroupingValueLabel(groupBy)}
              mobileValueLabel={getCompactGroupingValueLabel(groupBy)}
              compactMobile
              icon={Layers3}
              progress={groupProgress}
            >
              {({ close }) => (
                <GroupingDropdownContent
                  groupBy={groupBy}
                  onGroupChange={handleGroupChange}
                  close={close}
                  progressByKey={groupingProgressByKey}
                />
              )}
            </InlineDropdown>
            {/* Solo con una agrupación puesta. */}
            <InlineDropdown
              label={tr("Subagrupar")}
              valueLabel={getSubGroupingValueLabel(subGroupBy)}
              mobileValueLabel={getCompactSubGroupingValueLabel(subGroupBy)}
              compactMobile
              icon={ListTree}
              progress={subGroupProgress}
              collapsed={groupBy === "none"}
            >
              {({ close }) => (
                <SubGroupingDropdownContent
                  groupBy={groupBy}
                  subGroupBy={subGroupBy}
                  onSubGroupChange={handleSubGroupChange}
                  close={close}
                  progressByKey={groupingProgressByKey}
                />
              )}
            </InlineDropdown>
            <SheetOptionGroup label={tr("Vista")} icon={LayoutGrid}>
              <SheetOption icon={List} active={viewMode === "list"} onClick={() => setViewMode("list")}>
                {tr("Lista")}
              </SheetOption>
              <SheetOption icon={Grid2X2} active={viewMode === "compact"} onClick={() => setViewMode("compact")}>
                {tr("Compacta")}
              </SheetOption>
              <SheetOption icon={LayoutGrid} active={viewMode === "grid"} onClick={() => setViewMode("grid")}>
                {tr("Cuadrícula")}
              </SheetOption>
            </SheetOptionGroup>
            <ImageModeSheetGroup value={imageMode} onChange={setImageMode} />
          </ControlledOptionsSheet>

          {/* Desktop: Single row */}
          <div ref={toolbarSearchFitRef} className="sv-page-toolbar relative z-10 hidden lg:flex gap-3">
            <div className="sv-page-toolbar-search relative flex-1">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-blue-500 z-10 pointer-events-none" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={tr("Buscar por título...")}
                className="w-full h-11 rounded-2xl pl-10 pr-10 py-2.5 text-sm transition-all focus:outline-none focus:ring-2 focus:ring-blue-500/50 placeholder:text-zinc-400 bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg text-white"
              />
              {q && (
                <button
                  onClick={() => setQ("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 hover:bg-white/10 rounded-md transition-colors"
                >
                  <X className="w-3.5 h-3.5 text-zinc-400 hover:text-white" />
                </button>
              )}
            </div>

            <InlineDropdown
              label={tr("Tipo")}
              valueLabel={
                typeFilter === "all"
                  ? tr("Todo")
                  : typeFilter === "movies"
                    ? tr("Películas")
                    : tr("Series")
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
                    {tr("Todo")}
                  </DropdownItem>
                  <DropdownItem
                    active={typeFilter === "movies"}
                    onClick={() => {
                      setTypeFilter("movies");
                      close();
                    }}
                  >
                    {tr("Películas")}
                  </DropdownItem>
                  <DropdownItem
                    active={typeFilter === "shows"}
                    onClick={() => {
                      setTypeFilter("shows");
                      close();
                    }}
                  >
                    {tr("Series")}
                  </DropdownItem>
                </>
              )}
            </InlineDropdown>

            <InlineDropdown
              label={tr("Ordenar")}
              valueLabel={
                sortBy === "title-asc"
                  ? "A-Z"
                  : sortBy === "title-desc"
                    ? "Z-A"
                    : sortBy === "rating-desc"
                      ? tr("Mejor valorado")
                      : sortBy === "rating-asc"
                        ? tr("Peor valorado")
                        : sortBy === "added-desc"
                          ? tr("Añadido reciente")
                          : sortBy === "added-asc"
                            ? tr("Añadido antiguo")
                            : "A-Z"
              }
              icon={ArrowUpDown}
            >
              {({ close }) => (
                <>
                  <DropdownItem
                    active={sortBy === "title-asc"}
                    onClick={() => {
                      setSortBy("title-asc");
                      close();
                    }}
                  >
                    {tr("Título A-Z")}
                  </DropdownItem>
                  <DropdownItem
                    active={sortBy === "title-desc"}
                    onClick={() => {
                      setSortBy("title-desc");
                      close();
                    }}
                  >
                    {tr("Título Z-A")}
                  </DropdownItem>
                  <DropdownItem
                    active={sortBy === "rating-desc"}
                    onClick={() => {
                      setSortBy("rating-desc");
                      close();
                    }}
                  >
                    {tr("Valoración más alta")}
                  </DropdownItem>
                  <DropdownItem
                    active={sortBy === "rating-asc"}
                    onClick={() => {
                      setSortBy("rating-asc");
                      close();
                    }}
                  >
                    {tr("Valoración más baja")}
                  </DropdownItem>
                  <DropdownItem
                    active={sortBy === "added-desc"}
                    onClick={() => {
                      setSortBy("added-desc");
                      close();
                    }}
                  >
                    {tr("Añadido reciente")}
                  </DropdownItem>
                  <DropdownItem
                    active={sortBy === "added-asc"}
                    onClick={() => {
                      setSortBy("added-asc");
                      close();
                    }}
                  >
                    {tr("Añadido antiguo")}
                  </DropdownItem>
                </>
              )}
            </InlineDropdown>

            <InlineDropdown
              label={tr("Agrupar")}
              valueLabel={getGroupingValueLabel(groupBy)}
              mobileValueLabel={getCompactGroupingValueLabel(groupBy)}
              compactMobile
              icon={Layers3}
              progress={groupProgress}
            >
              {({ close }) => (
                <GroupingDropdownContent
                  groupBy={groupBy}
                  onGroupChange={handleGroupChange}
                  close={close}
                  progressByKey={groupingProgressByKey}
                />
              )}
            </InlineDropdown>
            {/* Solo con una agrupación puesta. */}
            <InlineDropdown
              label={tr("Subagrupar")}
              valueLabel={getSubGroupingValueLabel(subGroupBy)}
              mobileValueLabel={getCompactSubGroupingValueLabel(subGroupBy)}
              compactMobile
              icon={ListTree}
              progress={subGroupProgress}
              collapsed={groupBy === "none"}
            >
              {({ close }) => (
                <SubGroupingDropdownContent
                  groupBy={groupBy}
                  subGroupBy={subGroupBy}
                  onSubGroupChange={handleSubGroupChange}
                  close={close}
                  progressByKey={groupingProgressByKey}
                />
              )}
            </InlineDropdown>

            <AdvancedFiltersButton
              controller={advancedSheet}
              count={activeAdvancedFilters.length}
              accent="blue"
            />
            <FilterPresetsButton controller={presetsSheet} accent="blue" />

            <div className="flex rounded-2xl p-1 h-11 items-center shrink-0 bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg">
              <button
                onClick={() => setViewMode("list")}
                className={`sv-optical px-3 h-full rounded-xl text-sm font-bold transition-all flex items-center gap-2 ${
                  viewMode === "list"
                    ? "bg-gradient-to-br from-blue-500 to-blue-600 text-white shadow-lg shadow-blue-500/20"
                    : "text-zinc-400 hover:text-white hover:bg-white/10"
                }`}
              >
                <List className="w-4 h-4" />
              </button>
              <button
                onClick={() => setViewMode("compact")}
                className={`px-3 h-full rounded-xl text-sm font-bold transition-all flex items-center gap-2 ${
                  viewMode === "compact"
                    ? "bg-gradient-to-br from-blue-500 to-blue-600 text-white shadow-lg shadow-blue-500/20"
                    : "text-zinc-400 hover:text-white hover:bg-white/10"
                }`}
              >
                <Grid2X2 className="w-4 h-4" />
              </button>
              <button
                onClick={() => setViewMode("grid")}
                className={`px-3 h-full rounded-xl text-sm font-bold transition-all flex items-center gap-2 ${
                  viewMode === "grid"
                    ? "bg-gradient-to-br from-blue-500 to-blue-600 text-white shadow-lg shadow-blue-500/20"
                    : "text-zinc-400 hover:text-white hover:bg-white/10"
                }`}
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
            </div>

            <div className="flex rounded-2xl p-1 h-11 items-center shrink-0 bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg">
              <button
                onClick={() => setImageMode("poster")}
                className={`px-3 h-full rounded-xl text-sm font-bold transition-all flex items-center gap-2 ${
                  imageMode === "poster"
                    ? "bg-gradient-to-br from-blue-500 to-blue-600 text-white shadow-lg shadow-blue-500/20"
                    : "text-zinc-400 hover:text-white hover:bg-white/10"
                }`}
              >
                <Film className="w-4 h-4" />
              </button>
              <button
                onClick={() => setImageMode("backdrop")}
                className={`sv-optical px-3 h-full rounded-xl text-sm font-bold transition-all flex items-center gap-2 ${
                  imageMode === "backdrop"
                    ? "bg-gradient-to-br from-blue-500 to-blue-600 text-white shadow-lg shadow-blue-500/20"
                    : "text-zinc-400 hover:text-white hover:bg-white/10"
                }`}
              >
                <MonitorPlay className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        <AdvancedFiltersPanel
          controller={advancedSheet}
          accent="blue"
          activeFilters={activeAdvancedFilters}
          resultCount={loading ? null : filtered.length}
          filters={advancedFilters}
          onChange={setAdvancedFilters}
          {...advancedGroupProps}
        />
        <FilterPresetsPanel
          controller={presetsSheet}
          advancedSheet={advancedSheet}
          advancedGroupProps={advancedGroupProps}
          page="watchlist"
          accent="blue"
          fields={{
            typeFilter: { label: tr("Tipo"), options: { all: tr("Todo"), movies: tr("Películas"), shows: tr("Series") }, fallback: "all", value: typeFilter, set: setTypeFilter },
            sortBy: { label: tr("Orden"), options: { "added-desc": tr("Añadido reciente"), "added-asc": tr("Añadido antiguo"), "title-asc": tr("Título A-Z"), "title-desc": tr("Título Z-A"), "rating-desc": tr("Valoración ↓"), "rating-asc": tr("Valoración ↑") }, fallback: "added-desc", value: sortBy, set: setSortBy },
            groupBy: { label: tr("Agrupar"), options: Object.fromEntries(WATCHLIST_GROUP_OPTIONS.map((option) => [option.key, option.label])), fallback: "none", value: groupBy, set: setGroupBy },
            subGroupBy: { label: tr("Subagrupar"), options: Object.fromEntries(WATCHLIST_GROUP_OPTIONS.map((option) => [option.key, option.label])), fallback: "none", value: subGroupBy, set: setSubGroupBy },
            viewMode: { label: tr("Modo de vista"), options: { list: tr("Lista"), compact: tr("Compacta"), grid: tr("Cuadrícula") }, fallback: "compact", value: viewMode, set: setViewMode },
            imageMode: { label: tr("Imagen"), options: { poster: tr("Portada"), backdrop: tr("Fondo") }, fallback: "poster", value: imageMode, set: setImageMode },
            advanced: { advanced: true, value: advancedFilters, set: setAdvancedFilters },
          }}
        />

        {/* Scores load silently in background - no loading indicator */}

        {/* Content */}
        {loading ? null : sorted.length === 0 ? (
          <motion.div
            className="py-24 text-center border border-dashed border-zinc-800 rounded-3xl bg-zinc-900/20"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.4 }}
          >
            <Bookmark className="w-16 h-16 text-zinc-800 mx-auto mb-4" />
            <p className="text-zinc-500 font-medium">
              {tr("No se encontraron títulos.")}
            </p>
            {q && (
              <button
                onClick={() => setQ("")}
                className="mt-4 text-blue-500 text-sm font-bold hover:underline"
              >
                {tr("Limpiar búsqueda")}
              </button>
            )}
            {activeAdvancedFilters.length > 0 && (
              <button
                onClick={() =>
                  setAdvancedFilters(createDefaultAdvancedFilters())
                }
                className="mt-4 ml-4 text-blue-500 text-sm font-bold hover:underline"
              >
                {tr("Quitar filtros avanzados")}
              </button>
            )}
          </motion.div>
        ) : grouped ? (
          // Grouped view
          <FlipReorder
            className="space-y-8"
            orderKey={flipOrderKey}
            itemSelector="[data-watchlist-card]"
            disabled={freezeOrder}
          >
            {(() => {
              let globalCardIndex = 0;
              return grouped.map((group, groupIndex) => (
                <div
                  key={group.key}
                  ref={(node) => setGroupSectionRef(group.key, node)}
                  className={`overflow-visible scroll-mt-[148px]${pageEntry ? " sv-section-group-in" : ""}`}
                  // Solo en la entrada de la página: al volver de una ficha, la
                  // lista aparece tal y como estaba.
                  style={pageEntry ? { "--sv-enter-delay": `${groupIndex * 100}ms` } : undefined}
                >
                  <GroupDivider
                    title={group.label}
                    count={group.items.length}
                    total={sorted.length}
                    stats={group.stats}
                    groupBy={groupBy}
                    forceSticky={forcedStickyGroupKey === group.key}
                    disableStickyAnimation={forcedStickyGroupKey === group.key}
                    hasPreviousGroup={groupIndex > 0}
                    hasNextGroup={groupIndex < grouped.length - 1}
                    onPreviousGroup={() => scrollToPreviousGroup(group.key)}
                    onNextGroup={() => scrollToNextGroup(group.key)}
                    onDemand={getGroupOnDemand(
                      group.key,
                      group.items,
                      {
                        imdb: group.stats.imdb.missing,
                        trakt: group.stats.trakt.missing,
                        tmdb: group.stats.tmdb.missing,
                      },
                      { tmdb: watchlistHasTmdbVote },
                    )}
                  />
                  {group.subgroups?.length ? (
                    <div className="">
                      {group.subgroups.map((subgroup) => (
                        <div
                          key={`${group.key}-${subgroup.key}`}
                          className="space-y-1 overflow-visible"
                        >
                          <SubGroupDivider
                            title={subgroup.label}
                            count={subgroup.items.length}
                          />
                          <div
                            key={`subgroup-grid-${group.key}-${subgroup.key}-${viewMode}-${imageMode}`}
                            className={getItemsGridClass(true)}
                          >
                            {subgroup.items.map((item, idx) => {
                              const currentGlobalIdx = globalCardIndex++;
                              if (currentGlobalIdx >= renderLimit) return null;
                              return (
                                <WatchlistCard
                                  key={getMediaKey(item)}
                                  item={item}
                                  index={currentGlobalIdx}
                                  totalItems={sorted.length}
                                  animateWithin={entranceVisibleCount}
                                  viewMode={viewMode}
                                  imageMode={imageMode}
                                  imdbScore={imdbScores.get(
                                    getScoreItemKey(item),
                                  )}
                                />
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div
                      key={`group-grid-${group.key}-${viewMode}-${imageMode}`}
                      className={getItemsGridClass(true)}
                    >
                      {group.items.map((item, idx) => {
                        const currentGlobalIdx = globalCardIndex++;
                        if (currentGlobalIdx >= renderLimit) return null;
                        return (
                          <WatchlistCard
                            key={getMediaKey(item)}
                            item={item}
                            index={currentGlobalIdx}
                            totalItems={sorted.length}
                            animateWithin={entranceVisibleCount}
                            viewMode={viewMode}
                            imageMode={imageMode}
                            imdbScore={imdbScores.get(getScoreItemKey(item))}
                          />
                        );
                      })}
                    </div>
                  )}
                </div>
              ));
            })()}
          </FlipReorder>
        ) : (
          <FlipReorder
            key={`flat-grid-${viewMode}-${imageMode}`}
            className={getItemsGridClass(false)}
            orderKey={flipOrderKey}
            itemSelector="[data-watchlist-card]"
            disabled={freezeOrder}
          >
            {renderedSorted.map((item, idx) => (
              <WatchlistCard
                key={getMediaKey(item)}
                item={item}
                index={idx}
                totalItems={sorted.length}
                animateWithin={entranceVisibleCount}
                viewMode={viewMode}
                imageMode={imageMode}
                imdbScore={imdbScores.get(getScoreItemKey(item))}
              />
            ))}
          </FlipReorder>
        )}
        <div ref={renderEndRef} aria-hidden="true" />
      </div>
    </div>
  );
}
