"use client";


import DropdownPresence from "@/components/ui/DropdownPresence";
import UserPageBackdrop from "@/components/ui/UserPageBackdrop";
import UserPageHeading from "@/components/ui/UserPageHeading";
import OptimizedImage from "@/components/ui/OptimizedImage";
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  getMyPlatformsRevision,
  subscribeMyPlatformsRevision,
} from "@/lib/streaming/myPlatformsRevision";
import { createPortal } from "react-dom";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  ArrowUpDown,
  Bookmark,
  ChevronDown,
  Eye,
  Film,
  Filter,
  Grid2X2,
  Layers3,
  LayoutGrid,
  List,
  MonitorPlay,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Star,
  X,
} from "lucide-react";
import MenuCheckMark from "@/components/ui/MenuCheckMark";
import { usePageTitle } from "@/lib/hooks/usePageTitle";
import {
  deriveSectionLabel,
  translateSectionLabel,
  translateSectionTitle,
} from "@/lib/dashboard/sectionLabel";
import {
  normalizeSearchText,
  titleMatchesQuery,
} from "@/lib/search/titleMatching";
import { fetchTmdbImages } from "@/lib/tmdb/imageRequests";
import { readClientLanguage } from "@/lib/language/languageCookiesClient";
import { pickByLanguageLadder } from "@/lib/tmdb/imageLanguageLadder";
import { pickLadderPoster } from "@/lib/details/tmdbImages";
import useStickyToolbarState from "@/hooks/useStickyToolbarState";
import usePageToolbarSearchFit from "@/hooks/usePageToolbarSearchFit";
import LiquidButton from "@/components/ui/LiquidButton";
import { useIsHistoryNavigation } from "@/lib/hooks/useIsHistoryNavigation";
import HoverExpandCard, {
  HOVER_OVERLAY_SHOW,
  HoverExpandZoom,
} from "@/components/ui/HoverExpandCard";
import FlipReorder from "@/components/ui/FlipReorder";
import { TitleRow } from "@/components/details/sectionSheet/SectionSheetRows";
import useImdbScoreLoader from "@/hooks/useImdbScoreLoader";
import useImageLoadReady from "@/lib/hooks/useImageLoadReady";
import MobileOptionsSheet, { SheetOption, SheetOptionGroup, useInOptionsSheet } from "@/components/ui/MobileOptionsSheet";
import { ImageModeSheetGroup } from "@/components/ui/ImageModeSelector";
import PageStatCard from "@/components/ui/PageStatCard";
import usePreviewOpen from "@/components/preview/usePreviewOpen";
import { LIQUID_GLASS_HOVER_PILL_CLIP, LIQUID_GLASS_PANEL } from "@/lib/ui/liquidGlass";
import useUserTitleStates, {
  userTitleKey,
} from "@/lib/hooks/useUserTitleStates";
import {
  peekListArtwork,
  requestListArtwork,
} from "@/lib/tmdb/artworkBatch";
import {
  isSectionImageMode,
  isSectionViewMode,
  writeSectionViewPrefsCookie,
} from "@/lib/dashboard/sectionViewPrefs";
import {
  fetchImdbScoresForItems,
  getScoreItemKey,
  readScoreCache,
  writeScoreCache,
} from "@/lib/userLists/listScoreCache";
import useOwnCardPoster, { useOwnCardBackdrop } from "@/lib/hooks/useOwnCardPoster";
import { tr, trRows } from "@/lib/language/activeLanguage";
import { useLanguage } from "@/lib/language/LanguageProvider";

const EMPTY_SCORES = new Map();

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
  get 10768() { return tr("Guerra y política"); },
  37: "Western",
};

// `short`: el valor en el botón del panel móvil, como en Favoritos ("Reciente",
// "Sin agr."), para que quepa entero junto a su rótulo.
// Variante del fondo animado (UserPageBackdrop) de cada sección: el mismo
// ámbar en todas y el icono de la sección (globals.css, `.sv-upage-bg`).
const SECTION_BACKDROP_VARIANT = {
  tendencias: "trending",
  populares: "popular",
  recomendados: "recommended",
  "mas-esperadas": "upcoming",
};

const SORT_OPTIONS = [
  { key: "rank", get label() { return tr("Ranking original"); }, short: "Ranking" },
  { key: "title-asc", get label() { return tr("Título A-Z"); }, short: "A-Z" },
  { key: "title-desc", get label() { return tr("Título Z-A"); }, short: "Z-A" },
  { key: "rating-desc", get label() { return tr("Mejor valoración"); }, get short() { return tr("Mejor"); } },
  { key: "rating-asc", get label() { return tr("Peor valoración"); }, get short() { return tr("Peor"); } },
  { key: "date-desc", get label() { return tr("Más recientes"); }, get short() { return tr("Reciente"); } },
  { key: "date-asc", get label() { return tr("Más antiguos"); }, get short() { return tr("Antiguo"); } },
];

const GROUP_OPTIONS = [
  { key: "none", get label() { return tr("Sin agrupar"); }, get short() { return tr("Sin agr."); } },
  { key: "media", get label() { return tr("Tipo"); }, get short() { return tr("Tipo"); } },
  { key: "genre", get label() { return tr("Género"); }, get short() { return tr("Género"); } },
  { key: "year", get label() { return tr("Año"); }, get short() { return tr("Año"); } },
  { key: "decade", get label() { return tr("Década"); }, get short() { return tr("Década"); } },
  { key: "rating", get label() { return tr("Valoración"); }, get short() { return tr("Valoración"); } },
];

const VIEW_MODE_BUTTONS = trRows([
  ["list", List, "Vista lista"],
  ["compact", Grid2X2, "Vista compacta"],
  ["grid", LayoutGrid, "Vista cuadrícula"],
], 2);
const IMAGE_MODE_BUTTONS = trRows([
  ["poster", Film, "Pósters"],
  ["backdrop", MonitorPlay, "Fondos"],
], 2);
// Botón activo de los selectores de vista: el acento de la sección (ámbar) con
// la forma de los de Favoritos.
const ACTIVE_TOGGLE_CLASS =
  "bg-gradient-to-br from-amber-400 to-yellow-600 text-black shadow-lg shadow-amber-500/20";
const INACTIVE_TOGGLE_CLASS = "text-zinc-400 hover:text-white hover:bg-white/10";

const VIEW_MODE_STORAGE_KEY = "showverse:dashboard-section:viewMode:v3";
const IMAGE_MODE_STORAGE_KEY = "showverse:dashboard-section:imageMode";
const TMDB_API_KEY = process.env.NEXT_PUBLIC_TMDB_API_KEY;

function normText(value) {
  return normalizeSearchText(value);
}

function resolveType(item) {
  return item?.media_type || (item?.name && !item?.title ? "tv" : "movie");
}

function getTitle(item) {
  return item?.title || item?.name || tr("Sin título");
}

function getDate(item) {
  return item?.release_date || item?.first_air_date || "";
}

function getYear(item) {
  return getDate(item).slice(0, 4) || "";
}

function getGenreLabel(item) {
  const type = resolveType(item);
  const map = type === "movie" ? MOVIE_GENRES : TV_GENRES;
  const id = Array.isArray(item?.genre_ids)
    ? item.genre_ids.find(Boolean)
    : null;
  if (id) return map[id] || tr("Género {id}", { id });

  const genre = Array.isArray(item?.genres)
    ? item.genres.find((entry) =>
        typeof entry === "string" ? entry.trim() : entry?.name,
      )
    : null;
  if (typeof genre === "string" && genre.trim()) return genre.trim();
  if (genre?.name) return genre.name;

  const genreName = Array.isArray(item?.genre_names)
    ? item.genre_names.find(Boolean)
    : null;
  if (genreName) return genreName;

  return tr("Sin género");
}

function getRatingGroup(item) {
  const rating = Number(item?.vote_average || 0);
  if (!rating) return { key: "sin-rating", label: tr("Sin valoración") };
  const floor = Math.floor(rating);
  return { key: String(floor), label: `${floor}.0 - ${floor}.9` };
}

function getGroupMeta(item, groupBy) {
  const type = resolveType(item);
  const year = getYear(item);

  if (groupBy === "media") {
    return {
      key: type,
      label: type === "movie" ? tr("Películas") : tr("Series"),
    };
  }

  if (groupBy === "genre") {
    const label = getGenreLabel(item);
    return { key: label, label };
  }

  if (groupBy === "year") {
    return { key: year || "sin-ano", label: year || tr("Sin año") };
  }

  if (groupBy === "decade") {
    if (!year) return { key: "sin-decada", label: tr("Sin década") };
    const decade = Math.floor(Number(year) / 10) * 10;
    return { key: String(decade), label: `${decade}s` };
  }

  if (groupBy === "rating") return getRatingGroup(item);

  return { key: "all", label: tr("Todos") };
}

function sortGroups(groups, groupBy) {
  if (groupBy === "year" || groupBy === "decade" || groupBy === "rating") {
    return groups.sort((a, b) => {
      const an = Number(a.key);
      const bn = Number(b.key);
      if (!Number.isFinite(an)) return 1;
      if (!Number.isFinite(bn)) return -1;
      return bn - an;
    });
  }
  return groups.sort((a, b) => a.label.localeCompare(b.label));
}

function imgUrl(path, size = "w500") {
  return path ? `https://image.tmdb.org/t/p/${size}${path}` : "";
}

// Escalera de idioma de toda la app (inglés → español → original → sin
// idioma, lib/tmdb/imageLanguageLadder); dentro de cada idioma, el más grande.
function pickDashboardBackdrop(backdrops = [], originalLanguage) {
  const area = (img) => (img?.width || 0) * (img?.height || 0);
  const pickLargest = (list) =>
    list.reduce((best, img) => (area(img) > area(best) ? img : best), list[0]);
  return pickByLanguageLadder(backdrops, pickLargest, { originalLanguage, artLanguage: readClientLanguage().art })?.file_path || null;
}

async function fetchDashboardArtwork(type, id, originalLanguage) {
  if (!TMDB_API_KEY || !type || !id) return { poster: null, backdrop: null };
  try {
    const json = await fetchTmdbImages(type, id, { originalLanguage });
    if (!json) return { poster: null, backdrop: null };
    return {
      poster: pickLadderPoster(json?.posters || [], { originalLanguage, artLanguage: readClientLanguage().art })?.file_path || null,
      backdrop: pickDashboardBackdrop(json?.backdrops || [], originalLanguage),
    };
  } catch {
    return { poster: null, backdrop: null };
  }
}

function dashboardImageKey(item) {
  return `${resolveType(item)}:${item?.id}`;
}

// Arte de la tarjeta, { poster, backdrop }: el del lote de arte
// (/api/tmdb/artwork, el mismo que usan las filas del dashboard y Favoritos)
// y, si el lote no responde, /images directo. El póster sigue la escalera de
// idioma de toda la app, no el es-ES que trae el motor.
// `undefined` = aún sin respuesta.
function peekDashboardArtwork(item) {
  const picks = peekListArtwork(resolveType(item), item?.id);
  return picks
    ? { poster: picks.poster || null, backdrop: picks.dashboardBackdrop || null }
    : undefined;
}

async function loadDashboardArtwork(item) {
  const type = resolveType(item);
  const picks = await requestListArtwork(type, item?.id);
  if (picks) {
    return { poster: picks.poster || null, backdrop: picks.dashboardBackdrop || null };
  }
  return fetchDashboardArtwork(type, item?.id, item?.original_language);
}

// Las primeras tarjetas (lo que cabe en la primera pantalla de la rejilla más
// densa) piden su imagen ya; el resto, al acercarse.
const EAGER_IMAGE_COUNT = 24;
// Tarjetas que entran animadas: lo que cabe en la primera pantalla de la
// rejilla más densa (compacta, 8 columnas × 6 filas). Favoritos lo estima con
// el viewport; aquí tiene que valer ya en el HTML del servidor.
const ENTRY_ANIMATED_CARDS = 48;

function PosterImage({
  item,
  mode = "poster",
  title,
  ladderPosterPath,
  posterPending = false,
  previewBackdropPath,
  backdropPending = false,
  eager = false,
}) {
  const [failed, setFailed] = useState(false);
  // Portada elegida en la ficha (en el HTML del servidor aún no se conoce:
  // se aplica al hidratar). Si no, la de la escalera de idioma; el póster del
  // motor (es-ES) solo cuando la escalera no encontró ninguno, y nunca
  // mientras se resuelve.
  const ownPoster = useOwnCardPoster(resolveType(item), item?.id);
  const poster =
    ownPoster || (posterPending ? null : ladderPosterPath || item?.poster_path);
  const wantsBackdrop = mode === "backdrop";
  const imagePending = wantsBackdrop ? backdropPending : posterPending && !ownPoster;
  // Backdrop elegido en la ficha (pestaña «Backdrop»): manda sobre el del
  // lote de arte y no lo espera.
  const ownBackdrop = useOwnCardBackdrop(resolveType(item), item?.id);
  const backdrop = wantsBackdrop
    ? ownBackdrop || previewBackdropPath
    : previewBackdropPath || item?.backdrop_path;
  const preferredPath =
    wantsBackdrop
      ? backdrop || (!backdropPending ? poster : null)
      : poster || (!posterPending ? backdrop : null);

  useEffect(() => {
    setFailed(false);
  }, [imagePending, mode, preferredPath]);

  const path =
    wantsBackdrop
      ? failed
        ? poster
        : preferredPath
      : failed
        ? backdrop
        : preferredPath;
  const src = path ? imgUrl(path, mode === "backdrop" ? "w780" : "w500") : null;
  const { imgRef, onLoad, ready } = useImageLoadReady(src);

  if (!path) {
    // Arte aún en camino (lote de arte): el fondo de la tarjeta, sin el
    // icono de «sin imagen», que se veía como tarjeta rota un instante.
    if (imagePending) return <div className="h-full w-full bg-neutral-900" />;
    return (
      <div className="flex h-full w-full items-center justify-center bg-neutral-900 text-neutral-700">
        <Film className="h-8 w-8" />
      </div>
    );
  }

  return (
    // Como en Favoritos: el fondo va debajo de la imagen y se retira al cargar,
    // para que no asome por el canto al ampliarse la tarjeta. La imagen nunca se
    // oculta: llega en el HTML del servidor y se ve antes de hidratar.
    <div className="relative h-full w-full">
      <div
        className={`absolute inset-0 bg-neutral-900 ${ready ? "opacity-0" : "opacity-100"}`}
      />
      <OptimizedImage
        ref={imgRef}
        src={src}
        alt={title}
        className="absolute inset-0 h-full w-full object-cover"
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        onLoad={onLoad}
        onError={() => setFailed(true)}
      />
    </div>
  );
}

// Dentro de la hoja de filtros móvil (MobileOptionsSheet) el desplegable se
// pinta como un grupo con todas sus opciones a la vista.
function Dropdown(props) {
  if (useInOptionsSheet()) {
    return <SheetOptionGroup single label={props.label} icon={props.icon}>{props.children}</SheetOptionGroup>;
  }
  return <DropdownMenu {...props} />;
}

function DropdownMenu({
  label,
  valueLabel,
  mobileValueLabel,
  compactMobile = false,
  icon: Icon,
  children,
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const buttonRef = useRef(null);
  const menuRef = useRef(null);
  const [menuStyle, setMenuStyle] = useState(null);

  const updateMenuPosition = useCallback(() => {
    if (!buttonRef.current || typeof window === "undefined") return;
    const rect = buttonRef.current.getBoundingClientRect();
    // Como en Favoritos: el menú mide lo que su contenido (nunca menos que su
    // botón ni más que la ventana). Al estrecharse la barra el botón queda en
    // un icono y el menú no debe heredar ese ancho.
    const menuMaxWidth = window.innerWidth - 24;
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
      width: "max-content",
      minWidth: rect.width,
      maxWidth: menuMaxWidth,
      maxHeight: menuMaxHeight,
      zIndex: 1000,
    });
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDown = (event) => {
      const target = event.target;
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
        onClick={() => setOpen((value) => !value)}
        className="h-11 min-w-0 w-full inline-flex items-center justify-between gap-3 px-4 rounded-2xl transition text-sm sv-page-toolbar-trigger lg:min-w-[140px] lg:w-auto lg:max-w-none bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg text-zinc-200 hover:from-white/15 hover:to-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
      >
        <div className="flex min-w-0 items-center gap-2">
          {Icon && <Icon className="w-4 h-4 text-amber-400" />}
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
    return <SheetOption active={props.active} onClick={props.onClick}>{props.children}</SheetOption>;
  }
  return <DropdownMenuItem {...props} />;
}

function DropdownMenuItem({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full px-3 py-2 rounded-xl text-left text-sm transition flex items-center justify-between gap-6 ${
        active
          ? "bg-white/10 text-white font-bold"
          : "text-zinc-300 hover:bg-white/5 hover:text-white"
      }`}
    >
      <span className="font-medium whitespace-nowrap">{children}</span>
      {/* Hueco de la marca siempre reservado: el menú mide lo que su contenido. */}
      <MenuCheckMark active={active} className="text-amber-400" />
    </button>
  );
}

// Píldora de cristal del hover: la de Favoritos y la de Pendientes EN UNA.
//  - Siempre, el tipo (película / serie).
//  - En FAVORITOS: lo que enseña Favoritos —visionados (veces en películas, ojo
//    en series vistas) y la nota del usuario—.
//  - Si no: lo que enseña Pendientes —nota de TMDb y de IMDb—.
//  - En PENDIENTES, además, su marcador.
// Sin sesión no hay favoritos ni pendientes: queda la versión de las notas.
function SectionHoverIndicator({
  type,
  tmdbScore,
  imdbScore,
  favorite = false,
  watchlisted = false,
  watchCount = 0,
  userRating,
  compact = false,
  // Dentro de `fixedOverlay` de HoverExpandCard (fuera de la tarjeta).
  inOverlay = false,
}) {
  const tmdb = Number(tmdbScore);
  const imdb = Number(imdbScore);
  const hasTmdb = Number.isFinite(tmdb) && tmdb > 0;
  const hasImdb = Number.isFinite(imdb) && imdb > 0;
  const hasUserRating = userRating != null && Number(userRating) > 0;
  const count = Number.isFinite(Number(watchCount)) ? Math.max(0, Number(watchCount)) : 0;
  const itemClassName = compact ? "h-7 w-8" : "h-9 w-10";
  const iconClassName = compact ? "h-4 w-4" : "h-5 w-5";
  const valueClassName = compact ? "h-7 w-8 text-base" : "h-9 w-10 text-xl";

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
      {favorite ? (
        <>
          {type === "movie" ? (
            <span
              className={`flex ${valueClassName} shrink-0 items-center justify-center font-black leading-none tabular-nums text-emerald-400`}
            >
              {count}
            </span>
          ) : count > 0 ? (
            <span
              className={`flex ${itemClassName} shrink-0 items-center justify-center text-emerald-400`}
            >
              <Eye className={iconClassName} />
            </span>
          ) : null}
          {hasUserRating ? (
            <span
              className={`flex ${valueClassName} shrink-0 items-center justify-center font-black leading-none text-amber-300`}
            >
              <span className="tabular-nums leading-none">{userRating}</span>
            </span>
          ) : null}
        </>
      ) : (
        <>
          {hasTmdb ? (
            <span
              className={`flex ${valueClassName} shrink-0 items-center justify-center font-black leading-none tabular-nums text-sky-400`}
            >
              {tmdb.toFixed(1)}
            </span>
          ) : null}
          {hasImdb ? (
            <span
              className={`flex ${valueClassName} shrink-0 items-center justify-center font-black leading-none tabular-nums text-amber-300`}
            >
              {imdb.toFixed(1)}
            </span>
          ) : null}
        </>
      )}
      {watchlisted ? (
        <span
          className={`flex ${itemClassName} shrink-0 items-center justify-center text-blue-400`}
        >
          <Bookmark className={`${iconClassName} fill-current`} />
        </span>
      ) : null}
    </div>
  );
}

// Tarjeta de las secciones del dashboard. Mismo diseño que las de Favoritos (y
// el resto de páginas de usuario): en reposo solo la imagen; en hover, el aro
// de color de la página (ámbar aquí, rojo en Favoritos) y la píldora de estado.
// En lista, título y año. Al pulsar se abre la ficha rápida en el drawer.
function SectionCard({
  item,
  index,
  totalItems = 0,
  viewMode,
  imageMode = "poster",
  ladderPosterPath,
  posterPending = false,
  previewBackdropPath,
  backdropPending = false,
  watchCount = 0,
  userRating = null,
  favorite = false,
  watchlisted = false,
  initialImdbScore,
}) {
  useLanguage();
  const type = resolveType(item);
  // Nota de IMDb: la de la caché compartida con Pendientes o, si no está, se
  // pide al pasar el ratón por primera vez (igual que en Pendientes).
  const [imdbScore, setImdbScore] = useState(initialImdbScore ?? null);
  const imdbRequestedRef = useRef(false);
  useEffect(() => {
    if (initialImdbScore != null) setImdbScore(initialImdbScore);
  }, [initialImdbScore]);
  const loadImdbScore = useCallback(async () => {
    if (imdbScore != null || imdbRequestedRef.current) return;
    imdbRequestedRef.current = true;
    const key = getScoreItemKey(item);
    try {
      const batch = await fetchImdbScoresForItems([item]);
      const value = Number(batch?.items?.[key]?.rating);
      if (Number.isFinite(value) && value > 0) {
        setImdbScore(value);
        writeScoreCache("imdb", new Map([[key, value]]), new Set([key]));
      }
    } catch {
      // Sin nota de IMDb: la píldora se queda con la de TMDb.
    }
  }, [imdbScore, item]);
  const title = getTitle(item);
  const year = getYear(item);
  const href = `/details/${type === "tv" ? "tv" : "movie"}/${item.id}`;
  const previewClick = usePreviewOpen();
  const onPreviewClick = previewClick(item, { mediaType: type });
  const effectiveImageMode = viewMode === "list" ? "backdrop" : imageMode;
  const aspect =
    effectiveImageMode === "backdrop" ? "aspect-[16/9]" : "aspect-[2/3]";
  // Radio proporcional al tamaño de la tarjeta, como en Favoritos.
  const cardRadius =
    effectiveImageMode === "backdrop" ? "rounded-card-video" : "rounded-card-poster";
  // ENTRADA = la de Favoritos: fundido + leve escala (y subida en lista y
  // compacta), en cascada, solo lo que cabe en pantalla. En CSS (ver
  // `.sv-section-card-*` en globals.css): la lista llega pintada del servidor.
  // Se decide UNA vez, al montar: si la clase cambiara al reordenar, la
  // animación volvería a arrancar. Al volver atrás no se anima.
  const isBackNav = useIsHistoryNavigation();
  const [entry] = useState(() =>
    !isBackNav && index < ENTRY_ANIMATED_CARDS
      ? {
          className:
            viewMode === "list" || viewMode === "compact"
              ? " sv-section-card-rise"
              : " sv-section-card-grow",
          style: {
            "--sv-enter-delay": `${Math.round(
              (totalItems > 30 ? Math.min(index * 0.015, 0.25) : index * 0.03) * 1000,
            )}ms`,
          },
        }
      : { className: "", style: undefined },
  );
  // El hover gana al foco (ver Favoritos): la tarjeta señalada queda siempre
  // encima, también de la que conserva el foco tras abrir su ficha rápida.
  const shellClassName =
    "relative z-0 overflow-visible focus-within:z-[40] hover:z-[50]" +
    entry.className;
  // La recolocación al cambiar el orden la anima <FlipReorder> por esta clave.
  const shellProps = {
    className: shellClassName,
    style: entry.style,
    "data-flip-key": `${type}-${item.id}`,
    "data-section-card": "",
  };
  const poster = (
    <PosterImage
      item={item}
      mode={effectiveImageMode}
      title={title}
      ladderPosterPath={ladderPosterPath}
      posterPending={posterPending}
      previewBackdropPath={previewBackdropPath}
      backdropPending={backdropPending}
      eager={index < EAGER_IMAGE_COUNT}
    />
  );
  const indicator = (compact) => (
    <SectionHoverIndicator
      type={type}
      tmdbScore={item?.vote_average}
      imdbScore={imdbScore}
      favorite={favorite}
      watchlisted={watchlisted}
      watchCount={watchCount}
      userRating={userRating}
      compact={compact}
      inOverlay={compact}
    />
  );

  if (viewMode === "list") {
    return (
      <div {...shellProps}>
        {/* La misma fila que la vista de lista de Favoritos. */}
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
          media={poster}
          mediaClassName="aspect-video w-[180px] sm:w-[280px] rounded-card shadow-md"
          className="relative overflow-hidden"
          surface="card"
        />
      </div>
    );
  }

  if (viewMode === "compact") {
    return (
      <div {...shellProps}>
        <Link
          href={href}
          prefetch={false}
          onClick={onPreviewClick}
          className="block"
        >
          <HoverExpandCard
            cellClassName={aspect}
            className={`group overflow-hidden ${cardRadius} shadow-md`}
            onMouseEnter={loadImdbScore}
            // Fuera de la tarjeta: dentro heredaba su escala y crecía al
            // cerrarse (la tarjeta pasa a su tamaño de reposo con escala).
            overlayAnchor="bottom"
            fixedOverlay={indicator(true)}
          >
            <HoverExpandZoom>{poster}</HoverExpandZoom>
          </HoverExpandCard>
        </Link>
      </div>
    );
  }

  return (
    <div {...shellProps}>
      <Link
        href={href}
        prefetch={false}
        onClick={onPreviewClick}
        className="block"
      >
        <div
          className={`relative ${aspect} group ${cardRadius} overflow-hidden shadow-md lg:hover:shadow-amber-900/20 transition-shadow duration-300 sv-card-sheen`}
          onMouseEnter={loadImdbScore}
        >
          {poster}
          {indicator(false)}
        </div>
      </Link>
    </div>
  );
}

function GroupDivider({
  title,
  count,
  isFirstGroup = false,
  mobileFiltersOpen = false,
}) {
  return (
    <div
      className={
        isFirstGroup
          ? mobileFiltersOpen
            ? "mt-0 mb-5 flex items-center gap-3"
            : "mt-2 mb-5 flex items-center gap-3"
          : "my-5 flex items-center gap-3"
      }
    >
      <div className="h-px flex-1 bg-gradient-to-r from-transparent via-amber-500/40 to-amber-500/15" />
      <div className="relative overflow-hidden inline-flex max-w-[75%] items-center gap-2 rounded-xl bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg px-3 py-1">
        <div className="relative z-10 flex min-w-0 items-center gap-2">
          <span className="truncate text-xs font-black uppercase tracking-wide text-amber-100 drop-shadow-sm">
            {title}
          </span>
          <span className="text-[10px] font-bold text-amber-300/80">
            {count}
          </span>
        </div>
      </div>
      <div className="h-px flex-1 bg-gradient-to-l from-transparent via-amber-500/40 to-amber-500/15" />
    </div>
  );
}

function favoritesGridClassFor(viewMode, imageMode, withTopMargin = false) {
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
}

export default function DashboardSectionClient({
  section,
  initialData = null,
  initialTitle = null,
  initialDescription = null,
  initialViewMode = null,
  initialImageMode = null,
  initialArtwork = null,
}) {
  const { t } = useLanguage();
  // La lista llega normalmente con la página (ver page.jsx): sin petición ni
  // esqueletos. Solo si el servidor no la pudo dar, se pide aquí.
  const serverData = initialData?.section === section ? initialData : null;
  const revision = useSyncExternalStore(
    subscribeMyPlatformsRevision,
    getMyPlatformsRevision,
    () => 0,
  );
  const [data, setData] = useState(serverData);
  const [loading, setLoading] = useState(!serverData);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [mediaFilter, setMediaFilter] = useState("all");
  const [sortBy, setSortBy] = useState("rank");
  const [groupBy, setGroupBy] = useState("none");
  // Por defecto, la rejilla de Favoritos.
  // Sin vista guardada: la cuadrícula compacta, la que más títulos pone por fila.
  const [viewMode, setViewMode] = useState(initialViewMode || "compact");
  const [imageMode, setImageMode] = useState(initialImageMode || "poster");
  // Entrada (framer) de los bloques de grupo, que solo se montan al agrupar,
  // después de abrir la página: nunca sobre lo que entrega el servidor, que
  // con `initial` de framer saldría invisible hasta hidratar.
  const [entryAnimations, setEntryAnimations] = useState(!serverData);
  // Al volver atrás la página se ve tal cual estaba, sin entrada.
  const isBackNav = useIsHistoryNavigation();
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const toolbarSearchFitRef = usePageToolbarSearchFit();
  const filtersRef = useRef(null);
  const { isPinned: filtersPinned } = useStickyToolbarState(filtersRef);
  const [artworkByItem, setArtworkByItem] = useState(
    () => initialArtwork || {},
  );

  useEffect(() => {
    setEntryAnimations(true);
  }, []);

  usePageTitle(translateSectionTitle(data?.title || initialTitle, t) || "Dashboard");

  // Vista guardada antes de que existiera la cookie (solo localStorage): se
  // recupera aquí una vez y, desde entonces, la cookie la trae el servidor.
  useEffect(() => {
    try {
      const savedView = window.localStorage.getItem(VIEW_MODE_STORAGE_KEY);
      if (!initialViewMode && isSectionViewMode(savedView)) {
        setViewMode(savedView);
      }
      const savedImage = window.localStorage.getItem(IMAGE_MODE_STORAGE_KEY);
      if (!initialImageMode && isSectionImageMode(savedImage)) {
        setImageMode(savedImage);
      }
    } catch {
      // Sin almacenamiento: la vista por defecto.
    }
  }, [initialImageMode, initialViewMode]);

  // Se guarda solo al ELEGIR una vista. Antes se escribía en cada visita, así
  // que la vista por defecto quedaba guardada como si el usuario la hubiera
  // elegido y un cambio de valor por defecto ya no le llegaba.
  const saveViewPrefs = (nextView, nextImage) => {
    try {
      window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, nextView);
      window.localStorage.setItem(IMAGE_MODE_STORAGE_KEY, nextImage);
    } catch {
      // Sin almacenamiento: queda la cookie.
    }
    writeSectionViewPrefsCookie(nextView, nextImage);
  };
  const chooseViewMode = (mode) => {
    setViewMode(mode);
    saveViewPrefs(mode, imageMode);
  };
  const chooseImageMode = (mode) => {
    setImageMode(mode);
    saveViewPrefs(viewMode, mode);
  };

  useEffect(() => {
    // Lo del servidor vale salvo que hayan cambiado «Mis plataformas»: entonces
    // se pide de nuevo, sin quitar mientras tanto lo que ya se ve.
    if (serverData && !revision) return undefined;
    let cancelled = false;
    const load = async () => {
      try {
        if (!serverData) setLoading(true);
        setError("");
        const response = await fetch(`/api/dashboard/sections/${section}`, {
          cache: "no-store",
        });
        const json = await response.json().catch(() => null);
        if (!response.ok) throw new Error(json?.error || tr("No se pudo cargar."));
        if (!cancelled) setData(json);
      } catch (err) {
        if (!cancelled && !serverData) setError(err?.message || tr("No se pudo cargar."));
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [section, serverData, revision]);

  const rawItems = useMemo(
    () => (Array.isArray(data?.items) ? data.items : []),
    [data?.items],
  );

  // Arte (póster de la escalera y backdrop) por el lote de arte, EN ORDEN y
  // por tandas: cada tarjeta se pinta en cuanto llega la suya, sin esperar a
  // las 200. Lo elegido en el servidor (page.jsx) y lo ya resuelto en esta
  // visita (p. ej. las filas del dashboard) está desde el primer render
  // (peekDashboardArtwork).
  const wantsPreviewBackdrops = viewMode === "list" || imageMode === "backdrop";
  useEffect(() => {
    if (rawItems.length === 0) return undefined;

    let cancelled = false;
    const pending = rawItems.filter((item) => {
      const type = resolveType(item);
      return (
        Number.isFinite(Number(item?.id)) &&
        (type === "movie" || type === "tv") &&
        initialArtwork?.[dashboardImageKey(item)] === undefined &&
        peekDashboardArtwork(item) === undefined
      );
    });
    const BATCH = 16;
    for (let start = 0; start < pending.length; start += BATCH) {
      const chunk = pending.slice(start, start + BATCH);
      Promise.all(
        chunk.map(async (item) => [
          dashboardImageKey(item),
          await loadDashboardArtwork(item).catch(() => ({ poster: null, backdrop: null })),
        ]),
      ).then((entries) => {
        if (cancelled) return;
        setArtworkByItem((current) => ({
          ...current,
          ...Object.fromEntries(entries),
        }));
      });
    }

    return () => {
      cancelled = true;
    };
  }, [initialArtwork, rawItems]);

  const filtered = useMemo(() => {
    const q = normText(deferredQuery);
    return rawItems.filter((item) => {
      const type = resolveType(item);
      if (mediaFilter !== "all" && type !== mediaFilter) return false;
      if (!q) return true;
      return (
        titleMatchesQuery(item, q) ||
        normText(getGenreLabel(item)).includes(q) ||
        normText(getYear(item)).includes(q)
      );
    });
  }, [rawItems, deferredQuery, mediaFilter, t]);

  const sorted = useMemo(() => {
    const arr = [...filtered];
    if (sortBy === "rank") {
      return arr.sort((a, b) => rawItems.indexOf(a) - rawItems.indexOf(b));
    }
    if (sortBy === "title-asc") {
      return arr.sort((a, b) => getTitle(a).localeCompare(getTitle(b)));
    }
    if (sortBy === "title-desc") {
      return arr.sort((a, b) => getTitle(b).localeCompare(getTitle(a)));
    }
    if (sortBy === "rating-desc" || sortBy === "rating-asc") {
      const dir = sortBy === "rating-desc" ? -1 : 1;
      return arr.sort(
        (a, b) => dir * ((a.vote_average || 0) - (b.vote_average || 0)),
      );
    }
    if (sortBy === "date-desc" || sortBy === "date-asc") {
      const dir = sortBy === "date-desc" ? -1 : 1;
      return arr.sort((a, b) => dir * getDate(a).localeCompare(getDate(b)));
    }
    return arr;
  }, [filtered, sortBy, rawItems, t]);

  const getArtwork = useCallback(
    (item) => {
      const known = artworkByItem[dashboardImageKey(item)];
      return known !== undefined ? known : peekDashboardArtwork(item);
    },
    [artworkByItem],
  );

  const getPreviewBackdropPath = useCallback(
    (item) => {
      if (!wantsPreviewBackdrops) return undefined;
      const artwork = getArtwork(item);
      return artwork === undefined ? undefined : artwork.backdrop;
    },
    [getArtwork, wantsPreviewBackdrops],
  );

  const isPreviewBackdropPending = useCallback(
    (item) => wantsPreviewBackdrops && getPreviewBackdropPath(item) === undefined,
    [getPreviewBackdropPath, wantsPreviewBackdrops],
  );

  // Visionados y nota del usuario para la píldora del hover (como Favoritos).
  const { watchCounts, ratings, favorites, watchlist } = useUserTitleStates();
  // Notas de IMDb ya conocidas (caché compartida con Favoritos y Pendientes).
  // Se lee una vez, en cliente: localStorage no existe al renderizar en servidor.
  const [imdbCache, setImdbCache] = useState(EMPTY_SCORES);
  useEffect(() => {
    setImdbCache(readScoreCache("imdb"));
  }, []);
  // La lista enseña la nota de IMDb en cada fila (como Favoritos): se piden por
  // lotes. En cuadrícula y compacta solo hace falta al pasar el ratón.
  const [, setLoadingImdb] = useState(false);
  useImdbScoreLoader({
    items: rawItems,
    enabled: viewMode === "list",
    frozen: false,
    setImdbScores: setImdbCache,
    setLoading: setLoadingImdb,
  });
  const userStateOf = useCallback(
    (item) => {
      const key = userTitleKey(resolveType(item), item.id);
      return {
        watchCount: watchCounts.get(key) || 0,
        userRating: ratings.get(key) ?? null,
        favorite: favorites.has(key),
        watchlisted: watchlist.has(key),
        initialImdbScore: imdbCache.get(getScoreItemKey(item)) ?? null,
      };
    },
    [watchCounts, ratings, favorites, watchlist, imdbCache],
  );

  const grouped = useMemo(() => {
    if (groupBy === "none") return null;
    const groups = new Map();
    for (const item of sorted) {
      const meta = getGroupMeta(item, groupBy);
      if (!groups.has(meta.key)) {
        groups.set(meta.key, { ...meta, items: [] });
      }
      groups.get(meta.key).items.push(item);
    }
    return sortGroups(Array.from(groups.values()), groupBy);
  }, [sorted, groupBy, t]);

  // Firma del orden visible: al cambiar, <FlipReorder> recoloca las tarjetas.
  const flipOrderKey = useMemo(() => {
    const keysOf = (list) => list.map(getScoreItemKey).join(",");
    return grouped
      ? grouped.map((group) => `${group.key}:${keysOf(group.items)}`).join("|")
      : keysOf(sorted);
  }, [grouped, sorted]);

  const stats = useMemo(() => {
    let movies = 0;
    let shows = 0;
    for (const item of rawItems) {
      if (resolveType(item) === "movie") movies += 1;
      else shows += 1;
    }
    return { movies, shows };
  }, [rawItems]);

  const sectionLabel = data?.title ? translateSectionLabel(deriveSectionLabel(data.title), t) : null;

  const sortOption = SORT_OPTIONS.find((option) => option.key === sortBy);
  const sortLabel = sortOption?.label || t("Orden");
  const groupOption = GROUP_OPTIONS.find((option) => option.key === groupBy);
  const groupLabel = groupOption?.label || t("Agrupar");
  const mediaTypeLabel =
    mediaFilter === "all" ? t("Todo") : mediaFilter === "movie" ? t("Películas") : t("Series");

  // Opciones de los desplegables, compartidas por el panel móvil y la barra.
  const renderMediaOptions = ({ close }) =>
    [
      ["all", t("Todo")],
      ["movie", t("Películas")],
      ["tv", t("Series")],
    ].map(([key, label]) => (
      <DropdownItem
        key={key}
        active={mediaFilter === key}
        onClick={() => {
          setMediaFilter(key);
          close();
        }}
      >
        {label}
      </DropdownItem>
    ));
  const renderSortOptions = ({ close }) =>
    SORT_OPTIONS.map((option) => (
      <DropdownItem
        key={option.key}
        active={sortBy === option.key}
        onClick={() => {
          setSortBy(option.key);
          close();
        }}
      >
        {option.label}
      </DropdownItem>
    ));
  const renderGroupOptions = ({ close }) =>
    GROUP_OPTIONS.map((option) => (
      <DropdownItem
        key={option.key}
        active={groupBy === option.key}
        onClick={() => {
          setGroupBy(option.key);
          close();
        }}
      >
        {option.label}
      </DropdownItem>
    ));

  return (
    <main className="min-h-screen bg-black text-zinc-100 font-sans selection:bg-amber-500/30">
      {/* Fondo animado de las páginas de usuario, en ámbar y con el icono
          de la sección (ver `.sv-upage-bg` en globals.css). */}
      <UserPageBackdrop variant={SECTION_BACKDROP_VARIANT[section] || "trending"} />

      <div className="relative z-10 max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-8 sm:pt-8 lg:py-12">
        {/* Entrada de Favoritos, en CSS (ver `.sv-section-*` en globals.css). */}
        {/* Cabecera de Favoritos: etiqueta, título con sus acciones al lado
            (aquí, volver al dashboard), descripción y estadísticas. */}
        <header className={`mb-6 sm:mb-10${isBackNav ? "" : " sv-section-header-in"}`}>
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
            {/* Título de las páginas de usuario (antetítulo con línea, título
                con degradado y ajuste a una fila en el móvil). El antetítulo es
                la misma etiqueta que lleva la sección en el dashboard
                (TENDENCIAS, POPULARES, PARA TI, ANTICIPADAS…). */}
            <UserPageHeading
              eyebrow={sectionLabel || "Dashboard"}
              title={translateSectionTitle(data?.title || initialTitle, t) || t("Sección")}
              accent="amber"
              animate={!isBackNav}
              // Más ancha que en Favoritos: estas descripciones son más largas
              // y, en dos líneas, la cabecera crecía y descolocaba las cifras.
              descriptionClassName="max-w-3xl"
              description={
                t(
                  data?.description ||
                    initialDescription ||
                    "Explora todos los títulos de esta sección.",
                )
              }
              actions={
                // Acción junto al título, como las de Favoritos (y con su
                // entrada): recargar la sección.
                <div className="flex items-center gap-2">
                  <div
                    className={isBackNav ? undefined : "sv-section-action-in"}
                    style={isBackNav ? undefined : { "--sv-enter-delay": "300ms" }}
                  >
                    <LiquidButton
                      onClick={() => window.location.reload()}
                      disabled={loading}
                      loading={loading}
                      activeColor="amber"
                      groupId="dashboard-section-header-actions"
                      title={t("Recargar sección")}
                      aria-label={t("Recargar sección")}
                      liquidGlass
                    >
                      <RotateCcw className={`w-5 h-5 ${loading ? "animate-spin" : ""}`} />
                    </LiquidButton>
                  </div>
                </div>
              }
            />

            {!loading && (
              <div
                className={`flex gap-2 md:gap-4 w-full lg:w-auto justify-center lg:justify-end${
                  isBackNav ? "" : " sv-section-stats-in"
                }`}
              >
                {[
                  { label: "Total", value: rawItems.length, icon: Star, color: "text-amber-400", delay: 500 },
                  { label: t("Películas"), value: stats.movies, icon: Film, color: "text-sky-400", delay: 600 },
                  { label: t("Series"), value: stats.shows, icon: MonitorPlay, color: "text-purple-400", delay: 700 },
                ].map(({ label, value, icon, color, delay }) => (
                  <div
                    key={label}
                    className={`min-w-0 flex-1 lg:flex-none${isBackNav ? "" : " sv-section-stat-in"}`}
                    style={isBackNav ? undefined : { "--sv-enter-delay": `${delay}ms` }}
                  >
                    <PageStatCard
                      label={label}
                      value={value}
                      icon={icon}
                      colorClass={color}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        </header>

        {/* Barra de filtros de Favoritos: en móvil, buscador + botón de
            filtros con su panel (Tipo · Agrupar / Orden · vistas · imagen);
            en escritorio, una sola fila que ajusta el buscador
            (usePageToolbarSearchFit). */}
        <section
          ref={filtersRef}
          data-menu-pinned={filtersPinned}
          data-grouped={groupBy !== "none" ? "" : undefined}
          data-sv-pinned-bar
          className={`relative sticky top-[var(--sv-page-sticky-top)] z-[70] space-y-1 transition-all duration-300 sm:top-[calc(5rem+var(--sv-safe-top,0px))] sm:mb-5 lg:mb-6 ${
            groupBy === "none" ? "mb-6" : "mb-2"
          }${isBackNav ? "" : " sv-section-toolbar-in"}`}
        >
          <div className="relative z-10 flex gap-2 lg:hidden">
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-amber-400 z-10 pointer-events-none" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t("Buscar...")}
                className="w-full h-11 rounded-2xl pl-10 pr-10 py-2.5 text-sm transition-all focus:outline-none focus:ring-2 focus:ring-amber-500/50 placeholder:text-zinc-400 bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg text-white"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 hover:bg-white/10 rounded-md transition-colors"
                  aria-label={t("Limpiar búsqueda")}
                >
                  <X className="w-3.5 h-3.5 text-zinc-400 hover:text-white" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => setMobileFiltersOpen((value) => !value)}
              className={`h-11 w-11 shrink-0 flex items-center justify-center rounded-2xl transition-all bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg ${
                mobileFiltersOpen
                  ? "text-amber-400 shadow-[0_0_15px_rgba(245,158,11,0.28)]"
                  : "text-zinc-200 hover:bg-white/10"
              }`}
              aria-label={t("Mostrar filtros")}
              aria-expanded={mobileFiltersOpen}
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>
          </div>

          <MobileOptionsSheet
            open={mobileFiltersOpen}
            onClose={() => setMobileFiltersOpen(false)}
            accent="amber"
          >
            <Dropdown label={t("Tipo")} valueLabel={mediaTypeLabel} icon={Filter}>
              {renderMediaOptions}
            </Dropdown>
            <Dropdown label={t("Orden")} valueLabel={sortLabel} icon={ArrowUpDown}>
              {renderSortOptions}
            </Dropdown>
            <Dropdown label={t("Agrupar")} valueLabel={groupLabel} icon={Layers3}>
              {renderGroupOptions}
            </Dropdown>
            <SheetOptionGroup label={t("Vista")} icon={LayoutGrid}>
              {VIEW_MODE_BUTTONS.map(([mode, Icon, label]) => (
                <SheetOption key={mode} icon={Icon} active={viewMode === mode} onClick={() => chooseViewMode(mode)}>
                  {label.replace(/^Vista /, "").replace(/^./, (c) => c.toUpperCase())}
                </SheetOption>
              ))}
            </SheetOptionGroup>
            <ImageModeSheetGroup value={imageMode} onChange={chooseImageMode} />
          </MobileOptionsSheet>

          <div
            ref={toolbarSearchFitRef}
            className="sv-page-toolbar relative z-10 hidden lg:flex gap-3"
          >
            <div className="sv-page-toolbar-search relative flex-1">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-amber-400 z-10 pointer-events-none" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t("Buscar por título...")}
                className="w-full h-11 rounded-2xl pl-10 pr-10 py-2.5 text-sm transition-all focus:outline-none focus:ring-2 focus:ring-amber-500/50 placeholder:text-zinc-400 bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg text-white"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 hover:bg-white/10 rounded-md transition-colors"
                  aria-label={t("Limpiar búsqueda")}
                >
                  <X className="w-3.5 h-3.5 text-zinc-400 hover:text-white" />
                </button>
              )}
            </div>

            <Dropdown label={t("Tipo")} valueLabel={mediaTypeLabel} icon={Filter}>
              {renderMediaOptions}
            </Dropdown>

            <Dropdown label={t("Ordenar")} valueLabel={sortLabel} icon={ArrowUpDown}>
              {renderSortOptions}
            </Dropdown>

            <Dropdown label={t("Agrupar")} valueLabel={groupLabel} icon={Layers3}>
              {renderGroupOptions}
            </Dropdown>

            <div className="flex rounded-2xl p-1 h-11 items-center shrink-0 bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg">
              {VIEW_MODE_BUTTONS.map(([mode, Icon, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => chooseViewMode(mode)}
                  aria-label={label}
                  aria-pressed={viewMode === mode}
                  className={`sv-optical px-3 h-full rounded-xl text-sm font-bold transition-all flex items-center gap-2 ${
                    viewMode === mode ? ACTIVE_TOGGLE_CLASS : INACTIVE_TOGGLE_CLASS
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </button>
              ))}
            </div>

            <div className="flex rounded-2xl p-1 h-11 items-center shrink-0 bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg">
              {IMAGE_MODE_BUTTONS.map(([mode, Icon, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => chooseImageMode(mode)}
                  aria-label={label}
                  aria-pressed={imageMode === mode}
                  className={`sv-optical px-3 h-full rounded-xl text-sm font-bold transition-all flex items-center gap-2 ${
                    imageMode === mode ? ACTIVE_TOGGLE_CLASS : INACTIVE_TOGGLE_CLASS
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </button>
              ))}
            </div>
          </div>
        </section>

        {loading ? (
          <div className={favoritesGridClassFor(viewMode, imageMode)}>
            {Array.from({ length: 28 }).map((_, index) => (
              <div
                key={index}
                className={`relative animate-pulse overflow-hidden bg-neutral-900 shadow-lg ring-1 ring-white/5 ${viewMode === "list" ? "h-36 rounded-card" : imageMode === "backdrop" ? "aspect-[16/9] rounded-card-video" : "aspect-[2/3] rounded-card-poster"}`}
              />
            ))}
          </div>
        ) : error ? (
          <div className="rounded-3xl border border-dashed border-amber-500/20 bg-zinc-900/20 p-8 text-center text-amber-100">
            {t(error)}
          </div>
        ) : sorted.length === 0 ? (
          <div className="py-24 text-center border border-dashed border-zinc-800 rounded-3xl bg-zinc-900/20">
            <Film className="w-16 h-16 text-zinc-800 mx-auto mb-4" />
            <p className="text-zinc-500 font-medium">
              {t("No se encontraron títulos.")}
            </p>
          </div>
        ) : grouped ? (
          <FlipReorder
            // Otra agrupación monta los grupos de nuevo, con su propia entrada.
            key={`section-groups-${groupBy}-${viewMode}-${imageMode}`}
            className="space-y-8"
            orderKey={flipOrderKey}
            itemSelector="[data-section-card]"
          >
            {grouped.map((group, groupIndex) => (
              <motion.div
                key={group.key}
                className="overflow-visible"
                initial={entryAnimations ? { opacity: 0, y: 20 } : false}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: groupIndex * 0.1 }}
              >
                <GroupDivider
                  title={group.label}
                  count={group.items.length}
                  isFirstGroup={groupIndex === 0}
                  mobileFiltersOpen={mobileFiltersOpen}
                />
                <div
                  key={`section-grid-${group.key}-${viewMode}-${imageMode}`}
                  className={favoritesGridClassFor(viewMode, imageMode, true)}
                >
                  {group.items.map((item, index) => (
                    <SectionCard
                      key={`${item.source}-${resolveType(item)}-${item.id}`}
                      item={item}
                      index={index}
                      totalItems={group.items.length}
                      viewMode={viewMode}
                      imageMode={imageMode}
                      ladderPosterPath={getArtwork(item)?.poster}
                      posterPending={getArtwork(item) === undefined}
                      previewBackdropPath={getPreviewBackdropPath(item)}
                      backdropPending={isPreviewBackdropPending(item)}
                      {...userStateOf(item)}
                    />
                  ))}
                </div>
              </motion.div>
            ))}
          </FlipReorder>
        ) : (
          <FlipReorder
            key={`section-flat-grid-${viewMode}-${imageMode}`}
            className={favoritesGridClassFor(viewMode, imageMode)}
            orderKey={flipOrderKey}
            itemSelector="[data-section-card]"
          >
            {sorted.map((item, index) => (
              <SectionCard
                key={`${item.source}-${resolveType(item)}-${item.id}`}
                item={item}
                index={index}
                totalItems={sorted.length}
                viewMode={viewMode}
                imageMode={imageMode}
                ladderPosterPath={getArtwork(item)?.poster}
                posterPending={getArtwork(item) === undefined}
                previewBackdropPath={getPreviewBackdropPath(item)}
                backdropPending={isPreviewBackdropPending(item)}
                {...userStateOf(item)}
              />
            ))}
          </FlipReorder>
        )}
      </div>
    </main>
  );
}
