"use client";

import { memo, startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useDrawerWidth } from "@/lib/ui/drawerWidthVar";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import Link from "next/link";
import DropdownPresence from "@/components/ui/DropdownPresence";
import OptimizedImage from "@/components/ui/OptimizedImage";
import Avatar from "@/components/ui/Avatar";
import {
  BookmarkPlus,
  Check,
  ChevronDown,
  ChevronRight,
  Eye,
  Filter,
  Grid2X2,
  Heart,
  Image,
  ImageOff,
  LayoutGrid,
  Layers,
  Layers3,
  List,
  MonitorPlay,
  ListPlus,
  Loader2,
  MessageSquare,
  Search,
  SlidersHorizontal,
  ArrowUpDown,
  UserPlus,
  X,
  ListVideo,
  ListTree,
} from "lucide-react";
import MenuCheckMark from "@/components/ui/MenuCheckMark";
import ListShowcaseCard, { listShowcasePosterUrls } from "@/components/lists/ListShowcaseCard";
import { requestListArtwork } from "@/lib/tmdb/artworkBatch";
import { useOwnCardPostersVersion } from "@/lib/hooks/useOwnCardPoster";
import { getListDetails } from "@/lib/api/backendLists";
import { enrichListPreviewArtwork } from "@/lib/lists/previewArtwork";
import ActivityBackdropImage from "@/components/social/ActivityBackdropImage";
import { hasActivityBackdropArtwork, isPortraitActivity, isUserActivity } from "@/lib/profile/activityBackdrops";
import MemberRow from "@/components/social/MemberRow";
import PosterTile from "@/components/social/PosterTile";
import Stars from "@/components/social/Stars";
import { ActivityMarksLine } from "@/components/social/PersonActivity";
import ReviewQuote from "@/components/social/ReviewQuote";
import ActivityDate from "@/components/social/ActivityDate";
import { formatScore } from "@/lib/details/followingActivity";
import { mergeContiguousTitleEvents, titleActivityMarks, titleActivityTargetLabel } from "@/lib/social/activityMerge";
import { titleStateKey, useViewerTitleStates } from "@/components/social/useViewerTitleStates";
import { useIsHistoryNavigation } from "@/lib/hooks/useIsHistoryNavigation";
import {
  alignedProfilePageLimit,
  initialProfileRenderLimit,
  nextProfileRenderLimit,
  profileSectionNeedsAllItems,
  windowProfileGroups,
} from "@/lib/profile/sectionRenderWindow";
import { useAuth } from "@/context/AuthContext";
import usePreviewOpen from "@/components/preview/usePreviewOpen";
import useModalGuard from "@/hooks/useModalGuard";
import usePageToolbarSearchFit from "@/hooks/usePageToolbarSearchFit";
import useCardEntrance from "@/hooks/useCardEntrance";
import useLayoutThrottledValue from "@/hooks/useLayoutThrottledValue";
import FlipReorder from "@/components/ui/FlipReorder";
import { profileFlipOrderKey, settledFlipOrderKey, uniqueCardKeys } from "@/lib/profile/profileCardOrder";
import usePixelSnappedTop from "@/hooks/usePixelSnappedTop";
import { LIQUID_GLASS_PANEL } from "@/lib/ui/liquidGlass";
import { profileSectionCacheKey } from "@/lib/profile/sectionCache";
import { isServerReachable } from "@/lib/offline/client";
import {
  formatActivityRatingTarget,
  getActivityDetailsHref,
} from "@/lib/profile/activityRatingTarget";
import { dedupeActivityItems } from "@/lib/profile/activityItems";
import {
  activityActionKey,
  hasTargetActivity,
  isFollowActivity,
  isLikeActivity,
  likeTargetHref,
  likeTargetName,
  likeVerb,
  targetActivitySummary,
} from "@/lib/profile/activityLikes";
import {
  filterPendingHistoryRemovals,
  getPendingListChanges,
  getPendingHistoryRemovals,
  mergeFreshDiaryItems,
  mergeFreshProfileListItems,
  mergePendingProfileListItems,
  prunePendingListChanges,
  pendingItemKey,
} from "@/lib/userLists/pendingListAdditions";
import { LIST_CHANGED_EVENT } from "@/lib/userLists/optimisticListCache";
import { ControlledOptionsSheet, SheetOption, SheetOptionCollapse, SheetOptionGroup, useInOptionsSheet, useOptionsSheetOpen } from "@/components/ui/MobileOptionsSheet";
import { ImageModeSegmented, ImageModeSheetGroup } from "@/components/ui/ImageModeSelector";
import {
  AdvancedFiltersBadge,
  AdvancedFiltersButton,
  AdvancedFiltersPanel,
  AdvancedFiltersSheetButton,
} from "@/components/userLists/AdvancedFilters";
import useProfileAdvancedFilters from "./useProfileAdvancedFilters";
import {
  FAVORITES_GROUP_OPTIONS,
  FAVORITES_SORT_OPTIONS,
  VIEWER_GROUP_KEYS,
  VIEWER_SORT_KEYS,
  WATCHLIST_GROUP_OPTIONS,
  WATCHLIST_SORT_OPTIONS,
  buildTitleGroups,
} from "@/lib/userLists/titleGrouping";
import { compareImdbRatings } from "@/lib/userLists/imdbRatingSort";
import { normalizeSearchText, titleMatchesQuery } from "@/lib/search/titleMatching";
import { useTitleNameSearch } from "@/lib/search/useTitleNameSearch";
import useOwnCardPoster from "@/lib/hooks/useOwnCardPoster";
import { LIST_ROW_SURFACE, LIST_ROW_SURFACE_HOVER } from "@/lib/ui/listRowSurface";
import { ROW_PRIMARY_CLASS, ROW_PRIMARY_PROPS, openRowPrimary } from "@/lib/ui/rowPrimaryClick";
import { activeLocale, tr } from "@/lib/language/activeLanguage";
import { useLanguage } from "@/lib/language/LanguageProvider";

// Sección de Perfil ↔ lista del store de altas optimistas.
const PROFILE_PENDING_LIST_BY_SECTION = {
  watched: "watched",
  favorites: "favorites",
  watchlist: "watchlist",
  ratings: "ratings",
};

// Diario necesita conservar el historyId de cada reproducción. Las otras listas
// simples se fusionan mediante mergePendingProfileListItems.
function buildPendingProfileItem(entry, section) {
  const iso = new Date(entry?.at || Date.now()).toISOString();
  const dateField =
    section === "watched" ? "watchedAt" : section === "ratings" ? "ratedAt" : "addedAt";
  const item = {
    id: entry.historyId || undefined,
    tmdbId: entry.tmdbId,
    mediaType: entry.mediaType,
    title: entry.title || "",
    posterPath: entry.posterPath || null,
    [dateField]: iso,
    _optimistic: true,
  };
  if (section === "ratings" && typeof entry.rating === "number") item.rating = entry.rating;
  return item;
}

// Configuración por sección: tipo de layout + textos.
const SECTIONS = {
  watched: { layout: "posters", showStars: true, get empty() { return tr("Sin visionados."); } },
  watchlist: { layout: "posters", showStars: false, get empty() { return tr("La watchlist está vacía."); } },
  favorites: { layout: "posters", showStars: false, get empty() { return tr("Sin favoritos."); } },
  ratings: { layout: "posters", showStars: true, get empty() { return tr("Sin puntuaciones."); } },
  reviews: { layout: "reviews", get empty() { return tr("Sin reseñas."); } },
  lists: { layout: "lists", get empty() { return tr("Sin listas."); } },
  activity: { layout: "activity", get empty() { return tr("Aún no hay actividad pública."); } },
};

const PROFILE_MENU_SECTIONS = new Set(["activity", "watched", "favorites", "watchlist", "ratings"]);
const profileSectionPreferences = new Map();
const profileViewPreferences = new Map();
const PROFILE_VIEW_STORAGE_PREFIX = "showverse:profile:view-mode:v2:";
// Imagen de las tarjetas (póster / backdrop) de Favoritos, Pendientes y
// Puntuaciones, como el selector de Favoritos. Una para todo el Perfil.
const PROFILE_IMAGE_MODE_STORAGE_KEY = "showverse:profile:gridImageMode:v1";
const PROFILE_IMAGE_MODE_SECTIONS = new Set(["favorites", "watchlist", "ratings"]);

function readStoredProfileImageMode() {
  if (typeof window === "undefined") return "poster";
  try {
    return window.localStorage.getItem(PROFILE_IMAGE_MODE_STORAGE_KEY) === "backdrop" ? "backdrop" : "poster";
  } catch {
    return "poster";
  }
}

function saveProfileImageMode(mode) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PROFILE_IMAGE_MODE_STORAGE_KEY, mode);
  } catch {
    // Sigue valiendo durante la sesión.
  }
}
// Caché de stills de episodios por serie/temporada. El modal puede abrirse más
// de una vez y la ruta de temporada ya está revalidada; conservarla aquí evita
// volver a pedir las mismas imágenes panorámicas durante la sesión.
const diarySeasonStillsCache = new Map();

function getItemTitle(item) {
  if (hasTargetActivity(item)) return likeTargetName(item);
  return String(item?.title || item?.name || item?.movie?.title || item?.show?.title || item?.listName || "");
}

function getItemMediaType(item) {
  const type = item?.mediaType || item?.media_type || item?.type || item?.movie?.mediaType || item?.show?.mediaType;
  return type === "tv" || type === "show" || type === "episode" ? "tv" : "movie";
}

// Póster de la tarjeta: la portada elegida en la ficha (del espectador) manda
// sobre la que trae el item. Temporadas sueltas conservan la suya.
function useItemCardPosterPath(item, fallback) {
  const rawType = item?.mediaType || item?.media_type || item?.type;
  const ownPoster = useOwnCardPoster(
    getItemMediaType(item),
    rawType === "season" ? null : item?.tmdbId || item?.id,
  );
  return ownPoster || fallback || null;
}

function getItemDate(item) {
  const value = item?.createdAt || item?.created_at || item?.updatedAt || item?.updated_at || item?.watchedAt || item?.watched_at || item?.addedAt || item?.added_at || item?.ratedAt || item?.rated_at || item?.lastWatchedAt || item?.last_watched_at;
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
}

function getItemRating(item) {
  const rating = Number(item?.rating ?? item?.userRating ?? item?.user_rating ?? 0);
  return Number.isFinite(rating) ? rating : 0;
}

// Identidad de una tarjeta: el id de la fila (o título + fecha). SIN su
// posición: con ella cada reordenación remontaba las tarjetas y su entrada se
// repetía en vez de recolocarse. Los duplicados de cargas consecutivas se
// distinguen con `uniqueCardKeys`; <FlipReorder> empareja repeticiones por orden.
function profileItemKey(item) {
  const date = getItemDate(item)?.getTime() || "undated";
  if (item?.id) return `record:${item.id}:${date}`;
  return `${getItemMediaType(item)}:${item?.tmdbId || "unknown"}:${date}`;
}

// Clave de una entrada del Diario (los episodios contiguos van colapsados).
function diaryItemKey(item) {
  return String(item.episodeGroup?.[0]?.id || item.id || `${item.tmdbId}:${item.watchedAt}`);
}

// Los seguimientos cuentan como con cartel: `ActivityPoster` pinta la foto de
// la otra cuenta.
function hasActivityPoster(item) {
  if (isUserActivity(item)) return true;
  return typeof item?.posterPath === "string" && item.posterPath.trim().length > 0;
}

// Vista lista de Diario, Favoritos, Pendientes y Puntuaciones: el cartel 2:3
// parte del tamaño de móvil (57×80 px) y crece con el ancho de la página hasta
// 75×112 px; con un cartel fijo, en un monitor 2K la fila se quedaba en una
// tira diminuta. Tamaño intermedio a propósito: 96×144 resultaba demasiado
// grande para estas filas.
const PROFILE_LIST_POSTER_CLASS =
  "h-20 w-[3.55rem] @[1280px]/detail-page:h-24 @[1280px]/detail-page:w-16 @[1536px]/detail-page:h-28 @[1536px]/detail-page:w-[4.67rem]";
// Fila y textos que acompañan al cartel al crecer.
const PROFILE_LIST_ROW_CLASS =
  "gap-3 p-2.5 @[1536px]/detail-page:gap-4 @[1536px]/detail-page:p-3";
const PROFILE_LIST_TITLE_CLASS =
  "text-sm @[1536px]/detail-page:text-base";
const PROFILE_LIST_META_CLASS =
  "text-xs @[1536px]/detail-page:text-sm";
// Cartel de la tarjeta de Reseñas: igual criterio, de 64×96 a 85×128 px.
const PROFILE_REVIEW_POSTER_CLASS =
  "h-24 w-16 @[1280px]/detail-page:h-28 @[1280px]/detail-page:w-[4.67rem] @[1536px]/detail-page:h-32 @[1536px]/detail-page:w-[5.33rem]";

// Actividad, vistas con póster y con backdrop: el mismo criterio y tamaño que
// las listas de las secciones. El cartel es el de esas filas, la reseña el de
// Reseñas y la miniatura 16:9 tiene el alto del cartel (142×80, 171×96 desde
// 1280 px y 199×112 desde 1536). Los mismos tamaños que en Social, con
// container queries porque el perfil también se pinta en el panel lateral.
// `mr-1` en las tres: entre la imagen y lo que la sigue (avatar, icono o
// texto) quedan 16 px en vez de los 12 del hueco de la fila.
const ACTIVITY_BACKDROP_CLASS =
  "mr-1 aspect-video w-[8.9rem] rounded-card-video @[1280px]/detail-page:w-[10.67rem] @[1536px]/detail-page:w-[12.45rem]";
const ACTIVITY_POSTER_CLASS = `${PROFILE_LIST_POSTER_CLASS} mr-1 rounded-card-poster`;
// Hueco entre la imagen y el texto y relleno de las filas de Actividad: los
// mismos que las filas de Diario, Favoritos o Pendientes (PROFILE_LIST_ROW_CLASS),
// que a partir de 1536 px abren el hueco a 16 px y bajan el relleno a 12.
// Huecos y relleno de las filas de Actividad: los de Social (`EventoFila`,
// `FilaTitulo`, `EventoResena`) en todos los tamaños, para que las dos páginas
// se vean iguales. Antes, desde 1536 px, el hueco pasaba a 16 px y el relleno
// lateral bajaba a 12.
const ACTIVITY_ROW_GAP = "gap-3";
const activityRowPad = (compact) =>
  compact ? "px-3 py-2 @[640px]/detail-page:px-4" : "px-3 py-3 @[640px]/detail-page:px-4";
const ACTIVITY_REVIEW_POSTER_CLASS = `${PROFILE_REVIEW_POSTER_CLASS} mr-1 rounded-card-poster`;

// Los eventos de Perfil pueden representar un episodio sin cambiar el tipo
// público de la serie (`tv`). Conservamos la serie como ficha padre, pero la
// preview debe recibir su temporada y episodio concretos.
function getEpisodePreview(item) {
  const mediaType = item?.mediaType || item?.media_type || item?.type;
  if (mediaType !== "tv" && mediaType !== "show" && mediaType !== "episode") return undefined;

  const rawSeason = item?.seasonNumber ?? item?.season_number ?? item?.season;
  const rawEpisode = item?.episodeNumber ?? item?.episode_number ?? item?.episode;
  if (rawSeason == null || rawSeason === "" || rawEpisode == null || rawEpisode === "") return undefined;

  const seasonNumber = Number(rawSeason);
  const episodeNumber = Number(rawEpisode);
  const showId = item?.showId ?? item?.show_id ?? item?.tmdbId ?? item?.tmdb_id ?? item?.id;

  if (!Number.isInteger(seasonNumber) || seasonNumber < 0 || !Number.isInteger(episodeNumber) || episodeNumber < 0 || showId == null) {
    return undefined;
  }

  return {
    showId,
    seasonNumber,
    episodeNumber,
    name: item?.episodeTitle ?? item?.episode_title ?? item?.episodeName ?? item?.episode_name ?? null,
    still_path: item?.stillPath ?? item?.still_path ?? null,
    showName: item?.showName ?? item?.show_name ?? item?.showTitle ?? item?.show_title ?? item?.seriesName ?? item?.series_name ?? item?.title ?? null,
  };
}

function getDiaryEpisode(item) {
  const season = Number(item?.season ?? item?.seasonNumber ?? item?.season_number);
  const episode = Number(item?.episode ?? item?.episodeNumber ?? item?.episode_number);
  if (!Number.isInteger(season) || season < 0 || !Number.isInteger(episode) || episode < 0) return null;
  return { season, episode };
}

function formatDiaryEpisode(episode) {
  return episode ? tr("T{season} · E{episode}", { season: episode.season, episode: episode.episode }) : null;
}

function formatDiaryEpisodeRange(items) {
  const episodes = items.map(getDiaryEpisode).filter(Boolean);
  if (episodes.length < 2) return null;
  const seasons = [...new Set(episodes.map((entry) => entry.season))];
  if (seasons.length === 1) {
    const numbers = episodes.map((entry) => entry.episode).sort((a, b) => a - b);
    return `${tr("T{season}", { season: seasons[0] })} · E${numbers[0]}–E${numbers[numbers.length - 1]}`;
  }
  const first = episodes[0];
  const last = episodes[episodes.length - 1];
  return `${tr("T{season}", { season: first.season })} E${first.episode} – ${tr("T{season}", { season: last.season })} E${last.episode}`;
}

function diaryEpisodeStillKey(season, episode) {
  return `${season}:${episode}`;
}

function loadDiarySeasonStills(showId, season) {
  const cacheKey = `${showId}:${season}`;
  const cached = diarySeasonStillsCache.get(cacheKey);
  if (cached) return cached instanceof Promise ? cached : Promise.resolve(cached);

  const request = fetch(`/api/tmdb/tv/${encodeURIComponent(showId)}/season/${encodeURIComponent(season)}`)
    .then((response) => (response.ok ? response.json() : null))
    .then((payload) => {
      const stills = new Map(
        (Array.isArray(payload?.episodes) ? payload.episodes : [])
          .filter((episode) => episode?.still_path)
          .map((episode) => [
            diaryEpisodeStillKey(Number(episode.season_number), Number(episode.episode_number)),
            episode.still_path,
          ]),
      );
      diarySeasonStillsCache.set(cacheKey, stills);
      return stills;
    })
    .catch(() => {
      const stills = new Map();
      diarySeasonStillsCache.set(cacheKey, stills);
      return stills;
    });

  diarySeasonStillsCache.set(cacheKey, request);
  return request;
}

function useDiaryEpisodeStills(showId, episodes) {
  const seasonSignature = useMemo(
    () => [...new Set((episodes || []).map(getDiaryEpisode).filter(Boolean).map((episode) => episode.season))].sort((a, b) => a - b).join(","),
    [episodes],
  );
  const [stills, setStills] = useState(() => new Map());

  useEffect(() => {
    const seasons = seasonSignature ? seasonSignature.split(",").map(Number).filter(Number.isInteger) : [];
    if (!showId || !seasons.length) {
      setStills(new Map());
      return undefined;
    }

    let cancelled = false;
    Promise.all(seasons.map((season) => loadDiarySeasonStills(showId, season))).then((results) => {
      if (cancelled) return;
      const next = new Map();
      for (const result of results) {
        for (const [key, path] of result) next.set(key, path);
      }
      setStills(next);
    });
    return () => {
      cancelled = true;
    };
  }, [seasonSignature, showId]);

  return stills;
}

// Mismo criterio que Historial: sólo se colapsan episodios consecutivos de la
// misma serie; las películas y cada episodio siguen siendo registros reales.
function collapseDiaryEpisodes(items) {
  const result = [];
  for (const item of items) {
    const episode = getDiaryEpisode(item);
    const previous = result.at(-1);
    const previousEpisodes = previous?.episodeGroup;
    const sameShow =
      getItemMediaType(item) === "tv" &&
      episode &&
      previousEpisodes &&
      getItemMediaType(previous) === "tv" &&
      Number(previous.tmdbId) === Number(item.tmdbId);

    if (sameShow) {
      previous.episodeGroup.push(item);
      continue;
    }

    result.push({ ...item, ...(episode ? { episodeGroup: [item] } : {}) });
  }
  return result;
}

function activityTypeLabel(type) {
  return {
    watched: tr("Visionados"),
    watchlist: tr("Pendientes"),
    favorite: tr("Favoritos"),
    rating: tr("Puntuaciones"),
    review: tr("Reseñas"),
    list: tr("Listas"),
    list_item: tr("Elementos de listas"),
    like: "Likes",
    follow: tr("Seguimientos"),
  }[type] || tr("Otros");
}

function groupProfileItems(items, groupBy, section) {
  if (groupBy === "none") return [{ key: "all", label: null, items }];
  const groups = new Map();

  for (const item of items) {
    let key = "unknown";
    let label = tr("Sin información");
    if (groupBy === "type") {
      key = getItemMediaType(item);
      label = key === "tv" ? tr("Series") : tr("Películas");
    } else if (groupBy === "year") {
      const date = getItemDate(item);
      key = date ? String(date.getFullYear()) : "unknown";
      label = date ? String(date.getFullYear()) : tr("Sin fecha");
    } else if (groupBy === "month") {
      const date = getItemDate(item);
      key = date
        ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`
        : "unknown";
      label = date
        ? new Intl.DateTimeFormat(activeLocale(), { month: "long", year: "numeric" })
            .format(date)
            .toLocaleUpperCase(activeLocale())
        : tr("SIN FECHA");
    } else if (groupBy === "action" && section === "activity") {
      // Los me gusta forman un solo grupo, "Likes", y los seguimientos otro.
      const action = isLikeActivity(item) ? "like" : isFollowActivity(item) ? "follow" : item?.type;
      key = action || "other";
      label = activityTypeLabel(action);
    }
    if (!groups.has(key)) groups.set(key, { key, label, items: [] });
    groups.get(key).items.push(item);
  }

  return Array.from(groups.values()).sort((a, b) => {
    if (groupBy === "year" || groupBy === "month") return b.key.localeCompare(a.key, "es", { numeric: true });
    return a.label.localeCompare(b.label, "es");
  });
}

// Favoritos, Pendientes y Puntuaciones ordenan y agrupan como las páginas de
// usuario Favoritos y Pendientes (titleGrouping.js). Puntuaciones lleva las
// de Favoritos; su «Mis notas» es la nota de la propia entrada.
const TITLE_LIST_SECTIONS = new Set(["favorites", "watchlist", "ratings"]);
const TITLE_LIST_DEFAULT_SORT = "added-desc";
// Orden guardado antes de este cambio → el equivalente de las páginas.
const LEGACY_TITLE_SORTS = { recent: "added-desc", oldest: "added-asc" };

function titleListMenuOptions(section, viewerSignedIn) {
  const watchlist = section === "watchlist";
  // «Mis notas» en Puntuaciones es del dueño del perfil: no depende del que mira.
  const viewerGroup = (key) => VIEWER_GROUP_KEYS.has(key) && !(section === "ratings" && key === "user_rating");
  const sorts = (watchlist ? WATCHLIST_SORT_OPTIONS : FAVORITES_SORT_OPTIONS).filter(
    ([value]) => viewerSignedIn || !VIEWER_SORT_KEYS.has(value),
  );
  const groups = (watchlist ? WATCHLIST_GROUP_OPTIONS : FAVORITES_GROUP_OPTIONS).filter(
    (option) => viewerSignedIn || !viewerGroup(option.key),
  );
  return {
    sorts: sorts.map(([value, label]) => [value, label]),
    groups: groups.map((option) => [option.key, option.itemLabel]),
    // En el botón, el texto corto de las páginas («A-Z», «Año»…).
    sortValueLabels: new Map(sorts.map(([value, , valueLabel]) => [value, valueLabel])),
    groupValueLabels: new Map(groups.map((option) => [option.key, option.label])),
  };
}

function sectionMenuOptions(section, viewerSignedIn = false) {
  const activity = section === "activity";
  const titleList = TITLE_LIST_SECTIONS.has(section) ? titleListMenuOptions(section, viewerSignedIn) : null;

  return {
    filters: activity
      ? [
          ["all", tr("Toda la actividad")],
          ["watched", tr("Visionados")],
          ["watchlist", tr("Pendientes")],
          ["favorite", tr("Favoritos")],
          ["rating", tr("Puntuaciones")],
          ["review", tr("Reseñas")],
          ["list", tr("Listas")],
          ["like", "Likes"],
          ["follow", tr("Seguimientos")],
        ]
      : [["all", tr("Todo")], ["movie", tr("Películas")], ["tv", tr("Series")]],
    ...(titleList || {}),
    sorts: titleList?.sorts || [
      ["recent", tr("Más recientes")],
      ["oldest", tr("Más antiguos")],
      ["title-asc", tr("Título A–Z")],
      ["title-desc", tr("Título Z–A")],
    ],
    groups: titleList?.groups || [
      ["none", tr("Sin agrupar")],
      ["month", tr("Mes")],
      ["year", tr("Año")],
      ...(activity ? [["action", tr("Acción")]] : [["type", tr("Tipo")]]),
    ],
    views: activity
      ? [
          ["list", tr("Lista"), List],
          ["poster-list", tr("Lista con póster"), Image],
          ["backdrop-list", tr("Lista con backdrop"), MonitorPlay],
        ]
      // Orden e iconos de Favoritos y Pendientes.
      : [["list", tr("Lista"), List], ["compact", tr("Compacta"), Grid2X2], ["grid", tr("Cuadrícula"), LayoutGrid]],
  };
}

function profileViewPreferenceKey(username, section) {
  const normalizedUsername = String(username || "").trim().toLocaleLowerCase();
  const normalizedSection = String(section || "").trim().toLocaleLowerCase();
  return normalizedUsername && normalizedSection
    ? `${normalizedUsername}:${normalizedSection}`
    : "";
}

function supportsProfileView(section, view) {
  return sectionMenuOptions(section).views.some(([value]) => value === view);
}

function readStoredProfileView(profileKey) {
  if (!profileKey || typeof window === "undefined") return null;
  try {
    const value = window.localStorage.getItem(`${PROFILE_VIEW_STORAGE_PREFIX}${profileKey}`);
    return ["grid", "compact", "list", "poster-list", "backdrop-list"].includes(value) ? value : null;
  } catch {
    return null;
  }
}

function saveProfileView(profileKey, view) {
  if (!profileKey || !view) return;
  profileViewPreferences.set(profileKey, view);
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`${PROFILE_VIEW_STORAGE_PREFIX}${profileKey}`, view);
  } catch {
    // El modo sigue vivo durante la sesión aunque el almacenamiento no exista.
  }
}

function getSectionPreference(cacheKey, section, profileKey) {
  const usesDiaryDefaults = section === "watched";
  const current = profileSectionPreferences.get(cacheKey);
  // Secciones de pósters sin vista guardada: la cuadrícula compacta, la que más
  // títulos pone por fila. Actividad y Vistos, en lista.
  const fallbackView = section === "activity" || usesDiaryDefaults ? "list" : "compact";
  const sharedView = profileViewPreferences.get(profileKey);
  const view = supportsProfileView(section, sharedView)
    ? sharedView
    : supportsProfileView(section, current?.view)
      ? current.view
      : fallbackView;
  const titleList = TITLE_LIST_SECTIONS.has(section);
  const sort = current?.sort && titleList ? LEGACY_TITLE_SORTS[current.sort] || current.sort : current?.sort;
  return {
    query: "",
    filter: "all",
    sort: titleList ? TITLE_LIST_DEFAULT_SORT : "recent",
    group: usesDiaryDefaults ? "month" : "none",
    subGroup: "none",
    autoMonthGroup: usesDiaryDefaults,
    ...current,
    ...(sort ? { sort } : {}),
    view,
  };
}
const profileSectionCache = new Map();
// v3: las instantáneas anteriores guardaban títulos en inglés de los imports
// (Diario y Reseñas); los nuevos llegan ya en español desde el backend.
const PROFILE_SECTION_CACHE_STORAGE_PREFIX = "showverse:profile:section-snapshot:v3:";

function getCachedProfileSection(cacheKey) {
  const memory = profileSectionCache.get(cacheKey);
  if (memory) return memory;
  if (!cacheKey || typeof window === "undefined") return null;

  try {
    const snapshot = JSON.parse(
      window.sessionStorage.getItem(
        `${PROFILE_SECTION_CACHE_STORAGE_PREFIX}${cacheKey}`,
      ) || "null",
    );
    if (!Array.isArray(snapshot?.items)) return null;

    const cached = {
      items: snapshot.items,
      hasMore: Boolean(snapshot.hasMore),
      offset: Math.max(0, Number(snapshot.offset) || 0),
    };
    profileSectionCache.set(cacheKey, cached);
    return cached;
  } catch {
    // Una instantánea dañada no debe impedir la carga normal de la sección.
    return null;
  }
}

function cacheProfileSection(cacheKey, sectionState) {
  if (!cacheKey || !Array.isArray(sectionState?.items)) return;
  const cached = {
    items: sectionState.items,
    hasMore: Boolean(sectionState.hasMore),
    offset: Math.max(0, Number(sectionState.offset) || 0),
  };
  profileSectionCache.set(cacheKey, cached);
  if (typeof window === "undefined") return;

  try {
    window.sessionStorage.setItem(
      `${PROFILE_SECTION_CACHE_STORAGE_PREFIX}${cacheKey}`,
      JSON.stringify(cached),
    );
  } catch {
    // La caché en memoria basta para esta navegación si sessionStorage no cabe.
  }
}

// Hora de cada registro de Actividad, a la derecha de la fila, con el estilo de
// Social (14 px, negrita, cifras tabulares, zinc-400), en ancho.
// `mr-2`: 8 px más de aire con el borde de la fila que el relleno (12/16 px).
const ACTIVITY_TIME_RIGHT = "mr-1 @[640px]/detail-page:mr-2 shrink-0 whitespace-nowrap text-xs @[640px]/detail-page:text-sm font-bold tabular-nums leading-4 @[640px]/detail-page:leading-5 text-zinc-400";

// Fecha de cada registro (Actividad y Diario): en el móvil va en la línea de las
// marcas, tras los iconos, el detalle o la frase (`NarrowActivityDate`, solo
// día y mes); en ancho, a la derecha de la fila (`WideActivityDate`, relativa
// o con año).
function NarrowActivityDate({ value, separator = false, className = "" }) {
  return (
    <span className={`@[640px]/detail-page:hidden ${className}`}>
      {separator ? " · " : null}
      <ActivityDate value={value} className="tabular-nums" />
    </span>
  );
}

function WideActivityDate({ value }) {
  useLanguage();
  return (
    <ActivityDate
      value={value}
      wide={relativeActivityTime(value)}
      narrowClassName="hidden"
      className={`${ACTIVITY_TIME_RIGHT} hidden @[640px]/detail-page:block`}
    />
  );
}

function relativeActivityTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const elapsed = Math.max(0, Date.now() - date.getTime());
  const minutes = Math.floor(elapsed / 60_000);
  if (minutes < 1) return tr("Ahora");
  if (minutes < 60) return tr("hace {minutes} min", { minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return tr("hace {hours} h", { hours });
  const days = Math.floor(hours / 24);
  if (days < 7) return tr("hace {days} d", { days });
  return new Intl.DateTimeFormat(activeLocale(), { day: "numeric", month: "short", year: "numeric" }).format(date);
}

// Exportado: la vista neuronal reutiliza el mismo menú que las demás secciones.
// `multiple`: `value` es una lista y cada opción se marca o desmarca sin cerrar
// el desplegable (`onChange` recibe la opción pulsada).
export function ProfileMenuDropdown(props) {
  // En la hoja de filtros móvil, todas las opciones a la vista.
  if (useInOptionsSheet()) {
    const { label, icon, options, value, onChange, multiple = false, collapsed } = props;
    const group = (
      <SheetOptionGroup label={label} icon={icon}>
        {options.map(([optionValue, optionLabel]) => (
          <SheetOption
            key={optionValue}
            active={multiple ? value.includes(optionValue) : value === optionValue}
            onClick={() => onChange(optionValue)}
          >
            {optionLabel}
          </SheetOption>
        ))}
      </SheetOptionGroup>
    );
    // `collapsed` (true/false): aparece y desaparece plegándose («Subagrupar»,
    // solo con una agrupación puesta), como en Favoritos.
    if (collapsed === undefined) return group;
    return <SheetOptionCollapse open={!collapsed}>{group}</SheetOptionCollapse>;
  }
  return <ProfileMenuDropdownMenu {...props} />;
}

// `toolbar`: desplegable de la barra de escritorio de las secciones, con el
// tamaño y las clases de la barra de Favoritos (`sv-page-toolbar-*`: ancho
// según el texto y compactación por ancho disponible).
function ProfileMenuDropdownMenu({ label, valueLabel, icon: Icon, options, value, onChange, multiple = false, toolbar = false, collapsed }) {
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
    const width = Math.min(rect.width, window.innerWidth - 24);
    const left = Math.min(
      Math.max(12, rect.left),
      Math.max(12, window.innerWidth - width - 12),
    );
    const availableBelow = window.innerHeight - rect.bottom - 12;

    setMenuStyle({
      position: "fixed",
      top: rect.bottom + 8,
      left,
      width,
      maxHeight: Math.max(64, Math.min(448, availableBelow)),
      zIndex: 1000,
    });
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event) => {
      if (!ref.current?.contains(event.target) && !menuRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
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
      className={toolbar ? "relative min-w-0 w-auto shrink" : "relative min-w-0 w-full"}
      data-toolbar-collapse={collapsed === undefined ? undefined : collapsed ? "closed" : "open"}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        tabIndex={collapsed ? -1 : undefined}
        onClick={() => setOpen((current) => !current)}
        className={`inline-flex h-11 min-w-0 items-center justify-between gap-3 overflow-clip rounded-2xl bg-black/30 bg-gradient-to-br from-white/10 to-white/5 px-4 text-sm text-zinc-200 shadow-lg transition hover:from-white/15 hover:to-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-400/70 ${
          toolbar ? "sv-page-toolbar-trigger w-auto min-w-[140px] max-w-none" : "w-full"
        }`}
      >
        {toolbar ? (
          <span className="flex min-w-0 items-center gap-2">
            <Icon className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
            <span className="sv-page-toolbar-label text-xs font-bold uppercase tracking-wider text-zinc-500">{label}:</span>
            <span className="sv-page-toolbar-value min-w-0 overflow-visible whitespace-nowrap font-semibold text-white">{valueLabel}</span>
          </span>
        ) : (
          <span className="flex min-w-0 items-center gap-2">
            <Icon className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
            <span className="hidden text-xs font-bold uppercase tracking-wider text-zinc-500 @[640px]/detail-page:inline">{label}:</span>
            <span className="hidden min-w-0 truncate font-semibold text-white @[640px]/detail-page:inline">{valueLabel}</span>
            <span className="min-w-0 truncate font-semibold text-white @[640px]/detail-page:hidden">{valueLabel}</span>
          </span>
        )}
        <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-zinc-500 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      {typeof document !== "undefined" && createPortal(
        <DropdownPresence
          show={open && menuStyle}
          ref={menuRef}
          aria-label={label}
          className="sv-upage-menu flex flex-col overflow-hidden rounded-2xl bg-black/40 bg-gradient-to-br from-white/10 to-white/5 p-2 shadow-2xl backdrop-blur-2xl"
          style={menuStyle}
        >
          <div
            className="min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain"
          >
            {options.map(([optionValue, optionLabel]) => {
              const active = multiple ? value.includes(optionValue) : value === optionValue;
              return (
                <button
                  key={optionValue}
                  type="button"
                  aria-pressed={multiple ? active : undefined}
                  onClick={() => {
                    onChange(optionValue);
                    if (!multiple) setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm transition ${
                    active ? "bg-white/10 font-bold text-white" : "text-zinc-300 hover:bg-white/5 hover:text-white"
                  }`}
                >
                  <span className="font-medium">{optionLabel}</span>
                  <MenuCheckMark active={active} icon={Check} className="text-emerald-400" />
                </button>
              );
            })}
          </div>
        </DropdownPresence>,
        document.body,
      )}
    </div>
  );
}

function ProfileViewMode({ value, options, onChange, toolbar = false }) {
  const { t } = useLanguage();
  if (useInOptionsSheet()) {
    return (
      <SheetOptionGroup label={t("Vista")} icon={LayoutGrid}>
        {options.map(([optionValue, label, Icon]) => (
          <SheetOption key={optionValue} icon={Icon} active={value === optionValue} onClick={() => onChange(optionValue)}>
            {label}
          </SheetOption>
        ))}
      </SheetOptionGroup>
    );
  }
  return (
    <div className={`flex h-11 items-center overflow-clip rounded-2xl bg-black/30 bg-gradient-to-br from-white/10 to-white/5 p-1 shadow-lg ${toolbar ? "shrink-0" : "w-full gap-1"}`}>
      {options.map(([optionValue, label, Icon]) => {
        const active = value === optionValue;
        return (
          <button
            key={optionValue}
            type="button"
            onClick={() => onChange(optionValue)}
            className={`flex h-full items-center justify-center overflow-clip rounded-xl text-sm font-bold ${toolbar ? "px-3" : "min-w-0 flex-1 px-2.5"} transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-400/70 ${
              active
                ? "bg-gradient-to-br from-emerald-500 to-emerald-600 text-white shadow-inner shadow-emerald-950/35"
                : "text-zinc-400 hover:bg-white/10 hover:text-white"
            }`}
            aria-pressed={active}
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="sr-only">{label}</span>
          </button>
        );
      })}
    </div>
  );
}

function ProfileSectionToolbar({ section, entrance = null, controls, onChange, advanced, options, imageMode = null, onImageModeChange }) {
  const { t } = useLanguage();
  // Entrada de la barra de Favoritos (`.sv-section-toolbar-in`: fundido y
  // subida a los 500 ms). Al entrar en la página va con el reloj de la barra de
  // pestañas, que la lleva igual: esta barra monta al llegar los datos, así que
  // toma el `startTime` de aquella (entra a la vez o, si llega tarde, a mitad),
  // y si aquella ya terminó, aparece hecha. Al cambiar de pestaña, sin retardo.
  const [toolbarEntrance] = useState(entrance);
  const toolbarRef = useRef(null);
  useLayoutEffect(() => {
    if (toolbarEntrance !== "page") return;
    const own = toolbarRef.current?.getAnimations?.() || [];
    if (!own.length) return;
    const clock = document.querySelector("[data-profile-tabs-entrance]")?.getAnimations?.()[0];
    if (!clock) {
      for (const animation of own) animation.finish();
      return;
    }
    // Recién montada, la de las pestañas puede estar aún pendiente (sin
    // `startTime`): se toma en cuanto arranca.
    let cancelled = false;
    clock.ready
      .then(() => {
        if (cancelled || clock.startTime == null) return;
        for (const animation of own) animation.startTime = clock.startTime;
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [toolbarEntrance]);
  const pageSheet = advanced.pageSheet;
  const mobileControlsOpen = useOptionsSheetOpen(pageSheet);
  const showAdvanced = advanced.enabled;
  const advancedCount = advanced.activeFilters.length;
  // Imagen de las tarjetas: solo en las cuadrículas, como en Favoritos.
  const showImageMode = imageMode != null && (controls.view === "grid" || controls.view === "compact");
  // Barra de escritorio de Favoritos: buscador que rellena, desplegables a su
  // ancho y compactación medida (`sv-page-toolbar`, usePageToolbarSearchFit).
  const toolbarSearchFitRef = usePageToolbarSearchFit();
  const filterLabel = options.filters.find(([value]) => value === controls.filter)?.[1] || t("Todo");
  const sortLabel =
    options.sortValueLabels?.get(controls.sort) || options.sorts.find(([value]) => value === controls.sort)?.[1] || t("Más recientes");
  const groupLabel =
    options.groupValueLabels?.get(controls.group) || options.groups.find(([value]) => value === controls.group)?.[1] || t("Sin agrupar");
  // «Subagrupar»: las mismas agrupaciones menos la ya elegida, solo con una
  // agrupación puesta (como en Favoritos y Pendientes).
  const subGroupOptions = [
    ["none", t("Sin subagrupación")],
    ...options.groups.filter(([value]) => value !== "none" && value !== controls.group),
  ];
  const subGroup = subGroupOptions.some(([value]) => value === controls.subGroup) ? controls.subGroup : "none";
  const subGroupLabel =
    subGroup === "none"
      ? t("Ninguna")
      : options.groupValueLabels?.get(subGroup) || subGroupOptions.find(([value]) => value === subGroup)[1];
  const subGroupCollapsed = controls.group === "none";
  const handleViewChange = (view) => {
    if (section !== "watched") {
      onChange({ view });
      return;
    }
    if (view === "list" && controls.group === "none") {
      onChange({ view, group: "month", autoMonthGroup: true });
      return;
    }
    if (view !== "list" && controls.autoMonthGroup) {
      onChange({ view, group: "none", autoMonthGroup: false });
      return;
    }
    onChange({ view });
  };


  return (
    <section
      aria-label={t("Opciones de la sección")}
      ref={toolbarRef}
      className={`relative z-20 mb-5 space-y-2 @[640px]/detail-page:mb-6${toolbarEntrance ? " sv-section-toolbar-in" : ""}`}
      // En el móvil, con agrupación, solo el fundido (como en Favoritos).
      data-grouped={toolbarEntrance && controls.group !== "none" ? "" : undefined}
      style={toolbarEntrance === "tab" ? { animationDelay: "0ms" } : undefined}
    >
      <div className="flex gap-2 lg:hidden">
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">{t("Buscar en esta sección")}</span>
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-400" aria-hidden="true" />
          <input
            value={controls.query}
            onChange={(event) => onChange({ query: event.target.value })}
            placeholder={t("Buscar...")}
            className="h-11 w-full rounded-2xl bg-black/30 bg-gradient-to-br from-white/10 to-white/5 py-2.5 pl-10 pr-10 text-base text-white shadow-lg transition placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-emerald-400/60"
          />
          {controls.query ? (
            <button
              type="button"
              onClick={() => onChange({ query: "" })}
              className="absolute right-2.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-white/10 hover:text-white"
              aria-label={t("Limpiar búsqueda")}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </label>
        <button
          type="button"
          onClick={pageSheet.open}
          className={`relative flex h-11 w-11 shrink-0 items-center justify-center overflow-clip rounded-2xl bg-black/30 bg-gradient-to-br from-white/10 to-white/5 shadow-lg transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-400/70 ${
            mobileControlsOpen ? "text-emerald-400" : "text-zinc-200 hover:bg-white/10"
          }`}
          aria-haspopup="dialog"
          aria-expanded={mobileControlsOpen}
          aria-label={t("Mostrar opciones")}
        >
          <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          {advancedCount ? (
            <span className="absolute -right-1 -top-1">
              <AdvancedFiltersBadge count={advancedCount} accent="emerald" />
            </span>
          ) : null}
        </button>
      </div>

      {/* Orden de Favoritos: buscador, Tipo, Ordenar, Agrupar, Filtros, vista, imagen. */}
      <div ref={toolbarSearchFitRef} className="sv-page-toolbar relative z-10 hidden gap-3 lg:flex">
        <label className="sv-page-toolbar-search relative min-w-0 flex-1">
          <span className="sr-only">{t("Buscar en esta sección")}</span>
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-400" aria-hidden="true" />
          <input
            value={controls.query}
            onChange={(event) => onChange({ query: event.target.value })}
            placeholder={t("Buscar por título...")}
            className="h-11 w-full rounded-2xl bg-black/30 bg-gradient-to-br from-white/10 to-white/5 py-2.5 pl-10 pr-10 text-sm text-white shadow-lg transition placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-emerald-400/60"
          />
          {controls.query ? (
            <button type="button" onClick={() => onChange({ query: "" })} className="absolute right-2.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/10 hover:text-white" aria-label={t("Limpiar búsqueda")}>
              <X className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </label>
        <ProfileMenuDropdown label={section === "activity" ? t("Acción") : t("Tipo")} valueLabel={filterLabel} icon={Filter} options={options.filters} value={controls.filter} onChange={(filter) => onChange({ filter })} toolbar />
        <ProfileMenuDropdown label={t("Ordenar")} valueLabel={sortLabel} icon={ArrowUpDown} options={options.sorts} value={controls.sort} onChange={(sort) => onChange({ sort })} toolbar />
        <ProfileMenuDropdown label={t("Agrupar")} valueLabel={groupLabel} icon={Layers3} options={options.groups} value={controls.group} onChange={(group) => onChange({ group })} toolbar />
        <ProfileMenuDropdown label={t("Subagrupar")} valueLabel={subGroupLabel} icon={ListTree} options={subGroupOptions} value={subGroup} onChange={(next) => onChange({ subGroup: next })} collapsed={subGroupCollapsed} toolbar />
        {showAdvanced ? <AdvancedFiltersButton controller={advanced.sheet} count={advancedCount} accent="emerald" /> : null}
        <ProfileViewMode value={controls.view} options={options.views} onChange={handleViewChange} toolbar />
        {showImageMode ? <ImageModeSegmented value={imageMode} onChange={onImageModeChange} /> : null}
      </div>

      {/* La misma hoja de filtros que el resto de páginas, con el acceso a
          los filtros avanzados en la cabecera (como Favoritos). */}
      <ControlledOptionsSheet
        controller={pageSheet}
        id={`profile-menu-${section}`}
        accent="emerald"
        headerAction={
          showAdvanced ? (
            <AdvancedFiltersSheetButton
              count={advancedCount}
              accent="emerald"
              onClick={() => {
                pageSheet.close();
                advanced.sheet.open();
              }}
            />
          ) : null
        }
      >
        <ProfileMenuDropdown label={section === "activity" ? t("Acción") : t("Tipo")} valueLabel={filterLabel} icon={Filter} options={options.filters} value={controls.filter} onChange={(filter) => onChange({ filter })} />
        <ProfileMenuDropdown label={t("Ordenar")} valueLabel={sortLabel} icon={ArrowUpDown} options={options.sorts} value={controls.sort} onChange={(sort) => onChange({ sort })} />
        <ProfileMenuDropdown label={t("Agrupar")} valueLabel={groupLabel} icon={Layers3} options={options.groups} value={controls.group} onChange={(group) => onChange({ group })} />
        <ProfileMenuDropdown label={t("Subagrupar")} valueLabel={subGroupLabel} icon={ListTree} options={subGroupOptions} value={subGroup} onChange={(next) => onChange({ subGroup: next })} collapsed={subGroupCollapsed} />
        <ProfileViewMode value={controls.view} options={options.views} onChange={handleViewChange} />
        {showImageMode ? <ImageModeSheetGroup value={imageMode} onChange={onImageModeChange} /> : null}
      </ControlledOptionsSheet>
      {showAdvanced ? (
        <AdvancedFiltersPanel
          controller={advanced.sheet}
          accent="emerald"
          activeFilters={advanced.activeFilters}
          resultCount={null}
          filters={advanced.filters}
          onChange={advanced.setFilters}
          {...advanced.groupProps}
        />
      ) : null}
    </section>
  );
}

const ACTIVITY_AVATAR_CLASS = "flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/10 bg-zinc-900 text-xs font-black text-zinc-300";

// La foto de quien actúa abre su perfil.
function ActivityAvatar({ actor }) {
  const { t } = useLanguage();
  const name = actor?.displayName || actor?.username || t("Usuario");
  const avatar = <Avatar src={actor?.avatarUrl} name={name} alt="" loading="lazy" />;
  if (!actor?.username) return <span className={ACTIVITY_AVATAR_CLASS}>{avatar}</span>;
  return (
    <Link
      href={`/u/${encodeURIComponent(actor.username)}`}
      aria-label={t("Ver el perfil de {name}", { name })}
      className={`${ACTIVITY_AVATAR_CLASS} transition-[border-color,transform] hover:scale-[1.06] hover:border-white/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70`}
    >
      {avatar}
    </Link>
  );
}

function ActivityTitle({ item, className = "" }) {
  const { t } = useLanguage();
  const previewClick = usePreviewOpen();
  if (!item.tmdbId || !item.mediaType) return null;
  const type = ["tv", "show", "season", "episode"].includes(item.mediaType) ? "tv" : "movie";
  const href = getActivityDetailsHref(item);
  return (
    <Link
      href={href || `/details/${type}/${item.tmdbId}`}
      onClick={previewClick(item, { mediaType: type, episode: getEpisodePreview(item) })}
      className={`font-bold text-white transition-colors hover:text-emerald-300 group-hover/row:text-emerald-300 ${className}`}
      {...ROW_PRIMARY_PROPS}
    >
      {item.title || t("Ver ficha")}
    </Link>
  );
}

function ActivityPoster({ item, className = "", backdrop = false, size = "w185" }) {
  const { t } = useLanguage();
  const previewClick = usePreviewOpen();
  const type = ["tv", "show", "season", "episode"].includes(item?.mediaType) ? "tv" : "movie";
  const href = getActivityDetailsHref(item);
  const posterPath = useItemCardPosterPath(item, item?.posterPath);
  const src = posterPath ? `https://image.tmdb.org/t/p/${size}${posterPath}` : null;
  const poster = backdrop ? (
    <ActivityBackdropImage item={item} alt={item?.title || ""} />
  ) : isUserActivity(item) ? (
    <Avatar
      src={item.targetUser?.avatarUrl}
      name={likeTargetName(item)}
      alt=""
      loading="lazy"
      fallbackClassName="flex h-full w-full items-center justify-center text-lg font-black text-zinc-300"
    />
  ) : src ? (
    <OptimizedImage src={src} alt={item?.title || ""} className="h-full w-full object-cover" loading="lazy" />
  ) : (
    <span className="flex h-full w-full items-center justify-center bg-zinc-900 text-zinc-700">
      <ImageOff className="h-4 w-4" aria-hidden="true" />
    </span>
  );

  const likeHref = likeTargetHref(item);
  if (likeHref) {
    // Me gusta a una persona con backdrop: solo su foto centrada, sin fondo.
        return (
      <Link
        href={likeHref}
        className={`${className} shrink-0 overflow-hidden transition-transform hover:scale-[1.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70`}
        aria-label={t("Ver {value}", { value: likeTargetName(item) })}
      >
        {poster}
      </Link>
    );
  }

  if (!item?.tmdbId || !item?.mediaType) {
    return <span aria-hidden="true" className={`${className} flex shrink-0 items-center justify-center overflow-hidden bg-zinc-900`}>{poster}</span>;
  }

  return (
    <Link
      href={href || `/details/${type}/${item.tmdbId}`}
      onClick={previewClick(item, { mediaType: type, episode: getEpisodePreview(item) })}
      className={`${className} shrink-0 overflow-hidden transition-transform hover:scale-[1.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70`}
      aria-label={t("Ver {value}", { value: item.title || "ficha" })}
    >
      {poster}
    </Link>
  );
}

function ActivityReview({ item, actor, isSelf = false, compact = false, posterList = false, backdropList = false }) {
  const { t } = useLanguage();
  const [showSpoiler, setShowSpoiler] = useState(false);
  const previewClick = usePreviewOpen();
  const type = ["tv", "show", "season", "episode"].includes(item.mediaType) ? "tv" : "movie";
  const href = getActivityDetailsHref(item) || `/details/${type}/${item.tmdbId}`;
  const posterPath = useItemCardPosterPath(item, item.posterPath);
  const src = posterPath ? `https://image.tmdb.org/t/p/w185${posterPath}` : null;

  return (
    <article className={`${LIST_ROW_SURFACE} ${ROW_PRIMARY_CLASS} px-3 @[640px]/detail-page:px-4 ${compact ? "py-3" : "py-4"}`} onClick={openRowPrimary}>
      <div className={`flex items-start ${ACTIVITY_ROW_GAP}`}>
        {backdropList ? (
          <ActivityPoster item={item} backdrop className={`${ACTIVITY_BACKDROP_CLASS} self-start`} />
        ) : posterList ? (
          <ActivityPoster item={item} size="w342" className={`${ACTIVITY_REVIEW_POSTER_CLASS} self-start`} />
        ) : (
          <>
            <ActivityAvatar actor={actor} />
            <Link href={href} onClick={previewClick(item, { mediaType: type, episode: getEpisodePreview(item) })} className="mr-1 hidden h-28 w-[76px] shrink-0 self-start overflow-hidden rounded-card-poster bg-zinc-900 @[640px]/detail-page:block">
              {src ? (
                <OptimizedImage src={src} alt={item.title || ""} className="h-full w-full object-cover" loading="lazy" />
              ) : (
                <span className="flex h-full w-full items-center justify-center bg-zinc-900 text-zinc-700"><ImageOff className="h-5 w-5" /></span>
              )}
            </Link>
          </>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-zinc-400">
            {isSelf ? (
              <span>{t("Has escrito una reseña de")}</span>
            ) : (
              <>
                <span className="font-semibold text-zinc-300">{actor?.displayName || actor?.username || t("Este usuario")}</span>
                <span>{t("ha escrito una reseña de")}</span>
              </>
            )}
            <ActivityTitle item={item} />
            {typeof item.rating === "number" && <Stars rating={item.rating} />}
          </div>
          {item.spoiler && !showSpoiler ? (
            <button type="button" onClick={() => setShowSpoiler(true)} className="mt-3 text-xs font-bold uppercase tracking-widest text-amber-300 transition-colors hover:text-amber-200">
              {t("Contiene spoilers — mostrar reseña")}
            </button>
          ) : (
            <p className="mt-3 whitespace-pre-line text-sm leading-6 text-zinc-200 @[640px]/detail-page:text-[15px] @[640px]/detail-page:leading-7">{item.body}</p>
          )}
        </div>
        <ActivityDate value={item.createdAt} wide={relativeActivityTime(item.createdAt)} wideClassName="hidden @[640px]/detail-page:inline" narrowClassName="@[640px]/detail-page:hidden" className={`${ACTIVITY_TIME_RIGHT} self-start`} />
      </div>
    </article>
  );
}

// En el propio perfil la frase va en segunda persona («Has visto…») y sin el
// nombre del usuario delante.
const SELF_ACTIVITY_TEXT = {
  get watched() { return tr("Has visto"); },
  get watchlist() { return tr("Has añadido a Pendientes"); },
  get favorite() { return tr("Has añadido a Favoritos"); },
  get rating() { return tr("Has puntuado"); },
  get list() { return tr("Has creado la lista"); },
};

function ActivityRow({ item, actor, isSelf = false, compact = false, posterList = false, backdropList = false }) {
  const { t } = useLanguage();
  const definitions = {
    watched: { icon: Eye, tone: "text-emerald-400", text: t("ha visto") },
    watchlist: { icon: BookmarkPlus, tone: "text-sky-400", text: t("ha añadido a Pendientes") },
    favorite: { icon: Heart, tone: "text-red-500", text: t("ha añadido a Favoritos") },
    rating: { tone: "text-amber-400", text: t("ha puntuado") },
    list: { icon: ListPlus, tone: "text-violet-400", text: t("ha creado la lista") },
    follow: { icon: UserPlus, tone: "text-sky-400" },
    follower: { icon: UserPlus, tone: "text-sky-400" },
  };
  const definition = definitions[item.type] || definitions.watched;
  const Icon = definition.icon;
  // Me gusta y añadidos a una lista van en TitleActivityRow; aquí quedan los
  // seguimientos y las listas creadas.
  const isLike = hasTargetActivity(item);
  const actionText = isLike
    ? likeVerb(item, { firstPerson: isSelf })
    : item.type === "watched" && item.completedShow
      ? isSelf ? t("Has completado") : t("ha completado")
      : isSelf
        ? SELF_ACTIVITY_TEXT[item.type] || SELF_ACTIVITY_TEXT.watched
        : definition.text;
  const likeHref = likeTargetHref(item);
  const watchedEpisode = item.type === "watched" ? getEpisodePreview(item) : null;
  const episodeLabel = watchedEpisode
    ? t("S{value}E{value2} de", { value: String(watchedEpisode.seasonNumber).padStart(2, "0"), value2: String(watchedEpisode.episodeNumber).padStart(2, "0") })
    : "";
  const ratingTargetLabel =
    item.type === "rating" ? `${formatActivityRatingTarget(item)} ` : "";
  // La caja del icono (o la nota) mide lo que el glifo: centrado en 32 px
  // dejaba 6 px de aire a cada lado y el hueco imagen/avatar → icono → texto se
  // veía mayor que el ACTIVITY_ROW_GAP de las filas de títulos.
  const iconBox = "justify-start";

  return (
    <article className={`flex min-w-0 items-center ${ACTIVITY_ROW_GAP} ${LIST_ROW_SURFACE} ${ROW_PRIMARY_CLASS} ${activityRowPad(compact)}`} onClick={openRowPrimary}>
      {backdropList ? (
        <ActivityPoster item={item} backdrop className={ACTIVITY_BACKDROP_CLASS} />
      ) : posterList ? (
        <ActivityPoster item={item} className={ACTIVITY_POSTER_CLASS} />
      ) : (
        <ActivityAvatar actor={actor} />
      )}
      {item.type === "rating" ? (
        <span className={`flex h-8 shrink-0 items-center ${iconBox} text-xl font-black leading-none tabular-nums [filter:drop-shadow(0_1px_1px_rgba(0,0,0,0.65))] ${definition.tone}`} aria-hidden="true">
          {item.rating}
        </span>
      ) : (
        <span className={`flex h-8 shrink-0 items-center ${iconBox} [filter:drop-shadow(0_1px_1px_rgba(0,0,0,0.65))] ${definition.tone}`} aria-hidden="true">
          <Icon strokeWidth={2.5} className={`h-5 w-5 ${item.type === "favorite" ? "fill-current" : ""}`} />
        </span>
      )}
      <p className="min-w-0 flex-1 text-sm leading-5 text-zinc-400">
        {isSelf ? null : (
          <>
            <span className="font-semibold text-zinc-300">{actor?.displayName || actor?.username || t("Este usuario")}</span>{" "}
          </>
        )}
        {actionText}{" "}
        {ratingTargetLabel || episodeLabel}
        {item.type === "list" ? (
          <Link href={`/lists/${item.id.replace("list:", "")}`} className="ml-1 font-bold text-white hover:text-emerald-300 group-hover/row:text-emerald-300" {...ROW_PRIMARY_PROPS}>{item.name}</Link>
        ) : likeHref ? (
          <Link href={likeHref} className="ml-1 font-bold text-white hover:text-emerald-300 group-hover/row:text-emerald-300" {...ROW_PRIMARY_PROPS}>{likeTargetName(item)}</Link>
        ) : (
          // Margen: el espacio de PT Sans se perdía junto a la negrita.
          <ActivityTitle item={item} className="ml-1" />
        )}
        {/* En estrecho la fecha sigue a la frase (tras el nombre); en ancho,
            a la derecha de la fila. */}
        <NarrowActivityDate value={item.createdAt} separator className="text-xs font-semibold text-zinc-500" />
      </p>
      <WideActivityDate value={item.createdAt} />
    </article>
  );
}

// Eventos de un título (visto, nota, favorito, pendiente, reseña), solos o
// unidos con los contiguos del mismo título (activityMerge.js): la fila del
// Diario, con el título y debajo la nota y los iconos de lo que se hizo, el
// episodio y cuándo. La reseña va debajo como cita.
// Los me gusta (reseña, lista, colección, persona) y los títulos añadidos a una
// lista usan la misma fila (`targetActivitySummary`): arriba lo que se tocó y
// debajo el icono de la acción, la lista o el autor y, en las reseñas, la cita.
function TitleActivityRow({ item, actor, compact = false, posterList = false, backdropList = false }) {
  useLanguage();
  const targetSummary = item.titleActivity ? null : targetActivitySummary(item);
  const summary = item.titleActivity;
  const marks = targetSummary ? targetSummary.marks : titleActivityMarks(summary, formatScore);
  const target = targetSummary
    ? targetSummary.detail ? <TargetActivityDetail summary={targetSummary} /> : null
    : titleActivityTargetLabel(item);
  const review = targetSummary ? targetSummary.quote : summary.review;
  const hasReview = Boolean(review?.body);
  const likeHref = targetSummary ? likeTargetHref(item) : null;
  const withAvatar = !(backdropList || posterList);
  // Con reseña, el cartel va arriba (self-start) y el bloque de texto centrado
  // respecto a él: si el bloque es más alto, empieza en el borde superior del
  // cartel y el avatar nunca lo sobrepasa.
  const posterAlign = hasReview ? "self-start" : "";
  const title = (
    <p className={`min-w-0 truncate ${PROFILE_LIST_TITLE_CLASS}`}>
      {likeHref ? (
        <Link href={likeHref} className="font-bold text-white transition-colors hover:text-emerald-300 group-hover/row:text-emerald-300" {...ROW_PRIMARY_PROPS}>{likeTargetName(item)}</Link>
      ) : (
        <ActivityTitle item={item} />
      )}
    </p>
  );
  const marksLine = (
    <ActivityMarksLine
      marks={marks}
      className="mt-1.5"
      // Si solo queda la fecha (en ancho va a la derecha), fuera también el punto.
      childrenClassName={target ? "" : "@[640px]/detail-page:hidden"}
    >
      {target ? <span className="tabular-nums">{target}</span> : null}
      {/* En estrecho la fecha sigue a las marcas (y al detalle) en vez de ir a
          la derecha de la fila; en ancho, a la derecha. */}
      <NarrowActivityDate value={item.createdAt} separator={Boolean(target)} />
    </ActivityMarksLine>
  );
  return (
    <article className={`${LIST_ROW_SURFACE} ${ROW_PRIMARY_CLASS} ${activityRowPad(compact)}`} onClick={openRowPrimary}>
      <div className={`flex min-w-0 items-center ${ACTIVITY_ROW_GAP}`}>
        {backdropList ? (
          <ActivityPoster item={item} backdrop className={`${ACTIVITY_BACKDROP_CLASS} ${posterAlign}`} />
        ) : posterList ? (
          <ActivityPoster item={item} className={`${ACTIVITY_POSTER_CLASS} ${posterAlign}`} />
        ) : null}
        {hasReview ? (
          /* Con reseña: arriba, (el avatar centrado con) el título y las
             marcas, como en las filas sin reseña, y debajo la reseña, alineada
             con el avatar (o con el título si no lo hay). */
          <div className="min-w-0 flex-1">
            <div className={`flex min-w-0 items-center ${ACTIVITY_ROW_GAP}`}>
              {withAvatar ? <ActivityAvatar actor={actor} /> : null}
              <div className="min-w-0 flex-1">
                {title}
                {marksLine}
              </div>
            </div>
            <ReviewQuote review={review} size="lg" lines={2} className="mt-2 min-w-0" />
          </div>
        ) : (
          <div className={`flex min-w-0 flex-1 items-center ${ACTIVITY_ROW_GAP}`}>
            {withAvatar ? <ActivityAvatar actor={actor} /> : null}
            <div className="min-w-0 flex-1">
              {title}
              {marksLine}
            </div>
          </div>
        )}
        <WideActivityDate value={item.createdAt} />
      </div>
    </article>
  );
}

// Detalle tras el icono de un me gusta o de un añadido a una lista: la lista,
// o «Lista de» / «Reseña de» y el autor enlazado a su perfil.
function TargetActivityDetail({ summary }) {
  const { detail, author } = summary;
  if (!detail) return null;
  if (!author) return detail;
  return (
    <>
      {detail}{" "}
      {author.href ? (
        <Link href={author.href} className="text-zinc-400 transition-colors hover:text-emerald-300">{author.name}</Link>
      ) : (
        author.name
      )}
    </>
  );
}

function ActivityFeed({ items, actor, isSelf = false, compact = false, posterList = false, backdropList = false, animateWithin }) {
  useLanguage();
  // Solo se unen eventos contiguos: el orden del feed no cambia.
  const entries = useMemo(() => mergeContiguousTitleEvents(items), [items]);
  return (
    <ol className={compact ? "space-y-2" : "space-y-3"} role="list">
      {entries.map((item, index) => (
        <li key={item.id}>
          <ProfileEntrance flipKey={item.id} index={index} total={entries.length} animateWithin={animateWithin}>
            {item.titleActivity || targetActivitySummary(item) ? (
              <TitleActivityRow item={item} actor={actor} compact={compact} posterList={posterList} backdropList={backdropList} />
            ) : item.type === "review" ? (
              <ActivityReview item={item} actor={actor} isSelf={isSelf} compact={compact} posterList={posterList} backdropList={backdropList} />
            ) : (
              <ActivityRow item={item} actor={actor} isSelf={isSelf} compact={compact} posterList={posterList} backdropList={backdropList} />
            )}
          </ProfileEntrance>
        </li>
      ))}
    </ol>
  );
}
const EMPTY_SOCIAL_RELATION = Object.freeze({ users: [], hasMore: false, offset: 0 });
const EMPTY_SOCIAL_RELATIONS = Object.freeze({
  followers: EMPTY_SOCIAL_RELATION,
  following: EMPTY_SOCIAL_RELATION,
});

// Fila de la sección Reseñas: la de una reseña en Actividad, vista con póster
// (`TitleActivityRow` con reseña), sin el avatar. El cartel va arriba y el
// bloque de título, marcas y reseña, centrado respecto a él. Las marcas son la
// nota del autor (si la hay) y el bocadillo de reseña; en estrecho la fecha
// sigue a las marcas y en ancho va a la derecha.
function ReviewCard({ item }) {
  const { t } = useLanguage();
  const ratingVal = Number(item?.rating) > 0 ? Number(item.rating) : null;
  const marks = [
    ...(ratingVal != null ? [{ id: "rating", value: formatScore(ratingVal), label: t("Nota: {value}", { value: formatScore(ratingVal) }) }] : []),
    { id: "review", label: t("Reseña") },
  ];

  return (
    <article className={`${LIST_ROW_SURFACE} ${ROW_PRIMARY_CLASS} ${activityRowPad(false)}`} onClick={openRowPrimary}>
      <div className={`flex min-w-0 items-center ${ACTIVITY_ROW_GAP}`}>
        <ActivityPoster item={item} className={`${ACTIVITY_POSTER_CLASS} self-start`} />
        <div className="min-w-0 flex-1">
          <p className={`min-w-0 truncate ${PROFILE_LIST_TITLE_CLASS}`}>
            <ActivityTitle item={item} />
          </p>
          <ActivityMarksLine marks={marks} className="mt-1.5" childrenClassName="@[640px]/detail-page:hidden">
            <ActivityDate value={item.createdAt} className="tabular-nums" />
          </ActivityMarksLine>
          <ReviewQuote review={item} size="lg" lines={2} className="mt-2 min-w-0" />
        </div>
        <ActivityDate
          value={item.createdAt}
          wide={relativeActivityTime(item.createdAt)}
          wideClassName="hidden @[640px]/detail-page:inline"
          narrowClassName="@[640px]/detail-page:hidden"
          className={`${ACTIVITY_TIME_RIGHT} hidden @[640px]/detail-page:block`}
        />
      </div>
    </article>
  );
}

// ===================== SECCIÓN LISTAS: TARJETA DE PORTADA =====================
// La MISMA tarjeta que la vista «Cuadrícula» de /lists (`ListShowcaseCard`):
// pósters en abanico con hover en escritorio, fila compacta de cinco pósters en
// móvil, nombre, descripción y pie con el dueño y el nº de títulos.
//
// La API del perfil entrega cada lista con nombre, descripción y nº de títulos,
// pero SIN los títulos que la componen. Los items se piden por lista con el
// mismo endpoint que usa /lists (`GET /lists/:id`, que sirve también las listas
// públicas de otro usuario) y sus pósters se eligen con la escalera de idioma
// por el lote de /api/tmdb/artwork (`requestListArtwork`), igual que en /lists.
// Ocurre solo cuando la tarjeta se acerca a la pantalla y queda cacheado para
// que volver a la sección no repita ninguna petición.
const profileListItemsCache = new Map();

function useInViewOnce(rootMargin = "320px 0px") {
  const ref = useRef(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node || inView) return undefined;
    if (typeof IntersectionObserver === "undefined") {
      setInView(true);
      return undefined;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setInView(true);
      },
      { rootMargin },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [inView, rootMargin]);

  return [ref, inView];
}

// `null` mientras se piden; array (posiblemente vacío) una vez resueltos.
function useProfileListPreview(listId) {
  const [ref, inView] = useInViewOnce();
  const key = String(listId || "");
  const [items, setItems] = useState(() => profileListItemsCache.get(key) || null);

  useEffect(() => {
    if (!inView || !key) return undefined;

    const cached = profileListItemsCache.get(key);
    if (cached) {
      setItems(cached);
      return undefined;
    }

    let alive = true;
    setItems(null);
    getListDetails({ listId: key })
      .then((detail) =>
        // Cinco pósters es lo que pinta la tarjeta; pedir más artwork sería
        // gastar peticiones en imágenes que no se ven.
        enrichListPreviewArtwork(
          Array.isArray(detail?.items) ? detail.items : [],
          { resolvePicks: requestListArtwork, limit: 5 },
        ),
      )
      .then((next) => {
        profileListItemsCache.set(key, next);
        if (alive) setItems(next);
      })
      .catch(() => {
        // Una lista que el visitante no puede abrir (privada, borrada) no debe
        // dejar la portada latiendo para siempre: se resuelve vacía y la
        // tarjeta enseña su marcador.
        profileListItemsCache.set(key, []);
        if (alive) setItems([]);
      });

    return () => {
      alive = false;
    };
  }, [inView, key]);

  return [ref, items];
}

function ProfileListCard({ item, actor }) {
  const { t } = useLanguage();
  const [ref, previewItems] = useProfileListPreview(item.id);
  // Elección propia o más votada de cada título: al cambiar, se recalcula.
  useOwnCardPostersVersion();
  const loading = previewItems === null;
  const posters = listShowcasePosterUrls(previewItems || []);
  const ownerLabel = actor?.displayName || actor?.username || "";

  return (
    <ListShowcaseCard
      cardRef={ref}
      href={`/lists/${item.id}`}
      source="profile"
      name={item.name || t("Lista")}
      description={item.description}
      posters={posters}
      loading={loading}
      pending={loading}
      itemCount={Number(item?.itemCount ?? item?.item_count ?? 0)}
      likes={Number(item?.likes || 0)}
      ownerLabel={ownerLabel}
      ownerAvatar={actor?.avatarUrl || null}
      ownerIcon={ownerLabel ? null : ListVideo}
      breakpoint="detail-page"
      hoverEffects={false}
    />
  );
}


function ProfileMediaListItem({ item, showStars, viewerState, compact = false, statusRow = false }) {
  const { t } = useLanguage();
  const previewClick = usePreviewOpen();
  const type = getItemMediaType(item);
  const title = getItemTitle(item) || t("Sin título");
  const src = useItemCardPosterPath(item, item?.posterPath || item?.poster_path || item?.profilePosterPath);
  const date = getItemDate(item);
  const rating = viewerState?.rating ?? item?.userRating ?? item?.user_rating ?? item?.rating;
  const hasRating = Number(rating) > 0;
  const watched = Boolean(viewerState?.watched ?? item?.watched);
  // Favoritos: visto y puntuación en una tercera línea, bajo título y datos,
  // con los mismos colores que la píldora de la cuadrícula (PosterTile).
  const showStatusRow = statusRow && !showStars && (watched || hasRating);
  const sizeClass = compact ? "h-14 w-10" : PROFILE_LIST_POSTER_CLASS;

  return (
    <Link
      href={`/details/${type}/${item?.tmdbId || item?.id}`}
      onClick={previewClick(item, { mediaType: type })}
      className={`group flex min-w-0 items-center ${PROFILE_LIST_ROW_CLASS} ${LIST_ROW_SURFACE} ${LIST_ROW_SURFACE_HOVER}`}
    >
      <span className={`${sizeClass} shrink-0 overflow-hidden rounded-card-poster`}>
        {src ? <OptimizedImage src={`https://image.tmdb.org/t/p/w185${src}`} alt="" className="h-full w-full object-cover" loading="lazy" /> : <span className="flex h-full w-full items-center justify-center bg-zinc-900 text-zinc-700"><ImageOff className="h-4 w-4" /></span>}
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block truncate ${PROFILE_LIST_TITLE_CLASS} font-bold text-white transition-colors group-hover:text-emerald-300`}>{title}</span>
        <span className={`mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 ${PROFILE_LIST_META_CLASS} text-zinc-500`}>
          <span>{type === "tv" ? t("Serie") : t("Película")}</span>
          {date ? <span>{new Intl.DateTimeFormat(activeLocale(), { day: "numeric", month: "short", year: "numeric" }).format(date)}</span> : null}
        </span>
        {showStars && hasRating ? <span className="mt-1.5 block"><Stars rating={Number(rating)} /></span> : null}
        {showStatusRow ? (
          <span className={`mt-2.5 flex items-center gap-2 ${PROFILE_LIST_META_CLASS}`}>
            {watched ? (
              <span className="flex items-center text-emerald-400" title={t("Visto")}>
                <Eye className="h-4 w-4" aria-hidden="true" />
                <span className="sr-only">{t("Visto")}</span>
              </span>
            ) : null}
            {hasRating ? <span className="font-black tabular-nums leading-none text-amber-300">{rating}</span> : null}
          </span>
        ) : null}
      </span>
      {!showStars && !statusRow && hasRating ? <span className="shrink-0 text-sm font-black tabular-nums text-amber-300">{rating}</span> : null}
    </Link>
  );
}

// La nota del Diario es la del DUEÑO del perfil (el backend la manda en
// `item.rating`). El estado del visitante solo vale en su propio perfil, donde
// además va al día con lo que puntúe desde una ficha. Las demás marcas (visto,
// favorito, pendiente) siguen siendo las del visitante.
function diaryTitleState(item, viewerState, isSelfProfile) {
  if (isSelfProfile) return viewerState;
  const ownerRating = Number(item?.rating) > 0 ? Number(item.rating) : null;
  return { ...(viewerState || {}), rating: ownerRating };
}

function DiaryListItem({ item, viewerState, onOpenGroup }) {
  const { t } = useLanguage();
  const previewClick = usePreviewOpen();
  const type = getItemMediaType(item);
  const episode = getDiaryEpisode(item);
  const episodeGroup = Array.isArray(item?.episodeGroup) ? item.episodeGroup : null;
  const grouped = episodeGroup?.length > 1;
  const title = getItemTitle(item) || t("Sin título");
  const src = useItemCardPosterPath(item, item?.posterPath || item?.poster_path);
  const date = getItemDate(item);
  const href = type === "tv" && episode
    ? `/details/tv/${item.tmdbId}/season/${episode.season}/episode/${episode.episode}`
    : `/details/${type}/${item?.tmdbId || item?.id}`;
  const rating = viewerState?.rating ?? item?.rating;
  const ratingVal = Number(rating) > 0 ? Number(rating) : null;
  // Mismo lenguaje que el modal Actividad de la ficha (ActivityMarksLine): nota
  // en ámbar y ojo verde bajo el título, y detrás el episodio; la fecha, a la
  // derecha como en Actividad. La nota
  // ya no va al borde derecho de la fila.
  const marks = [
    ...(ratingVal != null ? [{ id: "rating", value: formatScore(ratingVal), label: t("Nota: {value}", { value: formatScore(ratingVal) }) }] : []),
    { id: "watched", label: t("Visto") },
    // Ya lo había visto antes de este visionado (el backend lo marca por título
    // o episodio). En un grupo de episodios basta con que lo sea uno.
    ...((grouped ? episodeGroup.some((ep) => ep?.rewatch) : item?.rewatch) ? [{ id: "rewatch", label: t("Volver a ver") }] : []),
  ];
  const episodeText = grouped
    ? [tr("{n} episodios", { n: episodeGroup.length }), formatDiaryEpisodeRange(episodeGroup)].filter(Boolean).join(" · ")
    : episode
      ? formatDiaryEpisode(episode)
      : null;
  const cardClassName = `flex w-full min-w-0 items-center gap-3 ${PROFILE_LIST_ROW_CLASS} px-3 @[640px]/detail-page:px-4 py-3 text-left transition-colors hover:bg-white/[0.035] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-400/70`;
  const cardContent = (
    <>
      {/* 16 px entre cartel y texto, como en Actividad: `mr-1` suma 4 al
          hueco de 12 de la fila; desde 1536 px el hueco ya es de 16. */}
      <span className={`${PROFILE_LIST_POSTER_CLASS} mr-1 shrink-0 overflow-hidden rounded-card-poster @[1536px]/detail-page:mr-0`}>
        {src ? <OptimizedImage src={`https://image.tmdb.org/t/p/w185${src}`} alt="" className="h-full w-full object-cover" loading="lazy" /> : <span className="flex h-full w-full items-center justify-center bg-zinc-900 text-zinc-700"><ImageOff className="h-4 w-4" /></span>}
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block truncate ${PROFILE_LIST_TITLE_CLASS} font-bold text-white transition-colors group-hover:text-emerald-300`}>{title}</span>
        <ActivityMarksLine
          marks={marks}
          className="mt-1.5"
          // Si solo queda la fecha (en ancho va a la derecha), fuera también el punto.
          childrenClassName={episodeText ? "" : "@[640px]/detail-page:hidden"}
        >
          {episodeText ? <span className="tabular-nums">{episodeText}</span> : null}
          {date ? <NarrowActivityDate value={date} separator={Boolean(episodeText)} /> : null}
        </ActivityMarksLine>
      </span>
      {/* La fecha, como en Actividad: en el móvil tras las marcas y el
          episodio; en ancho, a la derecha de la fila (relativa o con año). */}
      {date ? <WideActivityDate value={date} /> : null}
    </>
  );

  return (
    <article className={`group overflow-hidden ${LIST_ROW_SURFACE}`}>
      {grouped ? (
        <button
          type="button"
          onClick={() => onOpenGroup?.(item)}
          className={cardClassName}
          aria-haspopup="dialog"
          aria-label={t("Ver {n} episodios agrupados de {title}", { n: episodeGroup.length, title })}
        >
          {cardContent}
        </button>
      ) : (
        <Link
          href={href}
          onClick={previewClick(item, { mediaType: type, episode: getEpisodePreview(item) })}
          className={cardClassName}
          aria-label={t("Ver {title}{value}", { title, value: ratingVal != null ? t(". Nota: {value}", { value: formatScore(ratingVal) }) : "" })}
        >
          {cardContent}
        </Link>
      )}
    </article>
  );
}

function DiaryGroupedEpisodeRow({ item, stillPath }) {
  const { t } = useLanguage();
  const previewClick = usePreviewOpen();
  const episode = getDiaryEpisode(item);
  const title = getItemTitle(item) || t("Episodio");
  // Una miniatura panorámica no debe reutilizar un póster vertical: se recorta
  // y da una falsa sensación de backdrop. Sólo se muestra el still real del
  // episodio (o un estado neutro si TMDb no dispone de él).
  const imagePath = stillPath || item?.stillPath || item?.still_path || item?.backdropPath || item?.backdrop_path;
  const href = episode
    ? `/details/tv/${item.tmdbId}/season/${episode.season}/episode/${episode.episode}`
    : `/details/tv/${item.tmdbId}`;

  return (
    <div className="group/subitem relative overflow-hidden rounded-card border border-white/5 bg-white/[0.02] transition-all duration-300 hover:border-white/10 hover:bg-white/[0.06]">
      <Link
        href={href}
        onClick={previewClick(item, { mediaType: "tv", episode: getEpisodePreview(item) })}
        className="flex items-center gap-3 p-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-400/70"
      >
        <div className="relative aspect-video w-24 shrink-0 overflow-hidden rounded-card-video shadow-md sm:w-28">
          {imagePath ? (
            <OptimizedImage src={`https://image.tmdb.org/t/p/w780${imagePath}`} alt="" className="h-full w-full object-cover" loading="lazy" />
          ) : (
            <span className="flex h-full w-full items-center justify-center bg-zinc-900 text-zinc-700"><ImageOff className="h-5 w-5" /></span>
          )}
        </div>
        <div className="min-w-0 flex-1 pr-12 sm:pr-14">
          <p className="text-sm font-bold text-emerald-300 sm:text-[15px]">{formatDiaryEpisode(episode) || "—"}</p>
          <p className="mt-0.5 line-clamp-1 text-xs text-zinc-300 sm:text-sm">{title}</p>
        </div>
        <ChevronRight className="h-4 w-4 shrink-0 text-zinc-500 transition-colors group-hover/subitem:text-emerald-400" aria-hidden="true" />
      </Link>
    </div>
  );
}

function DiaryGroupedEpisodesModal({ entry, onClose }) {
  const { t } = useLanguage();
  const drawerWidth = useDrawerWidth();
  const [mounted, setMounted] = useState(false);
  const previewClick = usePreviewOpen();
  const episodes = Array.isArray(entry?.episodeGroup) ? entry.episodeGroup : [];
  const title = getItemTitle(entry) || t("Serie");
  const posterPath = useItemCardPosterPath(entry, entry?.posterPath || entry?.poster_path);
  const href = `/details/tv/${entry?.tmdbId || entry?.id}`;
  const episodeStills = useDiaryEpisodeStills(entry?.tmdbId, episodes);

  useEffect(() => setMounted(true), []);
  useModalGuard({ open: mounted, onClose });

  if (!mounted || !episodes.length) return null;

  return createPortal(
    <motion.div
      className="fixed inset-0 z-[10000] flex items-center justify-center p-4 transition-[right] duration-300 ease-out sm:p-6"
      style={{ right: `${drawerWidth}px` }}
      data-detail-modal-layer=""
      onClick={(event) => event.stopPropagation()}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-lg"
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onClose();
        }}
        aria-hidden="true"
      />
      <motion.section
        className={`relative isolate flex sv-modal-max-h w-full max-w-xl flex-col overflow-hidden rounded-[2rem] ${LIQUID_GLASS_PANEL}`}
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="diary-grouped-episodes-title"
        aria-describedby="diary-grouped-episodes-description"
        initial={{ opacity: 0, scale: 0.95, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 10 }}
        transition={{ duration: 0.3, ease: "easeOut" }}
      >
        <div className="pointer-events-none absolute inset-0 -z-10 rounded-[inherit] bg-[radial-gradient(circle_at_12%_0%,rgba(16,185,129,0.12),transparent_34%),linear-gradient(135deg,rgba(255,255,255,0.05),transparent_42%)]" aria-hidden="true" />
        <header className="flex w-full shrink-0 items-center justify-between gap-4 bg-white/[0.025] px-5 py-4 sm:px-8 sm:pb-6 sm:pt-8">
          <div className="flex min-w-0 items-center gap-3 sm:gap-4">
            <div className="aspect-[2/3] w-10 shrink-0 overflow-hidden rounded-card-poster shadow-inner sm:w-12">
              {posterPath ? <OptimizedImage src={`https://image.tmdb.org/t/p/w185${posterPath}`} alt="" className="h-full w-full object-cover" /> : <span className="flex h-full w-full items-center justify-center bg-zinc-900 text-zinc-700"><ImageOff className="h-4 w-4" /></span>}
            </div>
            <div className="min-w-0">
              <p className="mb-0.5 text-[10px] font-black uppercase tracking-[0.22em] text-emerald-300">{t("Serie")}</p>
              <h2 id="diary-grouped-episodes-title" className="truncate text-lg font-black tracking-tight text-white sm:text-xl">
                <Link href={href} onClick={previewClick(entry, { mediaType: "tv" })} className="transition-colors hover:text-emerald-300">{title}</Link>
              </h2>
              <p id="diary-grouped-episodes-description" className="mt-0.5 text-xs font-medium text-zinc-400 sm:text-sm">{t("{n} episodios agrupados", { n: episodes.length })}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 text-white/70 shadow-sm transition hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300" title={t("Cerrar (Esc)")} aria-label={t("Cerrar episodios agrupados")}>
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>
        <div className="sv-modal-scroll-fade min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain p-5 sm:px-8 sm:py-6">
          {episodes.map((episode, index) => {
            const episodeMeta = getDiaryEpisode(episode);
            const stillPath = episodeMeta
              ? episodeStills.get(diaryEpisodeStillKey(episodeMeta.season, episodeMeta.episode))
              : null;
            return <DiaryGroupedEpisodeRow key={`${episode.id || episode.tmdbId || "episode"}-${index}`} item={episode} stillPath={stillPath} />;
          })}
        </div>
      </motion.section>
    </motion.div>,
    document.body,
  );
}

const PROFILE_POSTER_GRID_CLASS = Object.freeze({
  grid: "grid gap-3 grid-cols-3 @[640px]/detail-page:grid-cols-4 @[768px]/detail-page:grid-cols-5 @[1024px]/detail-page:grid-cols-6 @[1280px]/detail-page:grid-cols-6",
  compact: "grid gap-2 grid-cols-4 @[640px]/detail-page:grid-cols-5 @[768px]/detail-page:grid-cols-6 @[1024px]/detail-page:grid-cols-7 @[1280px]/detail-page:grid-cols-8",
});

// Backdrop: las columnas de Favoritos con la imagen horizontal.
const PROFILE_BACKDROP_GRID_CLASS = Object.freeze({
  grid: "grid gap-3 grid-cols-2 @[768px]/detail-page:grid-cols-3",
  compact: "grid gap-2 grid-cols-2 @[640px]/detail-page:grid-cols-3 @[768px]/detail-page:grid-cols-4",
});
const PROFILE_BACKDROP_SIZES = Object.freeze({
  grid: "(min-width: 768px) 33vw, 50vw",
  compact: "(min-width: 768px) 25vw, (min-width: 640px) 33vw, 50vw",
});

function profilePosterGridClass(view, imageMode = "poster") {
  const classes = imageMode === "backdrop" ? PROFILE_BACKDROP_GRID_CLASS : PROFILE_POSTER_GRID_CLASS;
  return view === "compact" ? classes.compact : classes.grid;
}

function DiaryPosterItems({ items, view, viewerTitleStates, isSelfProfile = false, animateWithin, indexOffset = 0, entranceTotal }) {
  const [selectedGroup, setSelectedGroup] = useState(null);
  const collapsedItems = useMemo(() => collapseDiaryEpisodes(items), [items]);
  const keys = useMemo(() => uniqueCardKeys(collapsedItems, diaryItemKey), [collapsedItems]);
  const entrance = (index) => ({
    flipKey: diaryItemKey(collapsedItems[index]),
    index: indexOffset + index,
    total: entranceTotal ?? collapsedItems.length,
    animateWithin,
    view,
  });

  if (view === "list") {
    return (
      <>
        <div className="space-y-2">
          {collapsedItems.map((item, index) => {
            return (
              <ProfileEntrance key={keys[index]} {...entrance(index)}>
                <DiaryListItem
                  item={item}
                  viewerState={diaryTitleState(item, viewerTitleStates[titleStateKey(item)], isSelfProfile)}
                  onOpenGroup={setSelectedGroup}
                />
              </ProfileEntrance>
            );
          })}
        </div>
        <AnimatePresence>
          {selectedGroup ? <DiaryGroupedEpisodesModal entry={selectedGroup} onClose={() => setSelectedGroup(null)} /> : null}
        </AnimatePresence>
      </>
    );
  }

  return (
    <div className={profilePosterGridClass(view)}>
      {collapsedItems.map((item, index) => {
        const group = item.episodeGroup;
        const grouped = group?.length > 1;
        const compactCard = view === "compact";
        return (
          <ProfileEntrance
            key={keys[index]}
            {...entrance(index)}
            className={`relative ${compactCard ? "z-0 overflow-visible focus-within:z-[40] hover:z-[50]" : ""}`}
          >
            <PosterTile
              item={item}
              showStars
              viewerState={diaryTitleState(item, viewerTitleStates[titleStateKey(item)], isSelfProfile)}
              starIconClassName={view === "compact" ? "h-2.5 w-2.5" : undefined}
              compactIndicator={view === "compact"}
              hoverExpand={view === "compact"}
              sheen
              cornerOverlay={grouped ? (
                <>
                  <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-20 bg-gradient-to-b from-black/50 via-black/10 to-transparent" />
                  <div className={`pointer-events-none absolute left-0 top-0 z-30 flex items-center justify-center rounded-br-2xl bg-emerald-500/15 text-emerald-300 shadow-sm backdrop-blur-md ${compactCard ? "p-1.5 @[640px]/detail-page:p-2" : "p-2 @[640px]/detail-page:p-2.5"}`}>
                    <div className={`flex items-center font-bold ${compactCard ? "gap-1 text-[10px] @[640px]/detail-page:text-xs" : "gap-1 text-xs @[640px]/detail-page:text-sm"}`}>
                      <Layers className={compactCard ? "h-3.5 w-3.5 @[640px]/detail-page:h-4 @[640px]/detail-page:w-4" : "h-4 w-4 @[640px]/detail-page:h-[18px] @[640px]/detail-page:w-[18px]"} aria-hidden="true" />
                      <span>{group.length}</span>
                    </div>
                  </div>
                </>
              ) : null}
              onClick={grouped ? (event) => {
                event.preventDefault();
                setSelectedGroup(item);
              } : undefined}
            />
          </ProfileEntrance>
        );
      })}
      <AnimatePresence>
        {selectedGroup ? <DiaryGroupedEpisodesModal entry={selectedGroup} onClose={() => setSelectedGroup(null)} /> : null}
      </AnimatePresence>
    </div>
  );
}

function ProfileGroupHeading({ children }) {
  return (
    <h2 className="mb-3 flex items-center gap-2 border-b border-emerald-400/15 pb-2 text-xs font-bold uppercase tracking-[0.16em] text-emerald-300">
      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
      {children}
    </h2>
  );
}

// Título de un subgrupo: más discreto que el del grupo, con su recuento.
function ProfileSubGroupHeading({ children, count }) {
  return (
    <h3 className="mb-2.5 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-300">
      <span className="min-w-0 truncate">{children}</span>
      <span className="shrink-0 text-[10px] text-emerald-300/80">{count}</span>
      <span className="h-px flex-1 bg-gradient-to-r from-emerald-400/25 to-transparent" aria-hidden="true" />
    </h3>
  );
}

// Interlineado entero (`leading-4`): con el «normal» de PT Sans a 11 px la
// cabecera medía 28,5 px y todas las filas de debajo quedaban a medio píxel.
// Chrome pinta el texto en píxel entero y los iconos no, así que en esas filas
// el texto de la línea de marcas (episodios del Diario) quedaba 1 px por encima
// del ojo.
function ProfileMonthHeading({ children }) {
  return (
    <h2 className="mb-3 flex items-center gap-3 text-center text-[11px] leading-4 font-bold uppercase tracking-[0.14em] text-emerald-200">
      <span className="h-px flex-1 bg-gradient-to-r from-transparent to-emerald-400/35" aria-hidden="true" />
      <span className="rounded-full bg-emerald-400/[0.09] px-3 py-1.5 shadow-sm">{children}</span>
      <span className="h-px flex-1 bg-gradient-to-l from-transparent to-emerald-400/35" aria-hidden="true" />
    </h2>
  );
}

// Entrada de las páginas de usuario, con el índice contado en toda la sección
// (`indexOffset`) y su total (`entranceTotal`).
function ProfilePosterItems({ items, view, imageMode = "poster", showStars, viewerTitleStates, animateWithin, fixedIndicator = false, indexOffset = 0, entranceTotal }) {
  const keys = useMemo(() => uniqueCardKeys(items, profileItemKey), [items]);
  const entrance = (index) => ({
    flipKey: profileItemKey(items[index]),
    index: indexOffset + index,
    total: entranceTotal ?? items.length,
    animateWithin,
    view,
  });
  if (view === "list") {
    return (
      <div className="space-y-2">
        {items.map((item, index) => (
          <ProfileEntrance key={keys[index]} {...entrance(index)}>
            <ProfileMediaListItem
              item={item}
              showStars={showStars}
              viewerState={viewerTitleStates[titleStateKey(item)]}
              statusRow={fixedIndicator === "favorite"}
            />
          </ProfileEntrance>
        ))}
      </div>
    );
  }

  return (
    <div className={profilePosterGridClass(view, imageMode)}>
      {items.map((item, index) => (
        <ProfileEntrance
          key={keys[index]}
          {...entrance(index)}
          className={view === "compact" ? "relative z-0 overflow-visible focus-within:z-[40] hover:z-[50]" : undefined}
        >
          <PosterTile
            item={item}
            showStars={showStars}
            viewerState={viewerTitleStates[titleStateKey(item)]}
            starIconClassName={view === "compact" ? "h-2.5 w-2.5" : undefined}
            compactIndicator={view === "compact"}
            hoverExpand={view === "compact"}
            sheen
            backdrop={imageMode === "backdrop"}
            backdropSizes={view === "compact" ? PROFILE_BACKDROP_SIZES.compact : PROFILE_BACKDROP_SIZES.grid}
            fixedIndicator={fixedIndicator}
            // Sin píldora fija bajo la tarjeta en móvil/táctil: los estados
            // solo se ven en el overlay de hover del ordenador.
            showFixedIndicator={false}
          />
        </ProfileEntrance>
      ))}
    </div>
  );
}

function profileGridColumnCount(view, imageMode = "poster") {
  if (typeof window === "undefined") return 0;
  const width = window.innerWidth;
  if (imageMode === "backdrop") {
    if (view === "compact") return width >= 768 ? 4 : width >= 640 ? 3 : 2;
    return width >= 768 ? 3 : 2;
  }
  if (view === "compact") {
    if (width >= 1280) return 8;
    if (width >= 1024) return 7;
    if (width >= 768) return 6;
    if (width >= 640) return 5;
    return 4;
  }
  if (width >= 1024) return 6;
  if (width >= 768) return 5;
  if (width >= 640) return 4;
  return 3;
}

// Tamaño de página del backend (máximo permitido). Igual que el Historial, se
// piden lotes grandes para llenar la pantalla de una vez y minimizar reflows.
const PROFILE_SECTION_PAGE_SIZE = 60;
// Páginas pedidas a la vez al cargar el resto de una sección para el buscador.
const PROFILE_SEARCH_PARALLEL_PAGES = 6;
// Límite duro de lotes encadenados al llenar la primera pantalla (evita bucles).
const PROFILE_FILL_MAX_PAGES = 6;

// Estima cuántas TARJETAS hacen falta para cubrir el viewport (con algo de
// sobrellenado), alineadas a filas completas. Sirve tanto para el objetivo de
// carga inicial como para el número de esqueletos, de modo que la altura del
// esqueleto se parezca a la del contenido final y no haya salto/parpadeo.
function estimateFillCount(config, controls, imageMode = "poster") {
  if (typeof window === "undefined") return 30;
  const isPosters = config?.layout === "posters";
  const view = controls?.view;
  const columns = isPosters && view !== "list" ? profileGridColumnCount(view, imageMode) || 1 : 1;
  const viewportHeight = window.innerHeight || 800;

  let rowHeight;
  if (!isPosters || view === "list") {
    // Filas de lista / reseñas / actividad (aprox.). En la lista de carteles la
    // fila crece con el cartel (PROFILE_LIST_POSTER_CLASS).
    const width = window.innerWidth || 0;
    rowHeight = isPosters
      ? width >= 1536 ? 144 : width >= 1280 ? 124 : 108
      : 88;
  } else {
    const container = Math.min(window.innerWidth || 1120, 1120) - 32;
    const gap = view === "compact" ? 8 : 12;
    const cardWidth = (container - gap * (columns - 1)) / columns;
    rowHeight = imageMode === "backdrop"
      ? cardWidth * 0.5625 + 28 + gap // backdrop 16:9 + fila de estrellas + gap
      : cardWidth * 1.5 + 28 + gap; // póster 2:3 + fila de estrellas + gap
  }

  const rows = Math.ceil((viewportHeight * 1.25) / Math.max(rowHeight, 1)) + 1;
  const target = rows * columns;
  const aligned = columns > 1 ? Math.ceil(target / columns) * columns : target;
  const floor = isPosters ? 24 : 12;
  return Math.min(240, Math.max(floor, aligned));
}

// Animación de entrada de cada tarjeta de sección: la MISMA que la de las
// páginas de usuario Favoritos y Pendientes (`FavoriteCard`) en todas las
// secciones. Web Animations una sola vez al montar, desde `scale(0.95)`
// (cuadrícula, 200 ms) o `translateY(10px) scale(0.95)` (lista, compacta y
// filas de Actividad o Reseñas, 250 ms), con la cascada de 30 ms por tarjeta
// (15 ms y tope de 250 ms con más de 30) que sigue de un grupo al siguiente
// (`index` es el índice en toda la sección). DESACTIVADA al volver atrás. Las
// tarjetas ya montadas no re-animan: la recolocación al ordenar o agrupar la
// anima <FlipReorder> por `data-flip-key`, y al cambiar de vista la cuadrícula
// se monta de nuevo y vuelve a entrar (como en Favoritos).
// Lo más que una sección espera, con la agrupación anterior y las tarjetas
// quietas, a los datos de la agrupación nueva (ver `appliedGrouping`).
const PROFILE_GROUPING_MAX_WAIT_MS = 4000;

function ProfileEntrance({ view = "list", flipKey, index = 0, total = 0, animateWithin = 24, className, children }) {
  const isBackNav = useIsHistoryNavigation();
  // Se animan todas las tarjetas que caben en pantalla en el modo de vista
  // actual (`animateWithin` = estimación de llenado). Decidido al montar.
  const [{ shouldAnimate, animDelay }] = useState(() => ({
    shouldAnimate: !isBackNav && index < Math.max(1, animateWithin),
    animDelay: total > 30 ? Math.min(index * 0.015, 0.25) : index * 0.03,
  }));
  const ref = useRef(null);
  const rows = view !== "grid";
  useCardEntrance(ref, {
    enabled: shouldAnimate,
    delayS: animDelay,
    durationS: rows ? 0.25 : 0.2,
    fromTransform: rows ? "translateY(10px) scale(0.95)" : "scale(0.95)",
  });
  return (
    <div ref={ref} className={className} data-flip-key={flipKey} data-profile-card="">
      {children}
    </div>
  );
}

// Secciones con la entrada de las páginas de usuario Favoritos y Pendientes.
export const PROFILE_USER_PAGE_ENTRANCE_SECTIONS = new Set(["favorites", "watchlist", "ratings"]);

function ProfileContentSection({ username, section, actor, entrance = null }) {
  const { t } = useLanguage();
  const { user: viewer } = useAuth();
  const isBackNav = useIsHistoryNavigation();
  const config = SECTIONS[section];
  const cacheKey = profileSectionCacheKey(username, section);
  const profileKey = profileViewPreferenceKey(username, section);
  // En una vuelta desde DetailsClient la instantánea de la sección debe estar
  // disponible en el primer frame, no esperar a que un efecto vuelva a leerla.
  // La ruta normal continúa usando sólo la caché viva en memoria para mantener
  // la hidratación estable. Sin conexión cada página guardada se abre como un
  // documento nuevo (memoria vacía): leer la instantánea evita pasar por el
  // esqueleto al cambiar de sección. La sección solo monta tras resolver el
  // perfil en el cliente, así que no interviene en la hidratación.
  const [initialSection] = useState(() => {
    const memory = profileSectionCache.get(cacheKey);
    return memory || (isBackNav || !isServerReachable() ? getCachedProfileSection(cacheKey) : null);
  });
  const [items, setItems] = useState(() => initialSection?.items || []);
  const [status, setStatus] = useState(() => initialSection ? "ready" : "loading");
  const [offset, setOffset] = useState(() => initialSection?.offset || 0);
  const [hasMore, setHasMore] = useState(() => initialSection?.hasMore || false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);
  // Nodo en estado (ref de callback), no useRef: el centinela solo se monta
  // cuando la ventana de render ya ha revelado todas las tarjetas cargadas, y
  // en móvil eso pasa DESPUÉS de que el efecto del observer haya corrido. Con
  // un useRef el efecto veía `null` y no volvía a ejecutarse al aparecer el
  // centinela: la sección se quedaba en la primera tanda.
  const [loadMoreNode, setLoadMoreNode] = useState(null);
  const loadingMoreRef = useRef(false);
  // Un sentinel puede seguir dentro del rootMargin después de añadir una página.
  // Como el observer se vuelve a conectar al terminar cada petición, eso podía
  // encadenar cargas y hacer parpadear «Cargando más...» sin que el usuario
  // avanzase por el feed. Para Actividad esperamos a que el sentinel salga y
  // vuelva a entrar en la zona de precarga antes de iniciar otra página.
  const activityLoadArmedRef = useRef(true);
  const activityObservedNodeRef = useRef(null);
  const viewerTitleStates = useViewerTitleStates(items, Boolean(viewer?.username));
  const menuEnabled = PROFILE_MENU_SECTIONS.has(section);
  const [controls, setControls] = useState(() => getSectionPreference(cacheKey, section, profileKey));
  // Póster o backdrop en las cuadrículas de Favoritos, Pendientes y
  // Puntuaciones. Se lee antes del primer pintado, como la vista.
  const imageModeEnabled = PROFILE_IMAGE_MODE_SECTIONS.has(section);
  const [storedImageMode, setStoredImageMode] = useState("poster");
  const imageMode = imageModeEnabled ? storedImageMode : "poster";
  const updateImageMode = useCallback((mode) => {
    setStoredImageMode(mode);
    saveProfileImageMode(mode);
  }, []);
  // Nº de tarjetas objetivo para llenar la primera pantalla (carga y esqueleto).
  const fillTargetRef = useRef(30);

  // La lectura se realiza antes del primer pintado del navegador para que la
  // cuadrícula/lista/compacta guardada no llegue a verse como el modo por
  // defecto al entrar o volver a una sección.
  useLayoutEffect(() => {
    const storedView = readStoredProfileView(profileKey);
    if (storedView) profileViewPreferences.set(profileKey, storedView);
    const nextControls = getSectionPreference(cacheKey, section, profileKey);
    const nextImageMode = readStoredProfileImageMode();
    fillTargetRef.current = estimateFillCount(
      config,
      nextControls,
      PROFILE_IMAGE_MODE_SECTIONS.has(section) ? nextImageMode : "poster",
    );
    setControls(nextControls);
    setStoredImageMode(nextImageMode);
  }, [cacheKey, config, profileKey, section]);

  const updateControls = (patch) => {
    setControls((current) => {
      const isManualGroupChange = Object.hasOwn(patch, "group") && !Object.hasOwn(patch, "autoMonthGroup");
      const next = { ...current, ...patch, ...(isManualGroupChange ? { autoMonthGroup: false } : {}) };
      // Sin agrupación, o agrupando por lo que se subagrupaba, la subagrupación sobra.
      if (next.group === "none" || next.group === next.subGroup) next.subGroup = "none";
      profileSectionPreferences.set(cacheKey, next);
      if (Object.hasOwn(patch, "view")) saveProfileView(profileKey, next.view);
      return next;
    });
  };

  // ¿Se está viendo el PROPIO perfil? Solo entonces tiene sentido fusionar las
  // altas optimistas (afectan a las listas del usuario logueado).
  const isSelfProfile =
    Boolean(viewer?.username) &&
    String(viewer.username).toLowerCase() === String(username).toLowerCase();
  const pendingListType = PROFILE_PENDING_LIST_BY_SECTION[section] || null;

  // Cambios en vivo: cuando se añade/quita/puntúa desde una ficha (o el modal
  // abierto sobre el propio Perfil), el store optimista cambia y disparamos este
  // contador para volver a fusionar y reflejarlo AL INSTANTE, sin recargar.
  const [pendingVersion, setPendingVersion] = useState(0);
  useEffect(() => {
    if (!isSelfProfile || !pendingListType) return undefined;
    const onChange = (event) => {
      const types = event?.detail?.listTypes;
      if (Array.isArray(types) && types.includes(pendingListType)) {
        setPendingVersion((value) => value + 1);
      }
    };
    window.addEventListener(LIST_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(LIST_CHANGED_EVENT, onChange);
  }, [isSelfProfile, pendingListType]);

  // Fusiona los títulos recién añadidos (store optimista) en el pintado
  // instantáneo, para que aparezcan A LA VEZ que el resto y no "después" cuando
  // la revalidación (lenta en producción) confirme. Se deduplica contra lo ya
  // presente; en cuanto los datos frescos lo incluyen, el efecto de carga poda
  // la entrada pendiente y este merge deja de añadirla. Las bajas (removedKeys)
  // filtran también los items ya presentes en `items`.
  const sourceItems = useMemo(() => {
    if (section === "activity") return dedupeActivityItems(items);
    if (!isSelfProfile || !pendingListType) return items;
    const changes = getPendingListChanges(pendingListType);
    if (section !== "watched") {
      return mergePendingProfileListItems(items, section, changes);
    }
    const { additions, removedKeys } = changes;
    const historyRemovals =
      getPendingHistoryRemovals();
    if (!additions.length && !removedKeys.size && !historyRemovals.length) {
      return items;
    }
    const keyOf = (it) => pendingItemKey(getItemMediaType(it), it?.tmdbId ?? it?.id);
    const present = new Set(items.map(keyOf));
    const base = removedKeys.size ? items.filter((it) => !removedKeys.has(keyOf(it))) : items;
    const prepend = additions
      .filter((a) => !present.has(a.key))
      .map((a) => buildPendingProfileItem(a, section));
    const merged = prepend.length ? [...prepend, ...base] : base;
    return filterPendingHistoryRemovals(merged, historyRemovals);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, isSelfProfile, pendingListType, section, pendingVersion]);

  // La búsqueda mira también el nombre en inglés y en español (llegan al escribir).
  const titleNamesVersion = useTitleNameSearch(menuEnabled ? sourceItems : null, controls.query);
  // Orden y agrupaciones válidos para quien mira (sin sesión no hay «Mis notas»,
  // «Veces vista» ni «Vista reciente»); lo guardado que ya no exista vuelve al
  // valor por defecto.
  const viewerSignedIn = Boolean(viewer?.username);
  const titleList = TITLE_LIST_SECTIONS.has(section);
  const menuOptions = useMemo(() => sectionMenuOptions(section, viewerSignedIn), [section, viewerSignedIn, t]);
  const menuControls = useMemo(() => {
    const hasSort = menuOptions.sorts.some(([value]) => value === controls.sort);
    const hasGroup = menuOptions.groups.some(([value]) => value === controls.group);
    if (hasSort && hasGroup) return controls;
    return {
      ...controls,
      sort: hasSort ? controls.sort : titleList ? TITLE_LIST_DEFAULT_SORT : "recent",
      group: hasGroup ? controls.group : "none",
      subGroup: hasGroup ? controls.subGroup : "none",
    };
  }, [controls, menuOptions, titleList]);
  // Filtros avanzados (los de Favoritos y Pendientes) en las secciones de títulos.
  const advanced = useProfileAdvancedFilters({
    section,
    items: sourceItems,
    enabled: menuEnabled && config?.layout === "posters",
    viewerSignedIn,
    grouping: titleList ? menuControls : null,
  });
  const filterAdvanced = advanced.filterItems;
  // Lo que llega en segundo plano (notas de IMDb, fechas de visionado) recoloca
  // las tarjetas: como en Favoritos, como mucho un cambio cada LAYOUT_SETTLE_MS
  // para que <FlipReorder> no corte cada movimiento a mitad.
  const titleData = useLayoutThrottledValue(advanced.titleData);
  // «Mis notas» en Puntuaciones: la nota de la propia entrada (la del dueño).
  const titleGroupData = useMemo(
    () => (section === "ratings" ? { ...titleData, userRating: (item) => getItemRating(item) || null } : titleData),
    [section, titleData],
  );
  const hasAdvancedFilters = advanced.activeFilters.length > 0;
  const visibleItems = useMemo(() => {
    if (!menuEnabled) return sourceItems;
    const query = normalizeSearchText(controls.query);
    const filtered = sourceItems.filter((item) => {
      const matchesQuery =
        !query ||
        normalizeSearchText(getItemTitle(item)).includes(query) ||
        titleMatchesQuery(item, query);
      if (!matchesQuery) return false;
      if (controls.filter === "all") return true;
      if (section === "activity") return activityActionKey(item) === controls.filter;
      return getItemMediaType(item) === controls.filter;
    });

    const sort = menuControls.sort;
    return filterAdvanced(filtered).sort((a, b) => {
      if (sort === "title-asc") return getItemTitle(a).localeCompare(getItemTitle(b), "es");
      if (sort === "title-desc") return getItemTitle(b).localeCompare(getItemTitle(a), "es");
      if (sort === "rating-desc" || sort === "rating-asc") {
        // «Valoración» en Favoritos y Pendientes = nota de IMDb.
        return compareImdbRatings(titleData.imdbRating(a), titleData.imdbRating(b), sort === "rating-desc" ? "desc" : "asc");
      }
      if (sort === "watched-desc" || sort === "watched-asc") {
        // Sin fecha de visionado, al final en ambos sentidos (como en Favoritos).
        const aWatched = Date.parse(titleData.watchedAt(a) || "") || 0;
        const bWatched = Date.parse(titleData.watchedAt(b) || "") || 0;
        if (!aWatched || !bWatched) return (aWatched ? 0 : 1) - (bWatched ? 0 : 1);
        return sort === "watched-asc" ? aWatched - bWatched : bWatched - aWatched;
      }
      const aDate = getItemDate(a)?.getTime() || 0;
      const bDate = getItemDate(b)?.getTime() || 0;
      return sort === "oldest" || sort === "added-asc" ? aDate - bDate : bDate - aDate;
    });
    // titleNamesVersion: recalcular al llegar los nombres en inglés y español.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [controls, menuControls, sourceItems, menuEnabled, section, titleList, titleData, titleNamesVersion, filterAdvanced, t]);

  // El modo con póster es una representación de títulos, no del registro
  // textual de actividad. Las acciones como crear una lista no tienen artwork
  // asociado y no deben producir una tarjeta vacía. La API entrega aquí la
  // portada inglesa definitiva para evitar una sustitución visual posterior.
  const activityArtworkView =
    section === "activity" && (controls.view === "poster-list" || controls.view === "backdrop-list");
  const activityArtworkItems = useMemo(
    () => (
      section === "activity" && controls.view === "poster-list"
        ? visibleItems.filter(hasActivityPoster)
        : section === "activity" && controls.view === "backdrop-list"
          ? visibleItems.filter(hasActivityBackdropArtwork)
          : []
    ),
    [controls.view, section, visibleItems],
  );
  const displayItems = activityArtworkView ? activityArtworkItems : visibleItems;

  // Agrupación aplicada: al cambiarla se mantiene la anterior hasta que llegan
  // los datos que pide la nueva (p. ej. el año de cada título), para que las
  // tarjetas entren una sola vez ya en su grupo, como en Favoritos.
  const [appliedGrouping, setAppliedGrouping] = useState(() => ({
    group: menuControls.group,
    subGroup: menuControls.subGroup,
  }));
  // Lo mismo con los títulos: agrupar carga todos los que faltan, y aplicarla
  // con una parte reordenaba la ventana de render al llegar el resto (tarjetas
  // que entraban y se desmontaban en el acto). Y la copia con retardo de los
  // datos tiene que llevarlos ya: `titleData` va detrás de `advanced.titleData`.
  const groupingItemsReady = menuControls.group === "none" || !hasMore || loadMoreError;
  const groupingDataReady =
    groupingItemsReady && advanced.groupingReady !== false && titleData === advanced.titleData;
  const requestedGroupingKey = `${menuControls.group}/${menuControls.subGroup}`;
  const groupingChanged =
    appliedGrouping.group !== menuControls.group || appliedGrouping.subGroup !== menuControls.subGroup;
  // Tope de espera: si un dato no llega (falla la carga de lo visto, notas que
  // siguen goteando), se agrupa con lo que haya en vez de quedarse en la vieja.
  const [groupingWaitExpired, setGroupingWaitExpired] = useState(null);
  useEffect(() => {
    if (!groupingChanged) return undefined;
    const timer = setTimeout(() => setGroupingWaitExpired(requestedGroupingKey), PROFILE_GROUPING_MAX_WAIT_MS);
    return () => clearTimeout(timer);
  }, [groupingChanged, requestedGroupingKey]);
  if (groupingChanged && (groupingDataReady || groupingWaitExpired === requestedGroupingKey)) {
    setAppliedGrouping({ group: menuControls.group, subGroup: menuControls.subGroup });
  }
  const effectiveGroup = appliedGrouping.group;
  // Subagrupación: dentro de cada grupo, la misma agrupación por otro criterio.
  const effectiveSubGroup =
    effectiveGroup !== "none" &&
    appliedGrouping.subGroup &&
    appliedGrouping.subGroup !== effectiveGroup &&
    menuOptions.groups.some(([value]) => value === appliedGrouping.subGroup)
      ? appliedGrouping.subGroup
      : "none";
  const liveGroups = useMemo(() => {
    if (!menuEnabled) return [{ key: "all", label: null, items: displayItems }];
    if (titleList) return buildTitleGroups(displayItems, effectiveGroup, effectiveSubGroup, titleGroupData);
    const list = groupProfileItems(displayItems, effectiveGroup, section);
    if (effectiveSubGroup === "none") return list;
    return list.map((group) => ({
      ...group,
      subgroups: groupProfileItems(group.items, effectiveSubGroup, section),
    }));
  }, [displayItems, effectiveGroup, effectiveSubGroup, menuEnabled, section, titleList, titleGroupData, t]);
  // Mientras se espera a la agrupación nueva, las tarjetas se quedan como
  // estaban: cargar el resto de títulos cambiaba cuáles caben en la ventana de
  // render y las que salían entraban de nuevo antes de agrupar.
  const groupingPending = groupingChanged;
  const [heldGroups, setHeldGroups] = useState(null);
  if (groupingPending && !heldGroups) setHeldGroups(liveGroups);
  if (!groupingPending && heldGroups) setHeldGroups(null);
  const groups = (groupingPending && heldGroups) || liveGroups;

  // Nº de tarjetas a animar a la entrada = las que caben en pantalla en el modo
  // de vista actual (mismo cálculo que el llenado). Así se anima todo lo visible
  // (p. ej. 4 filas de 8 en cuadrícula), no un tope fijo de 3 filas.
  const entranceCount = estimateFillCount(config, controls, imageMode);
  // Ventana de render (ver sectionRenderWindow.js): al entrar se montan solo
  // las tarjetas de la entrada y el resto al bajar. Al volver atrás, todo.
  const [renderAllAtMount] = useState(isBackNav);
  const [revealedCount, setRevealedCount] = useState(0);
  const renderLimit = renderAllAtMount
    ? Infinity
    : initialProfileRenderLimit({ isBackNav: false, entranceCount }) + revealedCount;
  const revealSentinelRef = useRef(null);
  const renderWindow = useMemo(() => windowProfileGroups(groups, renderLimit), [groups, renderLimit]);
  // Firma del orden para <FlipReorder> (de todas las tarjetas, no solo de las
  // montadas: revelar tandas no recoloca nada; cargar más tampoco).
  const contentView = menuEnabled ? controls.view : "grid";
  const nextFlipOrderKey = useMemo(
    () => profileFlipOrderKey(groups, section === "watched" ? diaryItemKey : config?.layout === "posters" ? profileItemKey : (item) => item.id),
    [config?.layout, groups, section],
  );
  const [flipOrderKey, setFlipOrderKey] = useState(nextFlipOrderKey);
  const settledOrderKey = settledFlipOrderKey(flipOrderKey, nextFlipOrderKey);
  if (settledOrderKey !== flipOrderKey) setFlipOrderKey(settledOrderKey);
  const hasHiddenCards = renderWindow.hidden > 0;
  useEffect(() => {
    if (!hasHiddenCards || typeof IntersectionObserver === "undefined") return undefined;
    const sentinel = revealSentinelRef.current;
    if (!sentinel) return undefined;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        // Baja prioridad: montar la tanda no debe frenar el desplazamiento.
        startTransition(() => {
          setRevealedCount((count) => nextProfileRenderLimit(count));
        });
      },
      { rootMargin: "0px 0px 800px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
    // `revealedCount`: tras cada tanda el centinela puede seguir a la vista.
  }, [hasHiddenCards, revealedCount, status]);
  // Favoritos, Pendientes y Puntuaciones entran como las páginas de usuario
  // Favoritos y Pendientes: barra y tarjetas (ver `ProfileUserPageEntrance`).
  const userPageEntrance = PROFILE_USER_PAGE_ENTRANCE_SECTIONS.has(section);

  // Carga inicial estilo Historial: en lugar de una página pequeña que luego
  // dispara peticiones visibles, se encadenan lotes GRANDES hasta llenar la
  // pantalla y se COMITEA UNA sola vez. Así el usuario pasa del esqueleto a la
  // cuadrícula ya llena, sin reflows intermedios ni tarjetas que parpadean.
  // Diario colapsa episodios consecutivos en una tarjeta, por lo que se cuenta
  // sobre las tarjetas colapsadas, no sobre las filas crudas.
  useEffect(() => {
    let cancelled = false;
    let cachedSection = getCachedProfileSection(cacheKey);
    if (
      cachedSection &&
      isSelfProfile &&
      pendingListType &&
      section !== "watched"
    ) {
      const patchedItems = mergePendingProfileListItems(
        cachedSection.items,
        section,
        getPendingListChanges(pendingListType),
      );
      if (patchedItems !== cachedSection.items) {
        cachedSection = {
          ...cachedSection,
          items: patchedItems,
          offset: Math.max(
            0,
            cachedSection.offset + patchedItems.length - cachedSection.items.length,
          ),
        };
        cacheProfileSection(cacheKey, cachedSection);
      }
    }
    if (cachedSection) {
      // Vuelta atrás / cambio de pestaña ya visitada: se pinta desde caché sin
      // vaciar el contenido (evita el parpadeo y conserva el scroll).
      setItems(cachedSection.items);
      setHasMore(cachedSection.hasMore);
      setOffset(cachedSection.offset);
      setStatus("ready");
      // Y se revalida SIEMPRE en segundo plano: reseñas, puntuaciones, diario
      // o actividad se editan y borran fuera de esta sección (desde la ficha),
      // así que la instantánea de sessionStorage no puede ser la fuente final.
      // Sin esto, una reseña borrada seguía en Reseñas toda la sesión.
    }

    if (!cachedSection) {
      setStatus("loading");
      setItems([]);
      setHasMore(false);
      setOffset(0);
      setLoadMoreError(false);
    }

    const cardCount = (arr) =>
      section === "watched" ? collapseDiaryEpisodes(arr).length : arr.length;

    (async () => {
      // En una sección cacheada se vuelve a cubrir silenciosamente todo el
      // tramo que ya estaba cargado (hasta el límite de seguridad), no solo el
      // viewport. Así una baja situada en una página antigua también se
      // reconcilia sin obligar al usuario a volver a desplazarse hasta ella.
      const target = cachedSection
        ? Math.min(
            PROFILE_SECTION_PAGE_SIZE * PROFILE_FILL_MAX_PAGES,
            Math.max(fillTargetRef.current, cachedSection.offset),
          )
        : fillTargetRef.current;
      const accumulated = [];
      let nextOffset = 0;
      let more = true;
      let failed = false;

      for (let page = 0; page < PROFILE_FILL_MAX_PAGES; page += 1) {
        if (cancelled) return;
        try {
          const res = await fetch(
            `/api/users/${encodeURIComponent(username)}/${section}?limit=${PROFILE_SECTION_PAGE_SIZE}&offset=${nextOffset}`,
            {
              cache: "no-store",
              ...(cachedSection ? { priority: "low" } : {}),
            },
          );
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const data = await res.json();
          const pageItems = Array.isArray(data.items) ? data.items : [];
          accumulated.push(...pageItems);
          more = Boolean(data.hasMore) && pageItems.length > 0;
          nextOffset = Number(data.offset) || nextOffset + pageItems.length;
        } catch {
          failed = true;
          break;
        }
        // Basta con cubrir el viewport: el resto se carga al desplazarse.
        if (!more || cardCount(accumulated) >= target) break;
      }

      if (cancelled) return;
      if (failed && accumulated.length === 0) {
        if (cachedSection) return;
        setStatus("error");
        return;
      }

      let reconciledItems = section === "activity"
        ? dedupeActivityItems(accumulated)
        : accumulated;
      if (cachedSection && section === "watched") {
        reconciledItems = mergeFreshDiaryItems(
          cachedSection.items,
          accumulated,
          { freshHasMore: more },
        );
      } else if (cachedSection && pendingListType) {
        reconciledItems = mergeFreshProfileListItems(
          cachedSection.items,
          accumulated,
          { freshHasMore: more },
        );
      }
      const nextSection = {
        items: reconciledItems,
        hasMore: more,
        // Actividad puede eliminar entradas solapadas: su cursor sigue siendo
        // el offset del servidor, no el número de elementos ya renderizados.
        offset: cachedSection && section !== "activity" ? reconciledItems.length : nextOffset,
      };
      cacheProfileSection(cacheKey, nextSection);
      // Transición: montar las tarjetas no debe bloquear un toque o la
      // animación del menú que coincida con la llegada de los datos.
      startTransition(() => {
        setItems(reconciledItems);
        setHasMore(nextSection.hasMore);
        setOffset(nextSection.offset);
        setLoadMoreError(failed);
        setStatus("ready");
      });

      // Datos frescos ya confirmados → poda las altas optimistas que ya vienen
      // incluidas (o las caducadas), para no duplicar ni "arrastrar" pendientes.
      if (pendingListType && !failed) {
        prunePendingListChanges(
          pendingListType,
          new Set(accumulated.map((it) => pendingItemKey(getItemMediaType(it), it?.tmdbId ?? it?.id))),
          { completeSnapshot: !more },
        );
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    username,
    section,
    cacheKey,
    config,
    isSelfProfile,
    pendingListType,
    pendingVersion,
  ]);

  const loadMore = useCallback(async ({ limit = PROFILE_SECTION_PAGE_SIZE } = {}) => {
    if (loadingMoreRef.current || !hasMore) return;
    const pageSize = Math.min(PROFILE_SECTION_PAGE_SIZE, Math.max(1, Number(limit) || PROFILE_SECTION_PAGE_SIZE));
    loadingMoreRef.current = true;
    setLoadingMore(true);
    setLoadMoreError(false);
    try {
      const res = await fetch(
        `/api/users/${encodeURIComponent(username)}/${section}?limit=${pageSize}&offset=${offset}`,
        { cache: "no-store" },
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const nextHasMore = Boolean(data.hasMore);
      const nextOffset = Number(data.offset) || offset;
      const nextItems = Array.isArray(data.items) ? data.items : [];
      setItems((currentItems) => {
        const mergedItems = section === "activity"
          ? dedupeActivityItems([...currentItems, ...nextItems])
          : [...currentItems, ...nextItems];
        cacheProfileSection(cacheKey, {
          items: mergedItems,
          hasMore: nextHasMore,
          offset: nextOffset,
        });
        return mergedItems;
      });
      setHasMore(nextHasMore);
      setOffset(nextOffset);
    } catch {
      setLoadMoreError(true);
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [cacheKey, hasMore, offset, section, username]);

  // Con texto en el buscador o con una agrupación se carga todo lo que falte:
  // ambas trabajan sobre lo ya cargado y, sin esto, un título antiguo (o un
  // grupo entero) no aparecería hasta desplazarse (en Actividad, nunca: su
  // carga exige volver a desplazarse). Páginas en
  // paralelo por tandas y UN solo commit: página a página, cada una volvía a
  // pintar la sección y pedir estados, y Actividad tardaba minutos.
  const searching = menuEnabled && Boolean(controls.query.trim());
  const needsAllItems = profileSectionNeedsAllItems({
    menuEnabled,
    query: controls.query,
    // La pedida, no la aplicada: cargar todo no espera a los datos del grupo.
    group: menuControls.group,
  });
  const loadAll = useCallback(async () => {
    if (loadingMoreRef.current || !hasMore) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    setLoadMoreError(false);
    try {
      const fetched = [];
      let nextOffset = offset;
      let more = true;
      while (more) {
        const starts = Array.from(
          { length: PROFILE_SEARCH_PARALLEL_PAGES },
          (_, index) => nextOffset + index * PROFILE_SECTION_PAGE_SIZE,
        );
        const pages = await Promise.all(starts.map(async (start) => {
          const res = await fetch(
            `/api/users/${encodeURIComponent(username)}/${section}?limit=${PROFILE_SECTION_PAGE_SIZE}&offset=${start}`,
            { cache: "no-store" },
          );
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return res.json();
        }));
        for (const data of pages) {
          const pageItems = Array.isArray(data.items) ? data.items : [];
          fetched.push(...pageItems);
          nextOffset = Number(data.offset) || nextOffset + pageItems.length;
          more = Boolean(data.hasMore) && pageItems.length > 0;
          if (!more) break;
        }
      }
      setItems((currentItems) => {
        const mergedItems = section === "activity"
          ? dedupeActivityItems([...currentItems, ...fetched])
          : [...currentItems, ...fetched];
        cacheProfileSection(cacheKey, { items: mergedItems, hasMore: false, offset: nextOffset });
        return mergedItems;
      });
      setHasMore(false);
      setOffset(nextOffset);
    } catch {
      setLoadMoreError(true);
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [cacheKey, hasMore, offset, section, username]);
  useEffect(() => {
    if (needsAllItems && status === "ready" && hasMore && !loadingMore && !loadMoreError) loadAll();
  }, [hasMore, loadAll, loadMoreError, loadingMore, needsAllItems, status]);

  // Columnas de la cuadrícula cuando la página debe acabar en fila completa
  // (0 en lista, agrupada, Diario o con filtros avanzados).
  const gridPagingColumns =
    config?.layout === "posters" &&
    section !== "watched" &&
    effectiveGroup === "none" &&
    // Con filtros avanzados el nº de tarjetas no sigue a las páginas: completar
    // la fila encadenaría cargas sin fin.
    !hasAdvancedFilters &&
    (controls.view === "grid" || controls.view === "compact")
      ? profileGridColumnCount(controls.view, imageMode)
      : 0;
  const nextPageLimit = alignedProfilePageLimit({
    loaded: visibleItems.length,
    columns: gridPagingColumns,
    pageSize: PROFILE_SECTION_PAGE_SIZE,
  });

  // El historial carga al acercarse al final; las secciones paginadas del
  // perfil usan el mismo patrón y conservan un botón solo para reintentar un
  // fallo de red.
  useEffect(() => {
    if (
      status !== "ready" ||
      !hasMore ||
      loadingMore ||
      loadMoreError ||
      !loadMoreNode ||
      typeof IntersectionObserver === "undefined"
    ) {
      return undefined;
    }
    const sentinel = loadMoreNode;
    // Un centinela nuevo significa que la ventana de render ha revelado más
    // tarjetas desde la última carga: el usuario sí ha avanzado, así que
    // Actividad vuelve a quedar armada aunque el centinela nazca ya a la vista.
    if (activityObservedNodeRef.current !== sentinel) {
      activityObservedNodeRef.current = sentinel;
      activityLoadArmedRef.current = true;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (section === "activity") {
          if (!entry.isIntersecting) {
            activityLoadArmedRef.current = true;
            return;
          }
          if (!activityLoadArmedRef.current) return;
          activityLoadArmedRef.current = false;
        }
        if (entry.isIntersecting) loadMore({ limit: nextPageLimit });
      },
      { threshold: 0.01, rootMargin: section === "activity" ? "0px 0px 160px" : "0px 0px 360px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, loadMore, loadMoreError, loadMoreNode, loadingMore, nextPageLimit, section, status]);

  // En grid, una vista con más columnas puede dejar la última fila incompleta
  // aunque ya hubiese una página cargada. Pedimos exactamente las tarjetas que
  // faltan para completar esa fila cuando haya más resultados disponibles.
  // Diario colapsa episodios (el nº de filas crudas no equivale al de tarjetas),
  // así que su última fila se completa vía sobrellenado + carga al desplazarse.
  // Las páginas siguientes ya llegan alineadas (`nextPageLimit`); esto cubre la
  // carga inicial y los cambios de vista o de tamaño de tarjeta.
  useEffect(() => {
    const canCompleteGrid = gridPagingColumns > 0 && hasMore && !loadingMore && !loadMoreError;
    const columns = canCompleteGrid ? gridPagingColumns : 0;
    const remainder = columns > 0 ? visibleItems.length % columns : 0;
    if (columns > 0 && remainder > 0) {
      loadMore({ limit: columns - remainder });
    }
  }, [gridPagingColumns, hasMore, loadMore, loadMoreError, loadingMore, visibleItems.length]);

  // La lista agrupada empieza en píxel entero: la cabecera del perfil deja su
  // inicio en medio píxel (152,5 px en escritorio, ~,05 en el móvil) y, como las
  // cabeceras de mes y las filas miden píxeles enteros, todas las filas
  // heredaban esa fracción. Chrome pinta el texto en píxel entero y los iconos
  // no: el texto de la línea de marcas quedaba 1 px por encima del ojo.
  // Solo existe con contenido: el efecto se vuelve a montar al aparecer.
  const groupedListSnapRef = usePixelSnappedTop({ enabled: status === "ready" && displayItems.length > 0 });

  if (!config) return null;

  if (status === "loading") {
    // Sin tarjetas vacías: se reserva altura para evitar saltos y el contenido
    // final aparece directamente (con su animación de entrada) al estar listo.
    return <div aria-busy="true" className="min-h-[60vh]" />;
  }

  if (status === "error") {
    return (
      <p className="py-16 text-center text-sm text-zinc-500">
        {t("No se pudo cargar esta sección. Inténtalo de nuevo.")}
      </p>
    );
  }

  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 py-16 text-center">
        <MessageSquare className="h-10 w-10 text-zinc-700" />
        <p className="text-sm text-zinc-500">{config.empty}</p>
      </div>
    );
  }

  // Tarjetas de un grupo (o de un subgrupo), según la maquetación de la sección.
  // `offset`: tarjetas ya pintadas en los grupos anteriores, para que la
  // cascada de entrada siga de un grupo al siguiente (como en Favoritos).
  const renderGroupItems = (items, offset = 0) => (
    <>
      {config.layout === "posters" ? (
        section === "watched" ? (
          <DiaryPosterItems
            items={items}
            view={menuEnabled ? controls.view : "grid"}
            viewerTitleStates={viewerTitleStates}
            isSelfProfile={isSelfProfile}
            animateWithin={entranceCount}
            indexOffset={offset}
            entranceTotal={displayItems.length}
          />
        ) : (
          <ProfilePosterItems
            items={items}
            view={menuEnabled ? controls.view : "grid"}
            imageMode={imageMode}
            showStars={config.showStars}
            viewerTitleStates={viewerTitleStates}
            animateWithin={entranceCount}
            fixedIndicator={section === "favorites" ? "favorite" : section === "watchlist" ? "watchlist" : false}
            indexOffset={offset}
            entranceTotal={displayItems.length}
          />
        )
      ) : null}
      {config.layout === "reviews" ? (
        <div className="space-y-3">
          {items.map((item, index) => (
            <ProfileEntrance key={item.id} flipKey={item.id} index={offset + index} total={displayItems.length} animateWithin={entranceCount}>
              <ReviewCard item={item} />
            </ProfileEntrance>
          ))}
        </div>
      ) : null}
      {/* Listas: mismas columnas y mismo hueco que la cuadrícula de
          /lists. El contenedor del perfil tiene el mismo ancho útil
          (`max-w-[1600px]` con idéntico padding), así que copiando los
          breakpoints la tarjeta sale EXACTAMENTE del mismo tamaño en las
          dos páginas, con cuatro por fila a partir de `xl`. */}
      {config.layout === "lists" ? (
        <div className="grid grid-cols-1 gap-4 @[640px]/detail-page:grid-cols-2 @[640px]/detail-page:gap-6 @[1024px]/detail-page:grid-cols-3 @[1280px]/detail-page:grid-cols-4">
          {items.map((item, index) => (
            <ProfileEntrance key={item.id} view="grid" flipKey={item.id} index={offset + index} total={displayItems.length} animateWithin={entranceCount}>
              <ProfileListCard item={item} actor={actor} />
            </ProfileEntrance>
          ))}
        </div>
      ) : null}
      {config.layout === "activity" ? (
        <ActivityFeed
          items={items}
          actor={actor}
          isSelf={isSelfProfile}
          posterList={controls.view === "poster-list"}
          backdropList={controls.view === "backdrop-list"}
          animateWithin={entranceCount}
        />
      ) : null}
    </>
  );

  return (
    <div>
      {menuEnabled ? (
        <ProfileSectionToolbar
          section={section}
          entrance={userPageEntrance && !isBackNav ? entrance : null}
          controls={menuControls}
          onChange={updateControls}
          advanced={advanced}
          options={menuOptions}
          imageMode={imageModeEnabled ? imageMode : null}
          onImageModeChange={updateImageMode}
        />
      ) : null}

      {displayItems.length === 0 && searching && hasMore && !loadMoreError ? null : displayItems.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-14 text-center">
          <Search className="h-8 w-8 text-zinc-700" aria-hidden="true" />
          <p className="text-sm text-zinc-500">
            {activityArtworkView
              ? t("No hay acciones con portada para mostrar.")
              : t("No hay resultados con estos filtros.")}
          </p>
        </div>
      ) : (
        <div ref={groupedListSnapRef} data-user-details-sequence>
          {/* Como en Favoritos: <FlipReorder> anima la recolocación al ordenar o
              agrupar, y la clave por vista (y por agrupada o no) vuelve a montar
              las tarjetas al cambiar de vista para que entren de nuevo. */}
          <FlipReorder
            key={`${contentView}-${imageMode}-${effectiveGroup === "none" ? "flat" : "grouped"}`}
            className="space-y-7"
            orderKey={flipOrderKey}
            itemSelector="[data-profile-card]"
          >
          {(() => {
            let renderedCards = 0;
            const nextOffset = (items) => {
              const offset = renderedCards;
              renderedCards += items.length;
              return offset;
            };
            return renderWindow.groups.map((group) => (
            <section key={group.key}>
              {group.label
                ? effectiveGroup === "month"
                  ? <ProfileMonthHeading>{group.label}</ProfileMonthHeading>
                  : <ProfileGroupHeading>{group.label}</ProfileGroupHeading>
                : null}
              {group.subgroups ? (
                <div className="space-y-5">
                  {group.subgroups.map((subgroup) => (
                    <div key={subgroup.key}>
                      <ProfileSubGroupHeading count={subgroup.count ?? subgroup.items.length}>{subgroup.label}</ProfileSubGroupHeading>
                      {renderGroupItems(subgroup.items, nextOffset(subgroup.items))}
                    </div>
                  ))}
                </div>
              ) : renderGroupItems(group.items, nextOffset(group.items))}
            </section>
            ));
          })()}
          </FlipReorder>
        </div>
      )}

      {hasHiddenCards ? (
        <div ref={revealSentinelRef} className="h-px w-full" aria-hidden="true" />
      ) : null}

      {hasMore && !hasHiddenCards && (
        <div ref={setLoadMoreNode} className="mt-6 flex min-h-10 w-full items-center justify-center" aria-live="polite">
          {loadingMore ? (
            <span className="inline-flex items-center gap-2 text-sm font-bold text-zinc-400">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-400" aria-hidden="true" />
              {t("Cargando más...")}
            </span>
          ) : loadMoreError ? (
            <button
              type="button"
              onClick={() => loadMore()}
              className="text-sm font-bold text-emerald-300 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70"
            >
              {t("Reintentar cargar más")}
            </button>
          ) : (
            <span className="sr-only">{t("Desplázate para cargar más títulos.")}</span>
          )}
        </div>
      )}
    </div>
  );
}

function SocialColumn({ title, empty, relation, data, loadingMore, onLoadMore }) {
  const { t } = useLanguage();
  return (
    <section className="min-w-0 rounded-xl bg-zinc-900/30 p-4 shadow-sm @[640px]/detail-page:p-5">
      <h2 className="mb-4 border-b border-white/10 pb-2 text-xs font-bold uppercase tracking-widest text-zinc-400">
        {title}
      </h2>
      {data.users.length ? (
        <div className="space-y-2">
          {data.users.map((member) => (
            <MemberRow key={member.username} member={member} />
          ))}
        </div>
      ) : (
        <p className="py-8 text-center text-sm text-zinc-500">{empty}</p>
      )}
      {data.hasMore && (
        <button
          type="button"
          onClick={() => onLoadMore(relation)}
          disabled={loadingMore}
          className="mt-4 flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] text-xs font-bold text-zinc-300 transition-colors hover:bg-white/[0.09] disabled:opacity-60"
        >
          {loadingMore ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {t("Cargar más")}
        </button>
      )}
    </section>
  );
}

function ProfileSocialSection({ username }) {
  const { t } = useLanguage();
  const cacheKey = profileSectionCacheKey(username, "social");
  const [relations, setRelations] = useState(() => profileSectionCache.get(cacheKey)?.relations || EMPTY_SOCIAL_RELATIONS);
  const [status, setStatus] = useState(() => profileSectionCache.has(cacheKey) ? "ready" : "loading");
  const [loadingMore, setLoadingMore] = useState(null);

  useEffect(() => {
    let cancelled = false;
    const cachedSection = profileSectionCache.get(cacheKey);
    if (cachedSection) {
      setRelations(cachedSection.relations);
      setStatus("ready");
    } else {
      setStatus("loading");
      setRelations(EMPTY_SOCIAL_RELATIONS);
    }
    (async () => {
      try {
        const fetchRelation = async (relation) => {
          const response = await fetch(
            `/api/users/${encodeURIComponent(username)}/${relation}?limit=30&offset=0`,
            { cache: "no-store" },
          );
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          const payload = await response.json();
          return {
            users: Array.isArray(payload.users) ? payload.users : [],
            hasMore: Boolean(payload.hasMore),
            offset: Number(payload.offset) || 0,
          };
        };
        const [followers, following] = await Promise.all([
          fetchRelation("followers"),
          fetchRelation("following"),
        ]);
        if (!cancelled) {
          const nextRelations = { followers, following };
          profileSectionCache.set(cacheKey, { relations: nextRelations });
          setRelations(nextRelations);
          setStatus("ready");
        }
      } catch {
        if (!cancelled && !cachedSection) setStatus("error");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [username, cacheKey]);

  const loadMore = async (relation) => {
    const current = relations[relation];
    if (!current?.hasMore || loadingMore) return;
    setLoadingMore(relation);
    try {
      const response = await fetch(
        `/api/users/${encodeURIComponent(username)}/${relation}?limit=30&offset=${current.offset}`,
        { cache: "no-store" },
      );
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = await response.json();
      const nextRelations = {
        ...relations,
        [relation]: {
          users: [...current.users, ...(Array.isArray(payload.users) ? payload.users : [])],
          hasMore: Boolean(payload.hasMore),
          offset: Number(payload.offset) || current.offset,
        },
      };
      profileSectionCache.set(cacheKey, { relations: nextRelations });
      setRelations(nextRelations);
    } catch {
      // El botón se mantiene disponible para reintentar la carga.
    } finally {
      setLoadingMore(null);
    }
  };

  if (status === "loading") {
    return <div aria-busy="true" />;
  }

  if (status === "error") {
    return (
      <p className="py-16 text-center text-sm text-zinc-500">
        {t("No se pudo cargar la información social. Inténtalo de nuevo.")}
      </p>
    );
  }

  return (
    <div className="grid min-w-0 gap-4 @[1024px]/detail-page:grid-cols-2">
      <SocialColumn
        title={t("Seguidores")}
        relation="followers"
        data={relations.followers}
        empty={t("Todavía no tiene seguidores.")}
        loadingMore={loadingMore === "followers"}
        onLoadMore={loadMore}
      />
      <SocialColumn
        title={t("Siguiendo")}
        relation="following"
        data={relations.following}
        empty={t("Todavía no sigue a nadie.")}
        loadingMore={loadingMore === "following"}
        onLoadMore={loadMore}
      />
    </div>
  );
}

// `entrance`: "page" al entrar en la página, "tab" al cambiar de pestaña, `null`
// sin entrada (al volver atrás).
// `memo`: el perfil se vuelve a pintar al tocar otra pestaña (menú e indicador)
// antes de montar la nueva sección; la que sigue en pantalla no debe repetirse.
function ProfileSection({ username, section, actor, entrance = null }) {
  if (section === "social") return <ProfileSocialSection username={username} />;
  return <ProfileContentSection username={username} section={section} actor={actor} entrance={entrance} />;
}

export default memo(ProfileSection);
