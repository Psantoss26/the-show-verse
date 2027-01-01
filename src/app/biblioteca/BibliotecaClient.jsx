"use client";


import { getPlexLink } from "@/lib/streaming/plexLinks";
import DropdownPresence from "@/components/ui/DropdownPresence";
import OptimizedImage from "@/components/ui/OptimizedImage";
import GroupScoreStats from "@/components/ui/GroupScoreStats";
import useGroupScoresOnDemand from "@/hooks/useGroupScoresOnDemand";
import { getScoreItemKey, readScoreCache } from "@/lib/userLists/listScoreCache";
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowUpDown,
  ChevronDown,
  Clapperboard,
  Film,
  FolderKanban,
  HardDrive,
  Loader2,
  MonitorPlay,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Tv,
  X,
  Filter,
  Layers3,
  LayoutList,
  Grid3x3,
  LayoutGrid,
} from "lucide-react";
import MenuCheckMark from "@/components/ui/MenuCheckMark";
import LiquidButton from "@/components/ui/LiquidButton";
import { useAuth } from "@/context/AuthContext";
import { useTranslation } from "@/lib/i18n";
import {
  normalizeSearchText,
  titleMatchesQuery,
} from "@/lib/search/titleMatching";
import { fetchTmdbImages } from "@/lib/tmdb/imageRequests";
import { pickLadderBackdrop, pickLadderPoster } from "@/lib/details/tmdbImages";
import { readClientLanguage } from "@/lib/language/languageCookiesClient";
import useStickyToolbarState from "@/hooks/useStickyToolbarState";
import { LIQUID_GLASS_HOVER_PILL_CLIP, LIQUID_GLASS_PANEL } from "@/lib/ui/liquidGlass";
import HoverExpandCard, {
  HOVER_OVERLAY_SHOW,
  HoverExpandZoom,
} from "@/components/ui/HoverExpandCard";
import MobileOptionsSheet, { SheetOption, SheetOptionGroup, useInOptionsSheet, useOptionsSheetController } from "@/components/ui/MobileOptionsSheet";
import { FilterPresetsButton, FilterPresetsPanel, FilterPresetsTrigger } from "@/components/userLists/FilterPresets";
import PageStatCard from "@/components/ui/PageStatCard";
import UserPageBackdrop from "@/components/ui/UserPageBackdrop";
import UserPageHeading from "@/components/ui/UserPageHeading";
import FlipReorder from "@/components/ui/FlipReorder";
import useCardEntrance from "@/hooks/useCardEntrance";
import useImageLoadReady from "@/lib/hooks/useImageLoadReady";
import { useIsHistoryNavigation } from "@/lib/hooks/useIsHistoryNavigation";
import { estimateUserPageEntranceCount } from "@/lib/ui/entranceFill";
import { LIST_ROW_SURFACE, LIST_ROW_SURFACE_HOVER } from "@/lib/ui/listRowSurface";
import { GROUP_STICKY_TOP_CLASS } from "@/lib/ui/groupStickyTop";
import { activeLocale, tr } from "@/lib/language/activeLanguage";
import { useLanguage } from "@/lib/language/LanguageProvider";


// ================== CONSTANTS ==================

const CACHE_KEY_PREFIX = "showverse:plex-library:v7";
const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutos - coincide con revalidación del servidor
const DEFAULT_FETCH_LIMIT = 2000;
const EXPANDED_FETCH_LIMIT = 10000;
const MAX_LOCALIZED_ARTWORK_IDS_PER_TYPE = 120;
const INITIAL_RENDER_COUNT = 180;
const RENDER_CHUNK_SIZE = 120;
// Nº de tarjetas iniciales (aprox. lo visible al entrar) cuya portada se carga
// de inmediato (eager + prioridad alta) para que aparezca lo antes posible.
const EAGER_IMAGE_COUNT = 24;
const ARTWORK_PREFETCH_AHEAD = 80;

const RESOLUTION_STYLES = {
  "8K": "bg-fuchsia-500/20 text-fuchsia-300 border-fuchsia-500/30",
  "4K": "bg-amber-500/20 text-amber-300 border-amber-500/30",
  "2160p": "bg-amber-500/20 text-amber-300 border-amber-500/30",
  "1440p": "bg-emerald-500/20 text-emerald-300 border-emerald-500/30",
  "1080p": "bg-blue-500/20 text-blue-300 border-blue-500/30",
  "720p": "bg-emerald-500/20 text-emerald-300 border-emerald-500/30",
  "576p": "bg-orange-500/20 text-orange-300 border-orange-500/30",
  "480p": "bg-zinc-500/20 text-zinc-300 border-zinc-500/30",
  SD: "bg-zinc-600/20 text-zinc-200 border-zinc-600/30",
};

const RESOLUTION_ORDER = [
  "8K",
  "4K",
  "2160p",
  "1440p",
  "1080p",
  "720p",
  "576p",
  "480p",
  "SD",
];

function getCacheKey(limit) {
  return `${CACHE_KEY_PREFIX}:limit:${Number(limit) || DEFAULT_FETCH_LIMIT}`;
}

// useLayoutEffect en cliente, useEffect en servidor (evita el warning de SSR).
// Lo usamos para pintar el contenido cacheado ANTES del primer pintado del
// navegador, sin provocar mismatch de hidratación (el estado inicial server y
// cliente es el mismo: loading=true).
const useIsoLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

// Caché de los pósters/backdrops localizados de TMDb (mapa tmdbId → path). Se
// persiste para que, al recargar o volver a entrar, las portadas FINALES estén
// disponibles de inmediato y no se vean "tarjetas vacías" mientras se re-resuelven.
// v2: escalera de idioma nueva (las elecciones de v1 preferían el arte sin
// idioma al español). v3: póster = el PRIMERO de TMDb en su idioma (antes, el
// más votado). v4: en español, España antes que otros países. Las claves anteriores se borran para no dejarlas huérfanas.
const ARTWORK_CACHE_KEY = "showverse:plex-library:artwork:v4";
const LEGACY_ARTWORK_CACHE_KEYS = [
  "showverse:plex-library:artwork:v1",
  "showverse:plex-library:artwork:v2",
  "showverse:plex-library:artwork:v3",
];
const ARTWORK_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 días (las portadas cambian poco)

function readArtworkCache() {
  if (typeof window === "undefined") return null;
  try {
    for (const key of LEGACY_ARTWORK_CACHE_KEYS) window.localStorage.removeItem(key);
    const raw = window.localStorage.getItem(ARTWORK_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Date.now() - Number(parsed?.t || 0) > ARTWORK_CACHE_TTL_MS) {
      window.localStorage.removeItem(ARTWORK_CACHE_KEY);
      return null;
    }
    const norm = (m) => ({
      movie: m?.movie && typeof m.movie === "object" ? m.movie : {},
      tv: m?.tv && typeof m.tv === "object" ? m.tv : {},
    });
    if (!parsed?.poster && !parsed?.backdrop) return null;
    return { poster: norm(parsed.poster), backdrop: norm(parsed.backdrop) };
  } catch {
    return null;
  }
}

function writeArtworkCache(poster, backdrop) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      ARTWORK_CACHE_KEY,
      JSON.stringify({ t: Date.now(), poster, backdrop }),
    );
  } catch {
    // cuota excedida: ignoramos
  }
}

// Lee la caché de la biblioteca de forma SÍNCRONA (cualquier antigüedad) para
// poder pintar el contenido —como las demás páginas de usuario— en lugar de
// mostrar el esqueleto. Después se revalida en segundo plano.
function readInitialLibraryCache() {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(getCacheKey(DEFAULT_FETCH_LIMIT));
    if (!raw) return null;
    const cached = JSON.parse(raw);
    return cached?.payload || null;
  } catch {
    return null;
  }
}

function buildTmdbImage(path, size = "w1280") {
  if (!path) return null;
  return `https://image.tmdb.org/t/p/${size}${path}`;
}

function uniqueImageCandidates(candidates) {
  return Array.from(
    new Set(candidates.filter((src) => typeof src === "string" && src.trim())),
  );
}

// ================== TMDB IMAGE CACHE (nivel módulo, igual que Favoritos/Pendientes) ==================
// Caché persistente entre re-renders: { poster: "/path"|null, backdrop: "/path"|null }
const tmdbImageCache = new Map();
const tmdbImageInFlight = new Map();

// Escalera de idioma de toda la app (inglés → español → original → sin
// idioma): lib/tmdb/imageLanguageLadder. Las tarjetas de Biblioteca no
// superponen logo, así que aquí SÍ queremos idioma.
const pickBestPosterPath = (posters) =>
  pickLadderPoster(posters, { artLanguage: readClientLanguage().art })?.file_path || null;
const pickBestBackdropPath = (backdrops) =>
  pickLadderBackdrop(backdrops, { artLanguage: readClientLanguage().art, minWidth: 1200 })?.file_path || null;

// Llamada directa a TMDB desde el navegador (mismo patrón que SmartPoster en Favoritos)
// Obtiene poster y backdrop en una sola petición y los cachea juntos
async function loadTmdbImages(type, id) {
  const key = `${type}:${id}`;
  if (tmdbImageCache.has(key)) return tmdbImageCache.get(key);
  if (tmdbImageInFlight.has(key)) return tmdbImageInFlight.get(key);

  const p = (async () => {
    try {
      const j = await fetchTmdbImages(type, id);
      if (!j) return { poster: null, backdrop: null };
      const result = {
        poster: pickBestPosterPath(j?.posters || []),
        backdrop: pickBestBackdropPath(j?.backdrops || []),
      };
      tmdbImageCache.set(key, result);
      return result;
    } catch {
      return { poster: null, backdrop: null };
    } finally {
      tmdbImageInFlight.delete(key);
    }
  })();

  tmdbImageInFlight.set(key, p);
  return p;
}

// ================== UTILS ==================

function formatEpoch(value) {
  const num = Number(value || 0);
  if (!num) return tr("Sin fecha");
  const d = new Date(num * 1000);
  if (Number.isNaN(d.getTime())) return tr("Sin fecha");
  return d.toLocaleDateString(activeLocale(), {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatDuration(ms) {
  const durationMs = Number(ms || 0);
  if (!durationMs) return null;
  const totalMinutes = Math.round(durationMs / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (!hours) return `${minutes} min`;
  if (!minutes) return `${hours} h`;
  return `${hours} h ${minutes} min`;
}

function getResolutionStyle(resolution) {
  return (
    RESOLUTION_STYLES[resolution] ||
    "bg-neutral-500/20 text-neutral-300 border-neutral-500/30"
  );
}

function getResolutionTextColor(resolution) {
  const style = getResolutionStyle(resolution);
  return style.split(" ").find((c) => c.startsWith("text-")) || "text-zinc-300";
}

function formatResolutionLabel(res) {
  if (!res) return null;
  if (res === "1080p") return "HD";
  if (res === "1440p") return "2K";
  if (res === "2160p" || res === "4K") return "4K";
  return res;
}

// ================== SVG GLYPHS ==================

function PosterGlyph({ className = "" }) {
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
      <rect x="5" y="3" width="14" height="18" rx="2" />
      <path d="M9 7h6M9 12h6" opacity="0.5" />
    </svg>
  );
}

function BackdropGlyph({ className = "" }) {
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
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M3 15l5.5-5.5L12 13l3.5-3.5L21 15" opacity="0.5" />
    </svg>
  );
}

// Las medias de Plex no traen nota de ninguna fuente: las tres se calculan a
// mano por agrupación (useGroupScoresOnDemand) con el título de TMDb que Plex
// asocia a cada elemento. `missing`: títulos sin nota conocida de la fuente.
const LIBRARY_SCORE_SOURCES = ["imdb", "trakt", "tmdb"];

function getLibraryScoreItem(item) {
  const mediaType = item?.tmdbType === "movie" || item?.tmdbType === "tv" ? item.tmdbType : null;
  const id = Number(item?.tmdbId || 0);
  if (!mediaType || !Number.isFinite(id) || id <= 0) return null;
  return { id, media_type: mediaType };
}

function createLibraryGroupStats() {
  return {
    tmdb: { sum: 0, count: 0, avg: 0, missing: 0 },
    imdb: { sum: 0, count: 0, avg: 0, missing: 0 },
    trakt: { sum: 0, count: 0, avg: 0, missing: 0 },
    my: { sum: 0, count: 0, avg: 0 },
  };
}

function addLibraryGroupStats(stats, item, scoreItem, scoresBySource) {
  const key = scoreItem ? getScoreItemKey(scoreItem) : "";
  if (key) {
    for (const source of LIBRARY_SCORE_SOURCES) {
      const scores = scoresBySource[source];
      if (!scores.has(key)) {
        stats[source].missing++;
        continue;
      }
      const score = scores.get(key);
      if (score) {
        stats[source].sum += score;
        stats[source].count++;
      }
    }
  }
  if (item.userRating) {
    stats.my.sum += item.userRating;
    stats.my.count++;
  }
}

function finalizeLibraryGroupStats(stats) {
  for (const stat of Object.values(stats)) {
    if (stat.count > 0) stat.avg = stat.sum / stat.count;
  }
}

// ================== UI COMPONENTS ==================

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
    const menuWidth = Math.min(rect.width, window.innerWidth - 24);
    const left = Math.min(
      Math.max(12, rect.left),
      Math.max(12, window.innerWidth - menuWidth - 12),
    );

    const availableBelow = window.innerHeight - rect.bottom - 12;
    const menuMaxHeight = Math.max(64, Math.min(448, availableBelow));

    setMenuStyle({
      position: "fixed",
      top: rect.bottom + 8,
      left,
      width: menuWidth,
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
    <div ref={ref} className="relative min-w-0 w-full lg:w-auto lg:shrink">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="h-11 min-w-0 w-full inline-flex items-center justify-between gap-3 px-4 rounded-2xl transition text-sm lg:min-w-[140px] lg:w-auto lg:max-w-none bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg text-zinc-200 hover:from-white/15 hover:to-white/10 focus:outline-none"
      >
        <div className="flex items-center gap-2 min-w-0">
          {Icon && <Icon className="w-4 h-4 text-amber-500 shrink-0" />}
          <span
            className={`text-zinc-500 font-bold sv-cap-text text-xs uppercase tracking-wider shrink-0 ${compactMobile ? "hidden sm:inline" : ""}`}
          >
            {label}:
          </span>
          <span className="sv-cap-text hidden min-w-0 truncate font-semibold text-white sm:inline lg:overflow-visible lg:whitespace-nowrap">
            {valueLabel}
          </span>
          <span className="sv-cap-text min-w-0 truncate font-semibold text-white sm:hidden">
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
            className="sv-upage-menu flex flex-col overflow-hidden rounded-2xl bg-black/40 bg-gradient-to-br from-white/10 to-white/5 shadow-2xl backdrop-blur-2xl p-2"
            style={menuStyle}
          >
            <div
              className="min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain"
            >
              <div className="space-y-1">
                {children({ close: () => setOpen(false) })}
              </div>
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
      className={`w-full px-3 py-2 rounded-xl text-left text-sm transition flex items-center justify-between
        ${active ? "bg-white/10 text-white font-bold" : "text-zinc-300 hover:bg-white/5 hover:text-white"}`}
    >
      <span className="font-medium">{children}</span>
      <MenuCheckMark active={active} className="text-amber-500" />
    </button>
  );
}

function GroupDivider({
  title,
  count,
  total,
  stats,
  onDemand = null,
  isFirstGroup = false,
}) {
  const { t } = useLanguage();
  const pct = total > 0 ? Math.round((count / total) * 100) : 0;
  const isBackNav = useIsHistoryNavigation();
  const reduceMotion = useReducedMotion();
  const skipMotion = isBackNav || reduceMotion;
  const [isSticky, setIsSticky] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const handleScroll = () => {
      if (!ref.current) return;
      const top = ref.current.getBoundingClientRect().top;
      // El punto de acople sale del CSS (sigue a la barra de búsqueda y
      // ajustes, también durante la transición de `top`).
      const threshold =
        Number.parseFloat(getComputedStyle(ref.current).top) || 0;
      setIsSticky(top <= threshold + 1);
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    handleScroll();
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  return (
    <motion.div
      ref={ref}
      data-group-still={skipMotion || undefined}
      data-menu-pinned={isSticky}
      data-sv-pinned-bar
      className={`sticky z-[60] ${isFirstGroup ? "mt-2 mb-4 sm:mt-0 sm:mb-6" : "my-4 sm:my-6"} -mx-2 px-2 sm:mx-0 sm:px-0 transition-[top] duration-[180ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${GROUP_STICKY_TOP_CLASS}`}
      // Solo opacidad al entrar, como Favoritos: trasladar el divisor sticky
      // alteraría la medición del punto de acople. Al retroceder no se anima.
      initial={skipMotion ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={
        skipMotion ? { duration: 0 } : { duration: 0.24, ease: "easeOut" }
      }
    >
      <div
        className={`sv-group-surface relative overflow-hidden rounded-2xl bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg ${isSticky ? "shadow-md" : "shadow-xl"}`}
      >
        <div
          className={`relative z-10 px-3 sm:px-6 flex items-center justify-between gap-3 sm:gap-6 transition-all duration-300 ${isSticky ? "py-2 sm:py-1.5" : "py-2.5 sm:py-5"}`}
        >
          <div
            className={`bg-gradient-to-b from-amber-500 to-orange-600 shadow-[0_0_15px_rgba(245,158,11,0.3)] shrink-0 transition-all duration-300 ${isSticky ? "w-2 h-2 rounded-full" : "w-1 sm:w-1.5 h-6 sm:h-8 rounded-full"}`}
          />
          {/* Fijada, el título se encoge con una escala (globals.css,
              .sv-group-compact-title), sin cambiar la letra ni la maquetación. */}
          <div
            data-compact={isSticky || undefined}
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
                <span><span className="text-white tabular-nums">{count}</span> {t("títulos")}</span>
                <span aria-hidden="true" className="h-1 w-1 rounded-full bg-zinc-500" />
                <span className="text-white tabular-nums">{pct}%</span>
              </div>
            </div>
          </div>

          <GroupScoreStats
            stats={stats}
            sources={LIBRARY_SCORE_SOURCES}
            compact={isSticky}
            onDemand={onDemand}
          />
        </div>
      </div>
    </motion.div>
  );
}

// ================== CARD COMPONENTS ==================

function openPlexLink(item) {
  if (typeof window === "undefined") return;
  const href = getPlexLink(item?.links);
  if (href === "#") return;
  // Keep the launch synchronous with the tap, including in standalone PWAs.
  if (window.matchMedia?.("(min-width: 64rem) and (hover: hover) and (pointer: fine)").matches) {
    window.open(href, "_blank", "noopener,noreferrer");
  } else {
    window.location.href = href;
  }
}

function LibraryHoverIndicator({
  isMovie,
  resolution,
  compact = false,
  // Dentro de `fixedOverlay` de HoverExpandCard (fuera de la tarjeta).
  inOverlay = false,
}) {
  const resolutionLabel = formatResolutionLabel(resolution);
  const hasLongResolutionLabel = resolutionLabel?.length > 2;
  const itemClassName = compact ? "h-7 w-8" : "h-9 w-10";
  const iconClassName = compact ? "h-4 w-4" : "h-5 w-5";
  const resolutionClassName = hasLongResolutionLabel
    ? compact
      ? "h-7 px-2 text-base"
      : "h-9 px-2.5 text-xl"
    : compact
      ? "h-7 w-8 text-base"
      : "h-9 w-10 text-xl";

  return (
    <div
      className={`pointer-events-none absolute ${compact ? "bottom-1.5 px-1" : "bottom-2 px-1.5"} ${hasLongResolutionLabel ? "gap-0.5" : ""} left-1/2 z-20 hidden -translate-x-1/2 scale-95 items-center overflow-hidden rounded-full ${LIQUID_GLASS_PANEL} text-white opacity-0 ${LIQUID_GLASS_HOVER_PILL_CLIP} transition-[opacity,translate,scale] duration-[var(--sv-collapse-ms,360ms)] ease-[var(--sv-collapse-ease,cubic-bezier(0.4,0,0.2,1))] motion-reduce:transition-none lg:flex ${inOverlay ? HOVER_OVERLAY_SHOW : "lg:group-hover:duration-[360ms] lg:group-hover:ease-[cubic-bezier(0.22,1,0.36,1)] lg:group-hover:scale-100 lg:group-hover:opacity-100"} will-change-transform transform-gpu`}
      aria-hidden="true"
    >
      <span
        className={`flex ${itemClassName} shrink-0 items-center justify-center ${isMovie ? "text-sky-400" : "text-violet-400"}`}
      >
        {isMovie ? (
          <Film className={iconClassName} />
        ) : (
          <MonitorPlay className={iconClassName} />
        )}
      </span>
      {resolutionLabel ? (
        <span
          className={`flex ${resolutionClassName} shrink-0 items-center justify-center font-black leading-none tracking-tight ${getResolutionTextColor(
            resolution,
          )}`}
        >
          {resolutionLabel}
        </span>
      ) : null}
    </div>
  );
}

function LibraryMediaCard({
  item,
  index = 0,
  totalItems = 0,
  viewMode = "grid",
  imageMode = "poster",
  posterSrc = null,
  backdropSrc = null,
  posterPending = false,
  backdropPending = false,
  animateWithin = 24,
}) {
  const { t } = useLanguage();
  const title = item?.title || t("Sin título");
  const year = item?.year ? String(item.year) : "";
  const isMovie = item?.type === "movie";
  const primaryRes = item?.primaryResolution || null;
  const duration = formatDuration(item?.durationMs);
  const canOpen = Boolean(
    item?.links?.web ||
    item?.links?.mobile ||
    item?.links?.mobileAlt ||
    item?.links?.mobileRaw ||
    item?.links?.play ||
    item?.links?.playLegacy ||
    item?.links?.playRaw ||
    item?.links?.universal ||
    item?.links?.androidIntent ||
    item?.links?.androidIntentPlay,
  );
  const effectiveImageMode = viewMode === "list" ? "backdrop" : imageMode;
  const aspectRatio =
    effectiveImageMode === "backdrop" ? "aspect-[16/9]" : "aspect-[2/3]";
  // Radio proporcional al tamaño de la tarjeta (ver `rounded-card-poster` en globals.css).
  const cardRadius =
    effectiveImageMode === "backdrop" ? "rounded-card-video" : "rounded-card-poster";
  const waitForPosterArtwork = posterPending || (!posterSrc && backdropPending);
  const waitForBackdropArtwork =
    backdropPending || (!backdropSrc && posterPending);
  const posterCandidates = waitForPosterArtwork
    ? uniqueImageCandidates([posterSrc, backdropSrc])
    : uniqueImageCandidates([posterSrc, backdropSrc, item?.thumb, item?.art]);
  const backdropCandidates = waitForBackdropArtwork
    ? uniqueImageCandidates([backdropSrc, posterSrc])
    : uniqueImageCandidates([backdropSrc, posterSrc, item?.art, item?.thumb]);
  const imageCandidates =
    effectiveImageMode === "backdrop" ? backdropCandidates : posterCandidates;
  const imageCandidateKey = imageCandidates.join("|");
  const [imageIndex, setImageIndex] = useState(0);
  const imageSrc = imageCandidates[imageIndex] || null;
  const addedAtLabel = formatEpoch(item?.addedAt);

  // Misma entrada que Favoritos (FavoriteCard): se animan las tarjetas que
  // caben en pantalla en la vista actual, con retardo escalonado por índice.
  // Se decide UNA vez al montar y se juega UNA sola vez con Web Animations
  // (`useCardEntrance`): la entrada de framer con `layout` se repetía al
  // reordenar y la tarjeta volvía a fundirse desde opacidad 0. Al retroceder
  // no se anima: la página se ve tal cual estaba.
  const isBackNav = useIsHistoryNavigation();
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
  // Portada: placeholder hasta que la imagen ha llegado y está decodificada, y
  // luego fundido (o de golpe si sale de caché), igual que SmartPoster de
  // Favoritos. Antes el <img> se pintaba a trozos sobre el icono.
  const { imgRef, onLoad, ready, instant } = useImageLoadReady(imageSrc);
  // La recolocación al cambiar el orden la anima <FlipReorder> por esta clave.
  const flipKey = String(item?.id ?? "");
  const shellClassName =
    "relative z-0 overflow-visible focus-within:z-[40] hover:z-[50]";

  useEffect(() => {
    setImageIndex(0);
  }, [imageCandidateKey]);

  const openItem = () => {
    if (!canOpen) return;
    openPlexLink(item);
  };

  const renderMedia = () => (
    <div className="relative w-full h-full">
      <div
        className={`absolute inset-0 flex items-center justify-center bg-neutral-900 ${
          instant ? "" : "transition-opacity duration-300"
        } ${ready ? "opacity-0" : "opacity-100"}`}
      >
        {/* El icono entra con retraso (`starting:`): si la portada sale de
            caché en unos ms no llega a asomar y no se ve parpadear. */}
        {isMovie ? (
          <Film className="w-8 h-8 text-zinc-700 transition-opacity duration-200 delay-200 starting:opacity-0" />
        ) : (
          <MonitorPlay className="w-8 h-8 text-zinc-700 transition-opacity duration-200 delay-200 starting:opacity-0" />
        )}
      </div>

      {imageSrc && (
        <OptimizedImage
          ref={imgRef}
          key={imageSrc}
          src={imageSrc}
          alt={title}
          // Las primeras tarjetas (visibles al entrar) cargan de inmediato para
          // mostrar la portada cuanto antes; el resto, lazy.
          loading={index < EAGER_IMAGE_COUNT ? "eager" : "lazy"}
          fetchPriority={index < EAGER_IMAGE_COUNT ? "high" : "auto"}
          decoding="async"
          onLoad={onLoad}
          onError={() => {
            setImageIndex((prev) =>
              prev < imageCandidates.length - 1
                ? prev + 1
                : imageCandidates.length,
            );
          }}
          className={`absolute inset-0 w-full h-full object-cover ${
            instant ? "" : "transition-opacity duration-300"
          } ${ready ? "opacity-100" : "opacity-0"}`}
        />
      )}
    </div>
  );

  if (viewMode === "list") {
    return (
      <div
        ref={shellRef}
        className={shellClassName}
        data-flip-key={flipKey}
        data-library-card=""
      >
        <article
          className={`relative flex items-center gap-3 p-2.5 min-[1920px]:gap-4 min-[1920px]:p-3 ${LIST_ROW_SURFACE} group overflow-hidden ${canOpen ? `cursor-pointer ${LIST_ROW_SURFACE_HOVER}` : ""}`}
          onClick={openItem}
        >
          {/* Como la fila de lista de Favoritos (TitleRow): backdrop 16:9 sin
              fondo propio, título y datos a su lado. */}
            <div className="w-[180px] sm:w-[280px] aspect-video rounded-card overflow-hidden relative shadow-md shrink-0">
              {renderMedia()}
            </div>
            <div className="flex-1 min-w-0">
              <h4 className="line-clamp-2 text-sm font-bold leading-tight text-white min-[1920px]:text-base">
                {title}
              </h4>
              <div className="mt-2 flex items-center gap-2 text-xs font-bold text-zinc-400 flex-wrap sm:mt-3 min-[1920px]:text-sm">
                {year && <span>{year}</span>}
                {duration && (
                  <>
                    {year && <span>•</span>}
                    <span>{duration}</span>
                  </>
                )}
                {primaryRes && (
                  <>
                    {(year || duration) && <span className="hidden lg:inline">•</span>}
                    <span
                      className={`hidden font-bold lg:inline ${getResolutionTextColor(primaryRes)}`}
                    >
                      {formatResolutionLabel(primaryRes)}
                    </span>
                  </>
                )}
              </div>
            </div>
        </article>
      </div>
    );
  }

  if (viewMode === "compact") {
    return (
      <div
        ref={shellRef}
        className={shellClassName}
        data-flip-key={flipKey}
        data-library-card=""
      >
        <div className="block">
          <HoverExpandCard
            as="article"
            cellClassName={aspectRatio}
            className={`group ${cardRadius} overflow-hidden shadow-md ${canOpen ? "cursor-pointer" : ""}`}
            onClick={openItem}
            // Fuera de la tarjeta, como en Favoritos: dentro heredaba su escala.
            overlayAnchor="bottom"
            fixedOverlay={
              <LibraryHoverIndicator
                isMovie={isMovie}
                resolution={primaryRes}
                compact
                inOverlay
              />
            }
          >
            <HoverExpandZoom>{renderMedia()}</HoverExpandZoom>
          </HoverExpandCard>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={shellRef}
      className={shellClassName}
      data-flip-key={flipKey}
      data-library-card=""
    >
      <div className="block">
        <article
          className={`relative ${aspectRatio} group ${cardRadius} overflow-hidden shadow-md lg:hover:shadow-amber-900/20 transition-shadow duration-300 sv-card-sheen ${canOpen ? "cursor-pointer" : ""}`}
          onClick={openItem}
        >
          {renderMedia()}
          <LibraryHoverIndicator isMovie={isMovie} resolution={primaryRes} />
        </article>
      </div>
    </div>
  );
}

// ================== MAIN COMPONENT ==================

export default function BibliotecaClient() {
  const { lang } = useLanguage();
  const { updatePreference, authenticated, hydrated } = useAuth();
  const { t } = useTranslation();
  // Entrada de la página como la de Favoritos; al retroceder se pinta estática.
  const isBackNav = useIsHistoryNavigation();
  const reduceMotion = useReducedMotion();
  const skipStatsAnimation = isBackNav || reduceMotion;

  // Estado inicial IDÉNTICO en servidor y cliente (loading=true) para no romper
  // la hidratación. El contenido cacheado se aplica en un layout effect (abajo),
  // antes del primer pintado, así no se ve el esqueleto en visitas repetidas.
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  // `mounted` es false en el servidor y en el primer render del cliente (idénticos
  // → hidratación limpia). Hasta que monta, el área de contenido NO pinta nada:
  // así, al recargar, NO se ve el esqueleto del HTML del servidor. El layout
  // effect aplica la caché antes del pintado, de modo que el contenido aparece de
  // inmediato (y el esqueleto solo se muestra si de verdad no hay caché).
  const [mounted, setMounted] = useState(false);

  // Ref espejo de `data` para que fetchLibrary (callback estable) sepa si ya hay
  // contenido y revalide en 2º plano (refreshing) en vez de mostrar el esqueleto.
  const dataRef = useRef(null);
  useEffect(() => {
    dataRef.current = data;
  }, [data]);

  // Pintado instantáneo desde caché tras montar, SIN esperar a la hidratación de
  // auth. Al ser layout effect se aplica antes del pintado: en visitas repetidas
  // no se ve el esqueleto.
  useIsoLayoutEffect(() => {
    const cached = readInitialLibraryCache();
    if (cached) {
      dataRef.current = cached;
      setData(cached);
      setLoading(false);
    }
    setMounted(true);
  }, []);

  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [resFilter, setResFilter] = useState("all");
  const [sortBy, setSortBy] = useState("added-desc");
  const [groupBy, setGroupBy] = useState("none");
  // Modo de vista e imagen: valor por defecto ESTABLE (igual en servidor y
  // cliente) para no romper la hidratación —los toggles y las columnas de la
  // rejilla dependen de estos valores—. El valor guardado se aplica en un layout
  // effect ANTES del primer pintado, así no hay ni parpadeo ni mismatch.
  // Sin vista guardada: la cuadrícula compacta, la que más títulos pone por fila.
  const [viewMode, setViewModeState] = useState("compact");
  const [imageMode, setImageMode] = useState("poster");

  useIsoLayoutEffect(() => {
    const savedView = window.localStorage.getItem(
      "showverse:biblioteca:viewMode",
    );
    if (savedView === "list" || savedView === "grid" || savedView === "compact") {
      setViewModeState(savedView);
    }
    const savedImage = window.localStorage.getItem(
      "showverse:biblioteca:imageMode",
    );
    if (savedImage === "poster" || savedImage === "backdrop") {
      setImageMode(savedImage);
    }
  }, []);
  // Sin vista propia de Biblioteca se queda en la compacta: ya no se toma la
  // «Vista por defecto» de la cuenta (que guardan las demás páginas al cambiar
  // de vista), igual que Favoritos, que tampoco la lee.

  const setViewMode = useCallback((mode) => {
    setViewModeState(mode);
    if (typeof window !== "undefined") {
      window.localStorage.setItem("showverse:biblioteca:viewMode", mode);
    }
    if (authenticated) {
      updatePreference({ defaultView: mode });
    }
  }, [authenticated, updatePreference]);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const presetsSheet = useOptionsSheetController();
  const [isExpandingDataset, setIsExpandingDataset] = useState(false);
  const [hasExpandedDataset, setHasExpandedDataset] = useState(false);
  const [expansionAttempted, setExpansionAttempted] = useState(false);
  // Hidratación SÍNCRONA de los pósters localizados desde caché: en recarga/acceso
  // las portadas finales ya están disponibles, así no se ven "tarjetas vacías".
  // (No afecta a la hidratación SSR: las tarjetas solo se renderizan tras `mounted`.)
  const [localizedPosterMap, setLocalizedPosterMap] = useState(
    () => readArtworkCache()?.poster || { movie: {}, tv: {} },
  );
  const [localizedBackdropMap, setLocalizedBackdropMap] = useState(
    () => readArtworkCache()?.backdrop || { movie: {}, tv: {} },
  );

  // Persistimos los pósters/backdrops resueltos para reutilizarlos al recargar.
  // No escribimos mapas vacíos (no machacar la caché antes de resolver nada).
  useEffect(() => {
    const hasContent =
      Object.keys(localizedPosterMap.movie).length > 0 ||
      Object.keys(localizedPosterMap.tv).length > 0 ||
      Object.keys(localizedBackdropMap.movie).length > 0 ||
      Object.keys(localizedBackdropMap.tv).length > 0;
    if (!hasContent) return;
    writeArtworkCache(localizedPosterMap, localizedBackdropMap);
  }, [localizedPosterMap, localizedBackdropMap]);
  const [visibleCount, setVisibleCount] = useState(INITIAL_RENDER_COUNT);
  const loadMoreRef = useRef(null);
  const deferredQuery = useDeferredValue(query);
  const filtersRef = useRef(null);
  const { isPinned: filtersPinned } = useStickyToolbarState(filtersRef);

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem("showverse:biblioteca:imageMode", imageMode);
  }, [imageMode]);

  const fetchLibrary = useCallback(
    async ({
      force = false,
      limit = DEFAULT_FETCH_LIMIT,
      background = false,
      markExpanded = false,
    } = {}) => {
      const MAX_INITIAL_RETRIES = 3;
      const INITIAL_RETRY_DELAY_MS = 700;
      const hasWindow = typeof window !== "undefined";
      const now = Date.now();
      const safeLimit =
        Number.isFinite(Number(limit)) && Number(limit) > 0
          ? Number(limit)
          : DEFAULT_FETCH_LIMIT;
      const cacheKey = getCacheKey(safeLimit);

      if (!background && safeLimit <= DEFAULT_FETCH_LIMIT) {
        setExpansionAttempted(false);
      }

      if (!force && hasWindow) {
        try {
          const raw = window.localStorage.getItem(cacheKey);
          if (raw) {
            const cached = JSON.parse(raw);
            if (
              cached?.timestamp &&
              now - Number(cached.timestamp) < CACHE_TTL_MS &&
              cached?.payload
            ) {
              setData(cached.payload);
              setError("");
              setLoading(false);
              if (
                markExpanded ||
                safeLimit > DEFAULT_FETCH_LIMIT ||
                !cached?.payload?.summary?.truncated
              ) {
                setHasExpandedDataset(true);
              }
              return;
            }
          }
        } catch {
          // ignore
        }
      }

      // Si ya hay contenido en pantalla (caché), revalidamos en 2º plano sin
      // mostrar el esqueleto; solo mostramos esqueleto cuando no hay nada que ver.
      if (force || background || dataRef.current) setRefreshing(true);
      else setLoading(true);
      if (background) setIsExpandingDataset(true);

      // En el primer acceso el backend puede estar frío o la conexión Plex aún no
      // estar lista. Reintentamos en silencio manteniendo el esqueleto en vez de
      // mostrar el error y luego cargar (el "flash" que veía el usuario).
      const isInitialLoad = !force && !background;
      const maxAttempts = isInitialLoad ? MAX_INITIAL_RETRIES + 1 : 1;
      let lastErr = null;

      for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
        try {
          // Primer intento aprovecha caché del navegador; refresh manual o
          // reintentos fuerzan datos frescos (la caché podría tener un
          // available:false transitorio).
          const response = await fetch(`/api/plex/library?limit=${safeLimit}`, {
            cache: force || attempt > 0 ? "no-store" : "force-cache",
          });
          const json = await response.json().catch(() => null);

          if (!response.ok || !json?.available) {
            throw new Error(
              json?.message ||
                json?.error ||
                tr("No se pudo cargar la biblioteca Plex."),
            );
          }

          setData(json);
          setError("");
          if (
            markExpanded ||
            safeLimit > DEFAULT_FETCH_LIMIT ||
            !json?.summary?.truncated
          ) {
            setHasExpandedDataset(true);
          }

          if (hasWindow) {
            const payload = JSON.stringify({ timestamp: now, payload: json });
            window.localStorage.setItem(cacheKey, payload);
            if (safeLimit > DEFAULT_FETCH_LIMIT) {
              window.localStorage.setItem(
                getCacheKey(DEFAULT_FETCH_LIMIT),
                payload,
              );
            }
          }

          lastErr = null;
          break; // éxito
        } catch (err) {
          lastErr = err;
          if (attempt < maxAttempts - 1) {
            await new Promise((resolve) =>
              setTimeout(resolve, INITIAL_RETRY_DELAY_MS * (attempt + 1)),
            );
          }
        }
      }

      // Si ya teníamos contenido en pantalla, no rompemos la vista con la
      // pantalla de error por un fallo de revalidación: mantenemos lo mostrado.
      if (lastErr && !background && !dataRef.current) {
        setError(
          lastErr instanceof Error ? lastErr.message : tr("Error desconocido."),
        );
      }
      setLoading(false);
      setRefreshing(false);
      if (background) setIsExpandingDataset(false);
    },
    [lang],
  );

  useEffect(() => {
    // Esperamos a la hidratación de auth para no lanzar el fetch antes de que la
    // sesión/conexión esté lista (causa del available:false en el primer acceso).
    if (!hydrated) return;
    fetchLibrary({ limit: DEFAULT_FETCH_LIMIT });
  }, [fetchLibrary, hydrated]);

  useEffect(() => {
    if (!data?.summary?.truncated) return;
    if (hasExpandedDataset || isExpandingDataset || expansionAttempted) return;
    setExpansionAttempted(true);
    fetchLibrary({
      limit: EXPANDED_FETCH_LIMIT,
      background: true,
      markExpanded: true,
    });
  }, [
    data?.summary?.truncated,
    hasExpandedDataset,
    isExpandingDataset,
    expansionAttempted,
    fetchLibrary,
  ]);

  const summary = useMemo(() => data?.summary || {}, [data]);

  const resolutionCounts = useMemo(() => {
    const serverCounts = summary?.resolutionCounts || {};
    if (!summary?.truncated) return serverCounts;

    const base = Array.isArray(data?.items) ? data.items : [];
    if (!base.length) return serverCounts;

    const localCounts = {};
    for (const item of base) {
      const resolutions = Array.isArray(item?.resolutions)
        ? item.resolutions
        : [];
      for (const resolution of resolutions) {
        localCounts[resolution] = (localCounts[resolution] || 0) + 1;
      }
    }
    return localCounts;
  }, [summary, data]);

  const availableResolutions = useMemo(() => {
    const ordered = RESOLUTION_ORDER.filter(
      (r) => Number(resolutionCounts[r] || 0) > 0,
    );
    const extras = Object.entries(resolutionCounts)
      .filter(
        ([r, count]) => Number(count) > 0 && !RESOLUTION_ORDER.includes(r),
      )
      .map(([r]) => r)
      .sort((a, b) => a.localeCompare(b, "es", { sensitivity: "base" }));

    return [...ordered, ...extras];
  }, [resolutionCounts]);

  useEffect(() => {
    if (resFilter === "all") return;
    if (!availableResolutions.includes(resFilter)) {
      setResFilter("all");
    }
  }, [resFilter, availableResolutions]);

  const filteredItems = useMemo(() => {
    const base = Array.isArray(data?.items) ? data.items : [];
    const normalizedQuery = normalizeSearchText(deferredQuery);

    const filtered = base.filter((item) => {
      if (typeFilter !== "all" && item.type !== typeFilter) return false;
      if (resFilter !== "all") {
        const resolutions = Array.isArray(item.resolutions)
          ? item.resolutions
          : [];
        if (!resolutions.includes(resFilter)) return false;
      }
      if (!normalizedQuery) return true;
      return titleMatchesQuery(item, normalizedQuery, ["sectionTitle"]);
    });

    return filtered.sort((a, b) => {
      if (sortBy === "title-asc")
        return String(a.title || "").localeCompare(
          String(b.title || ""),
          "es",
          { sensitivity: "base" },
        );
      if (sortBy === "year-desc")
        return Number(b.year || 0) - Number(a.year || 0);
      if (sortBy === "year-asc")
        return Number(a.year || 0) - Number(b.year || 0);
      if (sortBy === "added-asc")
        return Number(a.addedAt || 0) - Number(b.addedAt || 0);
      return Number(b.addedAt || 0) - Number(a.addedAt || 0);
    });
  }, [data, deferredQuery, typeFilter, resFilter, sortBy]);

  useEffect(() => {
    setVisibleCount(INITIAL_RENDER_COUNT);
  }, [
    query,
    typeFilter,
    resFilter,
    sortBy,
    groupBy,
    viewMode,
    imageMode,
    data?.items?.length,
  ]);

  const maxArtworkScanCount = Math.min(
    filteredItems.length,
    visibleCount + ARTWORK_PREFETCH_AHEAD,
  );
  const artworkScanItems = useMemo(
    () => filteredItems.slice(0, maxArtworkScanCount),
    [filteredItems, maxArtworkScanCount],
  );

  const hasMoreItems = filteredItems.length > visibleCount;
  const loadMoreItems = useCallback(() => {
    setVisibleCount((prev) =>
      Math.min(prev + RENDER_CHUNK_SIZE, filteredItems.length),
    );
  }, [filteredItems.length]);

  useEffect(() => {
    if (!hasMoreItems) return;
    const el = loadMoreRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          loadMoreItems();
        }
      },
      { rootMargin: "300px 0px 300px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMoreItems, loadMoreItems]);

  const missingArtworkIdsByType = useMemo(() => {
    const out = {
      poster: { movie: [], tv: [] },
      backdrop: { movie: [], tv: [] },
    };
    const seen = {
      poster: { movie: new Set(), tv: new Set() },
      backdrop: { movie: new Set(), tv: new Set() },
    };

    for (const item of artworkScanItems) {
      const type =
        item?.tmdbType === "movie"
          ? "movie"
          : item?.tmdbType === "tv"
            ? "tv"
            : null;
      if (!type) continue;

      const tmdbId = Number(item?.tmdbId || 0);
      if (!Number.isFinite(tmdbId) || tmdbId <= 0) continue;

      const key = String(tmdbId);

      // Poster: only add if not already fetched (key in map handles null correctly)
      if (
        !(localizedPosterMap[type] && key in localizedPosterMap[type]) &&
        !seen.poster[type].has(key) &&
        out.poster[type].length < MAX_LOCALIZED_ARTWORK_IDS_PER_TYPE
      ) {
        seen.poster[type].add(key);
        out.poster[type].push(tmdbId);
      }

      // Backdrop: only add if not already fetched
      if (
        !(localizedBackdropMap[type] && key in localizedBackdropMap[type]) &&
        !seen.backdrop[type].has(key) &&
        out.backdrop[type].length < MAX_LOCALIZED_ARTWORK_IDS_PER_TYPE
      ) {
        seen.backdrop[type].add(key);
        out.backdrop[type].push(tmdbId);
      }
    }

    return out;
  }, [artworkScanItems, localizedPosterMap, localizedBackdropMap]);

  useEffect(() => {
    const { poster, backdrop } = missingArtworkIdsByType;
    // Unificar IDs por tipo: poster y backdrop se obtienen en una sola llamada a TMDB
    const movieIds = [...new Set([...poster.movie, ...backdrop.movie])];
    const tvIds = [...new Set([...poster.tv, ...backdrop.tv])];
    if (!movieIds.length && !tvIds.length) return;

    let aborted = false;

    (async () => {
      // Llamadas directas a TMDB desde el navegador (mismo criterio que Favoritos/Pendientes)
      // Cada petición obtiene poster + backdrop juntos y queda cacheada en el módulo
      const allFetches = [
        ...movieIds.map((id) =>
          loadTmdbImages("movie", id).then((r) => ({
            type: "movie",
            id,
            ...r,
          })),
        ),
        ...tvIds.map((id) =>
          loadTmdbImages("tv", id).then((r) => ({ type: "tv", id, ...r })),
        ),
      ];

      const results = await Promise.all(allFetches);
      if (aborted) return;

      const posterUpdates = { movie: {}, tv: {} };
      const backdropUpdates = { movie: {}, tv: {} };
      for (const r of results) {
        posterUpdates[r.type][String(r.id)] = r.poster;
        backdropUpdates[r.type][String(r.id)] = r.backdrop;
      }

      setLocalizedPosterMap((prev) => ({
        movie: { ...prev.movie, ...posterUpdates.movie },
        tv: { ...prev.tv, ...posterUpdates.tv },
      }));
      setLocalizedBackdropMap((prev) => ({
        movie: { ...prev.movie, ...backdropUpdates.movie },
        tv: { ...prev.tv, ...backdropUpdates.tv },
      }));
    })();

    return () => {
      aborted = true;
    };
  }, [missingArtworkIdsByType]);

  const stats = useMemo(
    () => ({
      total: summary?.totalItems || 0,
      movies: summary?.moviesCount || 0,
      shows: summary?.showsCount || 0,
    }),
    [summary],
  );

  // Medias por agrupación, calculadas a mano (caché compartida con Favoritos y
  // Pendientes: lo ya calculado allí sale directamente).
  const [imdbScores, setImdbScores] = useState(() => readScoreCache("imdb"));
  const [traktScores, setTraktScores] = useState(() => readScoreCache("trakt"));
  const [tmdbScores, setTmdbScores] = useState(() => readScoreCache("tmdb"));
  const { getGroupOnDemand } = useGroupScoresOnDemand({
    imdb: { scores: imdbScores, setScores: setImdbScores },
    trakt: { scores: traktScores, setScores: setTraktScores },
    tmdb: { scores: tmdbScores, setScores: setTmdbScores },
  });

  // Grouping logic
  const grouped = useMemo(() => {
    if (groupBy === "none") return null;

    const groups = new Map();

    for (const item of filteredItems) {
      let keys = [];

      if (groupBy === "resolution") {
        const res = item.primaryResolution || tr("Sin resolución");
        keys = [res];
      } else if (groupBy === "type") {
        keys = [item.type === "movie" ? tr("Películas") : tr("Series")];
      } else if (groupBy === "year") {
        keys = [item.year ? String(item.year) : tr("Sin año")];
      } else if (groupBy === "decade") {
        if (item.year) {
          const dec = Math.floor(item.year / 10) * 10;
          keys = [`${dec}s`];
        } else {
          keys = [tr("Sin década")];
        }
      } else if (groupBy === "section") {
        keys = [item.sectionTitle || tr("Sin sección")];
      }

      for (const key of keys) {
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(item);
      }
    }

    const entries = Array.from(groups.entries()).map(([key, items]) => {
      const stats = createLibraryGroupStats();
      const scoreItems = [];
      const scoresBySource = { imdb: imdbScores, trakt: traktScores, tmdb: tmdbScores };
      for (const item of items) {
        const scoreItem = getLibraryScoreItem(item);
        if (scoreItem) scoreItems.push(scoreItem);
        addLibraryGroupStats(stats, item, scoreItem, scoresBySource);
      }
      finalizeLibraryGroupStats(stats);

      return { key, label: key, items, scoreItems, stats };
    });

    // Sort groups
    if (groupBy === "resolution") {
      entries.sort((a, b) => {
        const ia = RESOLUTION_ORDER.indexOf(a.key);
        const ib = RESOLUTION_ORDER.indexOf(b.key);
        return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
      });
    } else if (groupBy === "year") {
      entries.sort((a, b) => {
        const na = Number.parseInt(a.key) || 0;
        const nb = Number.parseInt(b.key) || 0;
        return nb - na;
      });
    } else if (groupBy === "decade") {
      entries.sort((a, b) => {
        const na = Number.parseInt(a.key) || 0;
        const nb = Number.parseInt(b.key) || 0;
        return nb - na;
      });
    } else {
      entries.sort((a, b) => b.items.length - a.items.length);
    }

    return entries;
  }, [filteredItems, groupBy, imdbScores, traktScores, tmdbScores, lang]);

  // Firma del ORDEN visible (con el grupo de cada título): cuando cambia,
  // <FlipReorder> anima la recolocación de las tarjetas, como en Favoritos.
  const flipOrderKey = useMemo(() => {
    const keysOf = (list) => list.map((item) => item.id).join(",");
    if (!grouped) return keysOf(filteredItems);
    return grouped.map((group) => `${group.key}:${keysOf(group.items)}`).join("|");
  }, [grouped, filteredItems]);

  // Labels
  const sortLabels = {
    "added-desc": tr("Recientes"),
    "added-asc": tr("Antiguos"),
    "title-asc": "A-Z",
    "year-desc": tr("Año ↓"),
    "year-asc": tr("Año ↑"),
  };

  const typeLabels = { all: tr("Todo"), movie: tr("Películas"), show: tr("Series") };

  const groupLabels = {
    none: tr("Sin agrupar"),
    resolution: tr("Resolución"),
    type: tr("Tipo"),
    year: tr("Año"),
    decade: tr("Década"),
    section: tr("Sección"),
  };

  const resLabel = resFilter === "all" ? tr("Todas") : resFilter;
  const loadedItemsCount = Array.isArray(data?.items) ? data.items.length : 0;
  const visibleRenderedCount = Math.min(visibleCount, filteredItems.length);
  // Nº de tarjetas a animar a la entrada = las que caben en pantalla en la vista
  // actual (mismo cálculo que Favoritos y Pendientes), no un tope fijo.
  const entranceVisibleCount = estimateUserPageEntranceCount({ viewMode, imageMode });

  function getItemsGridClass(withTopMargin = false) {
    if (viewMode === "list") {
      return `grid grid-cols-1 xl:grid-cols-2 gap-4${withTopMargin ? " mt-6" : ""}`;
    }
    if (viewMode === "compact") {
      const compactCols =
        imageMode === "backdrop"
          ? "grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 xl:grid-cols-4"
          : "grid-cols-4 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-7 xl:grid-cols-8";
      return `grid gap-2 ${compactCols}${withTopMargin ? " mt-6" : ""}`;
    }
    const gridCols =
      imageMode === "backdrop"
        ? "grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-3 xl:grid-cols-3"
        : "grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-6";
    return `grid gap-3 ${gridCols}${withTopMargin ? " mt-6" : ""}`;
  }

  function getTmdbArtworkState(item, kind) {
    const tmdbType =
      item?.tmdbType === "movie"
        ? "movie"
        : item?.tmdbType === "tv"
          ? "tv"
          : null;
    const tmdbId = Number(item?.tmdbId || 0);

    if (tmdbType && Number.isFinite(tmdbId) && tmdbId > 0) {
      const key = String(tmdbId);
      const map =
        kind === "backdrop"
          ? localizedBackdropMap[tmdbType]
          : localizedPosterMap[tmdbType];
      const fetched = map != null && key in map;

      if (!fetched) {
        return { src: null, pending: true };
      }

      const localizedPath = map[key];
      if (localizedPath) {
        return {
          src: buildTmdbImage(
            localizedPath,
            kind === "backdrop" ? "w1280" : "w500",
          ),
          pending: false,
        };
      }
      return { src: null, pending: false };
    }

    return { src: null, pending: false };
  }

  // `index` es la posición GLOBAL de la tarjeta (también con grupos) y
  // `totalItems` el total filtrado: deciden el escalonado de la entrada.
  function renderCard(item, index = 0, totalItems = 0) {
    const posterArtwork = getTmdbArtworkState(item, "poster");
    const backdropArtwork = getTmdbArtworkState(item, "backdrop");

    return (
      <LibraryMediaCard
        key={item.id}
        item={item}
        index={index}
        totalItems={totalItems}
        viewMode={viewMode}
        imageMode={imageMode}
        posterSrc={posterArtwork.src}
        backdropSrc={backdropArtwork.src}
        posterPending={posterArtwork.pending}
        backdropPending={backdropArtwork.pending}
        animateWithin={entranceVisibleCount}
      />
    );
  }

  // Filter dropdowns (shared between mobile & desktop)
  function renderTypeDropdown() {
    const mobileTypeLabels = { all: tr("Todo"), movie: "Pelis", show: tr("Series") };
    return (
      <InlineDropdown
        label={tr("Tipo")}
        valueLabel={typeLabels[typeFilter]}
        mobileValueLabel={
          mobileTypeLabels[typeFilter] || typeLabels[typeFilter]
        }
        icon={Filter}
      >
        {({ close }) => (
          <>
            {Object.entries(typeLabels).map(([key, label]) => (
              <DropdownItem
                key={key}
                active={typeFilter === key}
                onClick={() => {
                  setTypeFilter(key);
                  close();
                }}
              >
                {label}
              </DropdownItem>
            ))}
          </>
        )}
      </InlineDropdown>
    );
  }

  function renderResDropdown() {
    const mobileResLabel = resFilter === "all" ? tr("Todas") : resFilter;
    return (
      <InlineDropdown
        label={tr("Resolución")}
        valueLabel={resLabel}
        mobileValueLabel={mobileResLabel}
        icon={MonitorPlay}
      >
        {({ close }) => (
          <>
            <DropdownItem
              active={resFilter === "all"}
              onClick={() => {
                setResFilter("all");
                close();
              }}
            >
              {tr("Todas")}
            </DropdownItem>
            {availableResolutions.map((res) => (
              <DropdownItem
                key={res}
                active={resFilter === res}
                onClick={() => {
                  setResFilter(res);
                  close();
                }}
              >
                {res}
              </DropdownItem>
            ))}
          </>
        )}
      </InlineDropdown>
    );
  }

  function renderSortDropdown() {
    const mobileSortLabels = {
      "added-desc": tr("Reciente"),
      "added-asc": tr("Antiguo"),
      "title-asc": "A-Z",
      "year-desc": tr("Año ↓"),
      "year-asc": tr("Año ↑"),
    };
    return (
      <InlineDropdown
        label={tr("Orden")}
        valueLabel={sortLabels[sortBy]}
        mobileValueLabel={mobileSortLabels[sortBy]}
        icon={ArrowUpDown}
      >
        {({ close }) => (
          <>
            {Object.entries(sortLabels).map(([key, label]) => (
              <DropdownItem
                key={key}
                active={sortBy === key}
                onClick={() => {
                  setSortBy(key);
                  close();
                }}
              >
                {label}
              </DropdownItem>
            ))}
          </>
        )}
      </InlineDropdown>
    );
  }

  function renderGroupDropdown() {
    const mobileGroupLabels = {
      none: tr("Sin agr."),
      resolution: "Res",
      type: tr("Tipo"),
      year: tr("Año"),
      decade: tr("Déc"),
      section: "Sec",
    };
    return (
      <InlineDropdown
        label={tr("Agrupar")}
        valueLabel={groupLabels[groupBy]}
        mobileValueLabel={mobileGroupLabels[groupBy]}
        compactMobile
        icon={Layers3}
      >
        {({ close }) => (
          <>
            {Object.entries(groupLabels).map(([key, label]) => (
              <DropdownItem
                key={key}
                active={groupBy === key}
                onClick={() => {
                  setGroupBy(key);
                  close();
                }}
              >
                {label}
              </DropdownItem>
            ))}
          </>
        )}
      </InlineDropdown>
    );
  }

  function renderViewToggle() {
    const active =
      "bg-gradient-to-br from-amber-500 to-amber-600 text-white shadow-lg shadow-amber-500/20";
    const inactive = "text-zinc-400 hover:text-white hover:bg-white/10";

    return (
      <div className="flex rounded-2xl p-1 h-11 items-center shrink-0 bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg">
        <button
          type="button"
          onClick={() => setViewMode("list")}
          className={`sv-optical px-3 h-full rounded-lg text-sm font-bold transition-all flex items-center gap-2 ${viewMode === "list" ? active : inactive}`}
          title={tr("Lista")}
        >
          <LayoutList className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => setViewMode("compact")}
          className={`px-3 h-full rounded-lg text-sm font-bold transition-all flex items-center gap-2 ${viewMode === "compact" ? active : inactive}`}
          title={tr("Compacta")}
        >
          <Grid3x3 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => setViewMode("grid")}
          className={`px-3 h-full rounded-lg text-sm font-bold transition-all flex items-center gap-2 ${viewMode === "grid" ? active : inactive}`}
          title={tr("Grid")}
        >
          <LayoutGrid className="w-4 h-4" />
        </button>
      </div>
    );
  }

  function renderImageToggle() {
    const active =
      "bg-gradient-to-br from-amber-500 to-amber-600 text-white shadow-lg shadow-amber-500/20";
    const inactive = "text-zinc-400 hover:text-white hover:bg-white/10";

    return (
      <div className="flex rounded-2xl p-1 h-11 items-center shrink-0 bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg">
        <button
          type="button"
          onClick={() => setImageMode("poster")}
          className={`px-3 h-full rounded-lg text-sm font-bold transition-all flex items-center gap-2 ${imageMode === "poster" ? active : inactive}`}
          title="Poster"
        >
          <PosterGlyph className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => setImageMode("backdrop")}
          className={`px-3 h-full rounded-lg text-sm font-bold transition-all flex items-center gap-2 ${imageMode === "backdrop" ? active : inactive}`}
          title="Backdrop"
        >
          <BackdropGlyph className="w-4 h-4" />
        </button>
      </div>
    );
  }

  // Render items (flat or grouped)
  function renderContent() {
    const visibleLimit = Math.min(visibleCount, filteredItems.length);

    // Servidor y primer render del cliente: no pintamos contenido (ni esqueleto).
    // El layout effect aplica la caché antes del pintado, así al recargar NO se ve
    // el esqueleto del HTML del servidor. Reservamos algo de alto para evitar
    // saltos de layout mientras el contenido aparece.
    if (!mounted) {
      return <div key="content-placeholder" className="min-h-[60vh]" />;
    }

    // Montado pero todavía sin contenido y cargando (p. ej. primer acceso sin
    // caché): como Favoritos, la rejilla no pinta nada (las estadísticas de la
    // cabecera muestran la carga) y las tarjetas entran en cascada al llegar.
    // Un esqueleto aquí desaparecía de golpe justo cuando las tarjetas
    // arrancaban desde opacidad 0: se veía un vacío entre ambos.
    if (loading && filteredItems.length === 0) {
      return <div key="loading-placeholder" className="min-h-[60vh]" />;
    }

    if (filteredItems.length === 0) {
      return (
        <motion.div
          key="empty-state"
          className="py-24 text-center border border-dashed border-white/10 rounded-[2rem] bg-black/20 bg-gradient-to-br from-white/5 to-transparent backdrop-blur-lg shadow-lg mt-6"
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.4 }}
        >
          <FolderKanban className="w-16 h-16 text-zinc-800 mx-auto mb-4" />
          <p className="text-xl font-bold text-white mb-2">{tr("Sin resultados")}</p>
          <p className="text-zinc-500 mb-6">
            {tr("Ajusta los filtros o prueba otra búsqueda.")}
          </p>
          {(query || typeFilter !== "all" || resFilter !== "all") && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setTypeFilter("all");
                setResFilter("all");
              }}
              className="mt-6 px-5 py-2.5 bg-gradient-to-br from-white/10 to-white/5 border border-white/10 backdrop-blur-md shadow-lg text-zinc-200 font-bold rounded-xl transition-colors hover:text-white hover:from-white/15 hover:to-white/10 text-sm"
            >
              {tr("Limpiar filtros")}
            </button>
          )}
        </motion.div>
      );
    }

    if (grouped) {
      let remaining = visibleLimit;
      const visibleGrouped = [];
      for (const group of grouped) {
        if (remaining <= 0) break;
        const visibleItems = group.items.slice(0, remaining);
        if (!visibleItems.length) continue;
        visibleGrouped.push({ ...group, items: visibleItems });
        remaining -= group.items.length;
      }

      // Índice global de cada tarjeta para el escalonado de la entrada.
      let globalCardIndex = 0;
      return (
        <div key="grouped">
          <FlipReorder
            orderKey={flipOrderKey}
            itemSelector="[data-library-card]"
          >
          {visibleGrouped.map((group, groupIndex) => (
            <div key={group.key}>
              <GroupDivider
                title={group.label}
                count={group.items.length}
                total={filteredItems.length}
                stats={group.stats}
                onDemand={getGroupOnDemand(group.key, group.scoreItems, {
                  imdb: group.stats.imdb.missing,
                  trakt: group.stats.trakt.missing,
                  tmdb: group.stats.tmdb.missing,
                })}
                isFirstGroup={groupIndex === 0}
              />
              <div
                key={`group-grid-${group.key}-${viewMode}-${imageMode}`}
                className={getItemsGridClass(true)}
              >
                {group.items.map((item) =>
                  renderCard(item, globalCardIndex++, filteredItems.length),
                )}
              </div>
            </div>
          ))}
          </FlipReorder>

          {hasMoreItems && (
            <div className="mt-6 text-center">
              <button
                type="button"
                onClick={loadMoreItems}
                className="px-6 py-3 bg-gradient-to-br from-white/10 to-white/5 border border-white/10 backdrop-blur-lg shadow-lg text-zinc-200 font-bold rounded-xl transition-colors hover:text-white hover:from-white/15 hover:to-white/10 text-sm"
              >{tr("Cargar más ({visibleLimit}/{n})", { visibleLimit, n: filteredItems.length })}</button>
              <div ref={loadMoreRef} className="h-2 w-full" />
            </div>
          )}
        </div>
      );
    }

    const visibleItems = filteredItems.slice(0, visibleLimit);
    return (
      <div key="flat">
        <FlipReorder
          key={`flat-grid-${viewMode}-${imageMode}`}
          className={getItemsGridClass(false)}
          orderKey={flipOrderKey}
          itemSelector="[data-library-card]"
        >
          {visibleItems.map((item, idx) =>
            renderCard(item, idx, filteredItems.length),
          )}
        </FlipReorder>
        {hasMoreItems && (
          <div className="mt-6 text-center">
            <button
              type="button"
              onClick={loadMoreItems}
              className="px-6 py-3 bg-gradient-to-br from-white/10 to-white/5 border border-white/10 backdrop-blur-lg shadow-lg text-zinc-200 font-bold rounded-xl transition-colors hover:text-white hover:from-white/15 hover:to-white/10 text-sm"
            >{tr("Cargar más ({visibleLimit}/{n})", { visibleLimit, n: filteredItems.length })}</button>
            <div ref={loadMoreRef} className="h-2 w-full" />
          </div>
        )}
      </div>
    );
  }

  // Nota: ya NO hay un estado de carga a pantalla completa. Igual que Favoritos y
  // Pendientes, el shell (fondo, header animado, filtros) se renderiza siempre y
  // la rejilla muestra esqueletos *inline* mientras carga (ver renderContent).

  // ===== ERROR STATE =====
  if (error) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center text-zinc-100 font-sans selection:bg-amber-500/30">
        <UserPageBackdrop variant="library" />
        <div className="relative z-10 text-center">
          <Clapperboard className="w-16 h-16 text-zinc-800 mx-auto mb-4" />
          <h2 className="text-2xl font-bold text-white mb-2">
            {tr("No se pudo cargar Plex")}
          </h2>
          <p className="text-zinc-500 mb-6 max-w-md">{t(error)}</p>
          <button
            type="button"
            onClick={() =>
              fetchLibrary({
                force: true,
                limit: hasExpandedDataset
                  ? EXPANDED_FETCH_LIMIT
                  : DEFAULT_FETCH_LIMIT,
              })
            }
            className="px-6 py-3 bg-amber-600 hover:bg-amber-500 text-white font-bold rounded-xl transition"
          >
            {tr("Reintentar")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-black text-zinc-100 font-sans selection:bg-amber-500/30">
      <UserPageBackdrop variant="library" />

      <div className="relative z-10 max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-8 sm:pt-8 lg:py-12">
        {/* ====== HEADER ====== */}
        <motion.header
          className="mb-6 sm:mb-10"
          initial={isBackNav ? false : { opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={
            isBackNav ? { duration: 0 } : { duration: 0.5, ease: "easeOut" }
          }
        >
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
            <UserPageHeading
              eyebrow="PLEX SERVER"
              title={tr("Biblioteca")}
              accent="amber"
              animate={!isBackNav && !reduceMotion}
              description={tr("Contenido del servidor Plex.")}
              actions={
                <motion.div
                  initial={isBackNav ? false : { opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={
                    isBackNav ? { duration: 0 } : { duration: 0.4, delay: 0.3 }
                  }
                >
                <LiquidButton
                  onClick={() =>
                    fetchLibrary({
                      force: true,
                      limit: hasExpandedDataset
                        ? EXPANDED_FETCH_LIMIT
                        : DEFAULT_FETCH_LIMIT,
                    })
                  }
                  disabled={refreshing}
                  loading={refreshing}
                  activeColor="amber"
                  title={tr("Actualizar")}
                  className="!bg-white/5 !bg-gradient-to-br !from-white/20 !via-white/5 !to-transparent !border-0 shadow-lg backdrop-blur-md hover:!bg-white/15"
                >
                  <RefreshCw
                    className={`w-5 h-5 text-white ${refreshing ? "animate-spin" : ""}`}
                  />
                </LiquidButton>
                </motion.div>
              }
            />

            {/* Siempre montadas (con su estado de carga), como en Favoritos:
                antes aparecían al terminar de cargar y empujaban la cabecera. */}
            <motion.div
              className="flex gap-2 md:gap-4 w-full lg:w-auto justify-center lg:justify-end"
              initial={skipStatsAnimation ? false : { opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={
                skipStatsAnimation ? { duration: 0 } : { duration: 0.5, delay: 0.3 }
              }
            >
              <motion.div
                className="min-w-0 flex-1 lg:flex-none"
                initial={skipStatsAnimation ? false : { opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={skipStatsAnimation ? { duration: 0 } : { duration: 0.4, delay: 0.5 }}
              >
                <PageStatCard
                  loading={loading}
                  label="Total"
                  value={stats.total}
                  icon={HardDrive}
                  colorClass="text-amber-400"
                />
              </motion.div>
              <motion.div
                className="min-w-0 flex-1 lg:flex-none"
                initial={skipStatsAnimation ? false : { opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={skipStatsAnimation ? { duration: 0 } : { duration: 0.4, delay: 0.6 }}
              >
                <PageStatCard
                  loading={loading}
                  label={tr("Películas")}
                  value={stats.movies}
                  icon={Film}
                  colorClass="text-sky-400"
                />
              </motion.div>
              <motion.div
                className="min-w-0 flex-1 lg:flex-none"
                initial={skipStatsAnimation ? false : { opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={skipStatsAnimation ? { duration: 0 } : { duration: 0.4, delay: 0.7 }}
              >
                <PageStatCard
                  loading={loading}
                  label={tr("Series")}
                  value={stats.shows}
                  icon={Tv}
                  colorClass="text-purple-400"
                />
              </motion.div>
            </motion.div>
          </div>
        </motion.header>

        {/* ====== FILTERS ====== */}
        <motion.div
          ref={filtersRef}
          data-menu-pinned={filtersPinned}
          data-grouped={groupBy !== "none" ? "" : undefined}
          data-sv-pinned-bar
          className={`${isBackNav ? "" : "sv-toolbar-rise "}sticky top-[var(--sv-page-sticky-top)] z-[70] space-y-1 ${isBackNav ? "transition-none" : "transition-all duration-300"} sm:top-[calc(5rem+var(--sv-safe-top,0px))] ${
            // Con agrupación, el margen de la primera cabecera se funde con
            // este (colapso de márgenes): el hueco hasta ella es solo este.
            groupBy === "none" ? "mb-6 sm:mb-5 lg:mb-6" : "mb-2 sm:mb-3"
          }`}
          // Solo el fundido: la subida va en CSS (`.sv-toolbar-rise`), como en
          // Favoritos (en móvil la quita si hay agrupación).
          initial={isBackNav ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={
            isBackNav ? { duration: 0 } : { duration: 0.4, delay: 0.5 }
          }
        >
          {/* Mobile: search + toggle */}
          <div className="relative z-10 flex gap-2 lg:hidden">
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-amber-500 z-10 pointer-events-none" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={tr("Buscar...")}
                className="w-full h-11 rounded-2xl pl-10 pr-10 py-2.5 text-sm transition-all focus:outline-none focus:ring-2 focus:ring-amber-500/50 placeholder:text-zinc-400 bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg text-white"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 hover:bg-white/10 rounded-md transition-colors"
                >
                  <X className="w-3.5 h-3.5 text-zinc-400 hover:text-white" />
                </button>
              )}
            </div>
            <FilterPresetsTrigger controller={presetsSheet} accent="amber" />
            <button
              type="button"
              onClick={() => setMobileFiltersOpen((v) => !v)}
              className={`h-11 w-11 shrink-0 flex items-center justify-center rounded-2xl transition-all bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg ${mobileFiltersOpen ? "text-amber-400 shadow-[0_0_15px_rgba(245,158,11,0.3)]" : "text-zinc-200 hover:bg-black/30"}`}
            >
              <SlidersHorizontal className="w-4 h-4 text-[#f59e0b]" />
            </button>
          </div>

          <MobileOptionsSheet
            open={mobileFiltersOpen}
            onClose={() => setMobileFiltersOpen(false)}
            accent="amber"
          >
            {renderTypeDropdown()}
            {renderResDropdown()}
            {renderSortDropdown()}
            {renderGroupDropdown()}
            <SheetOptionGroup label={tr("Vista")} icon={LayoutGrid}>
              <SheetOption icon={LayoutList} active={viewMode === "list"} onClick={() => setViewMode("list")}>
                {tr("Lista")}
              </SheetOption>
              <SheetOption icon={Grid3x3} active={viewMode === "compact"} onClick={() => setViewMode("compact")}>
                {tr("Compacta")}
              </SheetOption>
              <SheetOption icon={LayoutGrid} active={viewMode === "grid"} onClick={() => setViewMode("grid")}>
                {tr("Cuadrícula")}
              </SheetOption>
            </SheetOptionGroup>
            {viewMode !== "list" && (
              <SheetOptionGroup label={tr("Imagen")} icon={PosterGlyph}>
                <SheetOption icon={PosterGlyph} active={imageMode === "poster"} onClick={() => setImageMode("poster")}>
                  {tr("Portada")}
                </SheetOption>
                <SheetOption icon={BackdropGlyph} active={imageMode === "backdrop"} onClick={() => setImageMode("backdrop")}>
                  {tr("Fondo")}
                </SheetOption>
              </SheetOptionGroup>
            )}
          </MobileOptionsSheet>

          {/* Desktop filters */}
          <div className="hidden lg:flex gap-3 relative z-10">
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-amber-500 z-10 pointer-events-none" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={tr("Buscar en biblioteca...")}
                className="w-full h-11 rounded-2xl pl-10 pr-10 py-2.5 text-sm transition-all focus:outline-none focus:ring-2 focus:ring-amber-500/50 placeholder:text-zinc-400 bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg text-white"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 hover:bg-white/10 rounded-md transition-colors"
                >
                  <X className="w-3.5 h-3.5 text-zinc-400 hover:text-white" />
                </button>
              )}
            </div>

            {renderTypeDropdown()}
            {renderResDropdown()}
            {renderSortDropdown()}
            {renderGroupDropdown()}

            <FilterPresetsButton controller={presetsSheet} accent="amber" />

            <div className="shrink-0">{renderViewToggle()}</div>
            {viewMode !== "list" && (
              <div className="shrink-0">{renderImageToggle()}</div>
            )}
          </div>
        </motion.div>

        <FilterPresetsPanel
          controller={presetsSheet}
          page="biblioteca"
          accent="amber"
          fields={{
            typeFilter: { label: tr("Tipo"), options: typeLabels, fallback: "all", value: typeFilter, set: setTypeFilter },
            resFilter: { label: tr("Resolución"), options: { all: tr("Todas"), ...Object.fromEntries(availableResolutions.map((value) => [value, value])) }, fallback: "all", dynamic: true, value: resFilter, set: setResFilter },
            sortBy: { label: tr("Orden"), options: sortLabels, fallback: "added-desc", value: sortBy, set: setSortBy },
            groupBy: { label: tr("Agrupar"), options: groupLabels, fallback: "none", value: groupBy, set: setGroupBy },
            viewMode: { label: tr("Modo de vista"), options: { list: tr("Lista"), compact: tr("Compacta"), grid: tr("Cuadrícula") }, fallback: "compact", value: viewMode, set: setViewMode },
            imageMode: { label: tr("Imagen"), options: { poster: tr("Portada"), backdrop: tr("Fondo") }, fallback: "poster", showForViews: ["compact", "grid"], value: imageMode, set: setImageMode },
          }}
        />

        {/* Truncation warning */}
        {summary?.truncated && (
          <div className="mb-4 text-xs text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-xl px-3 py-2">
            {isExpandingDataset
              ? tr("Cargando más elementos para mejorar filtros y agrupación...")
              : tr("Mostrando {loadedItemsCount} de {value} elementos por límite de respuesta.", { loadedItemsCount, value: summary.totalItems || loadedItemsCount })}
          </div>
        )}

        {/* Mensaje de renderizado progresivo eliminado por solicitud del usuario */}

        {/* ====== CONTENT ====== */}
        {renderContent()}
      </div>
    </div>
  );
}
