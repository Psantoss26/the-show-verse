"use client";

import DropdownPresence from "@/components/ui/DropdownPresence";
import CardDeleteButton from "@/components/ui/CardDeleteButton";
import UserPageBackdrop from "@/components/ui/UserPageBackdrop";
import UserPageHeading from "@/components/ui/UserPageHeading";
import OptimizedImage from "@/components/ui/OptimizedImage";
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, memo } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { useIsHistoryNavigation } from "@/lib/hooks/useIsHistoryNavigation";
import { useMetaRowFit, splitRemainingLabel } from "@/hooks/useMetaRowFit";
import { setLocalStorageItem } from "@/lib/storage/localStorageBudget";
import {
  Tv,
  Play,
  Clock,
  Film,
  Search,
  SlidersHorizontal,
  ArrowUpDown,
  ChevronDown,
  X,
  TrendingUp,
  RotateCcw,
  LayoutList,
  LayoutGrid,
  Trash2,
  Loader2,
  Plus,
  Check,
  AlertCircle,
  ChevronLeft,
  Minus,
  MonitorPlay,
  CalendarDays,
} from "lucide-react";
import MenuCheckMark from "@/components/ui/MenuCheckMark";

import {
  CONTINUE_WATCHING_CACHE_KEY,
  addManualProgress,
  completeLocalProgress,
  dismissLocalProgress,
  getLocalInProgress,
  normalizeProgressSearchResults,
} from "@/lib/api/progressClient";
import { watchProgressRefresh } from "@/lib/api/progressRefresh";
import { usePageTitle } from "@/lib/hooks/usePageTitle";
import {
  LIST_CHANGED_EVENT,
  cacheAddHistory,
  clearWatchDerivedCaches,
} from "@/lib/userLists/optimisticListCache";
import LiquidButton from "@/components/ui/LiquidButton";
import HistorySectionNav from "@/components/navigation/HistorySectionNav";
import { useSiblingToolbarShift } from "@/lib/hooks/useSiblingToolbarShift";
import { useSiblingArrival } from "@/lib/hooks/useSiblingArrival";
import { useStatCardsHandoff } from "@/lib/hooks/useStatCardsHandoff";
import usePreviewOpen from "@/components/preview/usePreviewOpen";
import { useAuth } from "@/context/AuthContext";
import useStickyToolbarState from "@/hooks/useStickyToolbarState";
import useModalGuard from "@/hooks/useModalGuard";
import { LIQUID_GLASS_HOVER_PILL_CLIP, LIQUID_GLASS_PANEL } from "@/lib/ui/liquidGlass";
import FadePresence from "@/components/ui/FadePresence";
import {
  normalizeSearchText,
  titleMatchesQuery,
} from "@/lib/search/titleMatching";
import {
  fetchNextSearchBatch,
  searchResultKey,
  searchTmdb,
} from "@/lib/search/tmdbSearch";
import { useTitleNameSearch } from "@/lib/search/useTitleNameSearch";
import {
  buildImg,
  fetchBestWatchingBackdrop,
  fetchBestWatchingPoster,
  getArtworkPreference,
} from "@/lib/dashboard/media";
import usePageToolbarSearchFit from "@/hooks/usePageToolbarSearchFit";
import MobileOptionsSheet, { SheetAction, SheetOption, SheetOptionGroup, useInOptionsSheet, useOptionsSheetController } from "@/components/ui/MobileOptionsSheet";
import { FilterPresetsButton, FilterPresetsPanel, FilterPresetsTrigger } from "@/components/userLists/FilterPresets";
import { ImageModeSegmented, ImageModeSheetGroup } from "@/components/ui/ImageModeSelector";
import PageStatCard from "@/components/ui/PageStatCard";
import { HEADER_CONTAINER, HEADER_LAYOUT, HEADER_STATS, HEADER_STAT_CARD } from "@/lib/userPages/historySectionsHeader";
import { useOwnCardImage } from "@/lib/hooks/useOwnCardPoster";
import { useHydrationReady } from "@/lib/hooks/useHydrationReady";
import useImageLoadReady from "@/lib/hooks/useImageLoadReady";
import { createWatchingImageChoices } from "@/lib/userPages/watchingImageChoices";
import { LIST_ROW_SURFACE, LIST_ROW_SURFACE_HOVER, LIST_ROW_TEXT_GAP } from "@/lib/ui/listRowSurface";
import { activeLocale, tr } from "@/lib/language/activeLanguage";
import { useLanguage } from "@/lib/language/LanguageProvider";

// Tamaño de TMDb de los pósteres de las tarjetas: el mayor estándar (`w780`),
// el mismo escalón que `w1280` en los backdrops. Antes era `w500` y en
// pantallas de alta densidad se veía blando. No se usa `original` (hasta
// ~2000x3000 y 1-2 MB por póster): en una rejilla de decenas de tarjetas
// frenaría la carga sin ganancia visible al tamaño al que se pintan.
const POSTER_CARD_SIZE = "w780";

// ----------------------------
// HELPERS
// ----------------------------
function formatLastWatched(iso) {
  if (!iso) return tr("Desconocido");
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return tr("Desconocido");
  const now = new Date();
  const diffMins = Math.floor((now - d) / 60000);
  const diffHours = Math.floor((now - d) / 3600000);
  const diffDays = Math.floor((now - d) / 86400000);
  if (diffMins < 1) return tr("Justo ahora");
  if (diffMins < 60) return tr("Hace {diffMins} min", { diffMins });
  if (diffHours < 24) return tr("Hace {diffHours}h", { diffHours });
  if (diffDays < 7) return tr("Hace {diffDays}d", { diffDays });
  if (diffDays < 30) return tr("Hace {value} sem", { value: Math.floor(diffDays / 7) });
  return new Intl.DateTimeFormat(activeLocale(), {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(d);
}

function clampPct(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function mediaTypeOf(item) {
  return item?.media_type === "movie" ? "movie" : "tv";
}

function epCode(item) {
  if (mediaTypeOf(item) !== "tv") return null;
  const s = Number(item?.season);
  const e = Number(item?.episode);
  if (!Number.isFinite(s) || s <= 0 || !Number.isFinite(e) || e <= 0) return null;
  return `S${String(s).padStart(2, "0")}E${String(e).padStart(2, "0")}`;
}

function detailsHref(item) {
  const id = item?.id;
  if (mediaTypeOf(item) === "movie") return `/details/movie/${id}`;
  const s = Number(item?.season);
  const e = Number(item?.episode);
  if (Number.isFinite(s) && s > 0 && Number.isFinite(e) && e > 0) {
    return `/details/tv/${id}/season/${s}/episode/${e}`;
  }
  return `/details/tv/${id}`;
}

// Nombre legible de la plataforma a partir del id corto guardado en el progreso.
const PLATFORM_LABELS = {
  netflix: "Netflix",
  primevideo: "Prime Video",
  max: "Max",
  hbomax: "Max",
  disney: "Disney+",
  disneyplus: "Disney+",
  crunchyroll: "Crunchyroll",
  movistar: "Movistar+",
  appletv: "Apple TV+",
  filmin: "Filmin",
  skyshowtime: "SkyShowtime",
  plutotv: "Pluto TV",
  rakutentv: "Rakuten TV",
  atresplayer: "Atresplayer",
  rtve: "RTVE",
  plex: "Plex",
};
// Plataformas elegibles al añadir a mano, en el orden del selector. Mismos ids
// que el backend (MANUAL_PROGRESS_PLATFORMS) y que las entradas automáticas.
const MANUAL_PLATFORMS = [
  "netflix", "primevideo", "max", "disney", "appletv", "movistar",
  "crunchyroll", "plex",
];
// Por debajo del 90%: a partir de ahí se da por visto (ver backend).
const MANUAL_MAX_PCT = 89;

function platformLabel(platform) {
  if (!platform) return null;
  const key = String(platform).toLowerCase().replace(/[^a-z0-9]+/g, "");
  return PLATFORM_LABELS[key] || String(platform);
}

const PLATFORM_ICONS = {
  netflix: "/netflix.png",
  primevideo: "/amazonprimevideo.png",
  prime: "/amazonprimevideo.png",
  amazonprimevideo: "/amazonprimevideo.png",
  max: "/hbomax.png",
  hbomax: "/hbomax.png",
  hbo: "/hbomax.png",
  disney: "/disney.png",
  disneyplus: "/disney.png",
  plex: "/plex.png",
  spotify: "/spotify.png",
  movistar: "/movistar.png",
  crunchyroll: "/crunchyroll.png",
  appletv: "/appletv.png",
};
function platformIcon(platform) {
  if (!platform) return null;
  const key = String(platform).toLowerCase().replace(/[^a-z0-9]+/g, "");
  return PLATFORM_ICONS[key] || null;
}

function formatRemainingTime(runtimeSeconds, positionSeconds) {
  if (!runtimeSeconds || !positionSeconds) return null;
  const remainingSeconds = runtimeSeconds - positionSeconds;
  if (remainingSeconds <= 0) return null;

  const remainingMinutes = Math.max(0, Math.ceil(remainingSeconds / 60));
  if (remainingMinutes < 60) {
    return tr("Quedan {remainingMinutes} min", { remainingMinutes });
  }
  const hours = Math.floor(remainingMinutes / 60);
  const mins = remainingMinutes % 60;
  if (mins === 0) {
    return tr("Quedan {hours} h", { hours });
  }
  return tr("Quedan {hours} h {mins} min", { hours, mins });
}

// Convierte las filas de /api/progress al item de la página.
function mapRows(rows) {
  return (Array.isArray(rows) ? rows : [])
    .filter((r) => r && Number(r.tmdbId) > 0)
    .map((r) => {
      const remainingLabel = formatRemainingTime(Number(r.runtimeSeconds), Number(r.positionSeconds));
      return {
        // id de la fila watch_progress: es la clave que necesita el borrado
        // (DELETE /api/progress?id=…). Distinto del tmdbId.
        progressId: r.id != null ? String(r.id) : null,
        id: Number(r.tmdbId),
        media_type: r.mediaType === "tv" ? "tv" : "movie",
        title: r.title || "",
        poster_path: r.posterPath || null,
        backdrop_path: null,
        season: r.season || null,
        episode: r.episode || null,
        pct: clampPct((Number(r.percent) || 0) * 100),
        platform: r.platform || null,
        lastWatchedAt: r.updatedAt || null,
        remainingLabel,
      };
    });
}

// Paleta por % IGUAL que la de "En progreso" (bar/text/bg/border/stroke/trail…).
function getProgressColor(pct) {
  if (pct >= 90)
    return { bar: "from-emerald-400 to-green-300", text: "text-emerald-400", bg: "bg-emerald-500/15", border: "border-emerald-500/30", glow: "shadow-emerald-500/25", stroke: "#34d399", trail: "rgba(52,211,153,0.15)", label: tr("Casi completa"), accent: "52,211,153" };
  if (pct >= 70)
    return { bar: "from-violet-500 to-purple-400", text: "text-violet-400", bg: "bg-violet-500/15", border: "border-violet-500/30", glow: "shadow-violet-500/25", stroke: "#a78bfa", trail: "rgba(167,139,250,0.15)", label: tr("Avanzada"), accent: "167,139,250" };
  if (pct >= 50)
    return { bar: "from-sky-500 to-cyan-400", text: "text-sky-400", bg: "bg-sky-500/15", border: "border-sky-500/30", glow: "shadow-sky-500/25", stroke: "#38bdf8", trail: "rgba(56,189,248,0.15)", label: tr("Media"), accent: "56,189,248" };
  if (pct >= 30)
    return { bar: "from-amber-500 to-yellow-400", text: "text-amber-400", bg: "bg-amber-500/15", border: "border-amber-500/30", glow: "shadow-amber-500/25", stroke: "#fbbf24", trail: "rgba(251,191,36,0.15)", label: tr("Parcial"), accent: "251,191,36" };
  if (pct >= 10)
    return { bar: "from-orange-500 to-orange-400", text: "text-orange-400", bg: "bg-orange-500/15", border: "border-orange-500/30", glow: "shadow-orange-500/25", stroke: "#fb923c", trail: "rgba(251,146,60,0.15)", label: tr("Inicial"), accent: "251,146,60" };
  return { bar: "from-rose-500 to-pink-400", text: "text-rose-400", bg: "bg-rose-500/15", border: "border-rose-500/30", glow: "shadow-rose-500/25", stroke: "#fb7185", trail: "rgba(251,113,133,0.15)", label: tr("Recién empezada"), accent: "251,113,133" };
}

// ----------------------------
// IMÁGENES (mismo criterio que Historial/En progreso)
// ----------------------------
const posterChoiceCache = new Map();
const posterInFlight = new Map();
const backdropChoiceCache = new Map();
const backdropInFlight = new Map();

function cachedImage(type, id, kind, originalLanguage) {
  const cache = kind === "poster" ? posterChoiceCache : backdropChoiceCache;
  const inflight = kind === "poster" ? posterInFlight : backdropInFlight;
  const key = `${type}:${id}`;
  if (cache.has(key)) return cache.get(key);
  if (inflight.has(key)) return inflight.get(key);
  const p = (async () => {
    const chosen =
      kind === "poster"
        ? await fetchBestWatchingPoster(id, type, originalLanguage)
        : await fetchBestWatchingBackdrop(id, type, originalLanguage);
    cache.set(key, chosen || null);
    inflight.delete(key);
    return chosen || null;
  })();
  inflight.set(key, p);
  return p;
}

const imageChoices = createWatchingImageChoices();

function cardImageUrl(path, kind) {
  return path ? buildImg(path, kind === "poster" ? POSTER_CARD_SIZE : "w1280") : null;
}

// La imagen que ya se conoce sin pedir nada, o `null`.
function knownImagePath({ type, id, kind, ownImage, fallbackPath }) {
  if (ownImage) return ownImage;
  const preferred = kind === "poster" ? null : getArtworkPreference(id, type).backdrop;
  if (preferred) return preferred;
  const key = `${type}:${id}`;
  const cache = kind === "poster" ? posterChoiceCache : backdropChoiceCache;
  // Resuelta en esta sesión sin candidata: la del propio título.
  if (cache.has(key)) return cache.get(key) || fallbackPath;
  return imageChoices.get(kind, key);
}

function SmartImage({ item, kind, alt, imgClassName = "" }) {
  const type = mediaTypeOf(item);
  const id = item.id;
  const originalLanguage = item.original_language;
  const fallbackPath =
    (kind === "poster"
      ? item.poster_path || item.backdrop_path
      : item.backdrop_path || item.poster_path) || null;
  // Portada (o backdrop, pestaña «Backdrop») elegida en la ficha, suscrita
  // (se actualiza con la página viva).
  const ownImage = useOwnCardImage(type, id, kind);
  // Con la imagen ya conocida la tarjeta MONTA con ella: en un efecto entraba
  // vacía y la portada aparecía después, a destiempo de la animación.
  const [src, setSrc] = useState(() =>
    cardImageUrl(knownImagePath({ type, id, kind, ownImage, fallbackPath }), kind),
  );
  const { imgRef, onLoad, ready, instant } = useImageLoadReady(src);

  useEffect(() => {
    const known = knownImagePath({ type, id, kind, ownImage, fallbackPath });
    if (known) {
      setSrc(cardImageUrl(known, kind));
      return undefined;
    }
    let abort = false;
    setSrc(null);
    (async () => {
      const chosen = await cachedImage(type, id, kind, originalLanguage);
      imageChoices.set(kind, `${type}:${id}`, chosen);
      if (!abort) setSrc(cardImageUrl(chosen || fallbackPath, kind));
    })();
    return () => {
      abort = true;
    };
  }, [type, id, kind, fallbackPath, originalLanguage, ownImage]);

  const Fallback = kind === "poster" ? Film : Tv;
  // Corto: la portada ya ha esperado a la red; un fundido largo la retrasa más.
  const fade = instant ? "" : "transition-opacity duration-150";
  return (
    <div className="relative w-full h-full">
      <div className={`absolute inset-0 flex items-center justify-center bg-neutral-900 ${fade} ${ready ? "opacity-0" : "opacity-100"}`}>
        {/* Con retraso: si la portada sale de caché, el icono no llega a asomar. */}
        <Fallback className="w-8 h-8 text-neutral-700 transition-opacity duration-200 delay-200 starting:opacity-0" />
      </div>
      {src && (
        <OptimizedImage
          ref={imgRef}
          src={src}
          alt={alt}
          loading="lazy"
          decoding="async"
          onLoad={onLoad}
          className={`absolute inset-0 w-full h-full object-cover ${fade} ${ready ? "opacity-100" : "opacity-0"} ${imgClassName}`}
        />
      )}
    </div>
  );
}

// Tarjetas con entrada animada (las demás quedan fuera de pantalla al llegar).
const ENTRY_ANIMATED_CARDS = 24;

function CircularProgress({ pct, colors, size = 40 }) {
  const strokeWidth = 3.5;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (pct / 100) * circumference;
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={colors.trail} strokeWidth={strokeWidth} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={colors.stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          className="sv-progress-ring-fill"
          style={{
            strokeDashoffset: offset,
            "--sv-ring-from": `${circumference}px`,
            "--sv-ring-duration": "1100ms",
            "--sv-ring-delay": "200ms",
            filter: `drop-shadow(0 0 4px ${colors.stroke}60)`,
          }}
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">
        <span className={`text-[11px] font-black ${colors.text}`}>{pct}%</span>
      </div>
    </div>
  );
}

// ----------------------------
// STAT CARD (igual que Historial/En progreso)
// ----------------------------
// Tarjeta de la cabecera: la compartida (mini tarjeta en móvil, la grande
// desde md). Aquí solo se añaden las medidas de escritorio de esta página.
function StatCard(props) {
  return <PageStatCard {...props} animateChanges fit className={HEADER_STAT_CARD} />;
}

// ----------------------------
// DROPDOWN (acento ámbar de "Continuar viendo")
// ----------------------------
// Dentro de la hoja de filtros móvil (MobileOptionsSheet) el desplegable se
// pinta como un grupo con todas sus opciones a la vista.
function InlineDropdown(props) {
  if (useInOptionsSheet()) {
    return <SheetOptionGroup single label={props.label} icon={props.icon}>{props.children}</SheetOptionGroup>;
  }
  return <InlineDropdownMenu {...props} />;
}

function InlineDropdownMenu({ label, valueLabel, icon: Icon, children }) {
  const [open, setOpen] = useState(false);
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
        aria-expanded={open}
        className="h-11 min-w-0 w-full inline-flex items-center justify-between gap-3 px-4 rounded-2xl transition-[min-width,background-color,color] text-sm sv-page-toolbar-trigger lg:min-w-[140px] lg:w-auto lg:max-w-none bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg text-zinc-200 hover:from-white/15 hover:to-white/10"
      >
        <div className="flex min-w-0 items-center gap-2">
          {Icon && <Icon className="w-4 h-4 shrink-0 text-emerald-500" />}
          <span className="sv-page-toolbar-label text-zinc-500 font-bold sv-cap-text text-xs uppercase tracking-wider">{label}:</span>
          <span className="sv-cap-text sv-page-toolbar-value min-w-0 truncate font-semibold text-white">{valueLabel}</span>
        </div>
        <ChevronDown className={`w-3.5 h-3.5 shrink-0 text-zinc-500 transition-transform ${open ? "rotate-180" : ""}`} />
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
      className={`w-full px-3 py-2 rounded-xl text-left text-sm transition flex items-center justify-between gap-6 ${active ? "bg-white/10 text-white font-bold" : "text-zinc-300 hover:bg-white/5 hover:text-white"}`}
    >
      <span className="font-medium whitespace-nowrap">{children}</span>
      {/* El hueco de la marca se reserva SIEMPRE: el menú mide lo que su
          contenido (`max-content`), y así su ancho no cambia según qué opción
          esté elegida ni el texto queda pegado al icono. */}
      <MenuCheckMark active={active} className="text-emerald-500" />
    </button>
  );
}

// ----------------------------
// TARJETA (posición de reproducción)
// ----------------------------
// Botón de papelera (modo borrar) o ✓ (modo finalizar) sobre la tarjeta: el
// indicador común `CardDeleteButton`, el mismo de Historial y Ajustes.

// Botones de modo de la barra (papelera / ✓): cada uno activa su modo y, si ya
// está activo, lo cierra (pasa a ✕). Los dos modos son excluyentes.
const EDIT_MODE_BUTTONS = {
  complete: {
    get title() { return tr("Marcar títulos como finalizados"); },
    Icon: Check,
    active: "text-emerald-400 shadow-[0_0_15px_rgba(16,185,129,0.3)]",
    segmentActive: "bg-gradient-to-br from-emerald-500 to-emerald-600 text-white shadow-lg shadow-emerald-500/20",
  },
  remove: {
    get title() { return tr("Quitar títulos"); },
    Icon: Trash2,
    active: "text-red-400 shadow-[0_0_15px_rgba(239,68,68,0.3)]",
    segmentActive: "bg-gradient-to-br from-red-500 to-red-600 text-white shadow-lg shadow-red-500/20",
  },
};

function EditModeButton({ mode, editMode, setEditMode }) {
  const { t } = useLanguage();
  const config = EDIT_MODE_BUTTONS[mode];
  const active = editMode === mode;
  const ModeIcon = active ? X : config.Icon;
  const label = active ? t("Salir del modo edición") : config.title;
  return (
    <button
      type="button"
      onClick={() => setEditMode((current) => (current === mode ? null : mode))}
      title={label}
      aria-label={label}
      aria-pressed={active}
      className={`sv-optical h-11 w-11 shrink-0 flex items-center justify-center rounded-2xl transition-all bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg ${active
        ? config.active
        : "text-zinc-200 hover:bg-black/30"
        }`}
    >
      <ModeIcon className="w-4 h-4" />
    </button>
  );
}

const CONFIRM_ACTIONS = {
  remove: {
    get question() { return tr("¿Quitar?"); },
    get label() { return tr("Quitar"); },
    text: "text-red-200",
    button: "bg-red-600 hover:bg-red-500",
    Icon: Trash2,
  },
  complete: {
    get question() { return tr("¿Finalizado?"); },
    get label() { return tr("Marcar como finalizado"); },
    text: "text-emerald-200",
    button: "bg-emerald-600 hover:bg-emerald-500",
    Icon: Check,
  },
};

// Overlay de confirmación ("¿Quitar?" / "¿Finalizado?") que cubre la tarjeta
// (igual UX que el borrado del Historial). `rounded` iguala el radio de la
// tarjeta de cada vista.
function DeleteConfirm({ show, action = "remove", busy, onCancel, onConfirm, rounded = "rounded-2xl" }) {
  const { t } = useLanguage();
  const config = CONFIRM_ACTIONS[action] || CONFIRM_ACTIONS.remove;
  const ConfirmIcon = config.Icon;
  // Entrada y salida por CSS (FadePresence): las de Framer dejaban un fotograma
  // intermedio al terminar, visible como parpadeo al abrir y al cancelar.
  return (
    <FadePresence
      show={show}
      // Toque en el fondo de la confirmación: no es un toque en el título (ver
      // isControlInsideLink en lib/navigation/titlePeek.mjs).
      data-sv-no-link=""
      className={`absolute inset-0 z-40 flex items-center justify-center gap-2 px-3 bg-black/95 ${rounded}`}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <span className={`${config.text} text-[10px] sm:text-xs font-bold tracking-wide`}>
        {config.question}
      </span>
      <button
        onClick={onCancel}
        className="p-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 transition-colors flex items-center justify-center"
        aria-label={t("Cancelar")}
      >
        <X className="w-4 h-4" />
      </button>
      <button
        onClick={onConfirm}
        className={`sv-optical p-2 rounded-lg ${config.button} text-white transition-colors flex items-center justify-center`}
        aria-label={config.label}
      >
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ConfirmIcon className="w-4 h-4" />}
      </button>
    </FadePresence>
  );
}

function ContinueWatchingPosterHoverIndicator({
  platform,
  platformIconUrl,
  pct,
  progressColor,
}) {
  return (
    <div
      className={`pointer-events-none absolute bottom-3 inset-x-0 z-20 mx-auto hidden w-fit items-center overflow-hidden rounded-full px-1 ${LIQUID_GLASS_PANEL} text-white ${LIQUID_GLASS_HOVER_PILL_CLIP} opacity-0 transition-opacity duration-200 ease-out motion-reduce:transition-none lg:flex lg:group-hover:opacity-100`}
      aria-hidden="true"
    >
      <span className="flex h-9 w-10 shrink-0 items-center justify-center">
        {platformIconUrl ? (
          <OptimizedImage
            src={platformIconUrl}
            alt=""
            width={24}
            height={24}
            className="h-6 w-6 rounded-lg object-contain brightness-110 shadow-[0_2px_8px_rgba(0,0,0,0.45)]"
          />
        ) : (
          <span className="max-w-8 truncate text-[9px] font-black uppercase text-zinc-200">
            {platform || "—"}
          </span>
        )}
      </span>
      <span className={`flex h-9 shrink-0 items-center justify-center pl-1.5 pr-2 text-xl font-black leading-none tabular-nums ${progressColor}`}>
        <span className="leading-none">{pct}%</span>
      </span>
    </div>
  );
}

const ProgressCard = memo(function ProgressCard({
  item,
  index = 0,
  viewMode = "cards",
  imageMode = "poster",
  // null, "remove" (papelera en cada tarjeta) o "complete" (✓ en cada tarjeta).
  editMode = null,
  busy = false,
  onRemove,
  onComplete,
}) {
  const { t } = useLanguage();
  const title = item.title || t("Sin título");
  const href = detailsHref(item);
  const previewClick = usePreviewOpen();
  // Con episodio en curso, la vista previa abre ese episodio, no la serie.
  const onPreviewClick = previewClick(item, {
    mediaType: mediaTypeOf(item),
    episode: epCode(item)
      ? {
          showId: item.id,
          seasonNumber: Number(item.season),
          episodeNumber: Number(item.episode),
          showName: item.title ?? null,
        }
      : undefined,
  });
  const pct = clampPct(item.pct);
  const colors = getProgressColor(pct);
  const code = epCode(item);
  const labelText = code ? (item.remainingLabel ? `${code} · ${item.remainingLabel}` : code) : item.remainingLabel;
  const platform = platformLabel(item.platform);
  const platformIconUrl = platformIcon(item.platform);
  const lastWatched = formatLastWatched(item.lastWatchedAt);
  const animDelay = Math.min(index * 0.05, 0.4);
  // Al volver atrás/adelante NO se anima la entrada: la página se ve estática.
  const isBackNav = useIsHistoryNavigation();
  // Entrada en CSS (`.sv-progress-*` en globals.css), no en framer: framer la
  // movía en JS (y/scale/width a 40 ms por fotograma como mucho) y en la
  // primera visita de la sesión, sobre todo en la app Android, iba a cámara
  // lenta. Se decide UNA vez, al montar: un refresco en segundo plano no
  // repite la entrada. Solo las primeras tarjetas; las de abajo, quietas.
  const [entryAnimated] = useState(() => !isBackNav && index < ENTRY_ANIMATED_CARDS);
  const enterClass = (name) => (entryAnimated ? ` ${name}` : "");
  const enterStyle = (delaySec) =>
    entryAnimated ? { "--sv-enter-delay": `${Math.round(delaySec * 1000)}ms` } : undefined;

  // Confirmación por tarjeta. La acción ("remove" o "complete") se conserva al
  // cerrar para que el overlay no cambie de texto mientras se desvanece. Al
  // salir del modo (o cambiar de uno a otro) se resetea.
  const [confirmDel, setConfirmDel] = useState(false);
  const [confirmAction, setConfirmAction] = useState("remove");
  useEffect(() => {
    setConfirmDel(false);
  }, [editMode]);
  const canDelete = Boolean(editMode) && Boolean(item.progressId);
  const askConfirm = (action) => (e) => {
    e.preventDefault();
    e.stopPropagation();
    setConfirmAction(action);
    setConfirmDel(true);
  };
  const handleTrash = askConfirm("remove");
  const handleFinish = askConfirm("complete");
  const editTrigger = (className, size = "md") =>
    editMode === "complete" ? (
      <CardDeleteButton
        tone="complete"
        size={size}
        onClick={handleFinish}
        label={t("Marcar como finalizado")}
        className={className}
      />
    ) : (
      <CardDeleteButton
        size={size}
        onClick={handleTrash}
        label={t("Quitar de Continuar viendo")}
        className={className}
      />
    );
  const handleCancel = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setConfirmDel(false);
  };
  const remaining = splitRemainingLabel(item.remainingLabel);
  const handleConfirm = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (confirmAction === "complete") onComplete?.(item);
    else onRemove?.(item.progressId);
  };

  if (viewMode === "compact") {
    return (
      <div className={enterClass("sv-progress-rise").trim() || undefined} style={enterStyle(animDelay)}>
        <Link href={href} prefetch={false} onClick={onPreviewClick} draggable={false} className={`relative block overflow-hidden [-webkit-tap-highlight-color:transparent] group ${LIST_ROW_SURFACE} ${LIST_ROW_SURFACE_HOVER}`}>
          <div className={`relative flex items-center gap-2 sm:gap-6 p-1.5 sm:p-4 ${canDelete ? "pr-12 sm:pr-14" : ""}`}>
            <div data-meta-thumb="" className="w-[var(--meta-thumb,180px)] sm:w-[280px] aspect-video rounded-card overflow-hidden relative shadow-md bg-zinc-900 shrink-0">
              <SmartImage item={item} kind="backdrop" alt={title} />
            </div>
            <div className={`flex-1 min-w-0 flex flex-col justify-center ${LIST_ROW_TEXT_GAP} pr-2.5 sm:pr-0`}>
              <h4 className={`text-white font-bold text-base leading-tight truncate group-hover:text-emerald-300 transition-colors ${confirmDel ? "invisible" : ""}`}>{title}</h4>
              {/* En el móvil la fila va SIEMPRE entera en una línea: nada se
                  recorta ni salta. useMetaRowFit (en la lista) la mide y, si
                  no cabe, quita «Quedan», junta los separadores, acorta el
                  tiempo, quita los «•» y, en último caso, estrecha las
                  miniaturas de toda la lista. La plataforma va como icono.
                  Desde sm, texto completo y puede saltar de línea. */}
              <div data-meta-row="" className="group/meta flex items-center gap-1.5 data-[fit-gap]:gap-1 [&[data-fit-gap][data-fit-dots]]:gap-1.5 sm:gap-2 text-xs text-zinc-500 flex-nowrap sm:flex-wrap whitespace-nowrap">
                <span className={`shrink-0 font-bold ${colors.text}`}>{pct}%</span>
                {code && (
                  <>
                    <span className="shrink-0 group-data-[fit-dots]/meta:hidden">•</span>
                    <span className="flex shrink-0 items-center gap-1">
                      <Play className="w-3 h-3 text-emerald-400" fill="currentColor" />
                      <span className="text-zinc-300 font-semibold">{code}</span>
                    </span>
                  </>
                )}
                {platform && (
                  <>
                    <span className="shrink-0 group-data-[fit-dots]/meta:hidden">•</span>
                    {platformIconUrl && (
                      <OptimizedImage
                        src={platformIconUrl}
                        alt={platform}
                        title={platform}
                        width={16}
                        height={16}
                        className="h-4 w-4 shrink-0 rounded object-contain brightness-110 sm:hidden"
                      />
                    )}
                    <span className={`shrink-0 text-zinc-400 ${platformIconUrl ? "hidden sm:inline" : ""}`}>{platform}</span>
                  </>
                )}
                {remaining && (
                  <>
                    <span className="shrink-0 group-data-[fit-dots]/meta:hidden">•</span>
                    <span className="shrink-0 text-emerald-400 font-bold">
                      {remaining.hasPrefix && <span className="group-data-[fit-quedan]/meta:hidden">{t("Quedan")} </span>}
                      <span className="group-data-[fit-short]/meta:hidden">{remaining.long}</span>
                      <span className="hidden group-data-[fit-short]/meta:inline">{remaining.short}</span>
                    </span>
                  </>
                )}
              </div>
              <div className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden relative">
                <div
                  className={`h-full rounded-full bg-gradient-to-r ${colors.bar} relative overflow-hidden${enterClass("sv-progress-bar-fill")}`}
                  style={{ width: `${pct}%`, ...enterStyle(animDelay + 0.2) }}
                >
                  <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/20 to-transparent animate-[shimmer_2s_infinite]" style={{ animationDelay: `${animDelay}s` }} />
                </div>
              </div>
              <div className="text-xs text-zinc-300 flex items-center gap-1.5 font-semibold">
                <Clock className="w-3.5 h-3.5 text-zinc-400" /> {lastWatched}
              </div>
            </div>
            {canDelete && !confirmDel && (
              <div className="absolute top-1/2 right-2 sm:right-3 -translate-y-1/2 z-30">
                {editTrigger("")}
              </div>
            )}
            <DeleteConfirm
              show={confirmDel}
              action={confirmAction}
              busy={busy}
              onCancel={handleCancel}
              onConfirm={handleConfirm}
              rounded="rounded-xl"
            />
          </div>
        </Link>
      </div>
    );
  }

  if (viewMode === "poster") {
    return (
      <div className={enterClass("sv-progress-rise").trim() || undefined} style={enterStyle(animDelay)}>
        <Link href={href} prefetch={false} onClick={onPreviewClick} draggable={false} className="block [-webkit-tap-highlight-color:transparent]">
          <div className={`relative ${imageMode === "backdrop" ? "aspect-video rounded-card-video" : "aspect-[2/3] rounded-card-poster"} group overflow-hidden bg-zinc-900 shadow-md lg:hover:shadow-emerald-900/20 transition-all sv-card-sheen`}>
            <SmartImage item={item} kind={imageMode} alt={title} />

            <ContinueWatchingPosterHoverIndicator
              platform={platform}
              platformIconUrl={platformIconUrl}
              pct={pct}
              progressColor={colors.text}
            />
            {canDelete && !confirmDel && editTrigger("absolute top-2 right-2 z-30")}
            <DeleteConfirm
              show={confirmDel}
              action={confirmAction}
              busy={busy}
              onCancel={handleCancel}
              onConfirm={handleConfirm}
              rounded="rounded-[inherit]"
            />
          </div>
        </Link>
        {/* Progreso DEBAJO de la imagen, fuera de ella, con el mismo diseño que en
            la página En progreso (InProgressClient): barra fina centrada al 85 %,
            con fondo translúcido y degradado de color según el porcentaje.
            Aplica a póster y backdrop por igual. */}
        <div
          role="progressbar"
          aria-label={t("Progreso de {title}", { title })}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          aria-valuetext={labelText || t("{pct}% visto", { pct })}
          className="mx-auto mt-2 h-1 w-[85%] overflow-hidden rounded-full bg-white/25"
        >
          <div
            className={`h-full rounded-full bg-gradient-to-r ${colors.bar}`}
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
    );
  }

  // ==== CARDS (por defecto) ====
  return (
    <div className={enterClass("sv-progress-card-in").trim() || undefined} style={enterStyle(animDelay)}>
      <Link href={href} prefetch={false} onClick={onPreviewClick} draggable={false} aria-label={title} className="block group [-webkit-tap-highlight-color:transparent]">
        <div
          className="relative rounded-card overflow-hidden bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg transition-all duration-300 hover:shadow-xl"
          onMouseEnter={(e) => {
            e.currentTarget.style.boxShadow = `0 20px 25px -5px rgba(${colors.accent}, 0.15), 0 8px 10px -6px rgba(${colors.accent}, 0.1)`;
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.boxShadow = "";
          }}
        >
          <div className="relative aspect-video overflow-hidden">
            <SmartImage item={item} kind="backdrop" alt={title} imgClassName="transition-transform duration-500 sv-crisp-zoom group-hover:scale-100" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-black/15 to-transparent" />
            <div className="absolute top-3 right-3">
              {canDelete ? (
                confirmDel ? null : editTrigger("", "lg")
              ) : (
                <div className="flex items-center justify-center rounded-full bg-black/40 bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-md shadow-lg border border-white/10">
                  <CircularProgress pct={pct} colors={colors} size={40} />
                </div>
              )}
            </div>
            {labelText ? (
              <div className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-[linear-gradient(135deg,rgba(255,255,255,0.18)_0%,rgba(255,255,255,0.06)_60%,rgba(0,0,0,0.3)_100%)] bg-black/35 shadow-[0_4px_12px_rgba(0,0,0,0.5)] flex items-center gap-1.5 text-emerald-400 text-[10px] font-black uppercase tracking-wider">
                <Play className="w-3 h-3 text-emerald-400" fill="currentColor" />
                <span className="text-white drop-shadow-sm">{labelText}</span>
              </div>
            ) : null}
            {/* Platform logo badge - bottom right corner */}
            {platform && (
              platformIconUrl ? (
                <OptimizedImage
                  src={platformIconUrl}
                  alt={platform}
                  width={28}
                  height={28}
                  className="absolute bottom-3 right-3 z-10 h-7 w-7 rounded-lg object-contain brightness-110 opacity-0 shadow-[0_2px_8px_rgba(0,0,0,0.6)] transition-all duration-300 group-hover:scale-105 group-hover:opacity-100"
                />
              ) : (
                <div className="absolute bottom-3 right-3 z-10 px-2 py-1 rounded-lg bg-[linear-gradient(135deg,rgba(255,255,255,0.18)_0%,rgba(255,255,255,0.06)_60%,rgba(0,0,0,0.3)_100%)] bg-black/35 shadow-[0_4px_12px_rgba(0,0,0,0.5)] border-none text-[10px] font-black uppercase tracking-wider text-zinc-300 opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                  {platform}
                </div>
              )
            )}
          </div>
          <div className="p-4 space-y-3">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs font-bold text-zinc-300 uppercase tracking-wider">
                  {item.remainingLabel ? t("Progreso · {remainingLabel}", { remainingLabel: item.remainingLabel }) : t("Progreso")}
                </span>
                <span className="text-xs text-zinc-300 font-semibold">{t("{pct}% visto", { pct })}</span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-zinc-800/80 overflow-hidden relative">
                <div
                  className={`h-full rounded-full bg-gradient-to-r ${colors.bar} relative overflow-hidden${enterClass("sv-progress-bar-fill")}`}
                  style={{
                    width: `${pct}%`,
                    boxShadow: `0 0 8px ${colors.stroke}40`,
                    ...enterStyle(animDelay + 0.3),
                    ...(entryAnimated ? { "--sv-fill-duration": "1000ms" } : null),
                  }}
                >
                  <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/25 to-transparent animate-[shimmer_2s_infinite]" style={{ animationDelay: `${animDelay}s` }} />
                </div>
              </div>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs text-zinc-300 font-semibold inline-flex items-center gap-1.5">
                {mediaTypeOf(item) === "movie" ? <Film className="w-3.5 h-3.5 text-zinc-400" /> : <Tv className="w-3.5 h-3.5 text-zinc-400" />}
                {mediaTypeOf(item) === "movie" ? t("Película") : t("Serie")}
              </span>
              <span className="text-xs text-zinc-300 font-semibold inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-zinc-400" />
                {lastWatched}
              </span>
            </div>
          </div>
          <DeleteConfirm
            show={confirmDel}
            action={confirmAction}
            busy={busy}
            onCancel={handleCancel}
            onConfirm={handleConfirm}
            rounded="rounded-2xl"
          />
        </div>
      </Link>
    </div>
  );
});

// ----------------------------
// CACHÉ LOCAL (pintado instantáneo)
// ----------------------------
const CACHE_KEY = CONTINUE_WATCHING_CACHE_KEY;
// Solo se pinta la caché AL INSTANTE si es RECIENTE (< 10 min). Si es más vieja
// (p. ej. añadiste algo desde otro dispositivo: tu caché es de la última visita,
// sin lo nuevo) NO se pinta: se muestra carga y el fetch trae la lista correcta de
// una vez, en vez de la vieja y luego lo nuevo parpadeando. Igual que Favoritos.
const CW_FRESH_TTL_MS = 10 * 60 * 1000;
function readCache() {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.ts || Date.now() - parsed.ts > 6 * 60 * 60 * 1000) return null;
    if (!Array.isArray(parsed.items) || !parsed.items.length) return null;
    return { items: parsed.items, fresh: Date.now() - parsed.ts < CW_FRESH_TTL_MS };
  } catch {
    return null;
  }
}
function writeCache(items) {
  if (typeof window === "undefined") return;
  try {
    if (Array.isArray(items) && items.length) setLocalStorageItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), items }));
    else window.localStorage.removeItem(CACHE_KEY);
  } catch {
    /* modo privado / cuota */
  }
}

// ----------------------------
// PÁGINA
// ----------------------------
const VIEW_MODES = new Set(["cards", "poster", "compact"]);

// Vista y lista guardadas en este dispositivo.
function readSavedPage() {
  const saved = { viewMode: "poster", imageMode: "poster", items: null };
  try {
    const viewMode = window.localStorage.getItem("showverse:cw:viewMode");
    if (VIEW_MODES.has(viewMode)) saved.viewMode = viewMode;
    if (window.localStorage.getItem("showverse:cw:posterImageMode") === "backdrop") saved.imageMode = "backdrop";
  } catch {
    // Sin almacenamiento: la vista por defecto.
  }
  // Solo si es RECIENTE: con una vieja se deja la carga hasta que `load()`
  // pinte la lista completa, sin enseñar contenido obsoleto que luego cambia.
  const cached = readCache();
  if (cached?.fresh) saved.items = cached.items;
  return saved;
}

// Llegando desde Historial la fila móvil pierde su botón del calendario
// (w-11 + gap-2): el selector se desplaza eso a la derecha y el buscador crece
// (useSiblingToolbarShift, todo en el compositor).
const CALENDAR_SLOT_SHIFT_PX = -52;

export default function ContinueWatchingClient() {
  const { t } = useLanguage();
  // Llegando desde Historial la barra no repite su entrada: solo se desliza
  // la pastilla de la sección (HistorySectionNav) y se cierra el hueco del
  // botón del calendario, que aquí no hay.
  const fromSibling = useSiblingArrival("history-sections", "continue-watching");
  const mobileToolbarRowRef = useRef(null);
  const onToolbarClickCapture = useSiblingToolbarShift(mobileToolbarRowRef, {
    groupId: "history-sections",
    pageKey: "/continue-watching",
    active: fromSibling,
    delta: CALENDAR_SLOT_SHIFT_PX,
  });
  // Buscador de la barra: con texto si cabe, o solo icono (ver el hook).
  const toolbarSearchFitRef = usePageToolbarSearchFit();
  const { authenticated, hydrated } = useAuth();
  // Lo guardado entra ANTES del primer pintado: al navegar dentro de la app, en
  // el primer render; al entrar directamente, tras hidratar (el servidor no ve
  // localStorage), en el layout effect de abajo.
  const hydrationReady = useHydrationReady();
  const [savedAtMount] = useState(() => (hydrationReady ? readSavedPage() : null));
  const [items, setItems] = useState(savedAtMount?.items ?? null); // null = cargando
  const [loading, setLoading] = useState(!savedAtMount?.items);
  const [q, setQ] = useState("");
  const [sortBy, setSortBy] = useState("recent");
  const [typeFilter, setTypeFilter] = useState("all");
  // Sin vista guardada: Portadas.
  const [viewMode, setViewModeState] = useState(savedAtMount?.viewMode ?? "poster");
  const [posterImageMode, setPosterImageMode] = useState(savedAtMount?.imageMode ?? "poster");
  const [imageModeHydrated, setImageModeHydrated] = useState(Boolean(savedAtMount));
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const presetsSheet = useOptionsSheetController();
  const filtersRef = useRef(null);
  const { isPinned: filtersPinned } = useStickyToolbarState(filtersRef);
  // null | "remove" | "complete" (ver EditModeButton).
  const [editMode, setEditMode] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [addModalOpen, setAddModalOpen] = useState(false);

  usePageTitle(t("Continuar viendo"));

  useLayoutEffect(() => {
    if (savedAtMount) return;
    const saved = readSavedPage();
    setViewModeState(saved.viewMode);
    setPosterImageMode(saved.imageMode);
    setImageModeHydrated(true);
    if (saved.items) {
      setItems(saved.items);
      setLoading(false);
    }
  }, [savedAtMount]);

  // La vista se guarda solo al ELEGIRLA. Antes se escribía en cada visita, así
  // que la vista por defecto quedaba guardada como si se hubiera elegido.
  const setViewMode = (mode) => {
    setViewModeState(mode);
    try {
      window.localStorage.setItem("showverse:cw:viewMode", mode);
    } catch {
      // Sin almacenamiento: la vista vale para esta visita.
    }
  };
  useEffect(() => {
    if (!imageModeHydrated || typeof window === "undefined") return;
    window.localStorage.setItem("showverse:cw:posterImageMode", posterImageMode);
  }, [imageModeHydrated, posterImageMode]);

  // Entradas quitadas en esta visita: una lectura pedida antes de quitarlas y
  // que conteste después no debe volver a pintarlas.
  const removedIdsRef = useRef(new Set());

  // Una entrada deja de estar en curso (quitada o dada por vista), aquí o desde
  // el modal de visionados de la ficha abierta encima: sale al momento.
  useEffect(() => {
    const onListChanged = (event) => {
      const { listTypes, progressId } = event.detail || {};
      if (!listTypes?.includes("continue-watching") || !progressId) return;
      removedIdsRef.current.add(progressId);
      setItems((cur) =>
        Array.isArray(cur) ? cur.filter((x) => x.progressId !== progressId) : cur,
      );
    };
    window.addEventListener(LIST_CHANGED_EVENT, onListChanged);
    return () => window.removeEventListener(LIST_CHANGED_EVENT, onListChanged);
  }, []);

  const load = useCallback(async () => {
    try {
      // `throwOnError`: sin él, un fallo de red devolvía `[]` y el `catch` de
      // abajo NUNCA saltaba. La página se vaciaba y —lo peor— guardaba ese
      // vacío en la caché, así que al volver tampoco había nada que pintar.
      const rows = await getLocalInProgress({ throwOnError: true });
      const mapped = mapRows(rows).filter((x) => !removedIdsRef.current.has(x.progressId));
      setItems(mapped);
      writeCache(mapped);
    } catch {
      // Servidor caído/red: NO vaciamos. Conservamos lo que hubiera pintado o
      // recuperamos la caché (aunque no fuera "reciente") para el modo offline.
      setItems((cur) => {
        if (Array.isArray(cur) && cur.length) return cur;
        return readCache()?.items || [];
      });
    } finally {
      setLoading(false);
    }
  }, [t]);

  // Quita una entrada de "Continuar viendo": borra en el backend
  // (DELETE /api/progress?id=) y, si va bien, `onListChanged` la saca de la lista.
  // Mismo gesto/UX que el borrado del Historial.
  const handleRemove = useCallback(async (progressId) => {
    if (!progressId) return;
    setBusyId(progressId);
    await dismissLocalProgress(progressId);
    setBusyId(null);
  }, []);

  // Da una entrada por terminada: el backend la saca de la lista y la apunta en
  // el Historial (lo mismo que el progreso automático al pasar del 90%).
  const handleComplete = useCallback(async (item) => {
    const progressId = item?.progressId;
    if (!progressId) return;
    setBusyId(progressId);
    const historyItem = await completeLocalProgress(progressId);
    if (historyItem) {
      clearWatchDerivedCaches();
      // El alta optimista del Historial solo sabe de títulos, no de episodios:
      // las series se verán al recargar el Historial.
      if (mediaTypeOf(item) === "movie") {
        cacheAddHistory({
          type: "movie",
          tmdbId: item.id,
          watchedAt: historyItem.watchedAt,
          title: item.title,
          posterPath: item.poster_path,
          historyId: historyItem.id,
        });
      }
    }
    setBusyId(null);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    if (!authenticated) {
      setItems([]);
      setLoading(false);
      writeCache(null);
      return;
    }
    load();
    // El progreso de lo que se está viendo en otra app o pestaña llega cada
    // ~30 s: se relee al volver y mientras la página está a la vista, para que
    // la barra avance sin recargar. Ver lib/api/progressRefresh.
    return watchProgressRefresh(load);
  }, [authenticated, hydrated, load]);

  const dataLoaded = Array.isArray(items);

  // Todo lo que hay aquí está "en curso": el backend elimina la fila de
  // watch_progress al llegar al 90% (pasa al historial). No hay estado
  // "completado", así que no hay selector de pestañas.
  const currentItems = useMemo(() => (dataLoaded ? items : []), [items, dataLoaded]);
  const existingTitleKeys = useMemo(
    () =>
      new Set(
        currentItems.map((item) => `${mediaTypeOf(item)}:${Number(item.id)}`),
      ),
    [currentItems],
  );

  const handleManualAdded = useCallback((row) => {
    const added = mapRows([row])[0];
    if (!added) return;
    const addedKey = `${mediaTypeOf(added)}:${added.id}`;
    setItems((current) => {
      const next = [
        added,
        ...(Array.isArray(current) ? current : []).filter(
          (item) => `${mediaTypeOf(item)}:${item.id}` !== addedKey,
        ),
      ];
      writeCache(next);
      return next;
    });
    setAddModalOpen(false);
  }, [t]);

  const openAddModal = useCallback(() => {
    setEditMode(null);
    setAddModalOpen(true);
  }, []);
  const closeAddModal = useCallback(() => setAddModalOpen(false), []);

  // La búsqueda mira también el nombre en inglés y en español (llegan al escribir).
  const titleNamesVersion = useTitleNameSearch(currentItems, q);
  const filtered = useMemo(() => {
    let list = Array.isArray(currentItems) ? [...currentItems] : [];
    if (typeFilter !== "all") list = list.filter((x) => mediaTypeOf(x) === typeFilter);
    if (q.trim()) {
      const query = normalizeSearchText(q);
      list = list.filter((x) => titleMatchesQuery(x, query));
    }
    switch (sortBy) {
      case "recent":
        list.sort((a, b) => new Date(b.lastWatchedAt || 0) - new Date(a.lastWatchedAt || 0));
        break;
      case "oldest":
        list.sort((a, b) => new Date(a.lastWatchedAt || 0) - new Date(b.lastWatchedAt || 0));
        break;
      case "progress-high":
        list.sort((a, b) => clampPct(b.pct) - clampPct(a.pct));
        break;
      case "progress-low":
        list.sort((a, b) => clampPct(a.pct) - clampPct(b.pct));
        break;
      case "alpha":
        list.sort((a, b) => (a.title || "").localeCompare(b.title || ""));
        break;
      default:
        break;
    }
    return list;
    // titleNamesVersion: recalcular al llegar los nombres en inglés y español.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentItems, q, sortBy, typeFilter, titleNamesVersion]);

  // Vista Lista en el móvil: cada fila de metadatos cabe entera en una línea.
  const compactListRef = useRef(null);
  useMetaRowFit(compactListRef, [viewMode, filtered, editMode]);

  const stats = useMemo(() => {
    const list = Array.isArray(currentItems) ? currentItems : [];
    const movies = list.filter((x) => mediaTypeOf(x) === "movie").length;
    const series = list.filter((x) => mediaTypeOf(x) === "tv").length;
    const avg = list.length ? Math.round(list.reduce((s, x) => s + clampPct(x.pct), 0) / list.length) : 0;
    return { total: list.length, movies, series, avg };
  }, [currentItems]);

  // Tarjetas de la cabecera. Llegando desde Historial, su primer pintado son
  // las de allí y se relevan, animadas, por estas (useStatCardsHandoff +
  // `animateChanges` de StatCard).
  const statsLoading = !authenticated || !dataLoaded;
  const headerStatCards = useStatCardsHandoff("history-sections", "continue-watching", [
    { label: t("Títulos"), value: stats.total, loading: statsLoading, icon: Play, iconKey: "play", colorClass: "text-emerald-400" },
    { label: t("Progreso Medio"), shortLabel: t("Progreso"), value: `${stats.avg}%`, loading: statsLoading, icon: TrendingUp, iconKey: "trending-up", colorClass: "text-purple-400" },
    { label: t("Películas"), value: stats.movies, loading: statsLoading, icon: Film, iconKey: "film", colorClass: "text-sky-400" },
    { label: t("Series"), value: stats.series, loading: statsLoading, icon: Tv, iconKey: "tv", colorClass: "text-emerald-400" },
  ].map((card) => ({ ...card, swapGroup: "continue-watching" })));

  const sortLabels = {
    recent: t("Recientes"),
    oldest: t("Más antiguos"),
    "progress-high": t("Más avanzados"),
    "progress-low": t("Menos avanzados"),
    alpha: t("Alfabético"),
  };
  const typeLabels = { all: t("Todo"), movie: t("Películas"), tv: t("Series") };

  const showLoginPrompt = hydrated && !authenticated;

  if (showLoginPrompt) {
    return (
      <div className="min-h-screen bg-black text-zinc-100 font-sans">
        <Blobs />
        <div className="relative z-10 max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-8 sm:pt-8 lg:py-12">
          <Header cards={headerStatCards} />
          <div className="mb-8">
            <HistorySectionNav />
          </div>
          <div className="flex items-center justify-center py-16 lg:py-24">
            <div className="max-w-[380px] w-full flex flex-col items-center justify-center px-6 py-10 bg-zinc-950/40 border border-white/10 rounded-[2.5rem] text-center shadow-2xl backdrop-blur-3xl">
              <img src="/logo-TSV-sinFondo.png" alt="The Show Verse" className="h-20 w-auto object-contain mb-4 scale-[1.4]" />
              <h2 className="text-2xl font-black text-white tracking-tight mb-2">{t("Inicia sesión")}</h2>
              <p className="text-zinc-400 text-xs font-medium mb-6 leading-relaxed">
                {t("Inicia sesión para ver los títulos que tienes a medias con su porcentaje de reproducción.")}
              </p>
              <button
                type="button"
                onClick={() => window.location.assign("/login?next=/continue-watching")}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 via-indigo-500 to-emerald-500 hover:from-sky-400 hover:via-indigo-400 hover:to-emerald-400 text-white font-extrabold uppercase tracking-widest text-xs transition-all active:scale-[0.98]"
              >
                {t("Iniciar sesión")}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-black text-zinc-100 font-sans">
      <Blobs />
      <div className="relative z-10 max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-8 sm:pt-8 lg:py-12">
        <Header cards={headerStatCards} staticEntry={fromSibling} onRefresh={load} refreshing={loading} />

        {/* Hasta saber si hay sesión, solo fondo y cabecera (antes, pantalla
            negra): la barra y la lista dependen de ella. */}
        {hydrated && (
        <>
        {/* Filtros. Separación con la primera fila de tarjetas: la misma que
            En progreso sin agrupar (`mb-6`, 24 px), en móvil y en ordenador. */}
        <motion.div
          ref={filtersRef}
          data-menu-pinned={filtersPinned}
          data-sv-pinned-bar
          className={`${fromSibling ? "" : "sv-toolbar-rise "}sticky top-[var(--sv-page-sticky-top)] z-[70] space-y-3 mb-6 transition-all duration-300 sm:top-[calc(5rem+var(--sv-safe-top,0px))]`}
          // Solo el fundido: la subida va en CSS (`.sv-toolbar-rise`).
          initial={fromSibling ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.4, delay: 0.5 }}
        >
          {/* Móvil: abierto antes de alcanzar el sticky el panel pertenece al
              flujo (y sigue en él al fijarse); abierto ya fijado va como overlay,
              igual que en Historial (ver useStickyToolbarState). */}
          <div className="relative z-10 lg:hidden">
            <div ref={mobileToolbarRowRef} onClickCapture={onToolbarClickCapture} className="relative flex gap-2">
              <div className="relative min-w-0 flex-1">
                {/* Cristal del buscador en capa aparte: en el relevo desde
                    Historial se recorta (clip-path) en vez de animar el ancho. */}
                <span
                  aria-hidden="true"
                  data-sibling-shift="glass"
                  className="pointer-events-none absolute inset-0 rounded-2xl bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg"
                />
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-emerald-500 z-10 pointer-events-none" />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder={t("Buscar...")}
                  className="relative w-full h-11 rounded-2xl pl-10 pr-10 py-2.5 text-sm transition-all focus:outline-none focus:ring-2 focus:ring-emerald-500/50 placeholder:text-zinc-400 bg-transparent text-white"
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
              {/* Copia del botón del calendario de Historial, fuera del flujo:
                  se apaga al llegar de allí y se enciende al irse, bajo el
                  selector. Oculta fuera del relevo (siblingToolbarShift.js). */}
              <div
                hidden
                aria-hidden="true"
                data-sibling-shift="ghost"
                className="pointer-events-none absolute right-[104px] top-0 h-11 w-11 flex items-center justify-center rounded-2xl bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg text-zinc-200"
              >
                <CalendarDays className="w-4 h-4" />
              </div>
              <HistorySectionNav className="z-[1] h-11 shrink-0" data-sibling-shift="follow" />
              <FilterPresetsTrigger controller={presetsSheet} accent="emerald" />
              <button
                type="button"
                onClick={() => setMobileFiltersOpen((v) => !v)}
                aria-expanded={mobileFiltersOpen}
                aria-controls="continue-watching-mobile-filters"
                aria-label={
                  mobileFiltersOpen ? t("Cerrar filtros") : t("Abrir filtros")
                }
                className={`h-11 w-11 shrink-0 flex items-center justify-center rounded-2xl transition-all bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg ${mobileFiltersOpen
                  ? "text-emerald-400 shadow-[0_0_15px_rgba(16,185,129,0.3)]"
                  : "text-zinc-200 hover:bg-black/30"
                  }`}
              >
                <SlidersHorizontal className="w-4 h-4 text-[#10b981]" />
              </button>
            </div>

            <MobileOptionsSheet
              open={mobileFiltersOpen}
              onClose={() => setMobileFiltersOpen(false)}
              id="continue-watching-mobile-filters"
              accent="emerald"
            >
              <InlineDropdown
                label={t("Tipo")}
                valueLabel={typeLabels[typeFilter]}
                icon={Film}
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
              <InlineDropdown
                label={t("Ordenar")}
                valueLabel={sortLabels[sortBy]}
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
              <SheetOptionGroup label={t("Vista")} icon={LayoutGrid}>
                <SheetOption icon={Film} active={viewMode === "cards"} onClick={() => setViewMode("cards")}>
                  {t("Tarjetas")}
                </SheetOption>
                <SheetOption icon={LayoutGrid} active={viewMode === "poster"} onClick={() => setViewMode("poster")}>
                  {t("Portadas")}
                </SheetOption>
                <SheetOption icon={LayoutList} active={viewMode === "compact"} onClick={() => setViewMode("compact")}>
                  {t("Lista")}
                </SheetOption>
              </SheetOptionGroup>
              {viewMode === "poster" && (
                <ImageModeSheetGroup value={posterImageMode} onChange={setPosterImageMode} />
              )}
              <SheetOptionGroup label={t("Acciones")} layout="stack">
                <SheetAction
                  icon={Plus}
                  onClick={() => {
                    setMobileFiltersOpen(false);
                    openAddModal();
                  }}
                >
                  {t("Añadir título")}
                </SheetAction>
                {Object.entries(EDIT_MODE_BUTTONS).map(([mode, config]) => {
                  const active = editMode === mode;
                  return (
                    <SheetAction
                      key={mode}
                      icon={active ? X : config.Icon}
                      tone={mode === "remove" && !active ? "danger" : "default"}
                      onClick={() => {
                        setEditMode((current) => (current === mode ? null : mode));
                        setMobileFiltersOpen(false);
                      }}
                    >
                      {active ? t("Salir del modo edición") : config.title}
                    </SheetAction>
                  );
                })}
              </SheetOptionGroup>
            </MobileOptionsSheet>
          </div>

          {/* Escritorio: Fila única */}
          <div ref={toolbarSearchFitRef} className="sv-page-toolbar hidden lg:flex gap-3 relative z-10">
            <HistorySectionNav className="shrink-0" />
            <div className="sv-page-toolbar-search relative flex-1">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-emerald-500 z-10 pointer-events-none" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={t("Buscar por título...")}
                className="w-full h-11 rounded-2xl pl-10 pr-10 py-2.5 text-sm transition-all focus:outline-none focus:ring-2 focus:ring-emerald-500/50 placeholder:text-zinc-400 bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg text-white"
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
              label={t("Ordenar")}
              valueLabel={sortLabels[sortBy]}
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

            <InlineDropdown
              label={t("Tipo")}
              valueLabel={typeLabels[typeFilter]}
              icon={Film}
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


            <FilterPresetsButton controller={presetsSheet} accent="emerald" />

            {/* Modo de visualización */}
            <div className="flex gap-1 rounded-2xl p-1 bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg">
              <button
                onClick={() => setViewMode("cards")}
                className={`px-3 h-full rounded-xl text-sm font-bold transition-all flex items-center gap-2 ${viewMode === "cards"
                  ? "bg-gradient-to-br from-emerald-500 to-emerald-600 text-white shadow-lg shadow-emerald-500/20"
                  : "text-zinc-400 hover:text-white hover:bg-white/10"
                  }`}
              >
                <Film className="w-4 h-4" />
              </button>
              <button
                onClick={() => setViewMode("poster")}
                className={`px-3 h-full rounded-xl text-sm font-bold transition-all flex items-center gap-2 ${viewMode === "poster"
                  ? "bg-gradient-to-br from-emerald-500 to-emerald-600 text-white shadow-lg shadow-emerald-500/20"
                  : "text-zinc-400 hover:text-white hover:bg-white/10"
                  }`}
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
              <button
                onClick={() => setViewMode("compact")}
                className={`sv-optical px-3 h-full rounded-xl text-sm font-bold transition-all flex items-center gap-2 ${viewMode === "compact"
                  ? "bg-gradient-to-br from-emerald-500 to-emerald-600 text-white shadow-lg shadow-emerald-500/20"
                  : "text-zinc-400 hover:text-white hover:bg-white/10"
                  }`}
              >
                <LayoutList className="w-4 h-4" />
              </button>
            </div>

            {/* Imagen de las tarjetas, junto a la vista (como Favoritos). */}
            {viewMode === "poster" && (
              <ImageModeSegmented
                value={posterImageMode}
                onChange={setPosterImageMode}
              />
            )}

            <button
              type="button"
              onClick={openAddModal}
              title={t("Añadir título")}
              aria-label={t("Añadir título a Continuar viendo")}
              className="h-11 w-11 rounded-2xl text-sm font-bold transition-all flex items-center justify-center shrink-0 text-zinc-200 bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg hover:bg-black/30 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
            >
              <Plus className="w-4 h-4" />
            </button>

            {/* Modos finalizar y borrar (mismo gesto que el Historial): revelan
                un ✓ o una papelera en cada tarjeta, con confirmación. */}
            <EditModeButton mode="complete" editMode={editMode} setEditMode={setEditMode} />
            <EditModeButton mode="remove" editMode={editMode} setEditMode={setEditMode} />
          </div>
        </motion.div>

        <FilterPresetsPanel
          controller={presetsSheet}
          page="continue-watching"
          accent="emerald"
          fields={{
            typeFilter: { label: t("Tipo"), options: typeLabels, fallback: "all", value: typeFilter, set: setTypeFilter },
            sortBy: { label: t("Orden"), options: sortLabels, fallback: "recent", value: sortBy, set: setSortBy },
            viewMode: { label: t("Modo de vista"), options: { cards: t("Tarjetas"), poster: t("Portadas"), compact: t("Lista") }, fallback: "poster", value: viewMode, set: setViewMode },
            imageMode: { label: t("Imagen"), options: { poster: t("Portada"), backdrop: t("Fondo") }, fallback: "poster", showForViews: ["poster"], value: posterImageMode, set: setPosterImageMode },
          }}
        />

        {/* Contenido */}
        {!loading && filtered.length === 0 && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-col items-center justify-center py-20 text-center">
            <div className="w-16 h-16 mb-4 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center">
              <Play className="w-8 h-8 text-zinc-600" fill="currentColor" />
            </div>
            <h3 className="text-lg font-bold text-zinc-400 mb-2">
              {q ? t("Sin resultados") : t("No tienes nada a medias")}
            </h3>
            <p className="text-sm text-zinc-600 max-w-sm">
              {q ? t("No se encontraron títulos que coincidan con \"{q}\"", { q }) : t("Reproduce algo en una plataforma de streaming (con la extensión o la app) y aparecerá aquí con su porcentaje.")}
            </p>
          </motion.div>
        )}

        {filtered.length > 0 && (
          <AnimatePresence mode="popLayout">
            {viewMode === "cards" ? (
              <motion.div key="cards" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 lg:gap-6">
                {filtered.map((item, i) => <ProgressCard key={item.progressId || `${mediaTypeOf(item)}:${item.id}`} item={item} index={i} viewMode="cards" editMode={editMode} busy={busyId === item.progressId} onRemove={handleRemove} onComplete={handleComplete} />)}
              </motion.div>
            ) : viewMode === "poster" ? (
              // Sin `layout` y con las tarjetas en un Fragment con `key`: al
              // cambiar póster ↔ backdrop se montan de nuevo y repiten su
              // entrada, como en Favoritos (antes framer estiraba la rejilla
              // del alto viejo al nuevo con las tarjetas deformadas).
              <motion.div key="poster" className={`grid gap-3 lg:gap-4 ${posterImageMode === "backdrop" ? "grid-cols-2 lg:grid-cols-3" : "grid-cols-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6"}`}>
                <Fragment key={posterImageMode}>
                  {filtered.map((item, i) => <ProgressCard key={item.progressId || `${mediaTypeOf(item)}:${item.id}`} item={item} index={i} viewMode="poster" imageMode={posterImageMode} editMode={editMode} busy={busyId === item.progressId} onRemove={handleRemove} onComplete={handleComplete} />)}
                </Fragment>
              </motion.div>
            ) : (
              <div ref={compactListRef} className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                {filtered.map((item, i) => <ProgressCard key={item.progressId || `${mediaTypeOf(item)}:${item.id}`} item={item} index={i} viewMode="compact" editMode={editMode} busy={busyId === item.progressId} onRemove={handleRemove} onComplete={handleComplete} />)}
              </div>
            )}
          </AnimatePresence>
        )}
        </>
        )}

        <AnimatePresence>
          {addModalOpen && (
            <AddProgressModal
              existingKeys={existingTitleKeys}
              onAdded={handleManualAdded}
              onClose={closeAddModal}
            />
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

function AddProgressModal({ existingKeys, onAdded, onClose }) {
  const { t } = useLanguage();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  // Páginas siguientes de la búsqueda en curso (como «Más resultados» del Navbar).
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const searchSessionRef = useRef(null);
  const [error, setError] = useState("");
  const [addingKey, setAddingKey] = useState("");
  // Título elegido: se pasa a configurar progreso inicial, plataforma y (serie)
  // episodio antes de añadirlo, como las entradas automáticas.
  const [selected, setSelected] = useState(null);
  const [pctValue, setPctValue] = useState(0);
  const [platformValue, setPlatformValue] = useState("");
  const [seasonValue, setSeasonValue] = useState("");
  const [episodeValue, setEpisodeValue] = useState("");
  const inputRef = useRef(null);
  const previousFocusRef = useRef(null);

  useModalGuard({ open: true, onClose });

  useEffect(() => {
    previousFocusRef.current = document.activeElement;
    const focusFrame = window.requestAnimationFrame(() =>
      inputRef.current?.focus(),
    );

    return () => {
      window.cancelAnimationFrame(focusFrame);
      previousFocusRef.current?.focus?.();
    };
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    setError("");
    setHasMore(false);
    setLoadingMore(false);
    searchSessionRef.current = null;
    if (trimmed.length < 2) {
      setResults([]);
      setSearching(false);
      return undefined;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        // Mismo motor que la búsqueda general, sin personas ni colecciones.
        const { items, remote } = await searchTmdb({
          query: trimmed,
          signal: controller.signal,
        });
        remote.endpoints = remote.endpoints.filter(
          (endpoint) => endpoint.path !== "/search/person",
        );
        searchSessionRef.current = { remote, signal: controller.signal };
        setResults(normalizeProgressSearchResults(items));
        setHasMore(remote.endpoints.length > 0);
      } catch (searchError) {
        if (searchError?.name !== "AbortError") {
          setResults([]);
          setError(tr("No se pudieron buscar títulos"));
        }
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }, 300);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const loadMore = async () => {
    const session = searchSessionRef.current;
    if (!session || loadingMore) return;
    setError("");
    setLoadingMore(true);
    try {
      const known = new Set(results.map(searchResultKey));
      let fresh = [];
      // Una página puede no traer nada nuevo: se sigue, con un tope de rondas.
      for (
        let round = 0;
        round < 3 && fresh.length === 0 && session.remote.endpoints.length > 0;
        round += 1
      ) {
        const batch = await fetchNextSearchBatch(session.remote, session.signal);
        fresh = normalizeProgressSearchResults(batch).filter(
          (item) => !known.has(searchResultKey(item)),
        );
      }
      if (searchSessionRef.current !== session) return;
      setResults((prev) => [...prev, ...fresh]);
      setHasMore(session.remote.endpoints.length > 0);
    } catch {
      if (searchSessionRef.current === session) {
        setError(t("No se pudieron cargar más resultados"));
      }
    } finally {
      if (searchSessionRef.current === session) setLoadingMore(false);
    }
  };

  const handleSelect = (item) => {
    const key = `${item.media_type}:${item.id}`;
    if (addingKey || existingKeys.has(key)) return;
    setError("");
    setPctValue(0);
    setPlatformValue("");
    setSeasonValue("");
    setEpisodeValue("");
    setSelected(item);
  };

  const backToSearch = () => {
    if (addingKey) return;
    setError("");
    setSelected(null);
    window.requestAnimationFrame(() => inputRef.current?.focus());
  };

  const selectedIsTv = selected?.media_type === "tv";
  const hasSeason = String(seasonValue).trim() !== "";
  const hasEpisode = String(episodeValue).trim() !== "";
  const episodeIncomplete = selectedIsTv && hasSeason !== hasEpisode;

  const handleAdd = async (event) => {
    event?.preventDefault?.();
    if (!selected || addingKey) return;
    if (episodeIncomplete) {
      setError(t("Indica temporada y episodio, o deja ambos vacíos."));
      return;
    }
    const key = `${selected.media_type}:${selected.id}`;
    setAddingKey(key);
    setError("");
    try {
      const row = await addManualProgress(selected, {
        percent: Math.min(MANUAL_MAX_PCT, Math.max(0, Number(pctValue) || 0)) / 100,
        platform: platformValue || null,
        season: selectedIsTv && hasSeason ? Number(seasonValue) : undefined,
        episode: selectedIsTv && hasEpisode ? Number(episodeValue) : undefined,
      });
      onAdded(row);
    } catch (addError) {
      setError(addError?.message || t("No se pudo añadir el título"));
      setAddingKey("");
    }
  };

  return createPortal(
    <motion.div
      data-detail-modal-layer=""
      className="fixed inset-0 z-[10000] flex items-center justify-center p-4 sm:p-6"
    >
      <motion.div
        className="absolute inset-0 bg-black/60 backdrop-blur-lg"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.3 }}
        onClick={onClose}
        aria-hidden="true"
      />

      <motion.section
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-progress-title"
        aria-describedby="add-progress-description"
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95 }}
        transition={{ duration: 0.3, ease: "easeOut" }}
        className={`relative flex sv-modal-max-h w-full max-w-xl flex-col overflow-hidden rounded-[2rem] ${LIQUID_GLASS_PANEL}`}
      >
        <header className="flex w-full shrink-0 items-center justify-between gap-4 bg-white/[0.025] p-6 sm:px-8 sm:pb-6 sm:pt-8">
          <div className="min-w-0">
            <h2
              id="add-progress-title"
              className="truncate bg-gradient-to-r from-white to-zinc-400 bg-clip-text text-xl font-black text-transparent"
            >
              {t("Añadir a Continuar viendo")}
            </h2>
            <p
              id="add-progress-description"
              className="mt-1 text-sm font-medium text-zinc-400"
            >
              {selected ? t("Elige el progreso y la plataforma") : t("Busca una película o serie")}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("Cerrar selector de títulos")}
            title={t("Cerrar (Esc)")}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 text-white/70 shadow-sm transition hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>

        <div className="sv-modal-scroll-fade min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden sm:px-8 sm:pb-8 sm:pt-6">
          {selected ? (
            <AddProgressConfig
              item={selected}
              pct={pctValue}
              onPctChange={setPctValue}
              platform={platformValue}
              onPlatformChange={setPlatformValue}
              season={seasonValue}
              onSeasonChange={setSeasonValue}
              episode={episodeValue}
              onEpisodeChange={setEpisodeValue}
              error={error}
              adding={Boolean(addingKey)}
              onBack={backToSearch}
              onSubmit={handleAdd}
            />
          ) : (
          <>
          <div className="relative group">
            <label htmlFor="add-progress-search" className="sr-only">
              {t("Buscar película o serie")}
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500 transition-colors group-focus-within:text-white"
              aria-hidden="true"
            />
            <input
              ref={inputRef}
              id="add-progress-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("Título de la película o serie...")}
              autoComplete="off"
              className="w-full rounded-xl border border-white/10 bg-black/40 py-3 pl-10 pr-11 text-sm text-white outline-none transition placeholder:text-zinc-600 focus:border-white/20 focus:bg-black/60 [&::-webkit-search-cancel-button]:appearance-none"
            />
            {searching ? (
              <Loader2
                className="absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-zinc-400 motion-reduce:animate-none"
                aria-hidden="true"
              />
            ) : query ? (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label={t("Limpiar búsqueda")}
                className="absolute right-3 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-zinc-500 transition hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-xl border border-red-500/20 bg-red-500/10 p-3 text-xs font-medium text-red-400"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              {t(error)}
            </div>
          )}

          {query.trim().length < 2 && (
            <div className="flex min-h-48 flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-white/[0.01] px-6 text-center">
              <Search className="mb-3 h-8 w-8 text-zinc-700" aria-hidden="true" />
              <p className="text-sm font-medium text-zinc-400">
                {t("Encuentra cualquier título")}
              </p>
              <p className="mt-1 max-w-xs text-xs leading-relaxed text-zinc-600">
                {t("Escribe al menos dos caracteres para buscar en películas y series.")}
              </p>
            </div>
          )}

          {!searching &&
            query.trim().length >= 2 &&
            !error &&
            results.length === 0 && (
              <div className="flex min-h-40 flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-white/[0.01] px-6 text-center">
                <Film className="mb-3 h-8 w-8 text-zinc-700" aria-hidden="true" />
                <p className="text-sm font-medium text-zinc-400">
                  {t("No se encontraron títulos")}
                </p>
                <p className="mt-1 text-xs text-zinc-600">
                  {t("Prueba con otro nombre.")}
                </p>
              </div>
            )}

          {results.length > 0 && (
            <ul className="space-y-2" role="list">
              {results.map((item) => {
                const key = `${item.media_type}:${item.id}`;
                const alreadyAdded = existingKeys.has(key);
                const adding = addingKey === key;
                const year = String(item.release_date || "").slice(0, 4);
                const poster = item.poster_path
                  ? buildImg(item.poster_path, "w342")
                  : null;

                return (
                  <li key={key}>
                    <button data-online-only="true"
                      type="button"
                      onClick={() => handleSelect(item)}
                      disabled={alreadyAdded || Boolean(addingKey)}
                      className={`group relative flex w-full items-center gap-3 overflow-hidden rounded-card border p-3 text-left transition-all duration-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 ${
                        alreadyAdded
                          ? "cursor-default border-emerald-500/20 bg-emerald-500/[0.03]"
                          : "border-white/5 bg-white/[0.02] hover:border-white/10 hover:bg-white/[0.06] active:scale-[0.98]"
                      } disabled:opacity-70`}
                    >
                      <div className="h-[72px] w-12 shrink-0 overflow-hidden rounded-card border border-white/10 bg-zinc-900">
                        {poster ? (
                          <OptimizedImage
                            src={poster}
                            alt=""
                            width={96}
                            height={144}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-zinc-700">
                            {item.media_type === "movie" ? (
                              <Film className="h-5 w-5" />
                            ) : (
                              <Tv className="h-5 w-5" />
                            )}
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p
                          className={`truncate text-sm font-bold transition-colors sm:text-base ${
                            alreadyAdded
                              ? "text-emerald-100"
                              : "text-zinc-200 group-hover:text-white"
                          }`}
                        >
                          {item.title}
                        </p>
                        <p className="mt-1 flex items-center gap-2 text-xs text-zinc-400">
                          <span>
                            {item.media_type === "movie" ? t("Película") : t("Serie")}
                          </span>
                          {year && (
                            <>
                              <span aria-hidden="true">•</span>
                              <span>{year}</span>
                            </>
                          )}
                        </p>
                      </div>
                      <span className="shrink-0">
                        <span
                          className={`flex h-10 w-10 items-center justify-center rounded-full border transition-all duration-300 ${
                            adding
                              ? "border-white/10 bg-white/5 text-zinc-400"
                              : alreadyAdded
                                ? "border-emerald-500 bg-emerald-500 text-black shadow-[0_0_15px_rgba(16,185,129,0.3)]"
                                : "border-white/10 bg-transparent text-zinc-500 group-hover:border-emerald-500 group-hover:bg-emerald-500/10 group-hover:text-emerald-400"
                          }`}
                          aria-hidden="true"
                        >
                          {adding ? (
                            <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />
                          ) : alreadyAdded ? (
                            <Check className="h-5 w-5" />
                          ) : (
                            <Plus className="h-5 w-5" />
                          )}
                        </span>
                        <span className="sr-only">
                          {alreadyAdded ? t("Ya añadido") : t("Añadir")}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {hasMore && !searching && (
            <button
              type="button"
              onClick={loadMore}
              disabled={loadingMore || Boolean(addingKey)}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.02] py-3 text-sm font-semibold text-zinc-300 transition hover:bg-white/[0.06] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 disabled:opacity-60"
            >
              {loadingMore && (
                <Loader2
                  className="h-4 w-4 animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
              )}
              {t("Más resultados")}
            </button>
          )}
          </>
          )}
        </div>
      </motion.section>
    </motion.div>,
    document.body,
  );
}

// Icono cuadrado de cada plataforma en el selector del alta manual. Solo se
// ofrecen las que tienen logotipo.
const MANUAL_PLATFORM_ICONS = {
  netflix: "/netflix.png",
  primevideo: "/amazonprimevideo.png",
  max: "/hbomax.png",
  disney: "/disney.png",
  appletv: "/appletv.png",
  movistar: "/movistar.png",
  crunchyroll: "/crunchyroll.png",
  plex: "/plex.png",
};

function PlatformBadge({ id }) {
  const icon = MANUAL_PLATFORM_ICONS[id];
  if (!icon) {
    return (
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10 text-zinc-300">
        <X className="h-4 w-4" aria-hidden="true" />
      </span>
    );
  }
  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-black/40">
      <OptimizedImage src={icon} alt="" width={32} height={32} className="h-8 w-8 object-contain" />
    </span>
  );
}

// Campo numérico con botones − / + (sin las flechas nativas, diminutas y
// distintas en cada navegador).
function StepperField({ id, label, value, onChange }) {
  const { t } = useLanguage();
  const num = Number(value);
  const hasValue = String(value).trim() !== "" && Number.isFinite(num);
  const step = (delta) => {
    const next = Math.max(1, (hasValue ? num : 0) + delta);
    onChange(String(next));
  };
  const buttonClass =
    "flex h-12 w-11 shrink-0 items-center justify-center text-zinc-300 transition hover:bg-white/10 hover:text-white disabled:opacity-30 disabled:hover:bg-transparent focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-emerald-400";
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-xs font-semibold text-zinc-300">
        {label}
      </label>
      <div className="flex items-center overflow-hidden rounded-xl bg-black/30 ring-1 ring-white/10 transition focus-within:ring-emerald-400/60">
        <button
          type="button"
          onClick={() => step(-1)}
          disabled={!hasValue || num <= 1}
          aria-label={t("Bajar {value}", { value: label.toLowerCase() })}
          className={buttonClass}
        >
          <Minus className="h-4 w-4" aria-hidden="true" />
        </button>
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={1}
          step={1}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Nº"
          className="h-12 min-w-0 flex-1 bg-transparent text-center text-base font-bold tabular-nums text-white outline-none placeholder:text-zinc-500 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
        <button
          type="button"
          onClick={() => step(1)}
          aria-label={t("Subir {value}", { value: label.toLowerCase() })}
          className={buttonClass}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

function ConfigSection({ icon: Icon, title, hint, children }) {
  return (
    <section className="space-y-3 rounded-2xl bg-gradient-to-br from-white/[0.07] to-white/[0.02] p-3.5 shadow-lg sm:p-5">
      <div className="flex items-center gap-2">
        <Icon className="h-4 w-4 text-emerald-400" aria-hidden="true" />
        <h3 className="text-sm font-bold text-white">{title}</h3>
        {hint && <span className="text-xs font-medium text-zinc-400">{hint}</span>}
      </div>
      {children}
    </section>
  );
}

const PCT_PRESETS = [0, 25, 50, 75];

// Paso 2 del alta manual: progreso inicial, plataforma y (serie) episodio.
function AddProgressConfig({
  item,
  pct,
  onPctChange,
  platform,
  onPlatformChange,
  season,
  onSeasonChange,
  episode,
  onEpisodeChange,
  error,
  adding,
  onBack,
  onSubmit,
}) {
  const { t } = useLanguage();
  const isTv = item.media_type === "tv";
  const year = String(item.release_date || "").slice(0, 4);
  const poster = item.poster_path ? buildImg(item.poster_path, "w342") : null;
  const colors = getProgressColor(pct);
  const fill = (pct / MANUAL_MAX_PCT) * 100;

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {/* Título elegido */}
      <div className="flex items-center gap-4 rounded-2xl bg-gradient-to-br from-white/10 to-white/5 p-3 shadow-lg">
        <div className="h-24 w-16 shrink-0 overflow-hidden rounded-card bg-zinc-900 shadow-md">
          {poster ? (
            <OptimizedImage src={poster} alt="" width={128} height={192} className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-zinc-600">
              {isTv ? <Tv className="h-6 w-6" /> : <Film className="h-6 w-6" />}
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 text-base font-black leading-tight text-white sm:text-lg">
            {item.title}
          </p>
          <p className="mt-1.5 flex items-center gap-1.5 text-sm text-zinc-300">
            {isTv ? (
              <Tv className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
            ) : (
              <Film className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
            )}
            {isTv ? t("Serie") : t("Película")}
            {year ? <span className="text-zinc-400">· {year}</span> : null}
          </p>
        </div>
        <button
          type="button"
          onClick={onBack}
          disabled={adding}
          className="flex h-10 shrink-0 items-center gap-1 rounded-xl bg-white/5 px-3 text-xs font-bold text-zinc-200 transition hover:bg-white/10 hover:text-white disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          {t("Cambiar")}
        </button>
      </div>

      {isTv && (
        <ConfigSection icon={Tv} title={t("Episodio")} hint={t("Opcional")}>
          <div className="grid grid-cols-2 gap-3">
            <StepperField id="add-progress-season" label={t("Temporada")} value={season} onChange={onSeasonChange} />
            <StepperField id="add-progress-episode" label={t("Episodio")} value={episode} onChange={onEpisodeChange} />
          </div>
        </ConfigSection>
      )}

      <ConfigSection icon={TrendingUp} title={t("Progreso inicial")}>
        <div className="flex items-end justify-between gap-3">
          <span
            className={`rounded-lg px-2 py-1 text-xs font-bold ${
              pct === 0 ? "bg-white/10 text-zinc-300" : `${colors.bg} ${colors.text}`
            }`}
          >
            {pct === 0 ? t("Sin empezar") : colors.label}
          </span>
          <output
            htmlFor="add-progress-pct"
            className={`text-3xl font-black leading-none tabular-nums ${pct === 0 ? "text-zinc-300" : colors.text}`}
          >
            {pct}
            <span className="ml-0.5 text-base font-bold">%</span>
          </output>
        </div>

        {/* Pista como la de las tarjetas; el range nativo va encima,
            transparente, para conservar teclado y lectores de pantalla. */}
        <div className="relative flex h-8 items-center">
          <input
            id="add-progress-pct"
            type="range"
            min={0}
            max={MANUAL_MAX_PCT}
            step={1}
            value={pct}
            onChange={(e) => onPctChange(Number(e.target.value))}
            aria-valuetext={`${pct}%`}
            className="peer absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0"
          />
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-zinc-800/80">
            <div
              className={`h-full rounded-full bg-gradient-to-r ${colors.bar}`}
              style={{ width: `${fill}%`, boxShadow: `0 0 10px ${colors.stroke}55` }}
            />
          </div>
          <div
            className="pointer-events-none absolute top-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-zinc-950 bg-white shadow-[0_0_14px_rgba(255,255,255,0.35)] transition-shadow peer-focus-visible:ring-2 peer-focus-visible:ring-emerald-400 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-zinc-950"
            style={{ left: `clamp(10px, ${fill}%, calc(100% - 10px))` }}
          />
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex gap-1.5">
            {PCT_PRESETS.map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => onPctChange(value)}
                aria-pressed={pct === value}
                className={`h-8 rounded-lg px-2.5 text-xs font-bold tabular-nums transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 ${
                  pct === value
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "bg-white/5 text-zinc-300 hover:bg-white/10 hover:text-white"
                }`}
              >
                {value}%
              </button>
            ))}
          </div>
          <span className="text-right text-xs text-zinc-400">{t("Máx. {MANUAL_MAX_PCT}%", { MANUAL_MAX_PCT })}</span>
        </div>
        <p className="text-xs leading-relaxed text-zinc-400">
          {t("A partir del 90% el título se da por visto y sale de Continuar viendo.")}
        </p>
      </ConfigSection>

      <ConfigSection icon={MonitorPlay} title={t("Plataforma")}>
        <fieldset>
          <legend className="sr-only">{t("Plataforma")}</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {["", ...MANUAL_PLATFORMS].map((id) => {
              const checked = platform === id;
              return (
                <label
                  key={id || "none"}
                  className={`relative flex h-12 cursor-pointer items-center gap-2 rounded-xl px-2 text-[13px] font-semibold sm:gap-2.5 sm:px-2.5 sm:text-sm transition has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-emerald-400 ${
                    checked
                      ? "bg-emerald-500/15 text-white ring-2 ring-emerald-400/70"
                      : "bg-black/25 text-zinc-200 ring-1 ring-white/10 hover:bg-white/[0.07] hover:text-white"
                  }`}
                >
                  <input
                    type="radio"
                    name="add-progress-platform"
                    value={id}
                    checked={checked}
                    onChange={() => onPlatformChange(id)}
                    className="sr-only"
                  />
                  <PlatformBadge id={id} />
                  <span className="min-w-0 flex-1 truncate">
                    {id ? platformLabel(id) : t("Ninguna")}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
      </ConfigSection>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-red-500/20 bg-red-500/10 p-3 text-sm font-medium text-red-300"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          {t(error)}
        </div>
      )}

      <button data-online-only="true"
        type="submit"
        disabled={adding}
        className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-br from-emerald-500 to-emerald-600 text-sm font-bold text-white shadow-lg shadow-emerald-500/20 transition hover:from-emerald-400 hover:to-emerald-500 active:scale-[0.98] disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300"
      >
        {adding ? (
          <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        ) : (
          <Plus className="h-4 w-4" aria-hidden="true" />
        )}
        {t("Añadir a Continuar viendo")}
      </button>
    </form>
  );
}

// Fondo común de las páginas de usuario (variante con el icono de la barra).
function Blobs() {
  return <UserPageBackdrop variant="continue" />;
}

// `staticEntry`: llegando desde Historial la cabecera no repite su entrada
// (useSiblingArrival); solo se relevan los datos de las tarjetas.
function Header({ cards, staticEntry = false, onRefresh, refreshing }) {
  const { t } = useLanguage();
  return (
    // Entrada en CSS (`.sv-section-*`, `.sv-progress-pop`), no en framer.
    <header className={`${HEADER_CONTAINER}${staticEntry ? "" : " sv-section-header-in"}`}>
      <div className={HEADER_LAYOUT}>
        <div className="min-w-0">
          <UserPageHeading
            eyebrow={t("SEGUIMIENTO")}
            title={t("Continuar viendo")}
            swapGroup="history-sections"
            swapIndex={1}
            accent="emerald"
            animate={!staticEntry}
            description={t("Películas y episodios que estás viendo.")}
            actions={onRefresh ? (
              <div className={staticEntry ? "shrink-0" : "shrink-0 sv-progress-pop"} style={staticEntry ? undefined : { "--sv-enter-delay": "300ms" }}>
                <LiquidButton onClick={onRefresh} disabled={refreshing} loading={refreshing} activeColor="green" groupId="cw-header-actions" title={t("Actualizar")} className="!bg-white/5 !bg-gradient-to-br !from-white/20 !via-white/5 !to-transparent !border-0 shadow-lg backdrop-blur-md hover:!bg-white/15">
                  <RotateCcw className={`w-5 h-5 ${refreshing ? "animate-spin" : ""}`} />
                </LiquidButton>
              </div>
            ) : null}
          />
        </div>
        <div className={`${HEADER_STATS}${staticEntry ? "" : " sv-section-stats-in"}`}>
          {cards.map((card, index) => (
            <StatCard key={index} {...card} swapIndex={index} />
          ))}
        </div>
      </div>
    </header>
  );
}

function ViewToggle({ viewMode, setViewMode }) {
  const btn = (mode, Icon) => (
    <button
      onClick={() => setViewMode(mode)}
      className={`sv-optical flex-1 lg:flex-none px-3 h-full rounded-lg text-sm font-bold transition-all flex items-center justify-center ${viewMode === mode ? "bg-gradient-to-br from-emerald-500 to-emerald-600 text-white shadow-lg shadow-emerald-500/20" : "text-zinc-400 hover:text-white hover:bg-white/10"}`}
    >
      <Icon className="w-4 h-4" />
    </button>
  );
  return (
    <div className="flex gap-1 rounded-2xl p-1 h-11 items-center bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg">
      {btn("cards", Film)}
      {btn("poster", LayoutGrid)}
      {btn("compact", LayoutList)}
    </div>
  );
}
