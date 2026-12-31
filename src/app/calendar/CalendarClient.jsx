"use client";


import DropdownPresence from "@/components/ui/DropdownPresence";
import UserPageBackdrop from "@/components/ui/UserPageBackdrop";
import UserPageHeading from "@/components/ui/UserPageHeading";
import PageStatCard from "@/components/ui/PageStatCard";
import OptimizedImage from "@/components/ui/OptimizedImage";
import {
  createContext,
  memo,
  useCallback,
  useContext,
  useEffect,
  useState,
  useRef,
  useMemo,
} from "react";
import { createPortal } from "react-dom";
import {
  format,
  addDays,
  addMonths,
  subMonths,
  startOfMonth,
  isSameMonth,
} from "date-fns";
import { enUS, es } from "date-fns/locale";
import { motion } from "framer-motion";
import Link from "next/link";
import {
  ImageOff,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Calendar as CalendarIcon,
  Film,
  MonitorPlay,
  Tv,
  Bookmark,
  SlidersHorizontal,
  RotateCcw,
  Search,
  X,
  Filter,
  Layers,
  ArrowUpDown,
  LayoutList,
  LayoutGrid,
  Grid3x3,
  CalendarRange,
} from "lucide-react";
import MenuCheckMark from "@/components/ui/MenuCheckMark";
import { LIQUID_GLASS_HOVER_PILL_CLIP, LIQUID_GLASS_PANEL } from "@/lib/ui/liquidGlass";
import { useIsHistoryNavigation } from "@/lib/hooks/useIsHistoryNavigation";

import {
  getReleases,
  getTrackedEpisodesByDateRange,
  getTrackedEpisodesByWindow,
  parseAirDate,
} from "@/lib/api/calendar";
import {
  RANGE_MONTHS,
  calendarMode,
  calendarMonthKey,
  calendarWindow,
  calendarWindowKey,
  countItemsByDay,
  dateFromYmd,
  monthGridWindow,
  writeCalendarSettingCookie,
  writeCalendarTimeZoneCookie,
} from "@/lib/calendar/calendarWindow";
import { buildAgenda, isOwnEpisode } from "@/lib/calendar/agenda";
import { calendarStats } from "@/lib/calendar/calendarStats";
import {
  WEEKS_PER_WINDOW,
  buildWeeks,
  formatWeekRange,
  weekKey,
} from "@/lib/calendar/weekView";
import CalendarViewSwitch from "@/components/calendar/CalendarViewSwitch";
import WeekCalendarView from "@/components/calendar/WeekCalendarView";
import { usePageTitle } from "@/lib/hooks/usePageTitle";
import useStickyToolbarState from "@/hooks/useStickyToolbarState";
import usePageToolbarSearchFit from "@/hooks/usePageToolbarSearchFit";
import { GROUP_STICKY_TOP_CLASS } from "@/lib/ui/groupStickyTop";
import useProfileAdvancedFilters from "@/app/u/[username]/useProfileAdvancedFilters";
import {
  AdvancedFiltersBadge,
  AdvancedFiltersButton,
  AdvancedFiltersPanel,
  AdvancedFiltersSheetButton,
} from "@/components/userLists/AdvancedFilters";
import { FilterPresetsButton, FilterPresetsPanel, FilterPresetsTrigger } from "@/components/userLists/FilterPresets";
import { createDefaultAdvancedFilters } from "@/lib/userLists/advancedFilters";
import CalendarDrawer, { calendarDrawerDock } from "@/components/calendar/CalendarDrawer";
import { useAuth } from "@/context/AuthContext";
import HoverExpandCard, { HoverExpandZoom } from "@/components/ui/HoverExpandCard";
import { ControlledOptionsSheet, OptionsSheetTrigger, SheetAction, SheetOption, SheetOptionGroup, useInOptionsSheet, useOptionsSheetController } from "@/components/ui/MobileOptionsSheet";
import useOwnCardPoster, { useCardArtworkState, useOwnCardBackdrop } from "@/lib/hooks/useOwnCardPoster";
import useImageLoadReady from "@/lib/hooks/useImageLoadReady";
import { peekListArtwork, requestListArtwork } from "@/lib/tmdb/artworkBatch";
import { activeLocale, tr } from "@/lib/language/activeLanguage";
import { useLanguage } from "@/lib/language/LanguageProvider";
import { LIST_ROW_SURFACE, LIST_ROW_SURFACE_HOVER, LIST_ROW_TEXT_GAP } from "@/lib/ui/listRowSurface";

const TYPE_FILTERS = [
  { id: "all", get label() { return tr("Todo"); } },
  { id: "movies", get label() { return tr("Películas"); } },
  { id: "episodes", get label() { return tr("Episodios"); } },
];

const GROUP_MODES = [
  { id: "agenda", get label() { return tr("Semana"); } },
  { id: "day", get label() { return tr("Día"); } },
  { id: "month", get label() { return tr("Mes"); } },
  { id: "year", get label() { return tr("Año"); } },
];

// El orden por defecto es cronológico ascendente: en un calendario lo primero
// que interesa es lo que viene ANTES, al revés que en un historial.
const SORT_MODES = [
  { id: "date-asc", get label() { return tr("Más próximo"); } },
  { id: "date-desc", get label() { return tr("Más lejano"); } },
  { id: "title-asc", get label() { return tr("Título A-Z"); } },
  { id: "title-desc", get label() { return tr("Título Z-A"); } },
];

const CARD_VIEWS = [
  { id: "list", get label() { return tr("Lista"); }, Icon: LayoutList },
  { id: "compact", get label() { return tr("Compacta"); }, Icon: Grid3x3 },
  { id: "grid", get label() { return tr("Rejilla"); }, Icon: LayoutGrid },
  { id: "week", get label() { return tr("Vista calendario"); }, Icon: CalendarRange },
];
// La vista de semanas no se elige en el menú: se entra desde el propio calendario.
const MENU_CARD_VIEWS = CARD_VIEWS.filter(({ id }) => id !== "week");

const pad2 = (n) => String(n).padStart(2, "0");

// Lo ya traído, por ventana consultada. Vive fuera del componente para que
// entrar y salir de la página no vuelva a pedirlo todo.
const moviesCache = new Map();
const episodesCache = new Map();

// Texto comparable para el buscador: sin mayúsculas y sin tildes, para que
// "bicicleta" encuentre "La bicicleta de Bartali" y "asi" encuentre "Así".
const foldText = (value) =>
  String(value ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

// Ajuste del menú que sobrevive a la visita.
//
// Va en localStorage y en una cookie (`cookieField`): la cookie la lee el
// servidor (page.jsx) y llega como `serverValue`, así que la página nace ya con
// el ajuste guardado. Sin ella (guardado antes de existir la cookie), el valor
// NO se lee en el useState inicial: el servidor pinta el HTML sin acceso a
// localStorage y arrancar con otro valor en el cliente rompería la hidratación.
// Se restaura en un efecto, y hasta que eso ocurre no se escribe nada —si no,
// el primer render pisaría con el valor por defecto lo que había guardado.
// Devuelve además `chosen`: si esta página ya tiene un valor propio, sea porque
// estaba guardado o porque el usuario acaba de elegirlo. Lo usa la vista de
// tarjetas para saber si puede sembrarse desde la preferencia global de la
// cuenta o si debe respetar lo que se decidió aquí, igual que hace Historial.
function useStoredSetting(storageKey, options, initial, cookieField, serverValue) {
  const [value, setValue] = useState(serverValue || initial);
  const restored = useRef(false);
  const chosen = useRef(Boolean(serverValue));

  useEffect(() => {
    if (!serverValue) {
      try {
        const saved = window.localStorage.getItem(storageKey);
        if (options.some(({ id }) => id === saved)) {
          setValue(saved);
          chosen.current = true;
        }
      } catch {
        // Sin almacenamiento: el valor por defecto.
      }
    }
    restored.current = true;
  }, [storageKey, options, serverValue]);

  useEffect(() => {
    if (!restored.current) return;
    try {
      window.localStorage.setItem(storageKey, value);
    } catch {
      // Sin almacenamiento: queda la cookie.
    }
    // Solo lo elegido (o restaurado): un valor por defecto no se fija en la
    // cookie, para que la preferencia global de la cuenta pueda sembrarlo.
    if (chosen.current) writeCalendarSettingCookie(cookieField, value);
  }, [storageKey, value, cookieField]);

  // Elegir marca el ajuste como propio de esta página.
  const choose = useCallback((next) => {
    chosen.current = true;
    setValue(next);
  }, []);

  // Sembrar es una sugerencia: se aplica solo si aquí no se ha decidido nada.
  const seed = useCallback((next) => {
    if (chosen.current) return;
    setValue(next);
  }, []);

  return [value, choose, seed];
}

// --- COMPONENTES UI AUXILIARES ---

// Póster y fondo de las tarjetas: la imagen elegida en la ficha o, sin ella,
// la más votada (`artwork` = { type, id } del título); si no, la del item.
function TmdbPoster({ path: itemPath, artwork, alt, className = "" }) {
  const [failed, setFailed] = useState(false);
  const path = useOwnCardPoster(artwork?.type, artwork?.id) || itemPath;

  if (!path || failed) {
    return (
      <div
        className={`bg-zinc-900 flex items-center justify-center text-zinc-700 ${className}`}
      >
        <ImageOff className="w-8 h-8 opacity-50" />
      </div>
    );
  }

  return (
    <OptimizedImage
      src={`https://image.tmdb.org/t/p/w342${path}`}
      alt={alt}
      className={className}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
}

function TmdbBackdrop({ path: itemPath, fallbackPath, artwork, alt, className = "" }) {
  const [failed, setFailed] = useState(false);
  const path = useOwnCardBackdrop(artwork?.type, artwork?.id) || itemPath;
  const imagePath = failed ? fallbackPath : path || fallbackPath;

  if (!imagePath) {
    return (
      <div
        className={`bg-zinc-900 flex items-center justify-center text-zinc-700 ${className}`}
      >
        <ImageOff className="w-8 h-8 opacity-50" />
      </div>
    );
  }

  const size = imagePath === fallbackPath && !path ? "w342" : "w780";

  return (
    <OptimizedImage
      src={`https://image.tmdb.org/t/p/${size}${imagePath}`}
      alt={alt}
      className={className}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}


// --- MODELO UNIFICADO ---
//
// Estrenos y episodios llegan de dos sitios con formas distintas, pero el menú
// (tipo, agrupación, orden y modo de vista) tiene que operar sobre UNA lista,
// igual que en Historial. Estas dos funciones los dejan con la misma forma.
//
// Cada item guarda las DOS imágenes: el póster (2:3) para las vistas de rejilla
// y compacta, y el fondo apaisado (16:9) para la de lista. Así los tres modos
// valen para los dos tipos, que es de lo que se trata; cada uno se queda con la
// que le toca y usa la otra de reserva cuando TMDB no tiene la buena.
function normalizeMovieItem(item) {
  const isMovie = item?.media_type === "movie" || !!item?.title;
  const mediaType = item?.media_type || (isMovie ? "movie" : "tv");
  const raw = isMovie ? item?.release_date : item?.first_air_date;
  const date = raw ? new Date(`${raw}T00:00:00`) : null;

  return {
    key: `movie:${mediaType}:${item?.id}`,
    kind: "movie",
    title: (isMovie ? item?.title : item?.name) || tr("Sin título"),
    subtitle: raw ? String(raw).slice(0, 4) : null,
    date: date && Number.isFinite(date.getTime()) ? date : null,
    href: `/details/${mediaType}/${item?.id}`,
    // Título de la imagen elegida o más votada (`useOwnCardImage`).
    artworkType: mediaType,
    artworkId: item?.id ?? null,
    // Título de los filtros avanzados (`profileTitleKey`).
    tmdbId: item?.id ?? null,
    mediaType,
    posterPath: item?.poster_path || item?.backdrop_path || null,
    backdropPath: item?.backdrop_path || item?.poster_path || null,
    hasBackdrop: Boolean(item?.backdrop_path),
    popularity: Number(item?.popularity) || 0,
    // Sin fecha española: la que se enseña es la internacional.
    international: Boolean(item?.international),
    // Está entre sus pendientes o favoritas.
    mine: Boolean(item?.mine),
  };
}

function normalizeEpisodeItem(item) {
  const show = item?.show || {};
  const episode = item?.episode || {};
  const season = Number(episode?.season || 0);
  const number = Number(episode?.number || 0);
  const aired = parseAirDate(item?.first_aired);
  const epLabel = tr("T{season} · E{episode}", { season: season || "?", episode: number || "?" });

  return {
    key: `episode:${item?.id ?? `${show?.tmdbId}-${season}-${number}`}`,
    kind: "episode",
    title: show?.title || tr("Serie"),
    subtitle: episode?.title ? `${epLabel} · ${episode.title}` : epLabel,
    date: aired && Number.isFinite(aired.getTime()) ? aired : null,
    href:
      show?.tmdbId && season > 0 && number > 0
        ? `/details/tv/${show.tmdbId}/season/${season}/episode/${number}`
        : `/details/tv/${show?.tmdbId}`,
    showId: show?.tmdbId ?? null,
    own: isOwnEpisode(item),
    season,
    number,
    artworkType: "tv",
    artworkId: show?.tmdbId ?? null,
    tmdbId: show?.tmdbId ?? null,
    mediaType: "tv",
    posterPath: show?.poster_path || show?.backdrop_path || null,
    backdropPath: show?.backdrop_path || show?.poster_path || null,
  };
}

const dateLocale = () => (activeLocale().startsWith("en") ? enUS : es);

function badgeDateParts(date) {
  if (!date) return null;
  return {
    day: format(date, "d"),
    month: format(date, "MMM", { locale: dateLocale() })
      .replace(".", "")
      .slice(0, 3)
      .toUpperCase(),
  };
}

// --- TARJETAS ---
//
// Las tres vistas del Historial, con sus mismas medidas y acabados: el anillo
// interior en hover, el póster 2:3 en rejilla y compacta, y la fila con fondo
// apaisado en lista. Solo cambia el color de acento (ámbar) y lo que se cuenta
// de cada ficha: aquí, la fecha de estreno o emisión.

function CalendarHoverIndicator({ kind, dateParts, compact = false }) {
  const itemClassName = compact ? "h-7 w-7" : "h-9 w-8";
  const iconClassName = compact ? "h-4 w-4" : "h-5 w-5";
  const dateClassName = compact
    ? "h-7 w-[3.65rem] text-[11px]"
    : "h-9 w-16 text-sm";

  return (
    <div
      className={`pointer-events-none absolute ${compact ? "bottom-1.5 px-0.5" : "bottom-2 px-1"} inset-x-0 z-20 mx-auto hidden w-fit scale-95 items-center overflow-hidden rounded-full opacity-0 ${LIQUID_GLASS_PANEL} text-white ${LIQUID_GLASS_HOVER_PILL_CLIP} transition-[opacity,scale] duration-[var(--sv-collapse-ms,360ms)] ease-[var(--sv-collapse-ease,cubic-bezier(0.4,0,0.2,1))] motion-reduce:transition-none lg:flex lg:group-hover:scale-100 lg:group-hover:opacity-100 lg:group-hover:duration-[360ms] lg:group-hover:ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform transform-gpu`}
      aria-hidden="true"
    >
      <span
        className={`grid ${itemClassName} shrink-0 place-items-center ${kind === "movie" ? "text-sky-400" : "text-violet-400"}`}
      >
        {kind === "movie" ? (
          <Film className={`block ${iconClassName}`} />
        ) : (
          <MonitorPlay className={`block ${iconClassName}`} />
        )}
      </span>
      {dateParts ? (
        <span
          className={`grid ${dateClassName} shrink-0 place-items-center whitespace-nowrap font-bold uppercase leading-none tracking-wide text-zinc-100 subpixel-antialiased`}
        >
          <span className="tabular-nums leading-none">
            {dateParts.day} {dateParts.month}
          </span>
        </span>
      ) : null}
    </div>
  );
}


// CÓMO ENTRAN LAS TARJETAS.
//
//  - "css": las que llegan con la página (HTML del servidor). La entrada de las
//    secciones del dashboard y Favoritos, en CSS (`.sv-section-card-*` en
//    globals.css): arranca en el primer pintado. Con framer el HTML saldría a
//    opacidad 0 hasta hidratar. Solo las primeras (las que se ven).
//  - "motion": las que monta después un cambio de periodo, filtro o vista, o
//    las que pide el cliente porque el servidor no llegó a tiempo.
//  - "none": al volver atrás la página se ve tal cual estaba.
const CardEntryContext = createContext({ mode: "motion", animateBelow: Infinity });

const CARD_ENTRY_INITIAL = { opacity: 0, y: 10, scale: 0.95 };

// Tarjetas que monta el primer render (y las únicas que entran animadas): la
// primera pantalla de la rejilla más densa. Antes se montaban TODAS de golpe
// (~200 en la vista de 12 meses, ~525 KB de HTML) y en móvil el primer pintado
// y la hidratación se iban a segundos. El resto entra por tandas en ratos
// libres, cuando ya ha terminado la entrada.
const CALENDAR_INITIAL_RENDER_LIMIT = 36;
const CALENDAR_RENDER_CHUNK_SIZE = 36;

// Retraso de entrada en cascada, tarjeta a tarjeta, como en Historial.
function entranceDelay(index, total) {
  return total > 30 ? Math.min(index * 0.015, 0.25) : index * 0.03;
}

// Se decide UNA vez, al montar: si cambiara después (al reordenar, al crecer la
// ventana de render) la animación volvería a arrancar.
function useCardEntry(index, total, rise = true) {
  const { mode, animateBelow } = useContext(CardEntryContext);
  const [entry] = useState(() => {
    // Las que entran luego por tandas (ya fuera de pantalla), sin animar.
    if (mode === "motion" && index < animateBelow) {
      return { initial: CARD_ENTRY_INITIAL, className: "" };
    }
    if (mode === "css" && index < CALENDAR_INITIAL_RENDER_LIMIT) {
      return {
        initial: false,
        className: rise ? " sv-section-card-rise" : " sv-section-card-grow",
        style: {
          "--sv-enter-delay": `${Math.round(entranceDelay(index, total) * 1000)}ms`,
        },
      };
    }
    return { initial: false, className: "" };
  });
  return entry;
}

// Tarjetas pintadas hasta el borde inferior de la pantalla (la primera que
// queda por debajo corta: van en orden). Se lee en el render del cambio: el DOM
// aún es el de antes, que es justo lo que se está viendo.
function countCardsInView() {
  const container =
    typeof document === "undefined"
      ? null
      : document.querySelector("[data-calendar-content]");
  if (!container) return 0;
  const cards = container.querySelectorAll("a[href]");
  const bottom = window.innerHeight;
  let count = 0;
  for (const card of cards) {
    if (card.getBoundingClientRect().top > bottom) break;
    count += 1;
  }
  return count;
}

function scheduleRenderChunk(callback) {
  if ("requestIdleCallback" in window) {
    return window.requestIdleCallback(callback, { timeout: 220 });
  }
  return window.setTimeout(callback, 48);
}

function cancelRenderChunk(handle) {
  if ("cancelIdleCallback" in window) window.cancelIdleCallback(handle);
  else window.clearTimeout(handle);
}

// Las primeras `limit` tarjetas, con los grupos que las contienen. Las cabeceras
// siguen contando el grupo entero.
function windowCalendarItems(groups, limit) {
  let remaining = limit;
  const visibleGroups = [];
  for (const group of groups) {
    if (remaining <= 0) break;
    const items = group.items.slice(0, remaining);
    remaining -= items.length;
    visibleGroups.push({ ...group, count: group.items.length, items });
  }
  return visibleGroups;
}

// Lo mismo con los bloques de la agenda: el destacado, las películas y las series.
function windowAgenda(sections, limit) {
  let remaining = limit;
  const visible = [];
  for (const section of sections) {
    if (remaining <= 0) break;
    if (section.hero) remaining -= 1;
    const movies = section.movies.slice(0, remaining);
    remaining -= movies.length;
    const series = section.series.slice(0, remaining);
    remaining -= series.length;
    visible.push({ ...section, movies, series });
  }
  return visible;
}

// Una serie de la agenda como una tarjeta más: con varios episodios lleva a su
// temporada y dice cuáles son.
function agendaSeriesItem({ lead, items, label }) {
  if (items.length === 1) return lead;
  const sameSeason = items.every(({ season }) => season === lead.season);
  return {
    ...lead,
    subtitle: label,
    href:
      sameSeason && lead.season > 0
        ? `/details/tv/${lead.showId}/season/${lead.season}`
        : `/details/tv/${lead.showId}`,
  };
}

function ReleaseMarks({ item, className = "" }) {
  const { t } = useLanguage();
  if (!item.mine && !item.international) return null;
  return (
    <span className={`block text-[11px] leading-tight ${className}`}>
      {item.mine && (
        <span className="block font-semibold text-yellow-400">{t("En tu lista")}</span>
      )}
      {item.international && (
        <span className="block text-zinc-400">{t("Fecha internacional")}</span>
      )}
    </span>
  );
}

// Imagen de la fila de lista con el criterio de Favoritos e Historial: el
// backdrop elegido en la ficha (o el más votado) y, sin él, el que lleva el
// título en el idioma elegido, del lote de arte. El que trae el calendario no
// tiene idioma y solo sale si no hay otro; mientras los demás están en camino
// no se pinta, para que no se vea un instante y se cambie por el bueno.
function CalendarListArt({ item }) {
  const { artworkType: type, artworkId: id } = item;
  const { path: ownPath, pending: ownPending } = useCardArtworkState(type, id, "cardBackdrop");
  // undefined = lote en camino; null = sin respuesta.
  const [ladder, setLadder] = useState(() => peekListArtwork(type, id));
  useEffect(() => {
    const peeked = peekListArtwork(type, id);
    setLadder(peeked);
    if (peeked !== undefined) return undefined;
    let alive = true;
    requestListArtwork(type, id).then((picks) => {
      if (alive) setLadder(picks ?? null);
    });
    return () => {
      alive = false;
    };
  }, [type, id]);

  const fallbackPath = item.backdropPath || item.posterPath || null;
  const pending = !ownPath && (ownPending || ladder === undefined);
  const [failedPath, setFailedPath] = useState(null);
  let path = ownPath || (pending ? null : ladder?.cardBackdrop || fallbackPath);
  if (path && path === failedPath) path = fallbackPath !== path ? fallbackPath : null;
  const src = path ? `https://image.tmdb.org/t/p/w1280${path}` : null;
  const { imgRef, onLoad, ready, instant } = useImageLoadReady(src);
  const fade = instant
    ? ""
    : "transition-opacity duration-[450ms] ease-out motion-reduce:transition-none";

  return (
    <>
      <div
        className={`absolute inset-0 flex items-center justify-center bg-zinc-900 ${fade} ${
          ready ? "opacity-0" : "opacity-100"
        }`}
      >
        <Film className="h-8 w-8 text-zinc-700" />
      </div>
      {src && (
        <OptimizedImage
          ref={imgRef}
          src={src}
          alt={item.title}
          loading="lazy"
          decoding="async"
          onLoad={onLoad}
          onError={() => setFailedPath(path)}
          className={`absolute inset-0 h-full w-full object-cover ${fade} ${
            ready ? "opacity-100" : "opacity-0"
          }`}
        />
      )}
    </>
  );
}

const CalendarListCard = memo(function CalendarListCard({
  item,
  index = 0,
  total = 0,
}) {
  const { t } = useLanguage();
  const dateLabel = item.date
    ? format(item.date, t("d 'de' MMMM 'de' yyyy"), { locale: dateLocale() })
    : null;

  const entry = useCardEntry(index, total);
  return (
    <motion.div
      className={entry.className || undefined}
      style={entry.style}
      initial={entry.initial}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{
        duration: 0.25,
        delay: entranceDelay(index, total),
        ease: [0.25, 0.1, 0.25, 1],
      }}
    >
      <Link
        href={item.href}
        className={`block relative overflow-hidden group ${LIST_ROW_SURFACE} ${LIST_ROW_SURFACE_HOVER}`}
      >
        <div className="relative flex items-center gap-2 sm:gap-6 p-1.5 sm:p-4 pr-4 transition-all">
          <div className="w-[140px] sm:w-[210px] aspect-video rounded-card relative shadow-md shrink-0">
            <div className="absolute inset-0 rounded-[inherit] overflow-hidden">
              <CalendarListArt item={item} />
            </div>
          </div>

          <div className={`flex-1 min-w-0 flex flex-col justify-center ${LIST_ROW_TEXT_GAP}`}>
            <h4 className="text-white font-bold text-base leading-tight truncate transition-colors group-hover:text-yellow-300">
              {item.title}
            </h4>
            {dateLabel && (
              <time
                dateTime={item.date.toISOString()}
                className="text-xs font-semibold leading-tight text-zinc-300"
              >
                {dateLabel}
              </time>
            )}
            {item.subtitle && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-500">
                <span className="truncate max-w-[260px]">{item.subtitle}</span>
              </div>
            )}
            <ReleaseMarks item={item} />
          </div>
        </div>
      </Link>
    </motion.div>
  );
});

const CalendarCompactCard = memo(function CalendarCompactCard({
  item,
  index = 0,
  total = 0,
}) {
  const dateParts = badgeDateParts(item.date);

  const entry = useCardEntry(index, total);
  return (
    <motion.div
      className={`relative z-0 overflow-visible focus-within:z-[40] hover:z-[50]${entry.className}`}
      style={entry.style}
      initial={entry.initial}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{
        duration: 0.25,
        delay: entranceDelay(index, total),
        ease: [0.25, 0.1, 0.25, 1],
      }}
    >
      <Link href={item.href} className="block">
        <HoverExpandCard
          cellClassName="aspect-[2/3]"
          className="compact-card group overflow-hidden rounded-card-poster bg-zinc-900 shadow-md"
        >
          <div className="absolute inset-0 rounded-[inherit] overflow-hidden">
            <HoverExpandZoom>
              <TmdbPoster
                path={item.posterPath}
                artwork={{ type: item.artworkType, id: item.artworkId }}
                alt={item.title}
                className="w-full h-full object-cover"
              />
            </HoverExpandZoom>
            <CalendarHoverIndicator
              kind={item.kind}
              dateParts={dateParts}
              compact
            />
          </div>
        </HoverExpandCard>
      </Link>
    </motion.div>
  );
});

const CalendarGridCard = memo(function CalendarGridCard({
  item,
  // Otro destino que el del título: varios episodios seguidos van a su temporada.
  href = item.href,
  // Solo la portada, sin la banda de texto de las pantallas táctiles.
  coverOnly = false,
  index = 0,
  total = 0,
}) {
  const dateParts = badgeDateParts(item.date);

  const entry = useCardEntry(index, total, false);
  return (
    <motion.div
      className={entry.className || undefined}
      style={entry.style}
      initial={entry.initial}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{
        duration: 0.25,
        delay: entranceDelay(index, total),
        ease: [0.25, 0.1, 0.25, 1],
      }}
    >
      <Link href={href} className="block">
        {/* Hover SOLO en escritorio: en táctil se queda "pegado". */}
        <div className="relative aspect-[2/3] group overflow-hidden rounded-card-poster bg-zinc-900 shadow-md lg:hover:shadow-yellow-900/20 transition-all sv-card-sheen">
          <div className="absolute inset-0 rounded-[inherit] overflow-hidden">
            <TmdbPoster
              path={item.posterPath}
              artwork={{ type: item.artworkType, id: item.artworkId }}
              alt={item.title}
              className="w-full h-full object-cover"
            />
            <CalendarHoverIndicator kind={item.kind} dateParts={dateParts} />

            {/* Banda inferior con el texto: en escritorio la sustituye el
                indicador flotante del hover. */}
            {!coverOnly && (
            <div className="absolute inset-x-0 bottom-0 z-10 lg:hidden p-3 pt-10 bg-gradient-to-t from-black/85 via-black/40 to-transparent pointer-events-none">
              <h5 className="text-white font-bold text-xs leading-tight line-clamp-2">
                {item.title}
              </h5>
              {item.subtitle && (
                <div className="mt-0.5 text-[10px] text-zinc-200/80 leading-tight line-clamp-1">
                  {item.subtitle}
                </div>
              )}
            </div>
            )}
          </div>
        </div>
      </Link>
    </motion.div>
  );
});

// Las tres rejillas de los grupos de fecha, con las medidas del Historial.
function CalendarCardGrid({ items, cardView, baseIndex = 0, total = 0 }) {
  const Card =
    cardView === "grid"
      ? CalendarGridCard
      : cardView === "compact"
        ? CalendarCompactCard
        : CalendarListCard;

  const className =
    cardView === "grid"
      ? "grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-3"
      : cardView === "compact"
        ? "compact-cards-grid grid grid-cols-4 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-7 xl:grid-cols-8 gap-2"
        : "grid grid-cols-1 xl:grid-cols-2 gap-4";

  return (
    <div className={className}>
      {items.map((item, index) => (
        <Card
          key={item.key}
          item={item}
          index={baseIndex + index}
          total={total}
        />
      ))}
    </div>
  );
}

// --- AGENDA POR SEMANAS ---

const shortDayLabel = (date) =>
  format(date, activeLocale().startsWith("en") ? "EEE, MMM d" : "EEE d MMM", {
    locale: dateLocale(),
  });

const AGENDA_COVER =
  "relative overflow-hidden bg-zinc-900 shadow-md sv-card-sheen";

function AgendaCard({ item, index, total, className = "", children }) {
  const entry = useCardEntry(index, total, false);
  return (
    <motion.div
      className={`${className}${entry.className}`}
      style={entry.style}
      initial={entry.initial}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{
        duration: 0.25,
        delay: entranceDelay(index, total),
        ease: [0.25, 0.1, 0.25, 1],
      }}
    >
      <Link
        href={item.href}
        className="group flex h-full flex-col rounded-card focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-yellow-400"
      >
        {children}
      </Link>
    </motion.div>
  );
}

function AgendaDate({ item, className = "" }) {
  return (
    <time
      dateTime={dayKey(item.date)}
      className={`block text-xs font-semibold leading-tight text-zinc-300 first-letter:uppercase ${className}`}
    >
      {shortDayLabel(item.date)}
    </time>
  );
}

// Lo que va bajo una portada. Alto mínimo fijo para que la fila quede a la par.
function AgendaCaption({ item }) {
  return (
    <span className="mt-2 block min-h-4">
      <AgendaDate item={item} />
      <ReleaseMarks item={item} className="mt-0.5" />
    </span>
  );
}

const AgendaHero = memo(function AgendaHero({ item, index, total }) {
  return (
    <AgendaCard item={item} index={index} total={total} className="mb-4 sm:col-span-3 sm:mb-0">
      {/* Tres columnas y dos huecos de 12 px de ancho, con el alto exacto de un
          póster (1,5 columnas), para que las fechas de la fila casen. */}
      <div className={`${AGENDA_COVER} rounded-card`}>
        <div className="pb-[56.25%] sm:pb-[calc(50%-12px)]" />
        <TmdbBackdrop
          path={item.backdropPath}
          artwork={{ type: item.artworkType, id: item.artworkId }}
          fallbackPath={item.posterPath}
          alt=""
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent p-4 pt-16">
          <h3 className="line-clamp-2 text-xl font-bold leading-tight text-white text-balance sm:text-2xl">
            {item.title}
          </h3>
        </div>
      </div>
      <AgendaCaption item={item} />
    </AgendaCard>
  );
});

const AgendaPoster = memo(function AgendaPoster({ item, index, total }) {
  return (
    <AgendaCard item={item} index={index} total={total} className="w-28 shrink-0 snap-start sm:w-auto">
      <div className={`${AGENDA_COVER} aspect-[2/3] rounded-card-poster`}>
        <TmdbPoster
          path={item.posterPath}
          artwork={{ type: item.artworkType, id: item.artworkId }}
          alt={item.title}
          className="h-full w-full object-cover"
        />
      </div>
      <AgendaCaption item={item} />
    </AgendaCard>
  );
});

const AgendaSeries = memo(function AgendaSeries({ item, index, total }) {
  return (
    <AgendaCard item={item} index={index} total={total} className="w-52 shrink-0 snap-start sm:w-auto">
      <div className={`${AGENDA_COVER} aspect-video rounded-card`}>
        <TmdbBackdrop
          path={item.backdropPath}
          artwork={{ type: item.artworkType, id: item.artworkId }}
          fallbackPath={item.posterPath}
          alt=""
          className="absolute inset-0 h-full w-full object-cover"
        />
      </div>
      <span className="mt-2 block truncate text-sm font-bold leading-tight text-white">
        {item.title}
      </span>
      <span className="mt-1 block truncate text-xs leading-tight text-zinc-400">
        {item.subtitle}
      </span>
      <AgendaDate item={item} className="mt-1" />
    </AgendaCard>
  );
});

// En móvil, una fila que se desliza hasta el borde de la pantalla.
const AGENDA_ROW =
  "no-scrollbar -mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4";

function AgendaSection({ section, cardView, baseIndex, total }) {
  const { t } = useLanguage();
  const { hero, movies, series } = section;
  const headingId = `agenda-${section.key}`;
  const seriesIndex = baseIndex + (hero ? 1 : 0) + movies.length;

  return (
    <section aria-labelledby={headingId}>
      <div className="mb-4 flex flex-wrap items-baseline gap-x-3">
        <h2
          id={headingId}
          className="text-xl font-bold leading-tight text-white first-letter:uppercase sm:text-2xl"
        >
          {section.title}
        </h2>
        {section.range && (
          <span className="text-sm font-semibold text-zinc-400">{section.range}</span>
        )}
      </div>

      {cardView === "list" ? (
        <CalendarCardGrid
          items={[...(hero ? [hero] : []), ...movies, ...series]}
          cardView="list"
          baseIndex={baseIndex}
          total={total}
        />
      ) : (
        <>
          {(hero || movies.length > 0) && (
            <div
              className={
                cardView === "grid"
                  ? "sm:grid sm:grid-cols-4 sm:gap-x-3 sm:gap-y-5 md:grid-cols-5 lg:grid-cols-6"
                  : "sm:grid sm:grid-cols-5 sm:gap-x-3 sm:gap-y-5 md:grid-cols-6 lg:grid-cols-7 xl:grid-cols-8"
              }
            >
              {hero && <AgendaHero item={hero} index={baseIndex} total={total} />}
              {movies.length > 0 && (
                <div className={`${AGENDA_ROW} sm:contents`}>
                  {movies.map((item, index) => (
                    <AgendaPoster
                      key={item.key}
                      item={item}
                      index={baseIndex + (hero ? 1 : 0) + index}
                      total={total}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
          {series.length > 0 && (
            <div className={hero || movies.length > 0 ? "mt-6" : ""}>
              <h3 className="mb-3 text-sm font-bold text-zinc-300">
                {section.allOwn ? t("Tus series") : t("Series")}
              </h3>
              <div
                className={`${AGENDA_ROW} sm:mx-0 sm:grid sm:grid-cols-3 sm:gap-y-5 sm:overflow-visible sm:px-0 lg:grid-cols-4 2xl:grid-cols-5`}
              >
                {series.map((item, index) => (
                  <AgendaSeries
                    key={item.key}
                    item={item}
                    index={seriesIndex + index}
                    total={total}
                  />
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}

// Rejilla de 6 semanas que empieza en lunes, con los días de relleno del mes
// anterior y el siguiente. La comparten el calendario del selector de fecha y el
// panel lateral: así los dos colocan cada día en la misma casilla.
function buildMonthGrid(y, m) {
  const first = new Date(y, m, 1);
  const firstDow = first.getDay();
  const offset = (firstDow - 1 + 7) % 7;
  const start = new Date(y, m, 1 - offset);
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

// Clave de día en hora LOCAL. `toISOString()` no vale: pasa a UTC y en horario
// de verano manda los primeros minutos del día al día anterior.
const dayKey = (date) => format(date, "yyyy-MM-dd");

function formatGroupHeader(date, mode) {
  if (mode === "year") return format(date, "yyyy");
  if (mode === "month") return format(date, tr("MMMM 'de' yyyy"), { locale: dateLocale() });
  return format(date, tr("EEEE, d 'de' MMMM"), { locale: dateLocale() });
}

// Desplegable del menú, calcado del de Historial.
//
// El menú se RENDERIZA POR PORTAL en <body> con position:fixed calculado desde
// el botón. Así no lo recorta el stacking context de la barra (el
// `backdrop-blur` crea uno que ocultaba el `absolute` anterior); el menú queda
// siempre visible por encima de todo.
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
    // Mide lo que su contenido, no lo que el botón: al compactarse la barra el
    // disparador se queda corto y partiría las opciones.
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
        aria-label={`${label}: ${valueLabel}`}
        className="h-11 min-w-0 w-full inline-flex items-center justify-between gap-3 px-4 rounded-2xl transition-[min-width,background-color,color] text-sm lg:w-auto lg:max-w-none bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg text-zinc-200 hover:from-white/15 hover:to-white/10 lg:min-w-0"
      >
        <div className="flex min-w-0 items-center gap-2">
          {Icon && <Icon className="w-4 h-4 shrink-0 text-yellow-500" />}
          {/* La barra lo quita cuando no hay sitio (usePageToolbarSearchFit). */}
          <span className="sv-page-toolbar-label shrink-0 whitespace-nowrap text-zinc-500 font-bold sv-cap-text text-xs uppercase tracking-wider">
            {label}:
          </span>
          <span className="sv-cap-text sv-page-toolbar-value min-w-0 truncate font-semibold text-white">
            {valueLabel}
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
      <MenuCheckMark active={active} className="text-yellow-500" />
    </button>
  );
}

// Calendario lateral, igual que el del Historial: la rejilla del mes con la
// casilla teñida en los días que traen algo, y pulsar un día ACOTA el listado a ese día.
// Volver a pulsarlo, o usar "Ver todo el mes", deshace el filtro.
//
// El mes que enseña es independiente del acotado —se puede curiosear noviembre
// sin perder el día elegido— y solo se sincroniza al cambiar de periodo.
// Cabecera de grupo: la del listado y la de los meses de la vista calendario.
function CalendarGroupHeader({ title, count }) {
  const { t } = useLanguage();
  return (
    <div className="flex items-center gap-3 py-1.5 sm:py-4 mb-2">
      <div className="h-px flex-1 bg-gradient-to-r from-transparent via-yellow-500/40 to-yellow-500/15" />
      <div className="relative overflow-hidden inline-flex max-w-[80%] items-center gap-2 rounded-xl bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg px-4 py-1.5 text-xs sm:text-sm">
        <span className="relative z-10 truncate font-black uppercase tracking-wide text-yellow-100 drop-shadow-sm">
          {title}
        </span>
        <span className="relative z-10 shrink-0 text-[10px] font-bold text-yellow-300/80">
          {count} {count === 1 ? t("título") : t("títulos")}
        </span>
      </div>
      <div className="h-px flex-1 bg-gradient-to-l from-transparent via-yellow-500/40 to-yellow-500/15" />
    </div>
  );
}

const renderWeekMonthHeader = (month) => (
  <CalendarGroupHeader title={month.title} count={month.count} />
);

function CalendarSidePanel({
  monthDate,
  onPrev,
  onNext,
  countsByDay,
  selectedYmd,
  onSelectDay,
  onShowMonth,
  onClearDay,
  loading = false,
  // Vista de semanas: lunes de la que se está viendo ("yyyy-MM-dd"). Pulsar un
  // día salta a él en vez de acotar el listado.
  calendarView = false,
  visibleWeek = null,
  onToggleWeekView,
  // Dentro del panel lateral: sin tarjeta propia, el cristal ya lo pone él.
  bare = false,
}) {
  const { t, lang } = useLanguage();
  const year = monthDate.getFullYear();
  const month = monthDate.getMonth();
  const weeks = useMemo(() => buildMonthGrid(year, month), [year, month]);
  const monthLabel = format(monthDate, "MMMM yyyy", { locale: dateLocale() });
  const todayKey = dayKey(new Date());
  const dow = lang === "en" ? ["M", "T", "W", "T", "F", "S", "S"] : ["L", "M", "X", "J", "V", "S", "D"];

  return (
    <div
      className={
        bare
          ? ""
          : "sv-app-flat-glass bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-xl rounded-3xl p-6 sm:p-8"
      }
    >
      <div className="flex items-center justify-between mb-8">
        <div className="min-w-0">
          <h3 className="text-white font-bold capitalize text-2xl tracking-tight truncate">
            {monthLabel}
          </h3>
          <p className="text-sm text-yellow-500/70 mt-1 font-medium">
            {loading
              ? t("Buscando estrenos…")
              : visibleWeek
                ? t("Pulsa un día para ir a él")
              : selectedYmd
                ? t("Mostrando solo ese día")
                : t("Pulsa un día para verlo solo a él")}
          </p>
        </div>
        <div className="flex gap-2 bg-black/20 rounded-xl p-1.5 shadow-inner shrink-0">
          <button
            type="button"
            onClick={onPrev}
            aria-label={t("Mes anterior")}
            className="p-2 hover:bg-white/10 rounded-lg transition text-zinc-300"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={onNext}
            aria-label={t("Mes siguiente")}
            className="p-2 hover:bg-white/10 rounded-lg transition text-zinc-300"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-3 mb-4">
        {dow.map((d, i) => (
          <div
            key={i}
            className="text-center text-xs font-bold text-zinc-400 uppercase tracking-wider"
          >
            {d}
          </div>
        ))}
      </div>

      <div className="space-y-3">
        {weeks.map((week) => (
        <div
          key={dayKey(week[0])}
          className={`grid grid-cols-7 gap-3 rounded-xl ${
            visibleWeek === dayKey(week[0])
              ? "relative before:pointer-events-none before:absolute before:-inset-1.5 before:rounded-[1.125rem] before:bg-gradient-to-b before:from-yellow-500/25 before:to-yellow-500/10 before:content-['']"
              : ""
          }`}
        >
        {week.map((d) => {
          // Los días del mes anterior y del siguiente completan las semanas:
          // atenuados, pero se pulsan igual.
          const inMonth = d.getMonth() === month;
          const key = dayKey(d);
          const count = countsByDay[key] || 0;
          const selected = selectedYmd === key;
          const isTodayCell = todayKey === key;

          return (
            <button
              key={key}
              type="button"
              onClick={() => onSelectDay(d)}
              aria-current={isTodayCell ? "date" : undefined}
              title={count > 0 ? t("{n} en este día", { n: count }) : undefined}
              // Con contenido, casilla teñida; hoy, número en amarillo.
              className={`aspect-square rounded-xl flex items-center justify-center relative transition-colors duration-200 text-sm font-bold leading-none tabular-nums
                ${!inMonth && !selected ? "opacity-40" : ""}
                ${
                  selected
                    ? "bg-yellow-500 text-black shadow-lg shadow-yellow-500/20"
                    : `${
                        count > 0
                          ? "bg-yellow-500/30 enabled:hover:bg-yellow-500/45"
                          : "bg-white/5 enabled:hover:bg-white/15"
                      } ${isTodayCell ? "text-yellow-300" : count > 0 ? "text-white" : "text-zinc-200"} enabled:hover:text-white`
                }`}
            >
              <span>{d.getDate()}</span>
            </button>
          );
        })}
        </div>
        ))}
      </div>

      <button
        type="button"
        onClick={selectedYmd && !visibleWeek ? onClearDay : onShowMonth}
        className="mt-8 w-full py-3 text-sm font-bold text-yellow-400 hover:text-yellow-300 flex items-center justify-center gap-2 border-t border-white/10 uppercase tracking-wide transition-colors"
      >
        {selectedYmd && !visibleWeek ? (
          <>
            <RotateCcw className="w-4 h-4" /> {t("Ver todo el mes")}
          </>
        ) : (
          <>
            <CalendarIcon className="w-4 h-4" /> {t("Ir a este mes")}
          </>
        )}
      </button>

      <CalendarViewSwitch
        calendar={calendarView}
        onToggle={onToggleWeekView}
        accent="yellow"
        className="mt-1"
      />
    </div>
  );
}

// --- PÁGINA PRINCIPAL ---

export default function CalendarClient({
  initialToday = null,
  initialCalendar = null,
  initialSettings = null,
}) {
  const { t } = useLanguage();
  const { preferences, authenticated } = useAuth();
  // "Hoy" lo fija el servidor (con la zona horaria del visitante, ver page.jsx)
  // para que servidor y navegador pinten el mismo periodo al hidratar.
  const [selectedDate, setSelectedDate] = useState(
    () => dateFromYmd(initialToday) || new Date(),
  );
  const [episodeError, setEpisodeError] = useState(null);
  const [error, setError] = useState(null);

  // Controles del menú, los mismos que en Historial, y todos recordados: al
  // volver a la página está como se dejó. La agrupación arranca en "Semana", la
  // agenda. Estrena clave: ver SETTING_KEYS en calendarWindow.js.
  const [typeFilter, setTypeFilter] = useStoredSetting(
    "showverse:calendar:typeFilter",
    TYPE_FILTERS,
    "all",
    "typeFilter",
    initialSettings?.typeFilter,
  );
  const [groupBy, setGroupBy] = useStoredSetting(
    "showverse:calendar:grouping",
    GROUP_MODES,
    "agenda",
    "groupBy",
    initialSettings?.groupBy,
  );
  const [sortBy, setSortBy] = useStoredSetting(
    "showverse:calendar:sortBy",
    SORT_MODES,
    "date-asc",
    "sortBy",
    initialSettings?.sortBy,
  );
  const [cardView, setCardView, seedCardView] = useStoredSetting(
    "showverse:calendar:cardView",
    CARD_VIEWS,
    // Sin vista guardada: la compacta, la que más tarjetas pone por fila.
    "compact",
    "cardView",
    initialSettings?.cardView,
  );

  // LO QUE ENTREGA EL SERVIDOR (page.jsx): la ventana de la agrupación con la
  // que se abre y el mes del panel lateral. Solo vale si coincide con la
  // ventana que el cliente calcula al abrir; si no (p. ej. el servidor no llegó
  // a tiempo), se pide aquí como antes.
  const isWeekView = cardView === "week";
  const mode = calendarMode({ cardView, groupBy });
  const [serverCalendar] = useState(() => {
    if (!initialCalendar?.windowKey) return null;
    const range = calendarWindow(selectedDate, mode);
    return calendarWindowKey(range) === initialCalendar.windowKey
      ? initialCalendar
      : null;
  });
  const [selectedMovies, setSelectedMovies] = useState(
    () => serverCalendar?.movies || [],
  );
  const [trackedEpisodes, setTrackedEpisodes] = useState(
    () => serverCalendar?.episodes || [],
  );
  const [moviesLoading, setMoviesLoading] = useState(!serverCalendar);
  const [moviesWindow, setMoviesWindow] = useState(null);
  const [episodesLoading, setEpisodesLoading] = useState(!serverCalendar);
  const [episodesWindow, setEpisodesWindow] = useState(null);
  // Al volver atrás, la página tal cual: sin entrada y entera desde el primer
  // render (la altura correcta para restaurar el scroll).
  const isBackNav = useIsHistoryNavigation();
  const [renderLimit, setRenderLimit] = useState(
    isBackNav ? Number.MAX_SAFE_INTEGER : CALENDAR_INITIAL_RENDER_LIMIT,
  );

  // Lo entregado, a las cachés por ventana: volver a este periodo es inmediato.
  if (serverCalendar && !moviesCache.has(serverCalendar.windowKey)) {
    moviesCache.set(serverCalendar.windowKey, serverCalendar.movies);
    episodesCache.set(serverCalendar.windowKey, serverCalendar.episodes);
  }

  useEffect(() => {
    writeCalendarTimeZoneCookie();
  }, []);

  // La preferencia global de la cuenta ("Vista por defecto") solo SIEMBRA la
  // vista mientras Calendario no tenga la suya. En cuanto se elige una aquí,
  // manda ésta y la global ya no vuelve a pisarla. Mismo trato que en Historial.
  useEffect(() => {
    const preferred = preferences?.defaultView;
    if (CARD_VIEWS.some(({ id }) => id === preferred)) seedCardView(preferred);
  }, [preferences?.defaultView, seedCardView]);
  const [query, setQuery] = useState("");
  // Día al que se ha acotado el listado desde el calendario lateral (yyyy-MM-dd)
  // o null si se ve el periodo entero. No se guarda entre visitas: es una lupa
  // momentánea, no un ajuste.
  const [selectedDay, setSelectedDay] = useState(null);
  // En la vista de semanas el día elegido no acota: se resalta y se salta a él.
  const dayFilter = isWeekView ? null : selectedDay;
  const isAgenda = mode === "agenda" && !dayFilter;
  const [weekScrollTarget, setWeekScrollTarget] = useState(null);
  const [seenWeek, setSeenWeek] = useState(null);
  const todayKey = initialToday || dayKey(new Date());

  // Entre semanas y las demás vistas el día elegido significa otra cosa: no se
  // arrastra de una a otra.
  const chooseCardView = (next) => {
    if ((next === "week") !== isWeekView) {
      setSelectedDay(null);
      setWeekScrollTarget(null);
      setSeenWeek(null);
    }
    setCardView(next);
  };
  // Vista a la que se vuelve al salir de las semanas.
  const [listView, setListView] = useState("compact");
  const toggleWeekView = () => {
    if (!isWeekView) setListView(cardView);
    chooseCardView(isWeekView ? listView : "week");
  };

  // Menú fijo: en móvil los controles secundarios viven en un panel desplegable,
  // igual que en Historial, para que la fila principal quepa en una pantalla
  // estrecha.
  const [mobileCalendarOpen, setMobileCalendarOpen] = useState(false);
  const filtersRef = useRef(null);
  const { isPinned: filtersPinned } = useStickyToolbarState(filtersRef);
  const toolbarSearchFitRef = usePageToolbarSearchFit();
  const presetsSheet = useOptionsSheetController();

  // Mes que enseña el calendario lateral, y cuántas cosas cae cada día de ese
  // mes. Es un rango distinto del que se está viendo (el panel siempre muestra
  // un mes entero), así que se pide aparte y se guarda por mes: volver a un mes
  // ya visitado no repite la llamada.
  const [panelMonth, setPanelMonth] = useState(() => startOfMonth(selectedDate));
  const [monthCounts, setMonthCounts] = useState(
    () => serverCalendar?.monthCounts || {},
  );
  const [monthCountsLoading, setMonthCountsLoading] = useState(false);
  const monthCountsCache = useRef(
    new Map(
      serverCalendar?.monthKey
        ? [[serverCalendar.monthKey, serverCalendar.monthCounts]]
        : [],
    ),
  );

  usePageTitle(t("Calendario"));

  // El "hoy" del servidor no es el del navegador (zona horaria sin cookie aún,
  // o la página abierta justo al cambiar de mes): se corrige al de aquí.
  useEffect(() => {
    const now = new Date();
    if (!isSameMonth(selectedDate, now) || weekKey(selectedDate) !== weekKey(now)) {
      setSelectedDate(now);
    }
    // Solo al abrir: después, `selectedDate` es lo que elige el usuario.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // El panel lateral sigue a la ventana: al saltar de mes, se abre por ese mes.
  useEffect(() => {
    setPanelMonth(startOfMonth(selectedDate));
  }, [selectedDate]);

  // Días marcados del panel. Se piden las dos fuentes de sus 42 días, relleno
  // incluido (estrenos + episodios de tus series) y se cuentan por día.
  useEffect(() => {
    const cacheKey = calendarMonthKey(panelMonth);
    const cached = monthCountsCache.current.get(cacheKey);
    if (cached) {
      setMonthCounts(cached);
      setMonthCountsLoading(false);
      return undefined;
    }

    let cancelled = false;
    const { start, end, days } = monthGridWindow(panelMonth);

    const loadCounts = async () => {
      setMonthCountsLoading(true);
      try {
        // Las dos fuentes son independientes: si una falla, el panel sigue
        // marcando los días de la otra en vez de quedarse en blanco.
        const [movies, episodes] = await Promise.all([
          getReleases(start, end).catch(() => []),
          getTrackedEpisodesByDateRange(start, days).catch(() => null),
        ]);
        if (cancelled) return;

        const counts = countItemsByDay(movies, episodes?.items);
        monthCountsCache.current.set(cacheKey, counts);
        setMonthCounts(counts);
      } finally {
        if (!cancelled) setMonthCountsLoading(false);
      }
    };

    loadCounts();
    return () => {
      cancelled = true;
    };
  }, [panelMonth]);

  // LA VENTANA LA MARCA LA AGRUPACIÓN.
  //
  // Ya no hay botones de rango: agrupar por Semana pide doce meses desde el lunes
  // de esta semana, por Día pide un mes (y salen sus días),
  // por Mes pide un año (y salen sus meses) y por Año, dos. Estas tres empiezan
  // en el mes seleccionado —hoy al entrar—, así que el mes actual va primero y
  // lo que sigue es futuro, que es lo que se busca en un calendario.
  const dateRange = useMemo(
    () => calendarWindow(selectedDate, mode),
    [selectedDate, mode],
  );

  // LAS DOS FUENTES, CADA UNA A LO SUYO Y SIN BLOQUEAR A LA OTRA.
  //
  // Los episodios (BBDD propia) llegan en un instante; los estrenos pueden tardar
  // bastante más —el servidor resuelve en TMDb la fecha española de cada uno—. Antes una pantalla de carga tapaba las dos hasta
  // que la lenta terminaba. Ahora cada una se pinta en cuanto está.
  //
  // Y se recuerda lo ya traído por ventana: volver a un periodo visitado —o
  // soltar un día acotado— es inmediato en vez de repetir toda la tanda.
  const windowKey = calendarWindowKey(dateRange);

  useEffect(() => {
    let cancelled = false;
    const cached = moviesCache.get(windowKey);
    if (cached) {
      setSelectedMovies(cached);
      setMoviesLoading(false);
      setMoviesWindow(windowKey);
      setError(null);
      return undefined;
    }

    const fetchMovies = async () => {
      setMoviesLoading(true);
      setError(null);
      try {
        const movies = await getReleases(dateRange.start, dateRange.end);
        if (cancelled) return;
        const list = Array.isArray(movies) ? movies : [];
        moviesCache.set(windowKey, list);
        setSelectedMovies(list);
      } catch (err) {
        console.error("Error al cargar estrenos:", err);
        if (cancelled) return;
        setSelectedMovies([]);
        setError(tr("No se han podido cargar los estrenos."));
      } finally {
        if (!cancelled) {
          setMoviesLoading(false);
          setMoviesWindow(windowKey);
        }
      }
    };

    fetchMovies();
    return () => {
      cancelled = true;
    };
  }, [windowKey, dateRange.start, dateRange.end]);

  useEffect(() => {
    let cancelled = false;
    const cached = episodesCache.get(windowKey);
    if (cached) {
      setTrackedEpisodes(cached);
      setEpisodesLoading(false);
      setEpisodesWindow(windowKey);
      setEpisodeError(null);
      return undefined;
    }

    const fetchTrackedEpisodes = async () => {
      setEpisodesLoading(true);
      setEpisodeError(null);
      try {
        const data = await getTrackedEpisodesByWindow(
          dateRange.start,
          dateRange.end,
        );
        if (cancelled) return;
        const list = Array.isArray(data?.items) ? data.items : [];
        episodesCache.set(windowKey, list);
        setTrackedEpisodes(list);
        if (data?.error) setEpisodeError(data.error);
      } catch (err) {
        console.error("Error al cargar episodios:", err);
        if (cancelled) return;
        setTrackedEpisodes([]);
        setEpisodeError(tr("No se han podido cargar los episodios de tus series."));
      } finally {
        if (!cancelled) {
          setEpisodesLoading(false);
          setEpisodesWindow(windowKey);
        }
      }
    };

    fetchTrackedEpisodes();
    return () => {
      cancelled = true;
    };
  }, [windowKey, dateRange.start, dateRange.end]);

  // "Hoy" aquí es la ventana que arranca en el mes en curso, no un día suelto:
  // es a donde vuelve el botón de reinicio.
  const firstWeek = weekKey(dateRange.start);
  const lastWeek = weekKey(dateRange.end);
  // La semana a la vista; al cambiar de ventana, la primera hasta que se mida.
  const visibleWeek = !isWeekView
    ? null
    : seenWeek && seenWeek >= firstWeek && seenWeek <= lastWeek
      ? seenWeek
      : firstWeek;
  const isTodaySelected = isWeekView
    ? visibleWeek === weekKey(new Date())
    : mode === "agenda"
    ? weekKey(selectedDate) === weekKey(new Date())
    : isSameMonth(selectedDate, new Date());

  const rangeLabel = useMemo(
    () =>
      isWeekView
        ? formatWeekRange(dateRange.start, dateRange.end)
        : RANGE_MONTHS[groupBy] === 1
        ? format(dateRange.start, t("MMMM 'de' yyyy"), { locale: dateLocale() })
        : `${format(dateRange.start, "MMM yyyy", { locale: dateLocale() })} – ${format(dateRange.end, "MMM yyyy", { locale: dateLocale() })}`,
    [dateRange, groupBy, isWeekView, t],
  );

  const selectedDayLabel = useMemo(
    () =>
      selectedDay
        ? format(new Date(`${selectedDay}T00:00:00`), t("EEEE, d 'de' MMMM"), {
            locale: dateLocale(),
          })
        : null,
    [selectedDay, t],
  );

  const sortedTrackedEpisodes = useMemo(
    () =>
      [...trackedEpisodes].sort((a, b) =>
        (a?.first_aired || "").localeCompare(b?.first_aired || ""),
      ),
    [trackedEpisodes],
  );

  const hasMovies = selectedMovies.length > 0;
  const hasEpisodes = sortedTrackedEpisodes.length > 0;
  const hasAnyItems = hasMovies || hasEpisodes;

  // Las dos fuentes, con la misma forma y en una sola lista.
  const allItems = useMemo(
    () => [
      ...selectedMovies.map(normalizeMovieItem),
      ...sortedTrackedEpisodes.map(normalizeEpisodeItem),
    ],
    [selectedMovies, sortedTrackedEpisodes, t],
  );

  // Los mismos filtros avanzados que Historial y el Perfil.
  const {
    filters: advancedFilters,
    setFilters: setAdvancedFilters,
    sheet: advancedSheet,
    pageSheet: filtersSheet,
    activeFilters: activeAdvancedFilters,
    groupProps,
    filterItems,
  } = useProfileAdvancedFilters({
    section: "calendar",
    items: allItems,
    enabled: true,
    viewerSignedIn: authenticated,
  });
  // «Visto» no aplica: lo del calendario casi siempre está por estrenarse.
  const advancedGroupProps = { ...groupProps, showWatched: false };

  // El día acotado va PRIMERO: manda sobre todo lo demás, y así el resto de
  // filtros (y las tarjetas de la cabecera) trabajan ya sobre ese día.
  const byDay = useMemo(
    () =>
      dayFilter
        ? allItems.filter((item) => item.date && dayKey(item.date) === dayFilter)
        : allItems,
    [allItems, dayFilter],
  );

  const visibleItems = useMemo(() => {
    const byType = byDay.filter((item) => {
      if (typeFilter === "movies") return item.kind === "movie";
      if (typeFilter === "episodes") return item.kind === "episode";
      return true;
    });

    // La búsqueda mira también el subtítulo: en un episodio ahí va el nombre del
    // capítulo, que es por lo que se busca tantas veces como por el de la serie.
    const needle = foldText(query.trim());
    const found = needle
      ? byType.filter(
          (item) =>
            foldText(item.title).includes(needle) ||
            foldText(item.subtitle).includes(needle),
        )
      : byType;

    const time = (item) => item.date?.getTime() ?? 0;
    return [...filterItems(found)].sort((a, b) => {
      // Las semanas van siempre por fecha: no hay otro orden que tenga sentido.
      switch (isWeekView ? "date-asc" : sortBy) {
        case "date-desc":
          return time(b) - time(a);
        case "title-asc":
          return a.title.localeCompare(b.title, "es");
        case "title-desc":
          return b.title.localeCompare(a.title, "es");
        case "date-asc":
        default:
          return time(a) - time(b);
      }
    });
  }, [byDay, typeFilter, sortBy, query, isWeekView, filterItems]);

  const weeks = useMemo(
    () => (isWeekView ? buildWeeks(visibleItems, { range: dateRange }) : []),
    [isWeekView, visibleItems, dateRange, t],
  );
  const agenda = useMemo(
    () =>
      isAgenda
        ? buildAgenda(visibleItems, {
            start: dateRange.start,
            today: dateFromYmd(todayKey),
            order: sortBy === "date-desc" ? "desc" : "asc",
          }).map((section) => ({
            ...section,
            allOwn: section.series.every(({ own }) => own),
            series: section.series.map(agendaSeriesItem),
          }))
        : [],
    // `t`: los rótulos de los bloques cambian con el idioma.
    [isAgenda, visibleItems, dateRange, todayKey, sortBy, t],
  );

  // Agrupación por día, mes o año. Las cabeceras siguen el sentido cronológico
  // del orden elegido; con orden por título mandan igualmente las fechas, que es
  // lo que da estructura a la página.
  const groups = useMemo(() => {
    if (isAgenda || isWeekView) return [];
    const map = new Map();
    for (const item of visibleItems) {
      // Sin fecha no hay grupo posible: ni los estrenos ni los episodios llegan
      // así, pero un dato incompleto no debe tumbar el listado.
      if (!item.date) continue;
      const d = item.date;
      // Acotado a un día, la cabecera es la de ese día aunque se esté agrupando
      // por mes o año: agrupar por "agosto" un único día se leería mal.
      const key = dayFilter
        ? dayKey(d)
        : groupBy === "year"
          ? `${d.getFullYear()}-01-01`
          : groupBy === "month"
            ? `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-01`
            : dayKey(d);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(item);
    }

    const keys = [...map.keys()].sort((a, b) =>
      sortBy === "date-desc"
        ? new Date(b).getTime() - new Date(a).getTime()
        : new Date(a).getTime() - new Date(b).getTime(),
    );
    return keys.map((key) => ({
      key,
      date: new Date(key),
      items: map.get(key) || [],
    }));
  }, [visibleItems, isAgenda, isWeekView, groupBy, sortBy, dayFilter]);

  // Índice GLOBAL de cada tarjeta para que la cascada de entrada sea continua en
  // toda la página, no reiniciada en cada grupo.
  const cardOrder = useMemo(() => {
    const offsets = [];
    let acc = 0;
    const sizes = isAgenda
      ? agenda.map(({ hero, movies, series }) => (hero ? 1 : 0) + movies.length + series.length)
      : groups.map(({ items }) => items.length);
    for (const size of sizes) {
      offsets.push(acc);
      acc += size;
    }
    return { offsets, total: acc };
  }, [isAgenda, agenda, groups]);

  // Modo de entrada de las tarjetas (ver CardEntryContext). En cuanto el
  // usuario cambia algo de lo que se ve, lo nuevo entra con framer, como antes.
  const entryKey = [windowKey, typeFilter, groupBy, sortBy, cardView, dayFilter, query, JSON.stringify(advancedFilters)].join("|");
  //
  // Y la ventana de render ENCOGE a lo que se ve (como en Favoritos): rehacer
  // las ~200 tarjetas de una ventana larga, todas animando, tardaba en aplicarse.
  // Solo anima lo que se monta en ese momento; el resto vuelve por tandas.
  const [entryState, setEntryState] = useState(() => ({
    key: entryKey,
    mode: isBackNav ? "none" : serverCalendar ? "css" : "motion",
    animateBelow: Infinity,
  }));
  if (entryState.key !== entryKey) {
    const limit = Math.max(
      CALENDAR_INITIAL_RENDER_LIMIT,
      Math.min(renderLimit, countCardsInView() + CALENDAR_RENDER_CHUNK_SIZE),
    );
    setRenderLimit(limit);
    setEntryState({ key: entryKey, mode: "motion", animateBelow: limit });
  }

  // La ventana de render crece hasta la lista entera en ratos libres, y solo
  // DESPUÉS de la entrada: crecer a mitad la entrecortaría.
  const [canExpandRender, setCanExpandRender] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setCanExpandRender(true), 450);
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (!canExpandRender || renderLimit >= cardOrder.total) return undefined;
    const handle = scheduleRenderChunk(() => {
      setRenderLimit((prev) =>
        Math.min(prev + CALENDAR_RENDER_CHUNK_SIZE, cardOrder.total),
      );
    });
    return () => cancelRenderChunk(handle);
  }, [canExpandRender, renderLimit, cardOrder.total]);

  const renderedGroups = useMemo(
    () => windowCalendarItems(groups, renderLimit),
    [groups, renderLimit],
  );
  const renderedAgenda = useMemo(
    () => windowAgenda(agenda, renderLimit),
    [agenda, renderLimit],
  );

  const typeLabel =
    TYPE_FILTERS.find(({ id }) => id === typeFilter)?.label ?? t("Todo");
  const groupLabel =
    GROUP_MODES.find(({ id }) => id === groupBy)?.label ?? t("Día");
  const sortLabel =
    SORT_MODES.find(({ id }) => id === sortBy)?.label ?? t("Más próximo");
  // Las dos fuentes han contestado: solo entonces tiene sentido decir que no
  // hay nada. Antes, un "periodo tranquilo" podía aparecer mientras los estrenos
  // seguían de camino.
  const settled = !moviesLoading && !episodesLoading;

  // Tarjetas de la cabecera: el periodo que se ve o, con un día elegido, ese día.
  // No siguen al filtro de tipo ni al buscador. Cada una espera solo a su fuente.
  const stats = useMemo(() => calendarStats(byDay), [byDay]);
  const statCards = [
    { key: "movies", label: t("Películas"), value: stats.movies, icon: Film, colorClass: "text-sky-400", loading: moviesLoading },
    { key: "episodes", label: t("Episodios"), value: stats.episodes, icon: MonitorPlay, colorClass: "text-emerald-400", loading: episodesLoading },
    { key: "shows", label: t("Series"), value: stats.shows, icon: Tv, colorClass: "text-purple-400", loading: episodesLoading },
    // Sin sesión no hay nada suyo que contar.
    ...(authenticated || stats.own > 0
      ? [{
          key: "own",
          label: t("Tuyos"),
          title: t("Películas y series que sigues o tienes guardadas"),
          value: stats.own,
          icon: Bookmark,
          colorClass: "text-yellow-400",
          iconClassName: "fill-yellow-400",
          loading: !settled,
        }]
      : []),
  ];

  // Pulsar un día ACOTA el listado a ese día. Se mueve además la ventana a su
  // mes, porque el día elegido puede estar en un mes que no se había consultado
  // todavía: sin eso el filtro dejaría la página vacía. Repetir el mismo día lo
  // desactiva, como en Historial.
  //
  // En la vista de semanas solo se salta a él, y la ventana se mueve únicamente
  // si ese día no está ya entre las semanas cargadas.
  const goToDay = useCallback((date) => {
    const key = dayKey(date);
    if (isWeekView) {
      setSelectedDay(key);
      setWeekScrollTarget({ key });
      if (date < dateRange.start || date > dateRange.end) setSelectedDate(date);
      return;
    }
    setSelectedDay((prev) => (prev === key ? null : key));
    // La agenda ya tiene cargado casi todo el año: al soltar el día, se vuelve a
    // donde se estaba.
    if (mode !== "agenda" || date < dateRange.start || date > dateRange.end) {
      setSelectedDate(date);
    }
  }, [isWeekView, mode, dateRange]);

  // En escritorio el panel se queda para seguir saltando de día en día.
  const closeCalendarOnPhone = () => {
    if (window.matchMedia("(max-width: 767px)").matches) setMobileCalendarOpen(false);
  };

  const clearSelectedDay = useCallback(() => setSelectedDay(null), []);

  // Botón de reinicio: vuelve al periodo en curso y suelta el día acotado.
  const resetToToday = useCallback(() => {
    const now = new Date();
    setSelectedDay(null);
    setSelectedDate(now);
    if (isWeekView) setWeekScrollTarget({ key: dayKey(now) });
  }, [isWeekView]);

  const showPanelMonth = useCallback(() => {
    setSelectedDay(null);
    const start = startOfMonth(panelMonth);
    setSelectedDate(start);
    if (isWeekView) setWeekScrollTarget({ key: dayKey(start) });
  }, [panelMonth, isWeekView]);

  const shiftWeeks = (direction, target = null) => {
    const start = addDays(dateRange.start, direction * WEEKS_PER_WINDOW * 7);
    setSelectedDay(null);
    setSelectedDate(start);
    setWeekScrollTarget({ key: dayKey(target ?? start) });
  };

  // El panel lateral acompaña a la semana que se está viendo, sin moverse si su
  // mes ya la enseña (aunque sea a medias).
  const handleVisibleWeek = useCallback((key) => {
    setSeenWeek(key);
    const start = dateFromYmd(key);
    const end = addDays(start, 6);
    setPanelMonth((month) =>
      isSameMonth(month, start) || isSameMonth(month, end)
        ? month
        : startOfMonth(start),
    );
  }, []);

  const weekCardTotal = weeks.reduce(
    (total, week) =>
      total + week.days.reduce((sum, day) => sum + day.entries.length, 0),
    0,
  );
  const renderWeekCard = ({ lead, items }, index) => (
    <CalendarGridCard
      item={lead}
      coverOnly
      href={
        items.length > 1
          ? `/details/tv/${lead.showId}/season/${lead.season}`
          : lead.href
      }
      index={index}
      total={weekCardTotal}
    />
  );


  return (
    <CardEntryContext.Provider value={entryState}>
    <div className={`min-h-screen bg-black text-gray-100 font-sans selection:bg-yellow-500/30 pb-20 ${calendarDrawerDock(mobileCalendarOpen)}`}>
      <UserPageBackdrop variant="calendar" />

      <div className="relative z-10 max-w-[1600px] mx-auto px-2 sm:px-6 lg:px-8 py-6 lg:py-12">
        {/* Header Section */}
        {/* Entrada de las secciones del dashboard y Favoritos, en CSS (ver
            `.sv-section-*` en globals.css): arranca con el HTML del servidor. */}
        <div
          className={`relative z-30 mb-8 sm:mb-12${
            isBackNav ? "" : " sv-section-header-in"
          }`}
        >
          {/* Título. Los controles ya no viven aquí: están en la barra fija de
              abajo, que los mantiene a mano al bajar por el listado. */}
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
            <UserPageHeading
              eyebrow={t("ESTRENOS")}
              title={t("Calendario")}
              accent="yellow"
              animate={!isBackNav}
              description={t("Consulta las fechas de emisión y próximos estrenos.")}
            />

            <div
              className={`flex gap-2 md:gap-4 w-full lg:w-auto justify-center lg:justify-end${
                isBackNav ? "" : " sv-section-stats-in"
              }`}
            >
              {statCards.map(({ key, ...card }, index) => (
                <div
                  key={key}
                  className={`min-w-0 flex-1 lg:flex-none${isBackNav ? "" : " sv-section-stat-in"}`}
                  style={isBackNav ? undefined : { "--sv-enter-delay": `${500 + index * 100}ms` }}
                >
                  <PageStatCard {...card} />
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* La zona mide su propio ancho: con menos de 80rem el calendario pasa
            de la columna a un botón de la barra (`.sv-history-layout*` en
            globals.css, compartido con Historial). */}
        <div className="sv-history-layout-scope">
          {/* MENÚ FIJO. Mismo patrón que el del Historial: en escritorio una sola
              fila con todo; en móvil la fila principal y un panel desplegable con
              lo secundario. `data-menu-pinned` es lo que enciende el cristal del
              navbar sobre la barra cuando queda pegada (regla en globals.css). */}
          <div
            ref={filtersRef}
            data-menu-pinned={filtersPinned}
            data-sv-pinned-bar
            className={`sticky top-[var(--sv-page-sticky-top)] z-[70] space-y-3 mb-6 transition-all duration-300 sm:top-[calc(5rem+var(--sv-safe-top,0px))]${
              isBackNav ? "" : " sv-section-toolbar-in"
            }`}
          >
            {/* Móvil: fila principal; los controles van en la hoja de
                filtros (MobileOptionsSheet). */}
            <div className="relative z-10 lg:hidden">
              <div className="relative flex gap-2">
                <div className="relative min-w-0 flex-1">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-yellow-500 z-10 pointer-events-none" />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={t("Buscar...")}
                    className="w-full h-11 rounded-2xl pl-10 pr-10 py-2.5 text-sm transition-all focus:outline-none focus:ring-2 focus:ring-yellow-500/50 placeholder:text-zinc-400 bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg text-white"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => setQuery("")}
                      aria-label={t("Limpiar búsqueda")}
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-1 hover:bg-zinc-800 rounded-md transition-colors"
                    >
                      <X className="w-3.5 h-3.5 text-zinc-500" />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setMobileCalendarOpen(true)}
                  aria-label={t("Abrir calendario")}
                  className="h-11 w-11 shrink-0 flex items-center justify-center rounded-2xl transition-all bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg text-zinc-200 hover:bg-black/30"
                >
                  <CalendarDays className="w-4 h-4" />
                </button>
                {isWeekView && (
                  <button
                    type="button"
                    onClick={toggleWeekView}
                    aria-label={t("Volver al listado")}
                    className="sv-optical h-11 w-11 shrink-0 flex items-center justify-center rounded-2xl transition-all bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg text-yellow-400 hover:bg-black/30"
                  >
                    <LayoutList className="w-4 h-4" />
                  </button>
                )}
                <FilterPresetsTrigger controller={presetsSheet} accent="yellow" />
                <OptionsSheetTrigger
                  controller={filtersSheet}
                  aria-label={t("Filtros y vista")}
                  className={(open) =>
                    `relative h-11 w-11 shrink-0 flex items-center justify-center rounded-2xl transition-all bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg ${
                      open
                        ? "text-yellow-400 shadow-[0_0_15px_rgba(234,179,8,0.3)]"
                        : "text-zinc-200 hover:bg-black/30"
                    }`
                  }
                >
                  <SlidersHorizontal className="w-4 h-4 text-[#eab308]" />
                  {activeAdvancedFilters.length ? (
                    <span className="absolute -right-1 -top-1">
                      <AdvancedFiltersBadge count={activeAdvancedFilters.length} accent="yellow" />
                    </span>
                  ) : null}
                </OptionsSheetTrigger>
              </div>

              <ControlledOptionsSheet
                controller={filtersSheet}
                accent="yellow"
                headerAction={
                  <AdvancedFiltersSheetButton
                    count={activeAdvancedFilters.length}
                    accent="yellow"
                    onClick={() => {
                      filtersSheet.close();
                      advancedSheet.open();
                    }}
                  />
                }
              >
                <InlineDropdown
                  label={t("Tipo")}
                  valueLabel={typeLabel}
                  icon={Filter}
                >
                  {({ close }) =>
                    TYPE_FILTERS.map(({ id, label }) => (
                      <DropdownItem
                        key={id}
                        active={typeFilter === id}
                        onClick={() => {
                          setTypeFilter(id);
                          close();
                        }}
                      >
                        {label}
                      </DropdownItem>
                    ))
                  }
                </InlineDropdown>
                {!isWeekView && (
                <InlineDropdown
                  label={t("Ordenar")}
                  valueLabel={sortLabel}
                  icon={ArrowUpDown}
                >
                  {({ close }) =>
                    SORT_MODES.map(({ id, label }) => (
                      <DropdownItem
                        key={id}
                        active={sortBy === id}
                        onClick={() => {
                          setSortBy(id);
                          close();
                        }}
                      >
                        {label}
                      </DropdownItem>
                    ))
                  }
                </InlineDropdown>
                )}
                {!isWeekView && (
                <InlineDropdown
                  label={t("Agrupar")}
                  valueLabel={groupLabel}
                  icon={Layers}
                >
                  {({ close }) =>
                    GROUP_MODES.map(({ id, label }) => (
                      <DropdownItem
                        key={id}
                        active={groupBy === id}
                        onClick={() => {
                          setGroupBy(id);
                          close();
                        }}
                      >
                        {label}
                      </DropdownItem>
                    ))
                  }
                </InlineDropdown>
                )}
                <SheetOptionGroup label={t("Modo de vista")} icon={LayoutGrid}>
                  {MENU_CARD_VIEWS.map(({ id, label, Icon }) => (
                    <SheetOption key={id} icon={Icon} active={cardView === id} onClick={() => chooseCardView(id)}>
                      {label}
                    </SheetOption>
                  ))}
                </SheetOptionGroup>
                <SheetOptionGroup label={t("Acciones")} layout="stack">
                  <SheetAction
                    icon={RotateCcw}
                    disabled={isTodaySelected}
                    onClick={() => {
                      resetToToday();
                      filtersSheet.close();
                    }}
                  >
                    {t("Volver a hoy")}
                  </SheetAction>
                </SheetOptionGroup>
              </ControlledOptionsSheet>
              <AdvancedFiltersPanel
                controller={advancedSheet}
                accent="yellow"
                activeFilters={activeAdvancedFilters}
                resultCount={visibleItems.length}
                filters={advancedFilters}
                onChange={setAdvancedFilters}
                {...advancedGroupProps}
              />
              <FilterPresetsPanel
                controller={presetsSheet}
                advancedSheet={advancedSheet}
                advancedGroupProps={advancedGroupProps}
                page="calendar"
                accent="yellow"
                fields={{
                  typeFilter: { label: t("Tipo"), options: Object.fromEntries(TYPE_FILTERS.map(({ id, label }) => [id, label])), fallback: "all", value: typeFilter, set: setTypeFilter },
                  sortBy: { label: t("Orden"), options: Object.fromEntries(SORT_MODES.map(({ id, label }) => [id, label])), fallback: "date-asc", value: sortBy, set: setSortBy },
                  groupBy: { label: t("Agrupar"), options: Object.fromEntries(GROUP_MODES.map(({ id, label }) => [id, label])), fallback: "agenda", value: groupBy, set: setGroupBy },
                  viewMode: { label: t("Modo de vista"), options: Object.fromEntries(MENU_CARD_VIEWS.map(({ id, label }) => [id, label])), fallback: "compact", value: isWeekView ? listView : cardView, set: chooseCardView },
                  advanced: { advanced: true, value: advancedFilters, set: setAdvancedFilters },
                }}
              />
            </div>

            {/* Escritorio: una sola fila con todo */}
            <div ref={toolbarSearchFitRef} data-fit-labels="spare" className="sv-page-toolbar hidden lg:flex gap-3 relative z-10">
              <div className="sv-page-toolbar-search relative flex-1">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-yellow-500 z-10 pointer-events-none" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t("Buscar por título...")}
                  className="w-full h-11 rounded-2xl pl-10 pr-10 py-2.5 text-sm transition-all focus:outline-none focus:ring-2 focus:ring-yellow-500/50 placeholder:text-zinc-400 bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg text-white"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    aria-label={t("Limpiar búsqueda")}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 hover:bg-zinc-800 rounded-md transition-colors"
                  >
                    <X className="w-3.5 h-3.5 text-zinc-500" />
                  </button>
                )}
              </div>

              <InlineDropdown label={t("Tipo")} valueLabel={typeLabel} icon={Filter}>
                {({ close }) =>
                  TYPE_FILTERS.map(({ id, label }) => (
                    <DropdownItem
                      key={id}
                      active={typeFilter === id}
                      onClick={() => {
                        setTypeFilter(id);
                        close();
                      }}
                    >
                      {label}
                    </DropdownItem>
                  ))
                }
              </InlineDropdown>

              {!isWeekView && (
              <InlineDropdown
                label={t("Agrupar")}
                valueLabel={groupLabel}
                icon={Layers}
              >
                {({ close }) =>
                  GROUP_MODES.map(({ id, label }) => (
                    <DropdownItem
                      key={id}
                      active={groupBy === id}
                      onClick={() => {
                        setGroupBy(id);
                        close();
                      }}
                    >
                      {label}
                    </DropdownItem>
                  ))
                }
              </InlineDropdown>
              )}

              {!isWeekView && (
              <InlineDropdown
                label={t("Ordenar")}
                valueLabel={sortLabel}
                icon={ArrowUpDown}
              >
                {({ close }) =>
                  SORT_MODES.map(({ id, label }) => (
                    <DropdownItem
                      key={id}
                      active={sortBy === id}
                      onClick={() => {
                        setSortBy(id);
                        close();
                      }}
                    >
                      {label}
                    </DropdownItem>
                  ))
                }
              </InlineDropdown>
              )}

              <AdvancedFiltersButton
                controller={advancedSheet}
                count={activeAdvancedFilters.length}
                accent="yellow"
              />
              <FilterPresetsButton controller={presetsSheet} accent="yellow" />

              {isWeekView ? (
              <button
                type="button"
                onClick={toggleWeekView}
                className="flex h-11 shrink-0 items-center gap-2 rounded-2xl px-4 text-sm font-bold text-zinc-200 transition-all bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg hover:bg-black/30"
              >
                <LayoutList className="w-4 h-4 text-yellow-400" /> {t("Volver al listado")}
              </button>
              ) : (
              <div className="flex rounded-2xl p-1 h-11 items-center shrink-0 bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg">
                {MENU_CARD_VIEWS.map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => chooseCardView(id)}
                    aria-label={label}
                    title={label}
                    className={`sv-optical px-3 h-full rounded-xl transition-all flex items-center ${
                      cardView === id
                        ? "bg-gradient-to-br from-yellow-400 to-yellow-500 text-black shadow-lg shadow-yellow-500/20"
                        : "text-zinc-400 hover:text-white hover:bg-white/10"
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </button>
                ))}
              </div>
              )}

              {/* Con el calendario lateral retirado por falta de sitio, su
                  acceso pasa a la barra. En las semanas lleva su nombre. */}
              <button
                type="button"
                onClick={() => setMobileCalendarOpen(true)}
                title={t("Abrir calendario")}
                aria-label={t("Abrir calendario")}
                className={`${isWeekView ? "gap-2 px-4 text-sm font-bold" : "w-11"} sv-history-calendar-trigger h-11 shrink-0 items-center justify-center rounded-2xl transition-all bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg text-zinc-200 hover:bg-black/30`}
              >
                <CalendarDays className={`w-4 h-4${isWeekView ? " text-yellow-400" : ""}`} />
                {isWeekView && t("Calendario")}
              </button>

              {/* Icono y no texto: el botón está SIEMPRE, deshabilitado cuando ya
                  estás en hoy. Si apareciera y desapareciera, la barra cambiaría
                  de anchura al navegar por los días. */}
              <button
                type="button"
                onClick={resetToToday}
                disabled={isTodaySelected}
                title={t("Volver a hoy")}
                aria-label={t("Volver a hoy")}
                className="sv-optical h-11 w-11 rounded-2xl transition-all flex items-center justify-center shrink-0 bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg text-yellow-400 hover:bg-black/30 hover:text-yellow-300 disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-yellow-400"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="sv-history-layout sv-history-layout--calendar grid grid-cols-1 gap-8 items-start">
            <div data-calendar-content className="min-w-0">
              {/* CONTENIDO. Sin pantalla de carga: cada fuente entra en cuanto
                  llega, y los avisos de "no hay nada" esperan a que las dos hayan
                  terminado para no acusar de vacío a algo que aún viene en camino. */}
              {error && settled && !hasAnyItems ? (
                <div className="rounded-[2rem] flex flex-col items-center justify-center py-32 text-center bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg mx-2">
                  <ImageOff className="w-16 h-16 text-red-500/50 mb-4" />
                  <h3 className="text-xl font-bold text-red-200">{t(error)}</h3>
                  <p className="text-red-400/60 mt-2 text-sm">
                    {t("Inténtalo de nuevo más tarde.")}
                  </p>
                </div>
              ) : settled && !hasAnyItems ? (
                <div className="flex flex-col items-center justify-center py-40 text-center rounded-[2rem] bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg mx-2 border border-white/10">
                  <div className="w-24 h-24 rounded-full flex items-center justify-center mb-6 bg-white/5 shadow-sm border border-white/10">
                    <CalendarIcon className="w-10 h-10 text-zinc-600" />
                  </div>
                  <h3 className="text-2xl font-bold text-zinc-300">
                    {!isWeekView && RANGE_MONTHS[groupBy] === 1
                      ? t("Mes tranquilo")
                      : t("Periodo tranquilo")}
                  </h3>
                  <p className="text-zinc-500 mt-2 max-w-md px-4">
                    {t("No hay estrenos registrados ni episodios de tus series para")}{" "}
                    <span className="text-yellow-400 font-bold capitalize">
                      {rangeLabel}
                    </span>
                    .
                  </p>
                </div>
              ) : (
                <>
                  {/* Con un día elegido, cuál es y cómo soltarlo. */}
                  {dayFilter && (
                    <div className="mb-6 px-2 sm:px-0">
                      <button
                        type="button"
                        onClick={clearSelectedDay}
                        title={t("Ver todo")}
                        className="inline-flex h-9 items-center gap-2 rounded-full bg-gradient-to-br from-white/10 to-white/5 px-4 text-sm font-bold text-yellow-100 shadow-lg backdrop-blur-lg transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-500/60"
                      >
                        <span className="first-letter:uppercase">{selectedDayLabel}</span>
                        <X className="h-3.5 w-3.5 text-yellow-400" aria-hidden="true" />
                      </button>
                    </div>
                  )}

                  {/* Los estrenos han cargado pero tus episodios no: se avisa en
                      vez de dejar la lista corta sin explicación. */}
                  {episodeError && (
                    <div className="mb-6 rounded-2xl bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg px-4 py-3 text-center text-sm text-red-200 mx-2 sm:mx-0">
                      {t(episodeError)}
                    </div>
                  )}

                  {settled && visibleItems.length === 0 ? (
                    <div className="py-24 text-center border border-dashed border-zinc-800 rounded-3xl bg-zinc-900/20">
                      <LayoutList className="w-16 h-16 text-zinc-800 mx-auto mb-4" />
                      <p className="text-zinc-500 font-medium">
                        {query
                          ? t("No se encontraron resultados.")
                          : dayFilter
                            ? t("Ese día no tiene nada.")
                            : activeAdvancedFilters.length
                              ? t("No se encontraron resultados.")
                              : t("No hay nada de ese tipo en este periodo.")}
                      </p>
                      {dayFilter && !query ? (
                        <button
                          type="button"
                          onClick={clearSelectedDay}
                          className="mt-4 text-yellow-500 text-sm font-bold hover:underline"
                        >
                          {mode === "agenda" ? t("Ver todo") : t("Ver todo el mes")}
                        </button>
                      ) : query ? (
                        <button
                          type="button"
                          onClick={() => setQuery("")}
                          className="mt-4 text-yellow-500 text-sm font-bold hover:underline"
                        >
                          {t("Limpiar búsqueda")}
                        </button>
                      ) : typeFilter === "all" ? null : (
                        <button
                          type="button"
                          onClick={() => setTypeFilter("all")}
                          className="mt-4 text-yellow-500 text-sm font-bold hover:underline"
                        >
                          {t("Ver todo")}
                        </button>
                      )}
                      {activeAdvancedFilters.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setAdvancedFilters(createDefaultAdvancedFilters())}
                          className="mt-4 ml-4 text-yellow-500 text-sm font-bold hover:underline"
                        >
                          {t("Quitar filtros avanzados")}
                        </button>
                      )}
                    </div>
                  ) : isWeekView ? (
                    <div className="px-2 sm:px-0">
                      <WeekCalendarView
                        weeks={weeks}
                        accent="yellow"
                        todayKey={todayKey}
                        selectedDay={selectedDay}
                        // El salto espera a las dos fuentes de ESTA ventana: con las
                        // semanas aún vacías, su contenido lo desplazaría al llegar.
                        // `settled` no basta: sigue a true en el primer render del
                        // tramo nuevo.
                        scrollTarget={
                          moviesWindow === windowKey && episodesWindow === windowKey
                            ? weekScrollTarget
                            : null
                        }
                        onVisibleWeekChange={handleVisibleWeek}
                        // La semana contigua: hacia atrás es la última del tramo.
                        onEdge={(direction) =>
                          shiftWeeks(
                            direction,
                            direction < 0 ? addDays(dateRange.start, -7) : null,
                          )
                        }
                        renderMonthHeader={renderWeekMonthHeader}
                        renderCard={renderWeekCard}
                      />
                      <nav
                        aria-label={t("Cambiar de semanas")}
                        className="mt-10 flex justify-between gap-3"
                      >
                        <button
                          type="button"
                          onClick={() => shiftWeeks(-1)}
                          className="flex h-11 items-center gap-2 rounded-2xl bg-white/5 px-4 text-sm font-bold text-zinc-200 transition-colors hover:bg-white/10"
                        >
                          <ChevronLeft className="h-4 w-4" /> {t("Anteriores")}
                        </button>
                        <button
                          type="button"
                          onClick={() => shiftWeeks(1)}
                          className="flex h-11 items-center gap-2 rounded-2xl bg-white/5 px-4 text-sm font-bold text-zinc-200 transition-colors hover:bg-white/10"
                        >
                          {t("Siguientes")} <ChevronRight className="h-4 w-4" />
                        </button>
                      </nav>
                    </div>
                  ) : isAgenda ? (
                    <div className="space-y-12 px-2 sm:px-0">
                      {renderedAgenda.map((section, sectionIndex) => (
                        <AgendaSection
                          key={section.key}
                          section={section}
                          cardView={cardView}
                          baseIndex={cardOrder.offsets[sectionIndex] ?? 0}
                          total={cardOrder.total}
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="space-y-8 px-2 sm:px-0">
                      {renderedGroups.map((group, groupIndex) => {
                        // Índice global de la primera tarjeta del grupo, para que
                        // la cascada de entrada no se reinicie en cada cabecera.
                        const baseIndex = cardOrder.offsets[groupIndex] ?? 0;

                        return (
                          <div key={group.key}>
                            <CalendarGroupHeader
                              title={formatGroupHeader(group.date, dayFilter ? "day" : groupBy)}
                              count={group.count}
                            />

                            <CalendarCardGrid
                              items={group.items}
                              cardView={cardView}
                              baseIndex={baseIndex}
                              total={cardOrder.total}
                            />
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Derecha: el calendario del mes, en el listado y en las semanas.
                Sin sitio para la columna, el mismo panel se abre desde la barra. */}
            <div
              className={`sv-history-calendar space-y-6 sticky ${GROUP_STICKY_TOP_CLASS}${
                isBackNav ? "" : " sv-section-aside-in"
              }`}
            >
              <CalendarSidePanel
                monthDate={panelMonth}
                onPrev={() => setPanelMonth((d) => subMonths(d, 1))}
                onNext={() => setPanelMonth((d) => addMonths(d, 1))}
                countsByDay={monthCounts}
                selectedYmd={selectedDay}
                onSelectDay={goToDay}
                onShowMonth={showPanelMonth}
                onClearDay={clearSelectedDay}
                loading={monthCountsLoading}
                visibleWeek={visibleWeek}
                calendarView={isWeekView}
                onToggleWeekView={toggleWeekView}
              />
            </div>
          </div>
        </div>
      </div>

      <CalendarDrawer
        open={mobileCalendarOpen}
        onClose={() => setMobileCalendarOpen(false)}
        accent="yellow"
      >
        <CalendarSidePanel
          monthDate={panelMonth}
          onPrev={() => setPanelMonth((d) => subMonths(d, 1))}
          onNext={() => setPanelMonth((d) => addMonths(d, 1))}
          countsByDay={monthCounts}
          selectedYmd={selectedDay}
          onSelectDay={(date) => {
            goToDay(date);
            closeCalendarOnPhone();
          }}
          onShowMonth={() => {
            showPanelMonth();
            closeCalendarOnPhone();
          }}
          onClearDay={() => {
            clearSelectedDay();
            closeCalendarOnPhone();
          }}
          loading={monthCountsLoading}
          visibleWeek={visibleWeek}
          calendarView={isWeekView}
          onToggleWeekView={() => {
            toggleWeekView();
            setMobileCalendarOpen(false);
          }}
          bare
        />
      </CalendarDrawer>
    </div>
    </CardEntryContext.Provider>
  );
}
