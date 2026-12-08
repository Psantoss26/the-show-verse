"use client";
import {
  LIQUID_GLASS_BAR,
  LIQUID_GLASS_BAR_FLAT,
  LIQUID_GLASS_PANEL,
  LIQUID_GLASS_SURFACE,
} from "@/lib/ui/liquidGlass";
import LiquidGlassOpticalLayers from "@/components/ui/LiquidGlassOpticalLayers";
import OptimizedImage from "@/components/ui/OptimizedImage";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import {
  getPeekHandoffPathname,
  subscribePeekHandoff,
} from "@/lib/navigation/peekHandoff";
import { usePathname } from "next/navigation";
import { useRouter } from "@/lib/offline/useOfflineRouter";
import { isHistoryNavigation } from "@/lib/navigation/historyNavigation";
import { createPortal } from "react-dom";
import {
  MOBILE_SEARCH_BAR,
  MOBILE_SEARCH_DROPDOWN,
  MOBILE_SEARCH_ENTER_S,
  MOBILE_SEARCH_FOCUS_DELAY_MS,
  MOBILE_SEARCH_VEIL,
} from "@/lib/ui/mobileSearchMotion";
import "@/app/globals.css";
import { useAuth } from "@/context/AuthContext";
import UserAvatar, { UserAvatarBoot } from "@/components/auth/UserAvatar";
import Avatar from "@/components/ui/Avatar";
import { useTranslation } from "@/lib/i18n";
import { AnimatePresence, motion, useIsPresent } from "framer-motion";
import { mobileDrawerPanel, mobileDrawerVeil } from "@/lib/motion/drawerMotion";
import {
  FilmIcon,
  TvIcon,
  CalendarDaysIcon,
  Heart,
  Bookmark,
  ListVideo,
  Search as SearchIcon,
  X as XIcon,
  HomeIcon,
  Compass,
  Play,
  CheckCircle2,
  MonitorPlay,
  Eye,
  FolderKanban,
  History,
  Trash2,
  Users,
  Check,
  SlidersHorizontal,
  UserRoundSearch,
  UserRound,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Sparkles,
  Menu,
  PartyPopper,
} from "lucide-react";
import NetflixSyncListener from "@/components/integrations/NetflixSyncListener";
import AlertsMenu, { AlertsMenuBoot } from "@/components/notifications/AlertsMenu";
import TodayNavbarEntry from "@/components/today/TodayNavbarEntry";
import OfflineBanner from "@/components/pwa/OfflineBanner";
import useBodyScrollLock from "@/hooks/useBodyScrollLock";
import useActionModalMotion from "@/hooks/useActionModalMotion";
import useHeldWhileOpen from "@/hooks/useHeldWhileOpen";
import {
  LIGHT_BACKDROP_LUMINANCE,
  measureBackdropLuminance,
} from "@/lib/ui/backdropLuminance";
import MobileOptionsSheet, {
  SheetOption,
  SheetOptionGroup,
} from "@/components/ui/MobileOptionsSheet";
import { useAppPullToRefreshLock } from "@/lib/android/appBridge";
import { fuzzySimilarity, tokenFuzzyMatches } from "@/lib/search/fuzzy";
import {
  isEmptySearchResult,
  isWeakSearchResultSet,
  searchReachScore,
  withoutEmptySearchResults,
} from "@/lib/search/ranking";
import {
  addSearchHistory,
  clearSearchHistory,
  readSearchHistory,
  removeSearchHistory,
} from "@/lib/search/history";
import {
  getPrimarySearchTitle,
  getTitleCandidates,
  normalizeSearchText,
} from "@/lib/search/titleMatching";
import { getMobileBottomNavItems, hidesAppNavigation, showsDesktopSideNav } from "@/lib/ui/mobileBottomNav";

// Búsqueda tolerante a erratas: por debajo de esta longitud de consulta el fuzzy
// es ruido (todo "se parece"), así que se mantiene el comportamiento por substring.
// Destinos del desplegable del PERFIL. Siguen el mismo orden que el subconjunto
// equivalente del menú móvil/tablet; las recomendaciones y la IA quedan al final
// como un bloque separado.
// `tone` es el color YA establecido de cada sección: el mismo que usan sus
// iconos en el menú móvil y en la barra inferior. No se inventa uno nuevo aquí
// para que una sección se reconozca por su color en todas partes. Que
// Recomendaciones, En Progreso e Historial compartan el verde es intencionado:
// es así en las otras dos superficies.
const PROFILE_MENU_GROUPS = [
  [
    { href: "/in-progress", label: "En Progreso", Icon: Play, tone: "text-emerald-400" },
    { href: "/completed", label: "Completadas", Icon: CheckCircle2, tone: "text-emerald-400" },
    { href: "/history", label: "Historial", Icon: History, tone: "text-emerald-400" },
    { href: "/continue-watching", label: "Continuar viendo", Icon: MonitorPlay, tone: "text-emerald-400" },
  ],
  [
    { href: "/favorites", label: "Favoritas", Icon: Heart, tone: "text-red-400" },
    { href: "/watchlist", label: "Pendientes", Icon: Bookmark, tone: "text-sky-400" },
  ],
  [
    { href: "/social", label: "Social", Icon: Users, tone: "text-pink-400" },
    { href: "/lists", label: "Listas", Icon: ListVideo, tone: "text-purple-400" },
    { href: "/calendar", label: "Calendario", Icon: CalendarDaysIcon, tone: "text-amber-400" },
  ],
];

const MOBILE_BOTTOM_NAV_ICONS = {
  home: HomeIcon,
  movies: FilmIcon,
  series: TvIcon,
  discover: Compass,
  library: FolderKanban,
  social: Users,
  lists: ListVideo,
  "in-progress": Play,
  history: Eye,
  favorites: Heart,
  watchlist: Bookmark,
  calendar: CalendarDaysIcon,
  recap: PartyPopper,
};

// Lo que dura la salida de la barra lateral de escritorio antes de desmontarse
// (la transición de `.sv-desktop-side-nav` en globals.css, con margen).
const DESKTOP_SIDE_NAV_EXIT_MS = 320;

const MOBILE_BOTTOM_NAV_ACTIVE_ICON_CLASSES = {
  "in-progress": "fill-emerald-400 text-emerald-300",
  history: "fill-emerald-400/25",
  favorites: "fill-red-400 text-red-400",
  watchlist: "fill-sky-400 text-sky-300",
};

const FUZZY_MIN_QUERY_LEN = 4;
// Similitud mínima [0,1] para dar puntos fuzzy (~1-2 letras de diferencia).
const FUZZY_MIN_SIMILARITY = 0.7;
// Prefix-fallback: TMDB NO tolera erratas, pero SÍ busca por prefijo. Si una
// consulta (≥ esta longitud) no devuelve nada, se reintenta con un prefijo
// recortado (la errata suele ir al final) y el fuzzy re-rankea el resultado real.
const SEARCH_FALLBACK_MIN_LEN = 5;
// Resultados por página del desplegable. Las flechas del pie recorren las
// siguientes páginas y, al agotar lo ya cargado, piden más a TMDb.
const SEARCH_RESULTS_PAGE_SIZE = 8;
// Páginas de TMDb que la búsqueda inicial ya trae de cada endpoint; la carga
// incremental continúa a partir de la siguiente.
// Solo la primera página de cada tipo al escribir: TMDb ya ordena por
// relevancia y popularidad, así que lo representativo llega en ella. Antes se
// pedía también la 2 y `/search/multi` (16 peticiones por búsqueda, ahora 8);
// el resto llega con «Más resultados».
const SEARCH_INITIAL_TMDB_PAGES = {
  "/search/movie": 1,
  "/search/tv": 1,
  "/search/person": 1,
  "/search/collection": 1,
};
// Endpoints que se siguen paginando para cada filtro. `/search/multi` no hace
// falta: sus resultados ya salen de los tres primeros.
const SEARCH_MORE_ENDPOINTS = {
  all: ["/search/movie", "/search/tv", "/search/person"],
  movies: ["/search/movie"],
  series: ["/search/tv"],
  people: ["/search/person"],
  collections: ["/search/collection"],
  users: [],
};
// Relevancia mínima de título (fuzzy) para conservar un candidato del fallback,
// y así no colar ruido del prefijo corto (que puede devolver cientos de títulos).
const FALLBACK_TITLE_MIN_SIMILARITY = 0.6;
const SEARCH_LANGUAGES = ["es-ES", "en-US"];
const SEARCH_FILTER_OPTIONS = [
  {
    id: "all",
    labelKey: "search_filter_all",
    fallbackLabel: "Todo",
    Icon: SlidersHorizontal,
  },
  {
    id: "movies",
    labelKey: "search_filter_movies",
    fallbackLabel: "Películas",
    Icon: FilmIcon,
  },
  {
    id: "series",
    labelKey: "search_filter_series",
    fallbackLabel: "Series",
    Icon: TvIcon,
  },
  {
    id: "collections",
    labelKey: "search_filter_collections",
    fallbackLabel: "Colecciones",
    Icon: FolderKanban,
  },
  {
    id: "users",
    labelKey: "search_filter_users",
    fallbackLabel: "Usuarios",
    Icon: Users,
  },
  {
    id: "people",
    labelKey: "search_filter_people",
    fallbackLabel: "Actores y directores",
    Icon: UserRoundSearch,
  },
];

// ZONA DE ACTUACION MAS AMPLIA. Antes el area util era la del avatar mas una
// flecha diminuta: para abrir el menu habia que apuntar. Con relleno propio el
// boton pasa a ~52x44px, se ilumina al pasar por encima —asi se lee como
// pulsable— y el margen negativo evita que ese relleno desplace al avatar.
//
// Lo comparte el marcador que ocupa su sitio mientras arranca la sesion: si el
// recuadro cambia, cambian los dos y la recarga no mueve nada de sitio.
// Overlay de búsqueda móvil: entrada con desaceleración larga (la misma curva
// que el resto de la navbar) y salida más corta que acelera al irse.

const PROFILE_TRIGGER_SHELL =
  "-mr-1.5 flex items-center gap-2 rounded-full py-1 pl-1 pr-2";

// La flecha del menú de perfil lleva el MISMO trazo que los iconos de Buscar y
// Alertas (blanco + sombra oscura). En gris claro y sin sombra desaparecía
// sobre fondos claros (backdrops luminosos de las fichas).
const PROFILE_TRIGGER_CHEVRON =
  "h-[18px] w-[18px] shrink-0 text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]";

function isActorOrDirector(item) {
  return ["Acting", "Directing"].includes(item?.known_for_department);
}

function normalizeUserSearchResult(user) {
  if (!user?.username) return null;
  return {
    ...user,
    id: user.id || user.username,
    media_type: "user",
    title: user.displayName || user.username,
  };
}

function scoreSearchResult(item, normalizedQuery) {
  const titles = getTitleCandidates(item);
  if (!titles.length || !normalizedQuery) return 0;

  const queryTokens = normalizedQuery.split(" ").filter(Boolean);
  let bestTitleScore = 0;

  for (const candidate of titles) {
    const title = normalizeSearchText(candidate);
    if (!title) continue;

    let titleScore = 0;
    if (title === normalizedQuery) titleScore += 10000;
    else if (title.startsWith(normalizedQuery)) titleScore += 7000;
    // Palabra entera dentro del título («nolan» en «christopher nolan») vale
    // casi como empezar por ella; un trozo suelto de palabra, menos.
    else if (` ${title} `.includes(` ${normalizedQuery} `)) titleScore += 6500;
    else if (title.includes(normalizedQuery)) titleScore += 5000;
    else if (normalizedQuery.length >= FUZZY_MIN_QUERY_LEN) {
      // Sin coincidencia por substring: puntuación tolerante a erratas para que
      // un título en cualquiera de los dos idiomas siga apareciendo arriba.
      const sim = fuzzySimilarity(normalizedQuery, title);
      if (sim >= FUZZY_MIN_SIMILARITY) titleScore += sim * 5000;
    }

    const titleTokens = title.split(" ").filter(Boolean);
    const matchedTokens = queryTokens.filter((token) =>
      token.length >= FUZZY_MIN_QUERY_LEN
        ? tokenFuzzyMatches(token, titleTokens)
        : title.includes(token),
    );
    if (queryTokens.length) {
      titleScore += (matchedTokens.length / queryTokens.length) * 3000;
    }

    bestTitleScore = Math.max(bestTitleScore, titleScore);
  }

  // Votos y popularidad (ver `searchReachScore`): sin ellos, la coincidencia
  // exacta de un título vacío ganaba a uno conocido que empieza por la consulta.
  return bestTitleScore + searchReachScore(item);
}

function normalizeSearchResult(item, fallbackMediaType = null) {
  if (!item?.id) return null;
  const mediaType = item.media_type || fallbackMediaType;
  if (!["movie", "tv", "person"].includes(mediaType)) return null;
  return { ...item, media_type: mediaType };
}

function addLocalizedSearchTitles(item) {
  if (!item?._search_language) return item;
  const lang = item._search_language.startsWith("en")
    ? "en"
    : item._search_language.startsWith("es")
      ? "es"
      : "";
  if (!lang) return item;
  return {
    ...item,
    [`title_${lang}`]: item.title || item[`title_${lang}`],
    [`name_${lang}`]: item.name || item[`name_${lang}`],
  };
}

function dedupeSearchResults(results) {
  const seen = new Set();
  const byKey = new Map();
  const out = [];
  for (const item of results) {
    const normalized = addLocalizedSearchTitles(normalizeSearchResult(item));
    if (!normalized) continue;
    const key = `${normalized.media_type}:${normalized.id}`;
    if (seen.has(key)) {
      const existing = byKey.get(key);
      for (const field of [
        "title_es",
        "name_es",
        "title_en",
        "name_en",
        "original_title",
        "original_name",
      ]) {
        if (!existing[field] && normalized[field]) {
          existing[field] = normalized[field];
        }
      }
      continue;
    }
    seen.add(key);
    byKey.set(key, normalized);
    out.push(normalized);
  }
  return out;
}

/**
 * Una página de un endpoint de búsqueda de TMDb en todos los idiomas de
 * búsqueda. Cada resultado lleva `_search_language` para el emparejado de
 * títulos, igual que en la búsqueda inicial.
 */
// Portada de un resultado del desplegable (la misma URL que pinta la fila).
// Sin portada no hay URL: la fila pinta un hueco del mismo tamaño (antes pedía
// `/default-poster.png`, que no existe; la imagen rota medía 0 px y la fila
// encogía al llegar el error).
const searchPosterSrc = (item) => {
  const path = item.poster_path || item.profile_path;
  return path ? `https://image.tmdb.org/t/p/w92${path}` : null;
};

// Descarga y decodifica las portadas de una página de resultados antes de
// enseñarla. Con tope: una portada lenta no retiene el cambio de página.
const SEARCH_PAGE_PRELOAD_MAX_MS = 250;
function preloadSearchPosters(items) {
  const loads = items
    .map((item) => (item.media_type === "user" ? null : searchPosterSrc(item)))
    .filter(Boolean)
    .map((src) => {
      const img = new Image();
      img.src = src;
      return img.decode().catch(() => {});
    });
  if (loads.length === 0) return Promise.resolve();
  return Promise.race([
    Promise.all(loads),
    new Promise((resolve) => setTimeout(resolve, SEARCH_PAGE_PRELOAD_MAX_MS)),
  ]);
}

async function fetchTmdbSearchPage(path, query, page, signal) {
  const apiKey = process.env.NEXT_PUBLIC_TMDB_API_KEY;
  const payloads = await Promise.all(
    SEARCH_LANGUAGES.map(async (language) => {
      const params = new URLSearchParams({
        api_key: apiKey || "",
        language,
        query,
        page: String(page),
        include_adult: "false",
      });
      const res = await fetch(
        `https://api.themoviedb.org/3${path}?${params.toString()}`,
        { signal },
      );
      if (!res.ok) return { language, payload: { results: [] } };
      return { language, payload: await res.json() };
    }),
  );
  return {
    totalPages: Math.max(
      0,
      ...payloads.map(({ payload }) => Number(payload?.total_pages) || 0),
    ),
    items: payloads.flatMap(({ language, payload }) =>
      (payload?.results || []).map((item) => ({
        ...item,
        _search_language: language,
      })),
    ),
  };
}

function searchResultKey(item) {
  return `${item?.media_type}:${item?.id}`;
}

/* ====================================================================
 * Componente de Búsqueda Reutilizable (Lógica y UI)
 * ==================================================================== */
function SearchBar({
  onResultClick,
  isMobile = false,
  formClassName = "",
  autoFocus = false,
  onEscape,
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [completedSearch, setCompletedSearch] = useState(null);
  const [searchHistory, setSearchHistory] = useState([]);
  const [activeFilter, setActiveFilter] = useState("all");
  const [showFilterMenu, setShowFilterMenu] = useState(false);
  const searchRef = useRef(null);
  const dropdownRef = useRef(null);
  const filterButtonRef = useRef(null);
  const filterMenuRef = useRef(null);
  const inputRef = useRef(null);
  const dropdownId = useId();
  const filterMenuId = useId();
  const [showCollection, setShowCollection] = useState(false);
  const [portalHostReady, setPortalHostReady] = useState(false);
  const [dropdownPosition, setDropdownPosition] = useState(null);
  const [historyMaxHeight, setHistoryMaxHeight] = useState(null);
  const [filterMenuPosition, setFilterMenuPosition] = useState(null);
  const pendingCollectionRef = useRef(null); // colección precargada lista para mostrar
  // Paginación del desplegable.
  const [resultsPage, setResultsPage] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [remoteHasMore, setRemoteHasMore] = useState(false);
  const resultsScrollRef = useRef(null);
  const resultsListRef = useRef(null);
  // Cambio de página pedido con las flechas: sentido y alto del panel antes del
  // cambio, para animar el relevo (ver el efecto de `resultsPage`).
  const pageSwapRef = useRef(null);
  const pageSwapTokenRef = useRef(0);
  // MÓVIL: tantos resultados por página como QUEPAN en pantalla, para que el
  // desplegable se vea entero —con el selector de página al pie— sin tener que
  // hacer scroll. En escritorio se mantienen 8 (ver `SEARCH_RESULTS_PAGE_SIZE`).
  const [mobilePageSize, setMobilePageSize] = useState(
    SEARCH_RESULTS_PAGE_SIZE,
  );
  const mobilePageSizeRef = useRef(SEARCH_RESULTS_PAGE_SIZE);
  const resultsPageSize = isMobile ? mobilePageSize : SEARCH_RESULTS_PAGE_SIZE;
  // Estado de la paginación remota de la búsqueda en curso: consulta, filtro y
  // siguiente página de cada endpoint. `key` identifica la búsqueda para
  // descartar cargas que lleguen después de cambiar de consulta o de filtro.
  const remoteSearchRef = useRef(null);
  const loadMoreAbortRef = useRef(null);
  // Resultados ya mostrados, para saber qué trae de NUEVO cada carga.
  const resultsRef = useRef(results);
  useEffect(() => {
    resultsRef.current = results;
  }, [results]);
  const activeFilterOption =
    SEARCH_FILTER_OPTIONS.find((option) => option.id === activeFilter) ||
    SEARCH_FILTER_OPTIONS[0];
  const ActiveFilterIcon = activeFilterOption.Icon;
  const translatedFilterOptions = SEARCH_FILTER_OPTIONS.map((option) => ({
    ...option,
    label: t(option.labelKey, option.fallbackLabel),
  }));

  useEffect(() => {
    setPortalHostReady(true);
  }, []);

  // Al cerrar el overlay móvil, la barra sigue montada mientras dura su salida
  // (AnimatePresence) y sus desplegables, que van en portal, no se enteraban:
  // se quedaban quietos y desaparecían de golpe al final. Con `isPresent` se
  // repliegan A LA VEZ que la barra. Fuera de un AnimatePresence es siempre
  // true (escritorio y tablet).
  const isPresent = useIsPresent();

  // Al empezar la salida se suelta el foco: el teclado baja a la vez que la
  // barra en vez de quedarse hasta desmontarla y redimensionar la vista de golpe.
  useEffect(() => {
    if (isMobile && !isPresent) inputRef.current?.blur();
  }, [isMobile, isPresent]);

  useEffect(() => {
    if (isMobile) {
      const timer = setTimeout(() => {
        inputRef.current?.focus();
      }, MOBILE_SEARCH_FOCUS_DELAY_MS);
      return () => clearTimeout(timer);
    }
  }, [isMobile]);

  // Activar colección tras 600ms de pausa
  useEffect(() => {
    setShowCollection(false);
    if (!query.trim()) return;
    const t = setTimeout(() => setShowCollection(true), 600);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => {
    const handler = (e) => {
      if (
        searchRef.current &&
        !searchRef.current.contains(e.target) &&
        !dropdownRef.current?.contains(e.target) &&
        !filterMenuRef.current?.contains(e.target) &&
        // La hoja de filtros del móvil va en su propio portal.
        !(e.target instanceof Element && e.target.closest("[data-mobile-options-sheet]")) &&
        // Ni la vista previa de pulsación larga (o un modal abierto desde
        // ella): en el móvil, tocar su fondo para cerrarla emite un
        // `mousedown` de compatibilidad que cerraba los resultados de detrás.
        !(e.target instanceof Element && e.target.closest("[data-detail-modal-layer], [aria-modal=\"true\"]"))
      ) {
        setShowDropdown(false);
        setShowFilterMenu(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  useLayoutEffect(() => {
    if (!showDropdown || !searchRef.current) {
      setDropdownPosition(null);
      return undefined;
    }

    let frameId = 0;
    const updatePosition = () => {
      frameId = 0;
      const rect = searchRef.current?.getBoundingClientRect();
      if (!rect) return;

      const next = {
        top: rect.bottom + (isMobile ? 16 : 8),
        left: rect.left,
        width: rect.width,
      };
      setDropdownPosition((current) =>
        current &&
        current.top === next.top &&
        current.left === next.left &&
        current.width === next.width
          ? current
          : next,
      );
    };
    const schedulePositionUpdate = () => {
      if (!frameId) frameId = window.requestAnimationFrame(updatePosition);
    };

    updatePosition();
    // MÓVIL: la barra ENTRA con un transform (baja desde arriba) y el foco
    // abre el desplegable a mitad de esa entrada. El transform no dispara ni el
    // ResizeObserver ni resize/scroll, así que el panel se quedaba colocado
    // donde estaba la barra en ese instante. Se sigue fotograma a fotograma
    // mientras dura la entrada.
    let seguimientoId = 0;
    if (isMobile) {
      const hasta = performance.now() + MOBILE_SEARCH_ENTER_S * 1000 + 80;
      const seguir = () => {
        updatePosition();
        if (performance.now() < hasta) seguimientoId = window.requestAnimationFrame(seguir);
      };
      seguimientoId = window.requestAnimationFrame(seguir);
    }
    // El desplegable copia el ANCHO de la barra, y en escritorio la barra se
    // ensancha con una animacion de 300ms al desplegarse. Con solo resize/scroll
    // la medida se tomaba a mitad de esa transicion y el panel quedaba mas
    // estrecho que la barra. Un ResizeObserver lo sigue fotograma a fotograma.
    let observador = null;
    if (typeof ResizeObserver !== "undefined" && searchRef.current) {
      observador = new ResizeObserver(schedulePositionUpdate);
      observador.observe(searchRef.current);
    }
    window.addEventListener("resize", schedulePositionUpdate);
    window.addEventListener("scroll", schedulePositionUpdate, true);
    return () => {
      window.cancelAnimationFrame(frameId);
      window.cancelAnimationFrame(seguimientoId);
      observador?.disconnect();
      window.removeEventListener("resize", schedulePositionUpdate);
      window.removeEventListener("scroll", schedulePositionUpdate, true);
    };
  }, [showDropdown, isMobile]);

  // MÓVIL: cuántos resultados caben entre el borde superior del desplegable y
  // el inferior de la pantalla VISIBLE (con el teclado abierto, `visualViewport`
  // es más bajo que la ventana), descontando el selector de página del pie.
  // Se mide la altura REAL de una fila ya pintada, así que sigue a la fuente y
  // al zoom del sistema.
  // MÓVIL, búsquedas recientes: el panel crece hasta el borde inferior de la
  // pantalla VISIBLE (con teclado, `visualViewport` es más bajo) dejando el
  // mismo margen que los resultados. Con el tope fijo de `100dvh` la parte de
  // abajo quedaba detrás del teclado y no había forma de llegar a ella.
  useLayoutEffect(() => {
    if (!isMobile || !showDropdown || !dropdownPosition || query.trim()) {
      setHistoryMaxHeight(null);
      return undefined;
    }
    let frameId = 0;
    const measure = () => {
      frameId = 0;
      const viewport = window.visualViewport;
      const visibleBottom = viewport
        ? viewport.offsetTop + viewport.height
        : window.innerHeight;
      const visibleHeight = viewport ? viewport.height : window.innerHeight;
      const next = Math.max(
        160,
        Math.round(
          visibleBottom - dropdownPosition.top - Math.max(32, visibleHeight * 0.04),
        ),
      );
      setHistoryMaxHeight((current) => (current === next ? current : next));
    };
    const schedule = () => {
      if (!frameId) frameId = window.requestAnimationFrame(measure);
    };
    measure();
    window.visualViewport?.addEventListener("resize", schedule);
    window.addEventListener("resize", schedule);
    return () => {
      if (frameId) window.cancelAnimationFrame(frameId);
      window.visualViewport?.removeEventListener("resize", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [isMobile, showDropdown, dropdownPosition, query]);

  useLayoutEffect(() => {
    if (!isMobile || !showDropdown || !dropdownPosition || !query.trim()) {
      return undefined;
    }
    if (typeof window === "undefined") return undefined;

    // Pie con el selector (botones de 36px + relleno + borde) y relleno de la
    // lista.
    const FOOTER_PX = 50;
    const LIST_PADDING_PX = 16;
    // MARGEN INFERIOR: el desplegable no debe llegar al borde de la pantalla.
    // Con 16px se quedaba pegado abajo; ahora se reservan al menos 48px (o el
    // 6% del alto visible, lo que sea mayor) más la zona segura del sistema
    // (la barra de gestos del teléfono), que `env()` solo expone desde CSS.
    const MIN_SCREEN_MARGIN_PX = 48;
    const SCREEN_MARGIN_RATIO = 0.06;
    const readSafeAreaBottom = () => {
      const probe = document.createElement("div");
      probe.style.cssText =
        "position:fixed;visibility:hidden;pointer-events:none;padding-bottom:var(--sv-safe-bottom,0px)";
      document.body.appendChild(probe);
      const value = Number.parseFloat(getComputedStyle(probe).paddingBottom) || 0;
      probe.remove();
      return value;
    };
    const safeAreaBottom = readSafeAreaBottom();

    let frameId = 0;
    const measure = () => {
      frameId = 0;
      const row = resultsListRef.current?.firstElementChild;
      const rowHeight = row?.getBoundingClientRect().height || 88;
      const viewport = window.visualViewport;
      const visibleBottom = viewport
        ? viewport.offsetTop + viewport.height
        : window.innerHeight;
      const visibleHeight = viewport ? viewport.height : window.innerHeight;
      const screenMargin =
        Math.max(MIN_SCREEN_MARGIN_PX, visibleHeight * SCREEN_MARGIN_RATIO) +
        safeAreaBottom;
      const available =
        visibleBottom -
        dropdownPosition.top -
        FOOTER_PX -
        LIST_PADDING_PX -
        screenMargin;
      const next = Math.max(1, Math.min(20, Math.floor(available / rowHeight)));
      const current = mobilePageSizeRef.current;
      if (current === next) return;
      mobilePageSizeRef.current = next;
      setMobilePageSize(next);
      // Se conserva a la vista el primer resultado de la página actual.
      setResultsPage((page) => Math.floor((page * current) / next));
    };
    const schedule = () => {
      if (!frameId) frameId = window.requestAnimationFrame(measure);
    };

    measure();
    window.visualViewport?.addEventListener("resize", schedule);
    window.addEventListener("resize", schedule);
    return () => {
      if (frameId) window.cancelAnimationFrame(frameId);
      window.visualViewport?.removeEventListener("resize", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [isMobile, showDropdown, dropdownPosition, query, results.length]);

  useLayoutEffect(() => {
    if (
      isMobile ||
      !showFilterMenu ||
      !filterButtonRef.current ||
      !searchRef.current
    ) {
      setFilterMenuPosition(null);
      return undefined;
    }

    let frameId = 0;
    const updatePosition = () => {
      frameId = 0;
      const filterBtnRect = filterButtonRef.current?.getBoundingClientRect();
      const searchRect = searchRef.current?.getBoundingClientRect();
      if (!filterBtnRect || !searchRect) return;

      const viewportPadding = 16;
      const width = Math.min(272, window.innerWidth - viewportPadding * 2);
      const left = Math.min(
        window.innerWidth - width - viewportPadding,
        Math.max(viewportPadding, filterBtnRect.right - width),
      );
      const next = {
        top: searchRect.bottom + (isMobile ? 16 : 8),
        left,
        width,
      };

      setFilterMenuPosition((current) =>
        current &&
        current.top === next.top &&
        current.left === next.left &&
        current.width === next.width
          ? current
          : next,
      );
    };
    const schedulePositionUpdate = () => {
      if (!frameId) frameId = window.requestAnimationFrame(updatePosition);
    };

    updatePosition();
    window.addEventListener("resize", schedulePositionUpdate);
    window.addEventListener("scroll", schedulePositionUpdate, true);
    return () => {
      window.cancelAnimationFrame(frameId);
      window.removeEventListener("resize", schedulePositionUpdate);
      window.removeEventListener("scroll", schedulePositionUpdate, true);
    };
  }, [showFilterMenu, isMobile]);

  const openSearchHistory = () => {
    const history = readSearchHistory();
    setSearchHistory(history);
    setShowDropdown(true);
  };

  // Búsqueda multi y colección en paralelo
  useEffect(() => {
    // Cualquier consulta o filtro nuevo vuelve a la primera página y cancela
    // la carga de más resultados de la búsqueda anterior.
    setResultsPage(0);
    setRemoteHasMore(false);
    setLoadingMore(false);
    remoteSearchRef.current = null;
    loadMoreAbortRef.current?.abort();
    loadMoreAbortRef.current = null;

    if (!query.trim()) {
      setResults([]);
      setCompletedSearch(null);
      if (inputRef.current === document.activeElement) {
        openSearchHistory();
      } else {
        setShowDropdown(false);
      }
      setIsSearching(false);
      pendingCollectionRef.current = null;
      return;
    }

    pendingCollectionRef.current = null;

    setIsSearching(true);
    setCompletedSearch(null);
    const apiKey = process.env.NEXT_PUBLIC_TMDB_API_KEY;
    const trimmedQuery = query.trim();
    const normalizedQuery = normalizeSearchText(trimmedQuery);
    const controller = new AbortController();

    const searchTimer = setTimeout(async () => {
      try {
        const fetchUserResults = async () => {
          try {
            const params = new URLSearchParams({
              q: trimmedQuery,
              limit: "12",
            });
            const response = await fetch(
              `/api/users/search?${params.toString()}`,
              {
                signal: controller.signal,
              },
            );
            if (!response.ok) return [];
            const payload = await response.json();
            return (payload.results || [])
              .map(normalizeUserSearchResult)
              .filter(Boolean);
          } catch (error) {
            if (error?.name === "AbortError") throw error;
            return [];
          }
        };

        if (activeFilter === "users") {
          const userResults = await fetchUserResults();
          setResults(userResults);
          setShowDropdown(true);
          setIsSearching(false);
          setCompletedSearch({ query: trimmedQuery, filter: activeFilter });
          return;
        }

        // Motor de fetch+ensamblado, reutilizable para la consulta original y para
        // el prefijo del fallback. El scoring es SIEMPRE contra la consulta original
        // normalizada, así el fuzzy elige el título correcto aunque hayamos buscado
        // por prefijo.
        const fetchAndAssemble = async (searchQuery) => {
          const buildSearchUrl = (path, page = 1, language = "es-ES") => {
            const params = new URLSearchParams({
              api_key: apiKey || "",
              language,
              query: searchQuery,
              page: String(page),
              include_adult: "false",
            });
            return `https://api.themoviedb.org/3${path}?${params.toString()}`;
          };

          const fetchJson = async (path, page = 1, language = "es-ES") => {
            const res = await fetch(buildSearchUrl(path, page, language), {
              signal: controller.signal,
            });
            if (!res.ok) return { results: [] };
            return res.json();
          };

          const totalPages = {};
          const fetchResults = async (path, page = 1) => {
            const payloads = await Promise.all(
              SEARCH_LANGUAGES.map((language) =>
                fetchJson(path, page, language).then((payload) => ({
                  language,
                  payload,
                })),
              ),
            );
            if (page === 1) {
              totalPages[path] = Math.max(
                0,
                ...payloads.map(
                  ({ payload }) => Number(payload?.total_pages) || 0,
                ),
              );
            }
            return payloads.flatMap(({ language, payload }) =>
              (payload.results || []).map((item) => ({
                ...item,
                _search_language: language,
              })),
            );
          };

          const [movieRaw, tvRaw, personRaw, collRaw] = await Promise.all([
            ["all", "movies"].includes(activeFilter)
              ? fetchResults("/search/movie")
              : Promise.resolve([]),
            ["all", "series"].includes(activeFilter)
              ? fetchResults("/search/tv")
              : Promise.resolve([]),
            ["all", "people"].includes(activeFilter)
              ? fetchResults("/search/person")
              : Promise.resolve([]),
            ["all", "collections"].includes(activeFilter)
              ? fetchResults("/search/collection")
              : Promise.resolve([]),
          ]);

          const movieResults = movieRaw
            .map((item) => normalizeSearchResult(item, "movie"))
            .filter(Boolean);
          const tvResults = tvRaw
            .map((item) => normalizeSearchResult(item, "tv"))
            .filter(Boolean);
          const personResults = personRaw
            .map((item) => normalizeSearchResult(item, "person"))
            .filter(Boolean);

          const items = withoutEmptySearchResults(
            dedupeSearchResults([
              ...movieResults,
              ...tvResults,
              ...personResults,
            ]),
          ).sort(
            (a, b) =>
              scoreSearchResult(b, normalizedQuery) -
                scoreSearchResult(a, normalizedQuery) ||
              (b.popularity || 0) - (a.popularity || 0),
          );

          const seenCollections = new Set();
          const collResults = collRaw
            .filter((collection) => {
              if (!collection?.id || seenCollections.has(collection.id)) {
                return false;
              }
              seenCollections.add(collection.id);
              return true;
            })
            .map((collection) => ({
              ...collection,
              media_type: "collection",
              title: collection.name,
            }));

          return { items, collResults, totalPages };
        };

        const userResultsPromise =
          activeFilter === "all" ? fetchUserResults() : Promise.resolve([]);
        let { items, collResults, totalPages } =
          await fetchAndAssemble(trimmedQuery);
        let usedPrefixFallback = false;
        if (activeFilter === "people") {
          items = items.filter(isActorOrDirector);
        }

        // Sin resultados y consulta con cuerpo: TMDB no tolera erratas pero SÍ busca
        // por prefijo. Reintentamos con un prefijo recortado (la errata suele ir al
        // final) y conservamos solo candidatos con relevancia fuzzy real respecto a
        // la consulta ORIGINAL (para no colar el ruido de un prefijo corto).
        //
        // También cuando lo que hay es todo desconocido (ningún título con
        // votos de verdad): con «interstelar» TMDb solo daba dos títulos
        // vacíos de nombre parecido y nunca se buscaba «Interstellar». En ese
        // caso lo del prefijo se SUMA a lo que había, y el orden decide.
        const weakResults = items.length > 0 && isWeakSearchResultSet(items);
        if (
          activeFilter !== "collections" &&
          (items.length === 0 || weakResults) &&
          normalizedQuery.length >= SEARCH_FALLBACK_MIN_LEN
        ) {
          const prefix = trimmedQuery
            .slice(0, Math.max(4, trimmedQuery.length - 2))
            .trim();
          if (prefix.length >= 4 && prefix !== trimmedQuery) {
            const alt = await fetchAndAssemble(prefix);
            const isRelevant = (it) => {
              const titles = getTitleCandidates(it)
                .map((title) => normalizeSearchText(title))
                .filter(Boolean);
              return titles.some((title) => {
                if (
                  title.includes(normalizedQuery) ||
                  title.startsWith(normalizedQuery)
                ) {
                  return true;
                }
                if (
                  fuzzySimilarity(normalizedQuery, title) >=
                  FALLBACK_TITLE_MIN_SIMILARITY
                ) {
                  return true;
                }
                const titleTokens = title.split(" ").filter(Boolean);
                return normalizedQuery
                  .split(" ")
                  .filter((tok) => tok.length >= FUZZY_MIN_QUERY_LEN)
                  .some((tok) => tokenFuzzyMatches(tok, titleTokens));
              });
            };
            const filtered = alt.items
              .filter(isRelevant)
              .filter(
                (item) =>
                  activeFilter !== "people" || isActorOrDirector(item),
              );
            if (filtered.length) {
              if (weakResults) {
                items = dedupeSearchResults([...items, ...filtered]).sort(
                  (a, b) =>
                    scoreSearchResult(b, normalizedQuery) -
                    scoreSearchResult(a, normalizedQuery),
                );
              } else {
                items = filtered;
                collResults = alt.collResults;
              }
              usedPrefixFallback = true;
            }
          }
        }

        const sortedCollections = collResults
          .slice()
          .sort(
            (a, b) =>
              scoreSearchResult(b, normalizedQuery) -
              scoreSearchResult(a, normalizedQuery),
          );
        const userResults = await userResultsPromise;

        let nextResults =
          activeFilter === "all"
            ? items.filter(
                (item) =>
                  item.media_type !== "person" || isActorOrDirector(item),
              )
            : items;
        if (activeFilter === "people") {
          nextResults = items.filter(isActorOrDirector);
        } else if (activeFilter === "collections") {
          nextResults = sortedCollections;
        } else if (activeFilter === "all" && userResults.length > 0) {
          const TOP_MULTI = 3;
          nextResults = [
            ...nextResults.slice(0, TOP_MULTI),
            ...userResults.slice(0, 2),
            ...nextResults.slice(TOP_MULTI),
          ];
        }

        // En el filtro general se conserva la inserción diferida de la mejor
        // colección para que no desplace los títulos más relevantes al escribir.
        pendingCollectionRef.current =
          activeFilter === "all" ? sortedCollections[0] || null : null;

        // Qué endpoints admiten más páginas. Con el fallback por prefijo no se
        // sigue paginando: sus resultados se filtran por parecido con la
        // consulta original y las páginas siguientes serían casi todo ruido.
        const moreEndpoints = usedPrefixFallback
          ? []
          : (SEARCH_MORE_ENDPOINTS[activeFilter] || [])
              .map((path) => ({
                path,
                nextPage: (SEARCH_INITIAL_TMDB_PAGES[path] || 1) + 1,
                totalPages: totalPages[path] || 0,
              }))
              .filter((endpoint) => endpoint.nextPage <= endpoint.totalPages);
        remoteSearchRef.current = {
          key: `${activeFilter}|${trimmedQuery}`,
          query: trimmedQuery,
          normalizedQuery,
          filter: activeFilter,
          endpoints: moreEndpoints,
        };
        setRemoteHasMore(moreEndpoints.length > 0);

        setResults(nextResults);
        setShowDropdown(true);
        setIsSearching(false);
        setCompletedSearch({ query: trimmedQuery, filter: activeFilter });
      } catch (err) {
        if (err?.name === "AbortError") return;
        console.error("Error en la búsqueda global:", err);
        setIsSearching(false);
        setCompletedSearch({ query: trimmedQuery, filter: activeFilter });
        setShowDropdown(true);
      }
    }, 300);

    return () => {
      clearTimeout(searchTimer);
      controller.abort();
    };
  }, [query, activeFilter]);

  // Insertar colección precargada instantáneamente cuando se activa
  useEffect(() => {
    if (
      activeFilter !== "all" ||
      !showCollection ||
      !pendingCollectionRef.current
    ) {
      return;
    }

    setResults((prev) => {
      if (prev.some((r) => r.media_type === "collection" && r.id === pendingCollectionRef.current.id)) return prev;
      const TOP_MULTI = 3;
      return [
        ...prev.slice(0, TOP_MULTI),
        pendingCollectionRef.current,
        ...prev.slice(TOP_MULTI),
      ];
    });
  }, [showCollection, activeFilter]);

  // Pide a TMDb la siguiente página de cada endpoint de la búsqueda en curso
  // y añade al final los resultados que aún no estaban. Devuelve cuántos ha
  // añadido. Si una página no trae nada nuevo (todo duplicado o filtrado)
  // sigue con la siguiente, hasta un máximo de rondas.
  const loadMoreResults = async () => {
    const remote = remoteSearchRef.current;
    if (!remote || remote.endpoints.length === 0) return 0;

    const controller = new AbortController();
    loadMoreAbortRef.current?.abort();
    loadMoreAbortRef.current = controller;
    const isCurrent = () =>
      remoteSearchRef.current?.key === remote.key && !controller.signal.aborted;

    setLoadingMore(true);
    try {
      for (let round = 0; round < 3 && remote.endpoints.length > 0; round += 1) {
        const pages = await Promise.all(
          remote.endpoints.map(async (endpoint) => ({
            endpoint,
            page: await fetchTmdbSearchPage(
              endpoint.path,
              remote.query,
              endpoint.nextPage,
              controller.signal,
            ),
          })),
        );
        if (!isCurrent()) return 0;

        const media = [];
        const collections = [];
        for (const { endpoint, page } of pages) {
          if (endpoint.path === "/search/collection") {
            collections.push(
              ...page.items.map((collection) => ({
                ...collection,
                media_type: "collection",
                title: collection.name,
              })),
            );
          } else {
            const fallbackType =
              endpoint.path === "/search/movie"
                ? "movie"
                : endpoint.path === "/search/tv"
                  ? "tv"
                  : "person";
            media.push(
              ...page.items
                .map((item) => normalizeSearchResult(item, fallbackType))
                .filter(Boolean),
            );
          }
          endpoint.nextPage += 1;
          if (page.totalPages) endpoint.totalPages = page.totalPages;
        }
        remote.endpoints = remote.endpoints.filter(
          (endpoint) => endpoint.nextPage <= endpoint.totalPages,
        );

        const seenCollections = new Set();
        const batch = [
          ...dedupeSearchResults(media).filter(
            (item) =>
              !isEmptySearchResult(item) &&
              (item.media_type !== "person" || isActorOrDirector(item)),
          ),
          ...collections.filter((collection) => {
            if (!collection?.id || seenCollections.has(collection.id)) {
              return false;
            }
            seenCollections.add(collection.id);
            return true;
          }),
        ].sort(
          (a, b) =>
            scoreSearchResult(b, remote.normalizedQuery) -
              scoreSearchResult(a, remote.normalizedQuery) ||
            (b.popularity || 0) - (a.popularity || 0),
        );

        const known = new Set(resultsRef.current.map(searchResultKey));
        const fresh = batch.filter((item) => !known.has(searchResultKey(item)));
        setRemoteHasMore(remote.endpoints.length > 0);
        if (fresh.length > 0) {
          resultsRef.current = [...resultsRef.current, ...fresh];
          setResults((prev) => {
            const prevKeys = new Set(prev.map(searchResultKey));
            const toAdd = fresh.filter(
              (item) => !prevKeys.has(searchResultKey(item)),
            );
            return toAdd.length ? [...prev, ...toAdd] : prev;
          });
          return fresh.length;
        }
      }
      setRemoteHasMore(remote.endpoints.length > 0);
      return 0;
    } catch (err) {
      if (err?.name !== "AbortError") {
        console.error("Error cargando más resultados de búsqueda:", err);
      }
      return 0;
    } finally {
      if (loadMoreAbortRef.current === controller) {
        loadMoreAbortRef.current = null;
        setLoadingMore(false);
      }
    }
  };

  const resultsPageCount = Math.max(
    1,
    Math.ceil(results.length / resultsPageSize),
  );
  const hasPrevResultsPage = resultsPage > 0;
  const hasNextResultsPage =
    resultsPage + 1 < resultsPageCount || remoteHasMore;

  // PASAR DE PÁGINA: antes la lista se cambiaba de golpe, con las portadas
  // nuevas vacías unos fotogramas y el panel encogiendo de un salto en la
  // última página. Ahora se precargan las portadas de la página de destino
  // (con un tope corto para no frenar la pulsación) y el relevo se anima.
  const goToResultsPage = async (nextPage) => {
    const token = ++pageSwapTokenRef.current;
    const pageItems = results.slice(
      nextPage * resultsPageSize,
      (nextPage + 1) * resultsPageSize,
    );
    await preloadSearchPosters(pageItems);
    if (token !== pageSwapTokenRef.current) return;
    pageSwapRef.current = {
      direction: nextPage > resultsPage ? 1 : -1,
      height: resultsScrollRef.current?.offsetHeight || 0,
    };
    setResultsPage(nextPage);
    resultsScrollRef.current?.scrollTo({ top: 0 });
  };

  useLayoutEffect(() => {
    const swap = pageSwapRef.current;
    pageSwapRef.current = null;
    const scroller = resultsScrollRef.current;
    const list = resultsListRef.current;
    if (!swap || !scroller || !list) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

    // WAAPI (solo transform/opacity en la lista): el panel de cristal no se
    // toca, así que su desenfoque no se congela durante el relevo.
    const easing = "cubic-bezier(0.22, 1, 0.36, 1)";
    list.animate(
      [
        { opacity: 0, transform: `translateX(${swap.direction * 24}px)` },
        { opacity: 1, transform: "none" },
      ],
      { duration: 260, easing },
    );
    // ALTO: la página nueva puede tener otro alto (menos filas en la última) y
    // además se reajusta unos fotogramas después de pintarse; con un destino
    // fijo, el panel saltaba al acabar. Mientras dura el relevo, cada cambio
    // de alto de la lista relanza la animación desde el alto que se ve.
    let heightAnimation = null;
    const animateHeightFrom = (from) => {
      heightAnimation?.cancel();
      const to = scroller.offsetHeight;
      if (!from || Math.abs(to - from) <= 1) return;
      heightAnimation = scroller.animate(
        [{ height: `${from}px` }, { height: `${to}px` }],
        { duration: 260, easing },
      );
    };
    animateHeightFrom(swap.height);
    let lastListHeight = list.offsetHeight;
    const observer = new ResizeObserver(() => {
      const listHeight = list.offsetHeight;
      if (listHeight === lastListHeight) return;
      lastListHeight = listHeight;
      animateHeightFrom(scroller.getBoundingClientRect().height);
    });
    observer.observe(list);
    const stop = window.setTimeout(() => observer.disconnect(), 600);
    return () => {
      window.clearTimeout(stop);
      observer.disconnect();
    };
  }, [resultsPage]);

  const handlePrevResultsPage = () => {
    if (hasPrevResultsPage) goToResultsPage(resultsPage - 1);
  };

  const handleNextResultsPage = async () => {
    if (loadingMore) return;
    if (resultsPage + 1 < resultsPageCount) {
      goToResultsPage(resultsPage + 1);
      return;
    }
    if (!remoteHasMore) return;
    const added = await loadMoreResults();
    if (added > 0) goToResultsPage(resultsPage + 1);
  };

  const handleResultClick = (item) => {
    const selectedTitle =
      item.media_type === "user"
        ? item.displayName || item.username
        : getPrimarySearchTitle(item) || query;
    setSearchHistory(addSearchHistory(selectedTitle));
    setShowDropdown(false);
    setShowFilterMenu(false);
    setQuery("");
    setResults([]);
    setResultsPage(0);
    inputRef.current?.blur();
    if (onResultClick) onResultClick();
  };

  const handleFilterToggle = () => {
    const nextOpen = !showFilterMenu;
    setShowFilterMenu(nextOpen);
    // MÓVIL: la hoja tapa los resultados con su velo, y se dejan detrás para
    // ver cómo cambian al elegir, como en los menús de las páginas.
    if (nextOpen) {
      if (!isMobile) setShowDropdown(false);
    } else if (query.trim()) {
      setShowDropdown(true);
    } else {
      openSearchHistory();
    }
  };

  const handleFilterSelect = (filterId) => {
    // En la hoja del móvil elegir no cierra (como en las páginas).
    if (!isMobile) setShowFilterMenu(false);

    // MÓVIL: la elección llega desde la hoja inferior; enfocar el campo
    // subiría el teclado y taparía los resultados que se quieren ver.
    if (filterId === activeFilter) {
      if (query.trim()) setShowDropdown(true);
      else openSearchHistory();
      if (!isMobile) inputRef.current?.focus();
      return;
    }

    setActiveFilter(filterId);
    setResults([]);
    setCompletedSearch(null);
    pendingCollectionRef.current = null;

    if (query.trim()) {
      setIsSearching(true);
      setShowDropdown(false);
    } else {
      openSearchHistory();
    }
    if (!isMobile) inputRef.current?.focus();
  };

  const handleHistoryClick = (historyQuery) => {
    setQuery(historyQuery);
    setShowDropdown(true);
    inputRef.current?.focus();
  };

  const handleHistoryRemove = (event, historyQuery) => {
    event.stopPropagation();
    const nextHistory = removeSearchHistory(historyQuery);
    setSearchHistory(nextHistory);
    setShowDropdown(nextHistory.length > 0);
    inputRef.current?.focus();
  };

  const handleHistoryClear = () => {
    clearSearchHistory();
    setSearchHistory([]);
    setShowDropdown(false);
    inputRef.current?.focus();
  };

  const getBadgeConfig = (mediaType) => {
    switch (mediaType) {
      case "movie":
        return {
          textClass: "text-sky-300",
          dotClass: "bg-sky-400 shadow-[0_0_6px_rgba(56,189,248,0.8)]",
        };
      case "tv":
        return {
          textClass: "text-purple-300",
          dotClass: "bg-purple-400 shadow-[0_0_6px_rgba(192,132,252,0.8)]",
        };
      case "person":
        return {
          textClass: "text-emerald-300",
          dotClass: "bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.8)]",
        };
      case "collection":
        return {
          textClass: "text-amber-300",
          dotClass: "bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.8)]",
        };
      case "user":
        return {
          textClass: "text-cyan-300",
          dotClass: "bg-cyan-400 shadow-[0_0_6px_rgba(34,211,238,0.8)]",
        };
      default:
        return {
          textClass: "text-zinc-300",
          dotClass: "bg-zinc-400 shadow-[0_0_6px_rgba(161,161,170,0.8)]",
        };
    }
  };

  const getMediaTypeLabel = (item) => {
    switch (item.media_type) {
      case "movie":
        return t("search_badge_movie", "Película");
      case "tv":
        return t("search_badge_tv", "Serie");
      case "person":
        return item.known_for_department === "Directing"
          ? t("search_badge_director", "Director/a")
          : t("search_badge_actor", "Actor");
      case "collection":
        return t("search_badge_collection", "Colección");
      case "user":
        return t("search_badge_user", "Usuario");
      default:
        return item.media_type;
    }
  };

  const currentSearchComplete =
    Boolean(query.trim()) &&
    completedSearch?.query === query.trim() &&
    completedSearch?.filter === activeFilter &&
    !isSearching;

  return (
    <div
      className={`relative min-w-0 w-full ${isMobile ? "max-w-full" : "max-w-none"}`}
      ref={searchRef}
    >
      <form
        onSubmit={(e) => e.preventDefault()}
        className={`relative w-full ${formClassName}`}
      >
        <div
          onClick={(event) => {
            if (event.target.closest("button")) return;
            inputRef.current?.focus();
            if (!query.trim()) openSearchHistory();
          }}
          className={`
            relative flex w-full items-center overflow-hidden rounded-full transition-all duration-300 ease-out group
            ${LIQUID_GLASS_PANEL}
            ${
              // La barra comparte EXACTAMENTE el cristal de los desplegables de
              // búsqueda (recientes, resultados, filtros) y del menú de
              // secciones, en móvil y en escritorio. En escritorio tenía uno
              // propio —degradado hacia negro, 50px de desenfoque y más oscuro
              // aún con el foco— y se leía como otra pieza, más apagada, encima
              // de su propio desplegable.
              //
              // En el overlay móvil, el relleno derecho del formulario reserva
              // el hueco del botón de cierre.
              isMobile ? "h-12 pl-4 pr-3" : "h-11 pl-4 pr-3"
            }
          `}
        >
          {/* Lupa siempre blanca y visible */}
          <SearchIcon
            className="h-6 w-6 shrink-0 text-white opacity-100"
            strokeWidth={2.5}
          />

          <input
            ref={inputRef}
            type="text"
            autoComplete="off"
            autoFocus={autoFocus}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => {
              setShowFilterMenu(false);
              if (query.trim()) {
                setShowDropdown(true);
              } else {
                openSearchHistory();
              }
            }}
            onClick={() => {
              if (!query.trim()) openSearchHistory();
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                if (showFilterMenu) {
                  setShowFilterMenu(false);
                  return;
                }
                setShowDropdown(false);
                inputRef.current?.blur();
                onEscape?.();
              }
            }}
            aria-label={t("search_input_label", "Buscar en The Show Verse")}
            aria-controls={showDropdown ? dropdownId : undefined}
            placeholder={
              isMobile
                ? t("search_mobile_placeholder", "Buscar...")
                : t(
                    "search_placeholder",
                    "Buscar películas, series, actores o colecciones...",
                  )
            }
            className={`
              flex-1 w-full bg-transparent border-none focus:ring-0 shadow-none outline-none
              text-white placeholder-neutral-400 text-sm font-medium ml-3 h-full
            `}
          />

          <div className="flex items-center gap-2">
            {isSearching && (
              <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            )}

            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setResults([]);
                  openSearchHistory();
                }}
                aria-label={t("search_clear_input", "Borrar búsqueda")}
                className="p-1 rounded-full text-neutral-400 hover:text-white hover:bg-white/10 transition-all"
              >
                <XIcon className="w-4 h-4" />
              </button>
            )}

            <button
              ref={filterButtonRef}
              type="button"
              onClick={handleFilterToggle}
              aria-label={`${t("search_filter_button", "Filtrar búsqueda")}: ${t(
                activeFilterOption.labelKey,
                activeFilterOption.fallbackLabel,
              )}`}
              aria-controls={showFilterMenu ? filterMenuId : undefined}
              aria-expanded={showFilterMenu}
              aria-haspopup={isMobile ? "dialog" : "menu"}
              title={`${t("search_filter_button", "Filtrar búsqueda")}: ${t(
                activeFilterOption.labelKey,
                activeFilterOption.fallbackLabel,
              )}`}
              className={`relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-[color,background-color,box-shadow,transform] duration-200 active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/80 ${
                showFilterMenu
                  ? "bg-white/[0.12] text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.12)]"
                  : activeFilter === "all"
                    ? "text-white/55 hover:bg-white/[0.08] hover:text-white"
                    : "bg-emerald-400/[0.14] text-emerald-200 shadow-[inset_0_0_0_1px_rgba(110,231,183,0.18),0_4px_12px_rgba(16,185,129,0.08)] hover:bg-emerald-400/[0.2]"
              }`}
            >
              <ActiveFilterIcon
                className="h-[18px] w-[18px]"
                aria-hidden="true"
              />
            </button>

          </div>
        </div>
      </form>

      {/* MÓVIL: como los menús de filtros de las páginas, el botón abre la hoja
          inferior con las opciones en píldoras. Va por encima del desplegable
          de resultados (z-[99999]), que sigue detrás y se actualiza al elegir. */}
      {isMobile && (
        <MobileOptionsSheet
          open={isPresent && showFilterMenu}
          onClose={() => {
            setShowFilterMenu(false);
            if (query.trim()) setShowDropdown(true);
            else openSearchHistory();
          }}
          id={filterMenuId}
          title={t("search_filter_menu", "Filtrar por")}
          subtitle={t(
            activeFilterOption.labelKey,
            activeFilterOption.fallbackLabel,
          )}
          accent="emerald"
          layerClassName="z-[100001]"
        >
          <SheetOptionGroup
            label={t("search_filter_button", "Filtrar búsqueda")}
            icon={SlidersHorizontal}
          >
            {translatedFilterOptions.map(({ id, label, Icon: FilterIcon }) => (
              <SheetOption
                key={id}
                active={activeFilter === id}
                icon={FilterIcon}
                onClick={() => handleFilterSelect(id)}
              >
                {label}
              </SheetOption>
            ))}
          </SheetOptionGroup>
        </MobileOptionsSheet>
      )}

      {portalHostReady &&
        createPortal(
          <AnimatePresence>
            {isPresent && !isMobile && showFilterMenu && filterMenuPosition && (
              <motion.div
                ref={filterMenuRef}
                // Marca para que Navbar sepa que esto es "dentro" de la barra
                // aunque el portal lo saque del árbol (ver su handler de cierre).
                data-search-portal=""
                id={filterMenuId}
                role="menu"
                aria-label={t("search_filter_menu", "Filtros de búsqueda")}
                initial={{ opacity: 0, y: -10, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -10, scale: 0.98 }}
                transition={{ duration: 0.2, ease: "easeOut" }}
                style={filterMenuPosition}
                onClick={(event) => event.stopPropagation()}
                onKeyDown={(event) => {
                  if (event.key !== "Escape") return;
                  setShowFilterMenu(false);
                  filterButtonRef.current?.focus();
                }}
                className={`fixed z-[100000] overflow-hidden rounded-2xl text-white ${LIQUID_GLASS_PANEL}`}
              >
                <div className="max-h-[70vh] overflow-y-auto no-scrollbar">
                  <div className="p-2">
                    <div className="flex items-center gap-2 px-3 pt-2 pb-1.5 text-[10px] font-black uppercase tracking-[0.18em] text-white/45 select-none">
                      <SlidersHorizontal
                        className="h-3.5 w-3.5 text-emerald-400/80 shrink-0"
                        aria-hidden="true"
                      />
                      <span>{t("search_filter_menu", "Filtrar por")}</span>
                    </div>
                    <div className="space-y-1" role="none">
                      {translatedFilterOptions.map(
                        ({ id, label, Icon: FilterIcon }) => {
                          const isActive = activeFilter === id;
                          return (
                            <button
                              key={id}
                              type="button"
                              role="menuitemradio"
                              aria-checked={isActive}
                              onClick={() => handleFilterSelect(id)}
                              className={`group flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-white/80 ${
                                isActive
                                  ? "bg-emerald-400/15 text-emerald-200 hover:bg-emerald-400/20 active:bg-emerald-400/25"
                                  : "text-white/80 hover:bg-white/10 hover:text-white active:bg-white/15"
                              }`}
                            >
                              <FilterIcon
                                className={`h-4 w-4 shrink-0 transition-colors ${
                                  isActive
                                    ? "text-emerald-300"
                                    : "text-white/45 group-hover:text-amber-300"
                                }`}
                                aria-hidden="true"
                              />
                              <span className="min-w-0 flex-1 truncate">
                                {label}
                              </span>
                              {isActive && (
                                <Check
                                  className="h-4 w-4 shrink-0 text-emerald-300"
                                  aria-hidden="true"
                                />
                              )}
                            </button>
                          );
                        },
                      )}
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}

      {portalHostReady &&
        createPortal(
          <AnimatePresence>
            {isPresent &&
              showDropdown &&
              dropdownPosition &&
              (results.length > 0 ||
                !query.trim() ||
                currentSearchComplete) && (
                <motion.div
                  ref={dropdownRef}
                  id={dropdownId}
                  // Ver `data-search-portal` en el menú de filtros: sin esta
                  // marca, pulsar un resultado replegaba la barra antes de que
                  // el click llegase al enlace.
                  data-search-portal=""
                  {...(isMobile
                    ? MOBILE_SEARCH_DROPDOWN
                    : {
                        initial: { opacity: 0, y: -10, scale: 0.98 },
                        animate: { opacity: 1, y: 0, scale: 1 },
                        exit: { opacity: 0, y: -10, scale: 0.98 },
                        transition: { duration: 0.2, ease: "easeOut" },
                      })}
                  style={dropdownPosition}
                  onClick={(event) => event.stopPropagation()}
                  className={`fixed z-[99999] overflow-hidden rounded-2xl text-white ${LIQUID_GLASS_PANEL}`}
                >
                  <div
                    ref={resultsScrollRef}
                    // Móvil: el alto lo dan las filas que caben (ver
                    // `mobilePageSize`); el tope del 70% cortaba justo esas
                    // filas y hacía volver el scroll. Queda un tope al alto
                    // de pantalla solo como red de seguridad.
                    className={`${isMobile ? "max-h-[calc(100dvh-5rem)]" : "max-h-[75vh]"} overflow-y-auto no-scrollbar`}
                    style={
                      historyMaxHeight && !query.trim()
                        ? { maxHeight: historyMaxHeight }
                        : undefined
                    }
                  >
                    {!query.trim() ? (
              <div className="p-2">
                <div className="flex items-center justify-between gap-3 px-3 pt-2 pb-1.5">
                  <div className="flex min-w-0 items-center gap-2 text-[10px] font-black uppercase tracking-[0.18em] text-white/45 select-none">
                    <History className="h-3.5 w-3.5 text-amber-400/80 shrink-0" aria-hidden="true" />
                    <span className="truncate">{t("search_history_title", "Búsquedas recientes")}</span>
                  </div>
                  {searchHistory.length > 0 && (
                    <button
                      type="button"
                      onClick={handleHistoryClear}
                      className="group inline-flex items-center gap-1.5 rounded-full bg-white/[0.08] px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-white/50 backdrop-blur-md transition-all duration-200 hover:bg-rose-500/20 hover:text-rose-200 active:scale-95 focus-visible:outline-none"
                    >
                      <Trash2 className="h-3 w-3 shrink-0 text-white/40 transition-colors duration-200 group-hover:text-rose-300" aria-hidden="true" />
                      <span>{t("search_history_clear_all", "Borrar todo")}</span>
                    </button>
                  )}
                </div>
                {searchHistory.length > 0 ? (
                  <ul className="space-y-1" role="list">
                    {searchHistory.map((historyQuery) => (
                      <li
                        key={historyQuery}
                        className={`group flex ${isMobile ? "min-h-12" : "min-h-11"} items-center rounded-xl transition-colors hover:bg-white/10 focus-within:bg-white/10`}
                      >
                        <button
                          type="button"
                          onClick={() => handleHistoryClick(historyQuery)}
                          className={`flex min-w-0 flex-1 items-center gap-3 px-3 ${isMobile ? "py-3 text-[15px]" : "py-2.5 text-sm"} text-left font-semibold text-white/85 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-white/80`}
                        >
                          <History
                            className="h-4 w-4 shrink-0 text-white/35 transition-colors group-hover:text-amber-300"
                            aria-hidden="true"
                          />
                          <span className="truncate">{historyQuery}</span>
                        </button>
                        <button
                          type="button"
                          onClick={(event) =>
                            handleHistoryRemove(event, historyQuery)
                          }
                          aria-label={`${t(
                            "search_history_remove",
                            "Eliminar del historial",
                          )}: ${historyQuery}`}
                          className={`mr-1 inline-flex ${isMobile ? "h-9 w-9" : "h-8 w-8"} shrink-0 items-center justify-center rounded-lg text-white/35 transition-colors hover:bg-white/15 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white/80`}
                        >
                          <XIcon className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="flex items-center gap-3 rounded-xl px-3 py-4 text-sm text-white/45">
                    <SearchIcon
                      className="h-4 w-4 shrink-0"
                      aria-hidden="true"
                    />
                    <span>
                      {t(
                        "search_history_empty",
                        "Aún no hay búsquedas recientes.",
                      )}
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <>
                {results.length === 0 && currentSearchComplete ? (
                  <div className="flex min-h-28 flex-col items-center justify-center gap-2 px-6 py-8 text-center">
                    <SearchIcon
                      className="h-5 w-5 text-white/30"
                      aria-hidden="true"
                    />
                    <p className="text-sm font-semibold text-white/65">
                      {t(
                        "search_filter_no_results",
                        "No hay resultados para este filtro.",
                      )}
                    </p>
                  </div>
                ) : (
                  <div ref={resultsListRef} className="p-2">
                    {results
                      .slice(
                        resultsPage * resultsPageSize,
                        (resultsPage + 1) * resultsPageSize,
                      )
                      .map((item) => {
                    const isCollection = item.media_type === "collection";
                    const isUser = item.media_type === "user";
                    const resultLabel =
                      item.displayName ||
                      item.title ||
                      item.name ||
                      item.username ||
                      "Resultado";
                    const href = isUser
                      ? `/u/${encodeURIComponent(item.username)}`
                      : isCollection
                        ? `/lists/collection/${item.id}`
                        : `/details/${item.media_type}/${item.id}`;
                    return (
                      <Link
                        key={`${item.media_type}-${item.id}`}
                        href={href}
                        onClick={() => handleResultClick(item)}
                      >
                        <div className="flex items-center gap-4 px-3 py-3 rounded-xl hover:bg-white/10 active:bg-white/15 transition-all cursor-pointer group">
                          <div className="relative flex-shrink-0">
                            {isUser ? (
                              <div className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-full border border-white/10 bg-neutral-900 text-base font-black text-white shadow-lg transition-colors group-hover:border-cyan-300/30">
                                <Avatar
                                  src={item.avatarUrl}
                                  name={resultLabel}
                                  width={48}
                                  height={48}
                                />
                              </div>
                            ) : !searchPosterSrc(item) ? (
                              <div className="flex h-16 w-12 items-center justify-center rounded-lg border border-white/10 bg-neutral-900 text-white/25 shadow-lg transition-colors group-hover:border-white/20">
                                {item.media_type === "person" ? (
                                  <UserRound className="h-5 w-5" aria-hidden="true" />
                                ) : item.media_type === "tv" ? (
                                  <TvIcon className="h-5 w-5" aria-hidden="true" />
                                ) : (
                                  <FilmIcon className="h-5 w-5" aria-hidden="true" />
                                )}
                              </div>
                            ) : (
                              <OptimizedImage
                                src={searchPosterSrc(item)}
                                alt={resultLabel}
                                width={48}
                                height={64}
                                className="w-12 h-16 rounded-lg shadow-lg object-cover border border-white/10 group-hover:border-white/20 transition-colors"
                              />
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="font-semibold text-base line-clamp-1 text-white group-hover:text-blue-300 transition-colors">
                              {resultLabel}
                            </p>
                            {isUser && (
                              <p className="mt-0.5 truncate text-xs font-medium text-white/40">
                                @{item.username}
                              </p>
                            )}
                            <div className="flex items-center gap-2 mt-1">
                              <span
                                className={`shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest ${getBadgeConfig(item.media_type).textClass}`}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${getBadgeConfig(item.media_type).dotClass}`}
                                />
                                {getMediaTypeLabel(item)}
                              </span>
                              {isUser &&
                                typeof item.followerCount === "number" && (
                                  <>
                                    <span className="text-zinc-600 text-[10px]">
                                      ●
                                    </span>
                                    <span className="text-xs font-semibold text-zinc-400">
                                      {item.followerCount}{" "}
                                      {item.followerCount === 1
                                        ? t(
                                            "search_user_follower",
                                            "seguidor",
                                          )
                                        : t(
                                            "search_user_followers",
                                            "seguidores",
                                          )}
                                    </span>
                                  </>
                                )}
                              {item.release_date && (
                                <>
                                  <span className="text-zinc-600 text-[10px]">
                                    ●
                                  </span>
                                  <span className="text-xs font-semibold text-zinc-400">
                                    {new Date(
                                      item.release_date,
                                    ).getFullYear()}
                                  </span>
                                </>
                              )}
                              {item.first_air_date && (
                                <>
                                  <span className="text-zinc-600 text-[10px]">
                                    ●
                                  </span>
                                  <span className="text-xs font-semibold text-zinc-400">
                                    {new Date(
                                      item.first_air_date,
                                    ).getFullYear()}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      </Link>
                    );
                    })}
                  </div>
                )}
                {results.length > 0 &&
                  (hasPrevResultsPage || hasNextResultsPage) && (
                  <div className="flex items-center justify-between gap-2 border-t border-white/10 px-2 py-1.5">
                    <button
                      type="button"
                      onClick={handlePrevResultsPage}
                      disabled={!hasPrevResultsPage}
                      aria-label={t(
                        "search_prev_page",
                        "Resultados anteriores",
                      )}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-full text-white/70 transition-colors hover:bg-white/10 hover:text-white disabled:pointer-events-none disabled:opacity-30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white/80"
                    >
                      <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                    </button>
                    <span
                      className="text-xs font-semibold tabular-nums text-white/50"
                      aria-live="polite"
                    >
                      {t("search_page_label", "Página")} {resultsPage + 1}
                    </span>
                    <button
                      type="button"
                      onClick={handleNextResultsPage}
                      disabled={!hasNextResultsPage || loadingMore}
                      aria-label={t(
                        "search_next_page",
                        "Más resultados",
                      )}
                      aria-busy={loadingMore || undefined}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-full text-white/70 transition-colors hover:bg-white/10 hover:text-white disabled:pointer-events-none disabled:opacity-30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white/80"
                    >
                      {loadingMore ? (
                        <Loader2
                          className="h-5 w-5 animate-spin motion-reduce:animate-none"
                          aria-hidden="true"
                        />
                      ) : (
                        <ChevronRight className="h-5 w-5" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                )}
              </>
                    )}
                  </div>
                </motion.div>
              )}
          </AnimatePresence>,
          document.body,
        )}
    </div>
  );
}

/* ====================================================================
 * Navbar principal
 * ==================================================================== */
// SIN CANTO DE REFRACCIÓN ABAJO NI REFLEJO ARRIBA. Había una capa con
// `backdrop-saturate-[240%]` y `backdrop-brightness-[1.16]` cuyo máximo quedaba
// justo encima del borde inferior: sobre el fondo casi negro de las páginas de
// usuario lo saturaba hasta una franja de color. Y en móvil/tablet un reflejo
// blanco recorría el borde superior: al compactarse la barra y pasar contenido
// por detrás, lo alto de la barra se veía más claro que el resto. Ahora el
// cristal es uniforme de arriba abajo y solo se funde por su borde inferior.

// CRISTAL DE LA BARRA SUPERIOR: el cristal plano y el relevo de desenfoque leve
// que suaviza su borde inferior (ver `.sv-topbar-glass` en globals.css). Son
// HERMANAS, cada una con su propia máscara y su propia opacidad: un contenedor
// con máscara u opacidad apagaría el `backdrop-filter` de las de dentro.
// `className` se aplica a cada capa (z-index, visibilidad por tamaño, la
// opacidad por scroll de la ficha).
function TopBarGlass({ className = "", dataScrolled }) {
  const scrolled = dataScrolled ? "" : undefined;
  return (
    <>
      <div
        aria-hidden
        data-scrolled={scrolled}
        className={`sv-topbar-glass ${LIQUID_GLASS_BAR_FLAT} ${className}`}
      />
      <div aria-hidden data-scrolled={scrolled} className={`sv-topbar-glass-soft ${className}`} />
    </>
  );
}

// CÁPSULA DE LA SECCIÓN ACTIVA de la barra inferior.
//
// Es UN solo elemento dentro de la barra, colocado con la posición del botón
// activo RELATIVA a la barra (`offsetLeft`/`offsetTop`). Así nunca puede
// aparecer fuera de ella.
//
// Antes cada botón montaba su propia cápsula con un `layoutId` de Framer, que
// anima desde la ÚLTIMA POSICIÓN EN PANTALLA que recuerda. Al pasar por una
// página sin sección activa (una ficha, por ejemplo) la cápsula se desmontaba,
// y al volver Framer la traía desde donde la vio por última vez: si en ese
// momento la barra estaba escondida por el scroll, compactada o apartada por el
// drawer, la cápsula entraba volando desde fuera de la barra.
//
// Ahora solo se DESLIZA al cambiar directamente de una sección a otra. Si antes
// no había ninguna activa, aparece ya en su sitio con un fundido.
function BottomNavActiveLens({ activeKey, circleClassName, tone }) {
  const lensRef = useRef(null);
  const shownRef = useRef(false);

  useLayoutEffect(() => {
    const lens = lensRef.current;
    // La barra es el PADRE directo de la cápsula. No se pasa por ref: en el
    // primer montaje React ejecuta este efecto (del hijo) antes de asignar la
    // ref del <nav>, que aún valdría `null`, y la cápsula no se colocaba.
    const nav = lens?.parentElement;
    if (!nav || !lens) return undefined;

    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    const place = (slide) => {
      const link = activeKey
        ? nav.querySelector('a[aria-current="page"]')
        : null;
      if (!link) {
        lens.style.transition = "opacity 150ms ease-out";
        lens.style.opacity = "0";
        shownRef.current = false;
        return;
      }
      // Leer toda la geometría antes de escribir estilos evita forzar layout
      // entre cada medida cuando cambia el ancho de la barra en tablet.
      const width = link.offsetWidth;
      const height = link.offsetHeight;
      const left = link.offsetLeft;
      const top = link.offsetTop;
      // La transición se fija ANTES de mover la cápsula: sin deslizamiento,
      // solo se anima la opacidad y el salto de posición no se ve.
      lens.style.transition =
        slide && !reduceMotion
          ? "transform 300ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease-out"
          : "opacity 200ms ease-out";
      lens.style.width = `${width}px`;
      lens.style.height = `${height}px`;
      lens.style.transform = `translate3d(${left}px, ${top}px, 0)`;
      lens.style.opacity = "1";
      shownRef.current = true;
    };

    place(shownRef.current);

    // La barra cambia de ancho (rotación, drawer de tablet): se recoloca sin
    // deslizar. Solo ante un cambio REAL de tamaño: el observador también avisa
    // al empezar a observar, y ese aviso pisaría el deslizamiento recién puesto.
    let lastWidth = nav.offsetWidth;
    const observer =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => {
            if (nav.offsetWidth === lastWidth) return;
            lastWidth = nav.offsetWidth;
            place(false);
          })
        : null;
    observer?.observe(nav);
    return () => observer?.disconnect();
  }, [activeKey]);

  return (
    <span
      ref={lensRef}
      aria-hidden="true"
      className="pointer-events-none absolute left-0 top-0 z-0 flex items-center justify-center opacity-0"
    >
      <span className={circleClassName} data-nav-tone={tone || "blue"} />
    </span>
  );
}

export default function Navbar() {
  const pathname = usePathname();
  if (pathname?.startsWith("/embed/details/")) return null;
  // En Recap (pantalla inmersiva) las barras se ocultan sin desmontarse: al
  // volver reaparecen tal cual, sin rehacer su estado ni sus medidas.
  // `display: contents` mantiene la barra superior pegada (sticky) como hija
  // directa del contenedor de la página.
  return (
    <div data-sv-navbar-host style={{ display: hidesAppNavigation(pathname) ? "none" : "contents" }}>
      <NavbarContent />
    </div>
  );
}

function NavbarContent() {
  const { account, hydrated, preferences } = useAuth();
  const { t } = useTranslation();
  const currentPathname = usePathname();
  const router = useRouter();
  // Relevo de la vista previa móvil a la ficha (lib/navigation/peekHandoff):
  // los navbars van por encima de la vista previa desde el primer fotograma,
  // así que ya se pintan como en la ficha de destino (ruta inmersiva, arriba
  // del todo, sin sección activa). Si no, salían con el estilo de la página de
  // detrás (desplazada, compacta) y cambiaban de golpe al montarse la ficha.
  const peekHandoffPathname = useSyncExternalStore(
    subscribePeekHandoff,
    getPeekHandoffPathname,
    () => null,
  );
  const peekRoute =
    peekHandoffPathname && peekHandoffPathname !== currentPathname
      ? peekHandoffPathname
      : null;
  // `pathname` es la ruta con la que se ESTILAN los navbars; la real, para
  // efectos y enlaces, es `currentPathname`.
  const pathname = peekRoute || currentPathname;

  const [showMobileSearch, setShowMobileSearch] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isScrolledState, setIsScrolled] = useState(false);
  // Hasta que acaba el relevo (no solo hasta que cambia la ruta): el efecto
  // que corrige `isScrolled` al cambiar de ruta llega un fotograma tarde.
  const isScrolled = peekHandoffPathname ? false : isScrolledState;
  const isScrolledRef = useRef(false);
  // Barra inferior (móvil): se compacta según la DIRECCIÓN del scroll, no según
  // la posición. `isScrolled` no sirve aquí porque solo vuelve a false al llegar
  // arriba del todo, y además lo comparten la barra superior y el fondo del hero.
  const [bottomNavCompactState, setBottomNavCompact] = useState(false);
  const bottomNavCompact = peekHandoffPathname ? false : bottomNavCompactState;
  const bottomNavCompactRef = useRef(false);
  // Referencia de scroll de la barra inferior (la usa su efecto de scroll; la
  // vuelta atrás la resincroniza, ver más abajo).
  const bottomNavLastYRef = useRef(null);
  // AL VOLVER ATRÁS, LAS BARRAS YA ESTÁN EN SU ESTADO FINAL.
  // La ficha deja la barra superior sin compactar (en móvil/tablet va inmersiva)
  // y la inferior como quedara al desplazarse por ella. Al volver, la página
  // reaparece en su scroll guardado y las dos cambiaban de estado CON su
  // transición: la superior se compactaba ante los ojos (-16px en 300 ms) y la
  // inferior, que tomaba el salto de scroll por un gesto hacia abajo, se
  // encogía. `instantBars` quita sus transiciones solo en ese cambio.
  const [instantBars, setInstantBars] = useState(false);
  // Estado de la barra inferior en cada página, para recuperarlo al volver a
  // ella tal como se dejó.
  const bottomNavByPageRef = useRef(new Map());
  const barsPageRef = useRef(null);
  // Destino marcado de forma optimista al pulsar un enlace: el indicador del
  // navbar resalta de inmediato la sección a la que vas, sin esperar a que la
  // transición de ruta haga commit (lo que dejaba el indicador en la página de
  // origen mientras se montaban las páginas pesadas como Favoritos/Pendientes).
  const [pendingHref, setPendingHref] = useState(null);
  // La búsqueda deja de ocupar el centro cuando ya no tiene un carril útil entre
  // las secciones principales y los accesos de la derecha. Se mide el espacio
  // real —incluidos traducciones, avatar y zoom— en vez de depender de un único
  // breakpoint de viewport.
  // No asumimos el modo compacto antes de medir el header. De ese modo, al
  // recargar no se llega a pintar el botón «Buscar» en pantallas que sí tienen
  // espacio para la barra completa; ResizeObserver lo activa solo cuando toca.
  const [desktopSearchCompact, setDesktopSearchCompact] = useState(false);
  const [desktopSearchOpen, setDesktopSearchOpen] = useState(false);
  const [tabletSearchOpen, setTabletSearchOpen] = useState(false);
  const desktopHeaderRef = useRef(null);
  const desktopLeftRef = useRef(null);
  const desktopRightRef = useRef(null);

  useLayoutEffect(() => {
    const header = desktopHeaderRef.current;
    const left = desktopLeftRef.current;
    const right = desktopRightRef.current;
    if (!header || !left || !right) return undefined;

    let frameId = 0;
    // Último valor escrito en <html> y si la barra de búsqueda está animando
    // su ancho. Ver la nota de `--sv-navbar-right-shift-max` más abajo.
    let publishedShiftMax = null;
    let searchWidthAnimating = false;
    const updateSearchLayout = () => {
      frameId = 0;
      const availableWidth =
        header.clientWidth - left.offsetWidth - right.offsetWidth - 32;

      // TOPE DEL DESPLAZAMIENTO del bloque derecho cuando se abre el drawer de
      // la ficha (ver `.sv-navbar-right-shift`). Es este mismo hueco libre: el
      // carril central está vacío a propósito, así que el bloque puede recorrerlo
      // entero, pero ni un píxel más o se montaría sobre las secciones.
      //
      // Se mide aquí y no en el drawer porque es la única parte que conoce el
      // ancho real de la barra —traducciones, avatar y zoom incluidos—, que es
      // justo lo que este observador ya estaba calculando para la búsqueda.
      //
      // No hay realimentación con el propio desplazamiento: se aplica con
      // `transform`, que no toca la maquetación, así que `offsetWidth` no cambia
      // y este valor no depende de sí mismo.
      // Va en <html> y no en el header para que pueda leerlo cualquier otra
      // superficie que necesite saber cuánto se ha apartado esta barra, no solo
      // sus propios descendientes.
      //
      // ESCRIBIR EN <html> ES CARO: cambiar una variable en la raíz invalida los
      // estilos de TODA la página. Al abrir la búsqueda, el bloque derecho se
      // ensancha durante 300ms y este observador salta en cada fotograma; con
      // una escritura por fotograma la página entera —con sus paneles de
      // cristal y `backdrop-filter`— se recalculaba 60 veces por segundo, y la
      // apertura de la barra se veía lenta y a saltos. Por eso solo se escribe
      // cuando el valor cambia y nunca a mitad de esa animación: al terminar
      // (`transitionend`) se publica el valor final de una vez.
      const nextShiftMax = `${Math.max(0, Math.round(availableWidth))}px`;
      if (!searchWidthAnimating && nextShiftMax !== publishedShiftMax) {
        publishedShiftMax = nextShiftMax;
        document.documentElement.style.setProperty(
          "--sv-navbar-right-shift-max",
          nextShiftMax,
        );
      }

      setDesktopSearchCompact((isCompact) => {
        // Histéresis: evitamos que la pestaña «Buscar» oscile al aparecer,
        // pues forma parte de la propia columna izquierda que se está midiendo.
        const minimumWidth = isCompact ? 520 : 460;
        return availableWidth < minimumWidth;
      });
    };

    const scheduleUpdate = () => {
      if (!frameId) frameId = window.requestAnimationFrame(updateSearchLayout);
    };

    // Transición de ANCHO de la barra de búsqueda: es el hijo directo del
    // bloque derecho que anima `width` al abrirse y cerrarse.
    const isSearchWidthTransition = (event) =>
      event.propertyName === "width" && event.target?.parentElement === right;
    const handleTransitionRun = (event) => {
      if (isSearchWidthTransition(event)) searchWidthAnimating = true;
    };
    const handleTransitionEnd = (event) => {
      if (!isSearchWidthTransition(event)) return;
      searchWidthAnimating = false;
      scheduleUpdate();
    };
    right.addEventListener("transitionrun", handleTransitionRun);
    right.addEventListener("transitionend", handleTransitionEnd);
    right.addEventListener("transitioncancel", handleTransitionEnd);

    const observer = new ResizeObserver(scheduleUpdate);
    observer.observe(header);
    observer.observe(left);
    observer.observe(right);
    updateSearchLayout();

    return () => {
      observer.disconnect();
      right.removeEventListener("transitionrun", handleTransitionRun);
      right.removeEventListener("transitionend", handleTransitionEnd);
      right.removeEventListener("transitioncancel", handleTransitionEnd);
      if (frameId) window.cancelAnimationFrame(frameId);
    };
  }, []);

  // Vuelta atrás/adelante: estado FINAL de las dos barras antes de pintar.
  // `ScrollRestoration` (antes que este componente en el layout) ya ha puesto la
  // página en su scroll guardado en su efecto de layout.
  useLayoutEffect(() => {
    const previous = barsPageRef.current;
    if (previous && previous !== currentPathname) {
      bottomNavByPageRef.current.set(previous, bottomNavCompactRef.current);
    }
    barsPageRef.current = currentPathname;
    if (!previous || previous === currentPathname || !isHistoryNavigation(currentPathname)) return;

    const y = Math.max(0, window.scrollY);
    const nextScrolled = y > 40;
    const nextBottom = y > 48 && Boolean(bottomNavByPageRef.current.get(currentPathname));
    // El salto al scroll restaurado no es un gesto: no compacta ni expande.
    bottomNavLastYRef.current = y;
    // Siempre sin transición: aunque `isScrolled` no cambie, la ficha es una
    // ruta inmersiva (barra superior sin compactar) y la página no.
    isScrolledRef.current = nextScrolled;
    bottomNavCompactRef.current = nextBottom;
    setIsScrolled(nextScrolled);
    setBottomNavCompact(nextBottom);
    setInstantBars(true);
  }, [currentPathname]);

  // Las transiciones vuelven tras pintar el estado final.
  useEffect(() => {
    if (!instantBars) return undefined;
    let second = 0;
    const first = window.requestAnimationFrame(() => {
      second = window.requestAnimationFrame(() => setInstantBars(false));
    });
    return () => {
      window.cancelAnimationFrame(first);
      window.cancelAnimationFrame(second);
    };
  }, [instantBars]);

  // AL CAMBIAR DE RUTA se recalcula de inmediato.
  //
  // `isScrolled` es global y solo se actualiza con eventos de scroll, así que al
  // navegar conservaba el valor de la página ANTERIOR. Entrando en una ficha
  // desde una lista desplazada, la barra superior de móvil aparecía con su
  // cristal a opacidad 1 durante uno o dos fotogramas —se leía como una barra de
  // carga en lo alto— hasta que llegaba el primer evento de scroll de la página
  // nueva. La ruta nueva arranca arriba, así que aquí se lee la posición real y
  // se corrige sin esperar a ese evento.
  useEffect(() => {
    const next = window.scrollY > 40;
    if (next === isScrolledRef.current) return;
    isScrolledRef.current = next;
    setIsScrolled(next);
  }, [currentPathname]);

  useEffect(() => {
    let frameId = 0;

    const updateScrolledState = () => {
      frameId = 0;
      const scrollY = window.scrollY;
      // Histéresis: al compactarse, la barra no vuelve a expandirse hasta que
      // se llega claramente más arriba. Evita invertir la animación en cada
      // pequeño rebote o variación de scroll junto al umbral.
      const nextIsScrolled = isScrolledRef.current
        ? scrollY > 24
        : scrollY > 40;

      if (nextIsScrolled === isScrolledRef.current) return;

      isScrolledRef.current = nextIsScrolled;
      setIsScrolled(nextIsScrolled);
    };

    const handleScroll = () => {
      if (!frameId) frameId = window.requestAnimationFrame(updateScrolledState);
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    updateScrolledState();
    return () => {
      window.removeEventListener("scroll", handleScroll);
      if (frameId) window.cancelAnimationFrame(frameId);
    };
  }, []);

  // Barra inferior: compacta al bajar, completa al subir (en cualquier punto de
  // la página) y siempre completa junto al inicio.
  useEffect(() => {
    // Desplazamiento mínimo acumulado antes de reaccionar: evita que la inercia
    // o un rebote de 1-2px hagan oscilar la barra.
    const DELTA = 8;
    const TOP_ZONE = 48;

    let frameId = 0;
    bottomNavLastYRef.current = window.scrollY;
    let lastHeight = document.documentElement.scrollHeight;

    const updateBottomNav = () => {
      frameId = 0;
      const y = Math.max(0, window.scrollY);
      const height = document.documentElement.scrollHeight;
      const lastY = bottomNavLastYRef.current;
      const delta = y - lastY;
      const heightDelta = height - lastHeight;
      lastHeight = height;

      // Al asentarse la página (imágenes que cargan, contenido que se recoloca)
      // el documento encoge y el navegador arrastra `scrollY` con él. Eso NO es
      // un gesto del usuario, y se reconoce porque el desplazamiento coincide
      // con lo que ha encogido el documento: se resincroniza la referencia sin
      // tocar el estado. Sin esto, ese arrastre se acumulaba y expandía la barra
      // sola a mitad de la animación de compactar.
      // Solo cubre ese caso concreto: si el usuario desplaza de verdad mientras
      // el documento crece (scroll infinito), el gesto se procesa con normalidad.
      if (heightDelta < 0 && delta < 0 && Math.abs(delta - heightDelta) <= 2) {
        bottomNavLastYRef.current = y;
        return;
      }

      // Sin actualizar `lastY`, los desplazamientos lentos se van acumulando
      // hasta superar el umbral en vez de ignorarse frame a frame.
      if (Math.abs(delta) < DELTA) return;
      bottomNavLastYRef.current = y;

      const next = y > TOP_ZONE && delta > 0;
      if (next === bottomNavCompactRef.current) return;

      bottomNavCompactRef.current = next;
      setBottomNavCompact(next);
    };

    const handleScroll = () => {
      if (!frameId) frameId = window.requestAnimationFrame(updateBottomNav);
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", handleScroll);
      if (frameId) window.cancelAnimationFrame(frameId);
    };
  }, []);

  // Una vez la URL refleja el destino (o cambia por cualquier motivo), se limpia
  // el destino optimista para volver a basarse en el pathname real.
  useEffect(() => {
    setPendingHref(null);
  }, [currentPathname]);

  const featuredHeroRoutes = ["/", "/movies", "/series"];
  const isFeaturedHeroRoute = featuredHeroRoutes.includes(pathname || "/");

  // En las páginas con FeaturedHero y al estar arriba del todo, la navbar va
  // sobre el hero sin fondo glass (solo un velo oscuro mínimo para legibilidad).
  // El fondo difuminado aparece al hacer scroll.
  const heroNavMode = isFeaturedHeroRoute && !isScrolled;

  // Fichas base (/details/movie/<id> y /details/tv/<id>): en MÓVIL el póster es
  // full-bleed y arranca justo bajo la navbar, borde con borde. Con el fondo
  // glass, su velo cortaba en seco en ese borde y dejaba un escalón de brillo
  // contra la fila superior del póster. Arriba del todo usamos el mismo velo
  // degradado que el hero, que muere en transparente: así el borde no existe.
  // Las TEMPORADAS también: su portada móvil es la de las colecciones
  // (details/MobileDetailsHero), pegada arriba y a los lados, con la navbar
  // transparente y compacta encima. Los EPISODIOS llevan la misma navbar que las
  // temporadas en todas las vistas (transparente en la posición inicial, cristal
  // al desplazarse): su fondo es una imagen fija a pantalla completa, así que
  // la barra transparente siempre tiene detrás la imagen del episodio.
  // Los detalles de listas y colecciones también colocan su imagen de fondo
  // bajo la cabecera. Se consideran inmersivos para conservar la entrada
  // transparente de DetailsClient; el índice /lists queda fuera y usa la
  // misma barra estándar que Favoritos y Pendientes.
  const isListDetailsRoute = /^\/lists\/(?:collection\/|community\/)?[^/]+\/?$/.test(
    pathname || "",
  );
  const isSeasonDetailsRoute = /^\/details\/tv\/[^/]+\/season\/[^/]+\/?$/.test(pathname || "");
  const isEpisodeDetailsRoute = /^\/details\/tv\/[^/]+\/season\/[^/]+\/episode\/[^/]+\/?$/.test(pathname || "");
  // La ficha de una persona (ActorDetails) usa en móvil la misma cabecera
  // inmersiva que listas y colecciones: su foto también va bajo la barra.
  const isDetailsRoute =
    /^\/details\/movie\/[^/]+\/?$/.test(pathname || "") ||
    /^\/details\/tv\/[^/]+\/?$/.test(pathname || "") ||
    /^\/details\/person\/[^/]+\/?$/.test(pathname || "") ||
    isListDetailsRoute ||
    isSeasonDetailsRoute ||
    isEpisodeDetailsRoute;
  // La baraja de recomendaciones comparte la composición móvil de la ficha: la
  // portada ocupa desde el borde superior y el navbar va TRANSPARENTE encima.
  // Se distingue de la ficha porque allí hay además un velo oscuro de
  // legibilidad; aquí la barra va limpia, sin ningún fondo.
  const isImmersiveRoute = isDetailsRoute;
  // DE UNA PÁGINA CON LA BARRA COMPACTADA A UNA FICHA, LA BARRA NO SE MUEVE.
  // Las dos acaban en el mismo sitio, pero de formas distintas: la página
  // compacta con `transform` (fila de 64px subida 16 y bajada 8) y la ficha
  // nace con la fila de 48px. El alto cambiaba al instante y los `transform`
  // se deshacían con su transición, así que la barra saltaba 8px hacia arriba
  // y volvía a bajar en 300 ms (medido en el móvil). Se calcula en el render
  // para que el cambio y la ausencia de transición lleguen en el mismo commit.
  const [immersiveShown, setImmersiveShown] = useState(isImmersiveRoute);
  const [instantTopbar, setInstantTopbar] = useState(false);
  if (immersiveShown !== isImmersiveRoute) {
    setImmersiveShown(isImmersiveRoute);
    if (isImmersiveRoute && isScrolled) setInstantTopbar(true);
  }
  // Las transiciones vuelven tras pintar el estado final.
  useEffect(() => {
    if (!instantTopbar) return undefined;
    let second = 0;
    const first = window.requestAnimationFrame(() => {
      second = window.requestAnimationFrame(() => setInstantTopbar(false));
    });
    return () => {
      window.cancelAnimationFrame(first);
      window.cancelAnimationFrame(second);
    };
  }, [instantTopbar]);
  // En escritorio, las fichas comparten la entrada transparente de los
  // dashboards: el glass se reserva para cuando el usuario ya ha empezado a
  // desplazarse. En móvil se mantiene la composición específica de la ficha.
  // Los detalles de listas y colecciones también: su fondo (backdrop de la
  // colección, mosaico de la lista o backdrop del título) llega hasta arriba
  // y se ve entero detrás de la barra (ver UnifiedListDetailsLayout).
  const desktopDetailsNavMode = isImmersiveRoute && !isScrolled;

  const activePath = pendingHref || pathname;
  const isActive = (href) =>
    activePath === href || (href !== "/" && activePath?.startsWith(href));

  const desktopNavTabsRef = useRef(null);
  const [activeDesktopRect, setActiveDesktopRect] = useState(null);
  const [desktopNavMounted, setDesktopNavMounted] = useState(false);

  useLayoutEffect(() => {
    const container = desktopNavTabsRef.current;
    if (!container) return;

    const measure = () => {
      const activeEl =
        container.querySelector(`[data-desktop-nav-href="${activePath}"]`) ||
        (activePath === "/" ? container.querySelector(`[data-desktop-nav-href="/"]`) : null);

      if (activeEl) {
        const left = activeEl.offsetLeft;
        const width = activeEl.offsetWidth;
        setActiveDesktopRect((prev) => {
          if (prev && prev.left === left && prev.width === width && prev.href === activePath) {
            return prev;
          }
          return { left, width, href: activePath };
        });
      } else {
        setActiveDesktopRect(null);
      }
    };

    measure();
    if (!desktopNavMounted) {
      setDesktopNavMounted(true);
    }

    const observer = new ResizeObserver(measure);
    observer.observe(container);
    return () => observer.disconnect();
  }, [activePath, desktopNavMounted]);

  const prefetchNavRoute = useCallback(
    (href) => {
      if (!href || currentPathname === href) return;
      router.prefetch(href);
    },
    [currentPathname, router],
  );

  // Prefetch por intención del puntero/foco: cuando el usuario apunta o enfoca
  // un enlace de sección, su chunk ya empieza a descargarse, de modo que al
  // pulsar la navegación es instantánea (sin esperar a descargar la página).
  const navPrefetchHandlers = useCallback(
    (href) => ({
      onMouseEnter: () => prefetchNavRoute(href),
      onFocus: () => prefetchNavRoute(href),
      onTouchStart: () => prefetchNavRoute(href),
      onClick: () => setPendingHref(href),
    }),
    [prefetchNavRoute],
  );

  useEffect(() => {
    const schedule =
      window.requestIdleCallback ||
      ((callback) => window.setTimeout(callback, 1200));
    const cancel =
      window.cancelIdleCallback ||
      ((handle) => window.clearTimeout(handle));

    const handle = schedule(
      () => {
        // Secciones siempre visibles en la navbar/barra inferior. Se precargan
        // en tiempo de inactividad para que el clic sea instantáneo también en
        // móvil, donde no hay hover previo.
        prefetchNavRoute("/movies");
        prefetchNavRoute("/series");
        prefetchNavRoute("/lists");
        prefetchNavRoute("/social");
        prefetchNavRoute("/in-progress");
        prefetchNavRoute("/favorites");
        prefetchNavRoute("/watchlist");
      },
      { timeout: 1800 },
    );

    return () => cancel(handle);
  }, [currentPathname, prefetchNavRoute]);

  const navLinkClass = (href) => {
    const active = isActive(href);
    const activeTextClass =
      href === "/movies"
        ? "text-sky-300 font-bold"
        : href === "/series"
          ? "text-fuchsia-300 font-bold"
          : href === "/discover"
            ? "text-indigo-300 font-bold"
            : href === "/biblioteca"
              ? "text-amber-300 font-bold"
              : "text-white font-bold";

    return `relative px-3.5 py-2 rounded-xl text-sm transition-all duration-300 ease-out ${
      active
        ? activeTextClass
        : isScrolled
          ? "text-zinc-200 font-bold hover:text-white hover:bg-white/10 hover:backdrop-blur-md"
          : "text-neutral-300 font-bold hover:text-white hover:bg-white/10 hover:backdrop-blur-md"
    } ${isScrolled ? "[text-shadow:0_2px_10px_rgba(0,0,0,1),0_1px_4px_rgba(0,0,0,0.8)]" : ""}`;
  };

  const getActiveTabStyle = (href) => {
    switch (href) {
      case "/movies":
        return "bg-gradient-to-b from-sky-500/25 via-sky-500/15 to-sky-400/20 backdrop-blur-md shadow-[0_4px_20px_-2px_rgba(56,189,248,0.28)]";
      case "/series":
        return "bg-gradient-to-b from-fuchsia-500/25 via-fuchsia-500/15 to-fuchsia-400/20 backdrop-blur-md shadow-[0_4px_20px_-2px_rgba(217,70,239,0.28)]";
      case "/discover":
        return "bg-gradient-to-b from-indigo-500/25 via-indigo-500/15 to-indigo-400/20 backdrop-blur-md shadow-[0_4px_20px_-2px_rgba(99,102,241,0.28)]";
      case "/biblioteca":
        return "bg-gradient-to-b from-amber-500/25 via-amber-500/15 to-amber-400/20 backdrop-blur-md shadow-[0_4px_20px_-2px_rgba(245,158,11,0.28)]";
      default:
        return "bg-gradient-to-b from-white/20 via-white/14 to-white/16 backdrop-blur-md shadow-[0_4px_20px_-2px_rgba(255,255,255,0.15)]";
    }
  };

  const iconLinkClass = (href, tone = "neutral") => {
    const active = isActive(href);

    const base =
      "relative group p-2 rounded-full transition-all duration-300 ease-out " +
      "hover:-translate-y-0.5 hover:scale-[1.05] active:scale-95 " +
      "focus:outline-none";

    const tones = {
      red: {
        hover:
          "hover:text-red-300 hover:bg-red-500/15 hover:backdrop-blur-md hover:shadow-[0_4px_12px_rgba(239,68,68,0.15)]",
        active: "text-red-200",
      },
      blue: {
        hover:
          "hover:text-sky-300 hover:bg-sky-500/15 hover:backdrop-blur-md hover:shadow-[0_4px_12px_rgba(14,165,233,0.15)]",
        active: "text-sky-200",
      },
      purple: {
        hover:
          "hover:text-fuchsia-300 hover:bg-fuchsia-500/15 hover:backdrop-blur-md hover:shadow-[0_4px_12px_rgba(217,70,239,0.15)]",
        active: "text-fuchsia-200",
      },
      green: {
        hover:
          "hover:text-emerald-300 hover:bg-emerald-500/15 hover:backdrop-blur-md hover:shadow-[0_4px_12px_rgba(16,185,129,0.15)]",
        active: "text-emerald-200",
      },
      amber: {
        hover:
          "hover:text-amber-300 hover:bg-amber-500/15 hover:backdrop-blur-md hover:shadow-[0_4px_12px_rgba(245,158,11,0.15)]",
        active: "text-amber-200",
      },
      indigo: {
        hover:
          "hover:text-indigo-300 hover:bg-indigo-500/15 hover:backdrop-blur-md hover:shadow-[0_4px_12px_rgba(99,102,241,0.15)]",
        active: "text-indigo-200",
      },
      // Rosa: la sección Social.
      pink: {
        hover:
          "hover:text-pink-300 hover:bg-pink-500/15 hover:backdrop-blur-md hover:shadow-[0_4px_12px_rgba(236,72,153,0.15)]",
        active: "text-pink-200",
      },
    };

    const t = tones[tone] || tones.amber;
    // En la fase inicial del hero (navbar transparente) los iconos pueden
    // perderse sobre backdrops claros: los aclaramos y les damos una sombra
    // oscura para garantizar contraste sobre cualquier fondo.
    const inactiveColor = heroNavMode ? "text-neutral-100" : "text-neutral-400";
    const heroShadow = heroNavMode
      ? " drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]"
      : "";
    return `${base} ${active ? t.active : t.hover} ${active ? "" : inactiveColor}${heroShadow}`;
  };

  // La sección ACTIVA conserva el color propio de su sección; las inactivas van
  // en blanco atenuado. Así la barra se lee limpia (un solo color a la vez) pero
  // la sección en la que estás mantiene su identidad. El halo del mismo tono es
  // suave a propósito: con uno fuerte, sobre un cristal tan difuminado, el color
  // se derramaba y ensuciaba la pieza.
  const MOBILE_BOTTOM_TONES = {
    gold: "text-amber-300 drop-shadow-[0_1.5px_4px_rgba(252,211,77,0.5)]",
    red: "text-red-400 drop-shadow-[0_1.5px_4px_rgba(248,113,113,0.5)]",
    blue: "text-sky-300 drop-shadow-[0_1.5px_4px_rgba(56,189,248,0.5)]",
    purple: "text-fuchsia-300 drop-shadow-[0_1.5px_4px_rgba(232,121,249,0.5)]",
    green: "text-emerald-300 drop-shadow-[0_1.5px_4px_rgba(52,211,153,0.5)]",
    indigo: "text-indigo-300 drop-shadow-[0_1.5px_4px_rgba(129,140,248,0.5)]",
    lime: "text-lime-300 drop-shadow-[0_1.5px_4px_rgba(190,242,100,0.5)]",
    // Rosa: el color propio de la sección Social (ver SocialClient).
    pink: "text-pink-300 drop-shadow-[0_1.5px_4px_rgba(244,114,182,0.5)]",
  };

  const navLinkClassMobileBottom = (href, tone = "blue") => {
    const active = isActive(href);

    return (
      "relative group flex h-[calc(100%_-_0.25rem)] min-w-0 flex-1 items-center justify-center rounded-full " +
      "transition-[color,transform] duration-300 ease-out " +
      "active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70 " +
      (active
        ? MOBILE_BOTTOM_TONES[tone] || MOBILE_BOTTOM_TONES.blue
        : "text-white/70 hover:text-white")
    );
  };

  const mobileBottomIconSlotClass =
    "relative z-10 flex items-center justify-center";

  const mobileBottomIconClass =
    // Iconos mayores en tablet, en proporción con la píldora (ver más abajo).
    "h-6 w-6 md:h-7 md:w-7 shrink-0 transform-gpu transition-all duration-300 ease-out drop-shadow-[0_1px_2px_rgba(0,0,0,0.6)]";
  const MOBILE_BOTTOM_ICON_STROKE = 2.2;

  // Lente de la sección activa: un CÍRCULO de cristal con la receta de los
  // botones de acción de las fichas (`.sv-lg-btn`): tinte del color de la
  // sección, brillo interior que se apaga antes del borde y halo exterior, sin
  // sombras `inset` que dibujen un aro. Ver `.sv-nav-lens` en globals.css. La
  // coloca y la mueve <BottomNavActiveLens>; el tono llega en `data-nav-tone`.
  const MOBILE_BOTTOM_LENS_CIRCLE_CLASS =
    "sv-nav-lens block aspect-square h-[88%] rounded-full";

  // Las fichas conservan siempre la presencia compacta de su entrada. Así el
  // progreso del hero no vuelve a agrandar los controles antes de que el resto
  // de rutas active la compactación por scroll.
  // La barra de busqueda de escritorio se repliega al pulsar FUERA de ella:
  // en el navbar, en la pagina, donde sea. Al desplegarse en linea no hay un
  // velo que capture el clic, asi que se escucha en el documento.
  //
  // "FUERA" NO INCLUYE SUS DESPLEGABLES: la lista de resultados y el menú de
  // filtros se pintan con `createPortal` al final del body, así que no cuelgan
  // de `desktopSearchRef` y un clic en ellos contaba como clic fuera. Como esto
  // escucha `pointerdown` —que va ANTES que el click—, al pulsar un resultado la
  // barra se replegaba, el portal se desmontaba y el click nunca llegaba a su
  // enlace: la búsqueda se cerraba sin navegar a nada. Es el mismo motivo por el
  // que el desplegable de Perfil tiene su segundo ref (`profileMenuPanelRef`)
  // unas líneas más abajo; aquí no sirve un ref porque los desplegables son de
  // SearchBar, otro componente.
  const desktopSearchRef = useRef(null);
  // TABLET: la misma barra en línea que en escritorio (no el overlay a
  // pantalla completa del móvil), con su propio estado y ref porque la de
  // escritorio sigue montada aunque esté oculta por CSS.
  const tabletSearchRef = useRef(null);
  useEffect(() => {
    if (!desktopSearchOpen && !tabletSearchOpen) return undefined;
    const fuera = (e) => {
      // Los desplegables de la barra (resultados y filtros) se pintan con
      // `createPortal` al final del body, así que NO cuelgan de la barra: sus
      // raíces se marcan con `data-search-portal` desde SearchBar y aquí se
      // consultan por el DOM. Con los refs no vale, porque viven en OTRO
      // componente (SearchBar) y desde Navbar ni existen.
      if (e.target instanceof Element && e.target.closest("[data-search-portal]")) return;
      if (!desktopSearchRef.current?.contains(e.target)) setDesktopSearchOpen(false);
      if (!tabletSearchRef.current?.contains(e.target)) setTabletSearchOpen(false);
    };
    document.addEventListener("pointerdown", fuera);
    return () => document.removeEventListener("pointerdown", fuera);
  }, [desktopSearchOpen, tabletSearchOpen]);

  // TABLET: SECCIONES EN LA BARRA SUPERIOR SI CABEN. Inicio, Películas,
  // Series, Descubrir y Biblioteca van a la izquierda, tras el botón del menú
  // lateral, como en escritorio; si chocarían con el grupo de la derecha
  // (búsqueda, alertas y perfil) se recogen y queda solo el menú. El logo
  // centrado se mantiene únicamente si cabe ENTRE los dos grupos sin tocarlos.
  //   "full"     → secciones + logo
  //   "sections" → secciones, sin logo
  //   "compact"  → sin secciones (logo centrado, como antes)
  // Se mide el ancho NATURAL de las secciones (su fila interior es `w-max` y no
  // depende de si se muestran), así que mostrar u ocultar no cambia la medida
  // ni hace oscilar el resultado. Las clases que lo aplican van con `md:`: en
  // teléfono no hay secciones arriba aunque la medida diga otra cosa.
  const tabletRowRef = useRef(null);
  const tabletMenuButtonRef = useRef(null);
  const tabletSectionsInnerRef = useRef(null);
  const [tabletNavFit, setTabletNavFit] = useState("sections");
  useLayoutEffect(() => {
    const row = tabletRowRef.current;
    const menuButton = tabletMenuButtonRef.current;
    const sections = tabletSectionsInnerRef.current;
    const right = mobileRightRef.current;
    if (!row || !menuButton || !sections || !right) return undefined;

    const GAP = 16; // aire mínimo entre grupos
    const LOGO_GAP = 32; // con menos, el logo se lee pegado a «Biblioteca»
    const LOGO_HALF = 28; // el logo mide 56px (ver su <span>)
    const measure = () => {
      const style = window.getComputedStyle(row);
      const rowWidth = row.clientWidth;
      const leftEnd =
        parseFloat(style.paddingLeft) + menuButton.offsetWidth + 2 + sections.offsetWidth;
      const rightStart = rowWidth - parseFloat(style.paddingRight) - right.offsetWidth;
      const center = rowWidth / 2;
      const next =
        leftEnd + LOGO_GAP <= center - LOGO_HALF &&
        rightStart - LOGO_GAP >= center + LOGO_HALF
          ? "full"
          : leftEnd + GAP <= rightStart
            ? "sections"
            : "compact";
      setTabletNavFit((prev) => (prev === next ? prev : next));
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    observer.observe(sections);
    observer.observe(right);
    return () => observer.disconnect();
  }, []);
  // Con la búsqueda abierta, el campo crece hacia la izquierda sobre ellos.
  const tabletSectionsShown = tabletNavFit !== "compact" && !tabletSearchOpen;
  const tabletLogoHidden = tabletSearchOpen || tabletNavFit === "sections";

  // Desplegable del perfil: se cierra al pulsar fuera y con Escape, como
  // cualquier menú del sistema.
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  // El asistente se abre desde DOS sitios (su icono de la barra y la fila del
  // desplegable de Perfil), así que su estado vive aquí y el componente se monta
  // una sola vez, FUERA del desplegable. Si viviera dentro, al cerrarse el menú
  // se desmontaría su panel -- y el menú se cierra en cuanto se pulsa fuera, que
  // es justo lo que pasa al usar el asistente.
  const profileMenuRef = useRef(null);
  const mobileRightRef = useRef(null);
  // El panel se saca de la barra con un portal (ver más abajo), así que deja de
  // estar dentro de `profileMenuRef`: sin este segundo ref, pulsar en el propio
  // menú contaría como "pulsar fuera" y lo cerraría.
  const [profileMenuPosition, setProfileMenuPosition] = useState(null);
  // Entrada y salida: la de los modales de los botones de acción de las fichas
  // (nace del avatar y vuelve a él). Al cerrar, la posición vuelve a null: la
  // salida usa la última que tuvo.
  const profileMenuMotion = useActionModalMotion(profileMenuOpen && profileMenuPosition != null, {
    anchor: "below",
  });
  const profileMenuPanelRef = profileMenuMotion.panelRef;
  const shownProfileMenuPosition = useHeldWhileOpen(
    { position: profileMenuPosition },
    profileMenuOpen,
  ).position;
  // ¿Fondo claro detrás del menú? Entonces iconos y títulos toman el estilo
  // de los botones de la barra (`.sv-glass-menu-item` en globals.css). Se mide
  // al pasar el ratón por el avatar, para tenerlo listo al abrir, y otra vez al
  // abrir. Sin medida (o fondo oscuro) el menú queda como siempre.
  const [profileMenuLight, setProfileMenuLight] = useState(false);
  const profileMenuMeasureRef = useRef(0);
  const measureProfileMenuBackdrop = useCallback(() => {
    const anchor = profileMenuRef.current?.getBoundingClientRect();
    if (!anchor) return;
    // Mismo rectángulo que calcula `profileMenuPosition`.
    const viewportPadding = 16;
    const width = Math.min(256, window.innerWidth - viewportPadding * 2);
    const left = Math.min(
      window.innerWidth - width - viewportPadding,
      Math.max(viewportPadding, anchor.right - width),
    );
    const top = anchor.bottom + 20;
    const height = profileMenuPanelRef.current?.offsetHeight || 480;
    const id = ++profileMenuMeasureRef.current;
    measureBackdropLuminance(
      { left, top, width, height },
      {
        exclude: [
          profileMenuPanelRef.current,
          profileMenuRef.current?.closest("nav") || profileMenuRef.current,
        ],
      },
    ).then((luminance) => {
      if (id !== profileMenuMeasureRef.current) return;
      setProfileMenuLight(luminance != null && luminance >= LIGHT_BACKDROP_LUMINANCE);
    });
  }, [profileMenuPanelRef]);
  useEffect(() => {
    if (profileMenuOpen) measureProfileMenuBackdrop();
  }, [profileMenuOpen, measureProfileMenuBackdrop]);
  const [profilePortalReady, setProfilePortalReady] = useState(false);
  useEffect(() => {
    setProfilePortalReady(true);
  }, []);
  useEffect(() => {
    if (!profileMenuOpen) return undefined;
    const fuera = (e) => {
      if (profileMenuRef.current?.contains(e.target)) return;
      if (profileMenuPanelRef.current?.contains(e.target)) return;
      setProfileMenuOpen(false);
    };
    const escape = (e) => {
      if (e.key === "Escape") setProfileMenuOpen(false);
    };
    document.addEventListener("pointerdown", fuera);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", fuera);
      document.removeEventListener("keydown", escape);
    };
  }, [profileMenuOpen, profileMenuPanelRef]);

  // Posición del panel, ahora que va por portal y no cuelga del botón. Mismo
  // procedimiento que los desplegables de la barra de búsqueda: se mide el botón
  // y se recalcula en scroll y resize (con `capture`, para enterarse también de
  // los scrolls de contenedores internos).
  useLayoutEffect(() => {
    if (!profileMenuOpen || !profileMenuRef.current) {
      setProfileMenuPosition(null);
      return undefined;
    }

    let frameId = 0;
    const updatePosition = () => {
      // Se mide el CONTENEDOR, no el botón: el botón lleva `-mr-1.5` y sobresale
      // 6px por la derecha. El panel se alineaba con el borde del contenedor
      // (`right-0`), así que medir el botón lo correría esos 6px.
      frameId = 0;
      const rect = profileMenuRef.current?.getBoundingClientRect();
      if (!rect) return;

      const viewportPadding = 16;
      // 256px = el `w-64` que tenía el panel cuando iba anclado al botón.
      const width = Math.min(256, window.innerWidth - viewportPadding * 2);
      const left = Math.min(
        window.innerWidth - width - viewportPadding,
        Math.max(viewportPadding, rect.right - width),
      );
      // 20px = el `mt-5` anterior, que es lo que dejaba 12px de aire respecto al
      // borde de la barra.
      const next = { top: rect.bottom + 20, left, width };

      setProfileMenuPosition((current) =>
        current &&
        current.top === next.top &&
        current.left === next.left &&
        current.width === next.width
          ? current
          : next,
      );
    };
    const schedulePositionUpdate = () => {
      if (!frameId) frameId = window.requestAnimationFrame(updatePosition);
    };

    updatePosition();
    window.addEventListener("resize", schedulePositionUpdate);
    window.addEventListener("scroll", schedulePositionUpdate, true);
    return () => {
      window.cancelAnimationFrame(frameId);
      window.removeEventListener("resize", schedulePositionUpdate);
      window.removeEventListener("scroll", schedulePositionUpdate, true);
    };
  }, [profileMenuOpen]);

  // El encogido al compactar está calibrado para un móvil de 390px, donde la
  // barra se queda en 48px y los controles necesitan ceder sitio. En tablet la
  // barra compactada mide 56px y aplicar ese mismo 0,82 dejaba el selector en
  // ~34px flotando en una franja de 56: mucho aire arriba y abajo. Ahí se
  // encoge solo lo justo para que se note la compactación.
  const mobileTopControlScaleClass = isImmersiveRoute
    ? "scale-[0.8] md:scale-[0.95]"
    : isScrolled
      ? "scale-[0.82] md:scale-[0.95]"
      : "scale-100";

  // Menú inferior fijo: las secciones siempre son accesibles; cada página muestra
  // su conexión necesaria si la cuenta correspondiente no está enlazada. La
  // selección llega de las preferencias de la cuenta y se sanea antes de pintar.
  const mobileBottomItems = getMobileBottomNavItems(
    preferences?.uiSettings?.mobileBottomNav,
  );
  // Sección activa de la barra inferior y su tono, para la cápsula.
  const mobileBottomActive = mobileBottomItems.find((entry) => isActive(entry.href));
  // Barra lateral de escritorio. Fuera de sus páginas NO está montada: solo
  // vive lo que dura su salida. Al entrar se monta fuera de pantalla y pasa a
  // visible dos fotogramas después (si no, el primer pintado ya sería el estado
  // final y no se vería entrar); al salir se anima fuera y se desmonta.
  const desktopSideNavRoute = showsDesktopSideNav(pathname);
  const [desktopSideNavMounted, setDesktopSideNavMounted] = useState(false);
  const [desktopSideNavShown, setDesktopSideNavShown] = useState(false);
  useEffect(() => {
    if (!desktopSideNavRoute) {
      setDesktopSideNavShown(false);
      const timer = window.setTimeout(
        () => setDesktopSideNavMounted(false),
        DESKTOP_SIDE_NAV_EXIT_MS,
      );
      return () => window.clearTimeout(timer);
    }
    setDesktopSideNavMounted(true);
    let frameId = window.requestAnimationFrame(() => {
      frameId = window.requestAnimationFrame(() => setDesktopSideNavShown(true));
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [desktopSideNavRoute]);
  const loginHref = `/login?next=${encodeURIComponent(
    currentPathname || "/",
  )}`;
  const profileAuthLoading = !hydrated;

  // Con la búsqueda (móvil/tablet) o el menú lateral abiertos, la página de
  // debajo NO se desplaza. Antes solo se ponía `overflow: hidden` en <body>,
  // pero quien se desplaza de verdad es <html> (ver useBodyScrollLock), así que
  // el fondo seguía moviéndose; y en táctil el arrastre acababa en el «tirar
  // para actualizar». useBodyScrollLock bloquea <html> y <body>, corta el
  // rebote y activa la guardia táctil: solo se mueve lo que tiene scroll propio
  // (la lista del menú), nunca la búsqueda ni el fondo.
  const overlayOpen = showMobileSearch || mobileMenuOpen;
  useBodyScrollLock(overlayOpen);
  // En la app de Android, además, su «deslizar para recargar» nativo.
  useAppPullToRefreshLock(overlayOpen);

  return (
    <>
      {/* ===================== TOP BAR ===================== */}
      {/* En páginas con FeaturedHero (arriba del todo) la navbar es transparente
          sobre el hero, con un velo oscuro mínimo para que los botones se vean;
          al hacer scroll aparece el fondo glass difuminado. */}
      <nav
        // Con una vista lateral abierta en el móvil (`data-sv-sheet-open`)
        // conserva su cristal y sus animaciones: la zona superior (barra
        // superior y franja de la barra de notificaciones) no cambia.
        data-sv-sheet-keep=""
        // Compactado por scroll en móvil/tablet: solo con `transform`, igual que
        // la barra inferior. Ver `.sv-topbar` en globals.css.
        data-compact={isScrolled && !isImmersiveRoute ? "" : undefined}
        // Vuelta atrás o paso de una página compactada a una ficha: el estado
        // final sin transición (ver `instantBars` e `instantTopbar`).
        data-bars-instant={instantBars || instantTopbar || peekHandoffPathname ? "" : undefined}
        // Relevo de la vista previa: ya con el estilo de la ficha, sube por
        // encima de la vista previa (globals.css). En el mismo render que el
        // estilo, para que nunca se vea la barra de la página de detrás.
        data-peek-handoff-styled={peekHandoffPathname ? "" : undefined}
        // Ficha / recomendaciones: nacen ya con el alto compacto (ver la fila
        // móvil). Lo leen los avisos emergentes para colocarse justo debajo.
        data-immersive={isImmersiveRoute ? "" : undefined}
        // Búsqueda móvil abierta: en la app de Android la barra queda por
        // encima de su velo (ver `.sv-mobile-search` en globals.css).
        data-search-open={showMobileSearch ? "" : undefined}
        // `pt-[var(--sv-safe-top,0px)]`: donde la página pasa por detrás de la
        // barra de estado o de la cámara (la app nativa de Android), la barra
        // baja ese hueco (ver `--sv-safe-top` en globals.css). Lo gana por
        // arriba, y su cristal y su velo lo cubren. En el navegador vale 0.
        className={`sv-topbar sticky top-0 z-40 w-full pt-[var(--sv-safe-top,0px)] transition-[background-color,backdrop-filter,box-shadow] duration-300 ${
          heroNavMode || desktopDetailsNavMode
            ? ""
            : isImmersiveRoute
              ? // FICHA / RECOMENDACIONES: escritorio glass tras scroll (desktop:);
                // MÓVIL transparente, compacto y visible/interactivo desde la
                // entrada. En la ficha el fondo glass y el crecimiento de altura
                // los aportan la capa interna y la fila móvil, GRADUALMENTE con
                // el scroll (--sv-hero-scroll); en recomendaciones no hay scroll,
                // así que la barra se queda transparente.
                // Sin tinte ni sombra en el <nav>: el cristal (con el tinte) va en
                // sus capas, que funden el borde inferior. La sombra dibujaba una
                // banda oscura bajo la barra.
                ""
              : // RESTO DE PÁGINAS: el mismo cristal líquido en móvil y en
                // escritorio, en su variante PLANA. El fondo se sigue viendo a
                // través igual (mismo tinte, desenfoque y saturación); lo que se
                // quita es el degradado de luz, que era lo que dibujaba la banda
                // clara en lo alto. El cristal lo pone la capa de abajo.
                // Sin sombra: dibujaba una banda oscura bajo la barra. El borde
                // lo funde el propio cristal (ver TopBarGlass).
                ""
        }`}
      >
        {/* EL CRISTAL DE LA BARRA VA EN UNA CAPA, NO EN EL <nav>. Un
            `backdrop-filter` en el <nav> lo convierte en backdrop root, y la
            barra de búsqueda en línea (escritorio y tablet) vive dentro: se
            quedaba sin fondo que difuminar y se veía plana, distinta de su
            desplegable (que va en portal a <body>). Con el cristal en una capa
            hermana, la barra muestrea la página igual que el desplegable.
            Las capas de reflejo (solo móvil/tablet) van DENTRO de esta capa,
            así siguen muestreando lo mismo que cuando colgaban del <nav>.
            Nunca en los estados transparentes, donde añadirían un velo.
            En MÓVIL y TABLET la barra es TRANSPARENTE arriba del todo y el
            cristal aparece al desplazarse (`.sv-topbar-glass-fade`): en reposo
            solo tenía detrás el fondo de la página, y en las de usuario lo
            teñía de su color. En escritorio el cristal estándar permanece
            visible, igual que en Favoritos y Pendientes. */}
        {!heroNavMode && !isImmersiveRoute && (
          <TopBarGlass className="-z-10 sv-topbar-glass-fade" dataScrolled={isScrolled} />
        )}
        {/* Ficha / recomendaciones en escritorio, tras el scroll. */}
        {isImmersiveRoute && !desktopDetailsNavMode && (
          <TopBarGlass className="-z-10 hidden desktop:block" />
        )}

        {isDetailsRoute && (
          <>
            {/* MÓVIL ficha: velo sutil SIEMPRE presente para que los iconos se
                lean sobre el póster con el navbar transparente en la entrada; en
                el scroll queda bajo el glass. */}
            <div
              aria-hidden
              className="desktop:hidden pointer-events-none absolute inset-0 bg-gradient-to-b from-black/45 via-black/10 to-transparent"
            />
            {/* Fondo GLASS que aparece GRADUALMENTE con el scroll, al mismo
                paso que la portada se convierte en fondo, sin afectar a los
                iconos. La opacidad la decide `.sv-details-nav-glass` en
                globals.css: en TELÉFONO sigue solo al progreso del scroll; en
                TABLET (sin ese progreso) aparece al empezar a desplazarse. */}
            {/* Cada capa lleva la clase de la opacidad por scroll: aparecen y
                desaparecen juntas, sin un contenedor con opacidad que apagaría
                su desenfoque mientras dura el fundido. */}
            <TopBarGlass className="sv-details-nav-glass desktop:hidden" dataScrolled={isScrolled} />
          </>
        )}
        {/* ---------------- Desktop ---------------- */}
        <div
          ref={desktopHeaderRef}
          className="hidden h-16 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 desktop:grid"
        >
          {/* Izquierda */}
          <div
            ref={desktopLeftRef}
            className="flex min-w-0 items-center gap-8 pl-6 -ml-10"
          >
            <Link href="/" className="block h-12 overflow-hidden flex-shrink-0">
              {/* Sombra en el envoltorio, como en móvil: se lee sobre fondos claros. */}
              <div className="h-full w-[120px] flex items-center justify-center overflow-hidden drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">
                <OptimizedImage
                  src="/logo-TSV-sinFondo.png"
                  alt="The Show Verse"
                  width={48}
                  height={48}
                  className="h-full w-[48px] object-contain scale-[2.5] origin-left"
                />
              </div>
            </Link>

            <div
              ref={desktopNavTabsRef}
              className="relative flex items-center gap-4"
            >
              {activeDesktopRect && (
                <div
                  className={`absolute top-0 bottom-0 rounded-xl pointer-events-none transform-gpu ${getActiveTabStyle(activeDesktopRect.href)} ${
                    desktopNavMounted
                      ? "transition-[transform,width,opacity,background-color,box-shadow] duration-220 ease-[cubic-bezier(0.2,0,0.1,1)]"
                      : "transition-none"
                  }`}
                  style={{
                    transform: `translate3d(${activeDesktopRect.left}px, 0, 0)`,
                    width: `${activeDesktopRect.width}px`,
                  }}
                />
              )}

              <Link
                href="/"
                data-desktop-nav-href="/"
                onClick={() => setPendingHref("/")}
                className={navLinkClass("/")}
              >
                <span className="relative z-10">{t("nav_home", "Inicio")}</span>
              </Link>
              <Link
                href="/movies"
                data-desktop-nav-href="/movies"
                prefetch
                onMouseEnter={() => prefetchNavRoute("/movies")}
                onFocus={() => prefetchNavRoute("/movies")}
                onClick={() => setPendingHref("/movies")}
                className={navLinkClass("/movies")}
              >
                <span className="relative z-10">{t("nav_movies", "Películas")}</span>
              </Link>
              <Link
                href="/series"
                data-desktop-nav-href="/series"
                prefetch
                onMouseEnter={() => prefetchNavRoute("/series")}
                onFocus={() => prefetchNavRoute("/series")}
                onClick={() => setPendingHref("/series")}
                className={navLinkClass("/series")}
              >
                <span className="relative z-10">{t("nav_series", "Series")}</span>
              </Link>
              <Link
                href="/discover"
                data-desktop-nav-href="/discover"
                prefetch
                {...navPrefetchHandlers("/discover")}
                className={navLinkClass("/discover")}
              >
                <span className="relative z-10">{t("nav_discover", "Descubrir")}</span>
              </Link>
              <Link
                href="/biblioteca"
                data-desktop-nav-href="/biblioteca"
                prefetch
                {...navPrefetchHandlers("/biblioteca")}
                className={navLinkClass("/biblioteca")}
              >
                <span className="relative z-10">{t("nav_library", "Biblioteca")}</span>
              </Link>

            </div>
          </div>

          {/* Centro: carril vacío a propósito. El buscador se mudó a la
              derecha, como icono que despliega el campo; este hueco flexible es
              lo que mantiene las secciones a la izquierda y el perfil pegado al
              borde, sin que ninguno de los dos se mueva al desplegarlo. */}
          <div aria-hidden="true" className="min-w-0" />

          {/* DERECHA — al estilo Netflix: solo buscar y perfil.
              Las secciones que antes vivían aquí como una fila de nueve iconos
              (indescifrables sin pasar el ratón por encima) se han mudado al
              desplegable del perfil, en dos columnas. */}
          {/* Con el drawer de la ficha abierto, este bloque se aparta hacia la
              izquierda para no quedar debajo. El recorrido sale del carril
              central vacío y lo acota `--sv-navbar-right-shift-max`; ver
              `.sv-navbar-right-shift` en globals.css. */}
          <div
            ref={desktopRightRef}
            className="sv-navbar-right-shift flex shrink-0 items-center gap-2 pr-12"
          >
            {/* Buscar va PRIMERO en esta zona: es la acción más frecuente y así
                queda pegada al contenido, no escondida entre los extremos.
                El ancho es lo único que se anima, así que la barra no salta. */}
            {/* «HOY», como en Trakt: caras de quien tiene historias y cuántas
                quedan sin ver. Lleva a la vista «Hoy» de Social. */}
            {account ? <TodayNavbarEntry /> : null}

            <div
              ref={desktopSearchRef}
              // `rounded-full` EN EL RECORTE. Este contenedor lleva
              // `overflow-hidden` para animar el ancho, y su radio era 0: la
              // pildora de dentro (redonda, con su fondo) se recortaba contra una
              // ventana de esquinas RECTAS, y por eso asomaba un rectangulo de
              // otro tono en las esquinas. Igualando el radio, el recorte sigue la
              // forma de la barra y no se ve nada mas que ella.
              className={`flex items-center overflow-hidden rounded-full transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                desktopSearchOpen ? "w-[34rem]" : "w-10"
              }`}
            >
              {desktopSearchOpen ? (
                <SearchBar
                  autoFocus
                  onEscape={() => setDesktopSearchOpen(false)}
                  onResultClick={() => setDesktopSearchOpen(false)}
                />
              ) : (
                <button
                  type="button"
                  onClick={() => setDesktopSearchOpen(true)}
                  className="grid h-10 w-10 place-items-center rounded-full text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
                  aria-label={t("search_input_label", "Buscar en The Show Verse")}
                >
                  <SearchIcon className="h-6 w-6" />
                </button>
              )}
            </div>

            {/* ALERTAS, entre Buscar y Perfil. Solo con sesión: sin cuenta
                no hay actividad que avisar. Mientras la sesión arranca se pinta
                su marcador, igual que el avatar, para que salga a la vez que
                Buscar y Perfil. */}
            {profileAuthLoading ? (
              <AlertsMenuBoot heroNavMode={heroNavMode} />
            ) : account ? (
              <AlertsMenu
                account={account}
                heroNavMode={heroNavMode}
                alignRef={profileMenuRef}
              />
            ) : null}

            {profileAuthLoading ? (
              // MISMO RECUADRO QUE EL BOTÓN REAL, flecha incluida. Si el
              // marcador solo pintase el disco, al hidratar aparecería de
              // repente la flecha y el conjunto se desplazaría; con la pieza
              // completa el relevo no se nota. La flecha se oculta cuando no
              // hay sesión cacheada (regla `.avatar-boot-chevron`), porque
              // entonces lo que va a salir ahí es "Iniciar sesión".
              <div className="relative ml-1">
                <div aria-hidden="true" className={PROFILE_TRIGGER_SHELL}>
                  <UserAvatarBoot />
                  <ChevronDown className={`avatar-boot-chevron ${PROFILE_TRIGGER_CHEVRON}`} />
                </div>
              </div>
            ) : !account ? (
              <a
                href={loginHref}
                className="ml-1 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-full text-sm font-medium transition-colors"
              >
                {t("nav_login", "Iniciar sesión")}
              </a>
            ) : (
              <div ref={profileMenuRef} className="relative ml-1">
                <button
                  type="button"
                  onClick={() => setProfileMenuOpen((v) => !v)}
                  onPointerEnter={measureProfileMenuBackdrop}
                  aria-haspopup="menu"
                  aria-expanded={profileMenuOpen}
                  aria-label={t("nav_profile", "Perfil")}
                  className={`${PROFILE_TRIGGER_SHELL} transition-colors hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70`}
                >
                  <UserAvatar
                    account={account}
                    className={
                      heroNavMode ? "drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]" : ""
                    }
                  />
                  <ChevronDown
                    className={`${PROFILE_TRIGGER_CHEVRON} transition-transform duration-200 ${
                      profileMenuOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>

                {/* EL PANEL SALE DE LA BARRA, no cuelga del botón.
                    `backdrop-filter` solo difumina lo que hay detrás DENTRO de
                    su raíz de composición, y un ancestro que también lo use
                    abre una raíz nueva. La barra gana su cristal al hacer
                    scroll (`LIQUID_GLASS_BAR_FLAT` / `desktop:backdrop-blur`),
                    así que a partir de ahí el panel se quedaba sin nada que
                    difuminar y se veía transparente -- justo el síntoma. Con el
                    portal cuelga de <body>, fuera de esa raíz, y conserva el
                    cristal en todo momento. Es lo mismo que hacen los
                    desplegables de la barra de búsqueda. */}
                {profilePortalReady &&
                  createPortal(
                    profileMenuMotion.present && shownProfileMenuPosition ? (
                        <div
                          ref={profileMenuPanelRef}
                          role="menu"
                          style={shownProfileMenuPosition}
                          data-light-backdrop={profileMenuLight ? "" : undefined}
                          // MISMO CRISTAL Y MISMA FORMA que el desplegable de la barra de
                          // busqueda: identico `LIQUID_GLASS_PANEL`, mismo radio
                          // (rounded-2xl) y misma capa. Antes iba con rounded-3xl y un
                          // z-index mucho mas bajo, asi que se leian como dos piezas
                          // distintas.
                          // Ancho, posicion y separacion respecto a la barra los
                          // fija ahora `profileMenuPosition` (antes: `w-64`,
                          // `right-0 top-full` y `mt-5`), porque con el portal ya
                          // no hay un contenedor del que colgar.
                          className={`fixed z-[99999] overflow-hidden rounded-2xl p-2 text-white ${LIQUID_GLASS_PANEL}${
                            profileMenuMotion.closing ? " pointer-events-none" : ""
                          }`}
                        >
                          {/* Una columna, en el mismo orden que el menú lateral de
                              móvil/tablet. */}
                          <div className="flex flex-col">
                            {PROFILE_MENU_GROUPS.map((items) => (
                              <div key={items[0].href}>
                                {items.map(({ href, label, Icon, tone }) => (
                                  <Link
                                    key={href}
                                    href={href}
                                    prefetch
                                    {...navPrefetchHandlers(href)}
                                    role="menuitem"
                                    onClick={() => setProfileMenuOpen(false)}
                                    aria-current={isActive(href) ? "page" : undefined}
                                    className={`sv-glass-menu-item flex items-center gap-3 rounded-xl px-3 py-2 text-[15px]/5 transition-colors ${
                                      isActive(href)
                                        ? "bg-white/10 font-bold text-white"
                                        : "text-zinc-300 hover:bg-white/5 hover:text-white"
                                    }`}
                                  >
                                    <Icon className={`h-[18px] w-[18px] shrink-0 ${tone}`} />
                                    <span className="truncate">{label}</span>
                                  </Link>
                                ))}
                                <div className="my-2.5 h-px bg-white/5" />
                              </div>
                            ))}

                            {/* Resumen anual ("Tu año en The Show Verse"). */}
                            <Link
                              href="/recap"
                              role="menuitem"
                              onClick={() => setProfileMenuOpen(false)}
                              aria-current={isActive("/recap") ? "page" : undefined}
                              className={`sv-glass-menu-item flex items-center gap-3 rounded-xl px-3 py-2 text-[15px]/5 transition-colors ${
                                isActive("/recap")
                                  ? "bg-white/10 font-bold text-white"
                                  : "text-zinc-300 hover:bg-white/5 hover:text-white"
                              }`}
                            >
                              <PartyPopper className="h-[18px] w-[18px] shrink-0 text-lime-300" />
                              <span className="truncate">Recap</span>
                            </Link>


                            {/* El Asistente («Qué ver con IA») es una página propia
                                (/assistant), ya no un panel que el navbar
                                tenía que mantener montado. */}
                            <Link
                              href="/assistant"
                              role="menuitem"
                              onClick={() => setProfileMenuOpen(false)}
                              aria-current={isActive("/assistant") ? "page" : undefined}
                              className={`sv-glass-menu-item flex items-center gap-3 rounded-xl px-3 py-2 text-[15px]/5 transition-colors ${
                                isActive("/assistant")
                                  ? "bg-white/10 font-bold text-white"
                                  : "text-zinc-300 hover:bg-white/5 hover:text-white"
                              }`}
                            >
                              <Sparkles className="h-[18px] w-[18px] shrink-0 text-cyan-400" />
                              <span className="truncate">Asistente</span>
                            </Link>
                          </div>
                        </div>
                      ) : null,
                    document.body,
                  )}
              </div>
            )}
          </div>

        </div>

        {/* ---------------- Mobile ---------------- */}
        <div
          ref={tabletRowRef}
          // Con el drawer abierto, la barra entera se recoge: en TABLET el panel
          // también tapa su lado derecho. Se aparta la barra, no solo su bloque
          // de perfil, porque va con `justify-between` y encoger el contenedor
          // recoloca los tres grupos de una vez (menú, logo y perfil) en vez de
          // dejar el logo descentrado respecto a lo que se ve.
          className={`sv-navbar-touch-shift desktop:hidden sv-topbar-row relative flex items-center justify-between px-2 md:px-3 ${
            // EL ALTO YA NO SE ANIMA. Pasar de h-16 a h-12 con `transition-
            // [height]` volvía a maquetar la barra y, por ser `sticky`, la página
            // entera en cada fotograma, y además subía el contenido 16px de golpe
            // al dejar de ocupar ese hueco. Al hacer scroll la barra conserva su
            // alto y se compacta con `transform` (ver `.sv-topbar` en
            // globals.css), igual que la inferior.
            //
            // Ficha / recomendaciones nacen ya compactas y no cambian con el
            // scroll: ahí se queda el alto final. En tablet gana alto para que
            // los controles no floten en una franja pensada para 390px.
            isImmersiveRoute ? "h-12 md:h-14" : "h-16"
          }`}
          // Barra compacta: los iconos de menú, búsqueda y alertas recuperan
          // algo de tamaño (`.sv-topbar-icon` en globals.css).
          data-compact-controls={isImmersiveRoute || isScrolled ? "" : undefined}
        >
          {/* Izquierda: el menú lateral concentra la navegación principal en
              móvil. En TABLET, si caben (ver `tabletNavFit`), las cinco
              secciones principales le siguen en la barra, como en escritorio. */}
          <div
            className={`sv-topbar-start flex flex-shrink-0 origin-left items-center gap-0.5 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${mobileTopControlScaleClass}`}
          >
            <button
              ref={tabletMenuButtonRef}
              type="button"
              onClick={() => {
                // En la app de Android la barra sigue a la vista con la
                // búsqueda abierta: el menú la sustituye.
                setShowMobileSearch(false);
                setMobileMenuOpen(true);
              }}
              aria-label={t("open_menu", "Abrir menú")}
              aria-controls="mobile-navigation-drawer"
              aria-expanded={mobileMenuOpen}
              aria-haspopup="dialog"
              // Mismo botón que búsqueda y alertas: sombra oscura bajo el icono
              // para que se lea sobre portadas y fondos claros.
              className="grid h-11 w-11 place-items-center rounded-full text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)] transition-transform duration-200 active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/80"
            >
              <span className="sv-topbar-icon" aria-hidden="true">
                <Menu className="h-6 w-6" strokeWidth={2.2} />
              </span>
            </button>
            {/* MÓVIL: la búsqueda abre el overlay a pantalla completa. */}
            <button
              type="button"
              // Alterna: en la app de Android este botón sigue visible sobre
              // la búsqueda abierta y la cierra.
              onClick={() => setShowMobileSearch((open) => !open)}
              aria-expanded={showMobileSearch}
              className="grid h-11 w-11 place-items-center rounded-full text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)] transition-transform duration-200 active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/80 md:hidden"
              aria-label="Buscar"
            >
              <span className="sv-topbar-icon" aria-hidden="true">
                <SearchIcon className="h-6 w-6" />
              </span>
            </button>
            {/* TABLET: secciones principales. Cuando no caben, el envoltorio se
                queda a ancho 0 (la fila interior conserva su ancho natural para
                poder medirla) y deja de ser enfocable. */}
            <div
              aria-hidden={tabletSectionsShown ? undefined : true}
              inert={!tabletSectionsShown}
              className={`hidden overflow-hidden transition-opacity duration-200 motion-reduce:transition-none md:flex ${
                tabletSectionsShown ? "opacity-100" : "pointer-events-none w-0 opacity-0"
              }`}
            >
              <nav
                ref={tabletSectionsInnerRef}
                aria-label={t("mobile_bottom_nav_label", "Navegación principal")}
                className="flex w-max items-center gap-1 pl-1"
              >
                {[
                  ["/", "nav_home", "Inicio"],
                  ["/movies", "nav_movies", "Películas"],
                  ["/series", "nav_series", "Series"],
                  ["/discover", "nav_discover", "Descubrir"],
                  ["/biblioteca", "nav_library", "Biblioteca"],
                ].map(([href, labelKey, fallback]) => (
                  <Link
                    key={href}
                    href={href}
                    prefetch
                    {...navPrefetchHandlers(href)}
                    aria-current={isActive(href) ? "page" : undefined}
                    className={`${navLinkClass(href)} whitespace-nowrap ${
                      isActive(href) ? getActiveTabStyle(href) : ""
                    } ${isScrolled ? "" : "[text-shadow:0_1px_3px_rgba(0,0,0,0.9)]"}`}
                  >
                    {t(labelKey, fallback)}
                  </Link>
                ))}
              </nav>
            </div>
          </div>

          {/* Centro: el logo lleva al dashboard de Inicio.

              Va CENTRADO EN LA PANTALLA (posición absoluta), no repartiendo el
              hueco sobrante: así no se desplaza con los controles de los lados. */}
          <Link
            href="/"
            prefetch
            {...navPrefetchHandlers("/")}
            aria-label={t("nav_home", "Inicio")}
            // `sv-topbar-logo`: en la app de Android la barra va en la franja de
            // la cámara y el logo, que quedaría bajo ella, no se muestra.
            className={`sv-topbar-logo absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none active:scale-95 ${mobileTopControlScaleClass} ${
              tabletLogoHidden ? "md:pointer-events-none md:opacity-0" : ""
            }`}
            aria-hidden={tabletLogoHidden || undefined}
            tabIndex={tabletLogoHidden ? -1 : undefined}
          >
            {/* TAMAÑO REAL DEL LOGO. El PNG lleva mucho margen transparente: su
                tinta ocupa el 39,6% del ancho y el 34,2% del alto. Por eso la
                imagen se amplía ×2.8 sobre una caja de 40px —la tinta acaba
                midiendo ~44×38px, que es el tamaño con el que se diseñó la
                barra— y el contenedor la RECORTA a 56px: así el botón no invade
                el sitio del selector aunque la imagen escalada sea mucho más
                ancha que su marco.

                Misma sombra oscura que los iconos de la barra, para que la
                parte blanca del logo se lea sobre portadas y fondos claros. Va
                en este envoltorio y no en la imagen: sobre la imagen escalada
                ×2.8 la sombra crecería también. */}
            <span className="flex h-10 w-[56px] items-center justify-center overflow-hidden drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">
              <OptimizedImage
                src="/logo-TSV-sinFondo.png"
                alt=""
                width={40}
                height={40}
                className="h-full w-[40px] object-contain scale-[2.8] origin-center"
              />
            </span>
          </Link>

          {/* Derecha: alertas y perfil; en TABLET, búsqueda, alertas y perfil,
              en el mismo orden que en escritorio. */}
          <div
            ref={mobileRightRef}
            className={`sv-topbar-end flex flex-shrink-0 origin-right items-center gap-2 pr-1 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${mobileTopControlScaleClass}`}
          >
            {account ? <TodayNavbarEntry variant="mobile" /> : null}
            {/* TABLET: la barra se despliega EN LÍNEA, como en escritorio, y
                crece hacia la izquierda. El ancho deja libres el menú y el resto
                de este grupo; el logo y las secciones se apartan mientras está
                abierta porque quedan debajo. */}
            <div
              ref={tabletSearchRef}
              className={`hidden items-center overflow-hidden rounded-full transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none md:flex ${
                tabletSearchOpen ? "w-[min(34rem,calc(100vw-13rem))]" : "w-11"
              }`}
            >
              {tabletSearchOpen ? (
                <SearchBar
                  autoFocus
                  onEscape={() => setTabletSearchOpen(false)}
                  onResultClick={() => setTabletSearchOpen(false)}
                />
              ) : (
                <button
                  type="button"
                  onClick={() => setTabletSearchOpen(true)}
                  className="grid h-11 w-11 place-items-center rounded-full text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)] transition-transform duration-200 active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/80"
                  aria-label="Buscar"
                >
                  <span className="sv-topbar-icon" aria-hidden="true">
                <SearchIcon className="h-6 w-6" />
              </span>
                </button>
              )}
            </div>
            {profileAuthLoading ? (
              <AlertsMenuBoot variant="mobile" />
            ) : account ? (
              <AlertsMenu account={account} variant="mobile" alignRef={mobileRightRef} />
            ) : null}
            {profileAuthLoading ? (
              <UserAvatarBoot />
            ) : !account ? (
              <a
                href={loginHref}
                className="bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded-full text-sm font-medium transition-colors"
              >
                Acceder
              </a>
            ) : (
              <UserAvatar account={account} />
            )}
          </div>
        </div>

        {/* Aviso de servidor caído (móvil/tablet): justo debajo de la barra. */}
        <OfflineBanner placement="below-nav" />
      </nav>

      {/* ===================== BOTTOM BAR (MÓVIL) ===================== */}
      <nav
        aria-label={t("mobile_bottom_nav_label", "Navegación principal")}
        data-bars-instant={instantBars || peekHandoffPathname ? "" : undefined}
        // Relevo de la vista previa: ya con el estilo de la ficha, sube por
        // encima de la vista previa (globals.css). En el mismo render que el
        // estilo, para que nunca se vea la barra de la página de detrás.
        data-peek-handoff-styled={peekHandoffPathname ? "" : undefined}
        // Píldora flotante con margen amplio a los lados. Solo se anima
        // `transform` (scale desde el borde inferior): al no tocar width/height
        // no hay recálculo de layout, así la compactación es fluida en todo
        // momento y en ambos sentidos del scroll.
        // AJUSTE PARA TABLET: la misma píldora, con cuerpo. A partir de 768px
        // (donde ya no hay móviles en vertical) crece de alto y de ancho y se
        // separa algo más del borde: en una pantalla de 10" la de 21,5rem se
        // veía como una pastilla diminuta perdida abajo.
        // El alto y el ancho de tablet se recortaron después (64px→60px y
        // 30rem→28rem, ~6% en los dos ejes para no deformar la píldora): con la
        // medida anterior pesaba de más sobre el contenido. La lente de la
        // sección activa es un % del alto, así que sigue el cambio sola.
        // Con el drawer abierto (tablet), esta barra se recoloca en el hueco
        // que queda a su izquierda: centrada ahí y, si hace falta, más
        // estrecha. Ver `.sv-navbar-bottom-shift` en globals.css.
        //
        // SEPARACIÓN DEL BORDE: la misma en teléfono y en tablet (0.75rem sobre
        // el área segura). La tablet tenía 1.25rem y la barra quedaba demasiado
        // despegada del canto inferior; se iguala al valor del teléfono en vez de
        // inventar un tercer número, que es además el que ya está calibrado con
        // la escala de compactado al hacer scroll.
        className={`sv-navbar-bottom-shift desktop:hidden fixed left-1/2 z-30 flex h-14 w-[min(calc(100%_-_3rem),21.5rem)] origin-bottom -translate-x-1/2 items-center rounded-full px-3.5 md:h-[3.75rem] md:w-[min(calc(100%_-_8rem),28rem)] md:px-4 ${LIQUID_GLASS_BAR} bottom-[calc(0.75rem+var(--sv-safe-bottom,0px))] transform-gpu transition-transform duration-[450ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
          bottomNavCompact ? "scale-[0.86]" : "scale-100"
        }`}
      >
        {/* CAPA 1 — REFRACCIÓN DEL CANTO.
            Es lo que separa un cristal de un simple esmerilado: en una pieza con
            cuerpo, la luz se DESVÍA y se concentra al llegar al borde curvo, así
            que el canto distorsiona y aclara más que el centro. Aquí se consigue
            con un segundo desenfoque, más corto y más luminoso, aplicado SOLO
            hacia el perímetro mediante una máscara elíptica.
            La máscara va degradada (no un anillo de grosor fijo) para que la
            transición sea continua y no dibuje ningún borde marcado. */}
        <span
          aria-hidden="true"
          className="sv-glass-rim pointer-events-none absolute inset-0 rounded-[inherit] backdrop-blur-[2px] backdrop-brightness-[1.16] backdrop-saturate-[240%]"
          style={{
            WebkitMaskImage:
              "radial-gradient(112% 128% at 50% 50%, transparent 34%, #000 92%)",
            maskImage:
              "radial-gradient(115% 135% at 50% 50%, transparent 40%, #000 95%)",
          }}
        />

        {/* CAPA 2 — ESPECULAR.
            Da el grosor: la luz entra por arriba a la izquierda y vuelve a
            asomar, más tenue, por el canto inferior derecho (el reflejo que
            rodea una pieza de vidrio). Sin esto el cristal se ve plano. */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[inherit] bg-[linear-gradient(125deg,rgba(255,255,255,0.11)_0%,rgba(255,255,255,0.03)_16%,transparent_40%,transparent_60%,rgba(255,255,255,0.03)_86%,rgba(255,255,255,0.07)_100%)]"
        />

        {/* CAPA 3 — luz difusa superior, que asienta el volumen del conjunto. */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[inherit] bg-[radial-gradient(130%_100%_at_50%_0%,rgba(255,255,255,0.08)_0%,transparent_75%)]"
        />

        <BottomNavActiveLens
          activeKey={mobileBottomActive?.href || null}
          circleClassName={MOBILE_BOTTOM_LENS_CIRCLE_CLASS}
          tone={mobileBottomActive?.tone}
        />

        {mobileBottomItems.map((item) => {
          const Icon = MOBILE_BOTTOM_NAV_ICONS[item.key];
          const active = isActive(item.href);
          const label = t(item.labelKey, item.fallbackLabel);

          return (
            <Link
              key={item.key}
              href={item.href}
              prefetch
              {...navPrefetchHandlers(item.href)}
              className={navLinkClassMobileBottom(item.href, item.tone)}
              aria-current={active ? "page" : undefined}
              aria-label={label}
              title={label}
            >
              <span className={mobileBottomIconSlotClass}>
                <Icon
                  className={`${mobileBottomIconClass} ${active ? MOBILE_BOTTOM_NAV_ACTIVE_ICON_CLASSES[item.key] || "" : ""}`}
                  strokeWidth={MOBILE_BOTTOM_ICON_STROKE}
                  style={{ shapeRendering: "geometricPrecision" }}
                />
              </span>
            </Link>
          );
        })}
      </nav>

      {/* ===================== BARRA LATERAL (ESCRITORIO) ===================== */}
      {/* La barra inferior del móvil, en vertical junto al borde izquierdo: las
          mismas secciones (preferencia de Ajustes), el mismo cristal y la misma
          cápsula activa, que se coloca con `offsetTop` igual que en horizontal.
          Solo en páginas a pantalla completa (ver `showsDesktopSideNav`). Va
          por debajo de la barra superior y de los modales (z-30), así que
          cualquier capa que tape la página la tapa también a ella. */}
      {/* ENTRADA Y SALIDA: se desliza desde el borde izquierdo y vuelve a
          salir por él antes de desmontarse. Solo se anima `transform` (y
          `translate` es el centrado vertical, aparte): una `opacity` en la
          barra la convertiría en raíz del fondo y su cristal se vería plano
          mientras dura la animación. La posición va en línea, no en
          globals.css, para que la barra nunca quede a la vista fuera de sus
          páginas aunque falte esa hoja; desde allí solo llegan las curvas y el
          escalonado de los iconos. Mientras sale es `inert`. */}
      {desktopSideNavMounted && (
      <nav
        aria-label={t("mobile_bottom_nav_label", "Navegación principal")}
        inert={!desktopSideNavShown}
        data-shown={desktopSideNavShown ? "" : undefined}
        style={{
          transform: desktopSideNavShown
            ? "none"
            : "translate3d(calc(-100% - 1.5rem), 0, 0)",
        }}
        className={`sv-desktop-side-nav sv-side-nav-shell hidden desktop:flex fixed left-4 top-1/2 z-30 w-14 -translate-y-1/2 flex-col items-center gap-1 rounded-3xl px-1.5 py-2`}
      >
        {/* Cuerpo de la barra: el de los desplegables de filtros, orden y
            agrupación de las páginas de usuario (`.sv-side-nav-shell` en
            globals.css), no el cristal líquido de la barra inferior. */}
        {/* Tinte del color de la sección: un velo suave en toda la barra y un
            brillo alrededor del botón activo, sin canto ni bordes (ver
            `.sv-side-nav-tint` en globals.css). Sin sección activa no pinta. */}
        <span
          aria-hidden="true"
          className="sv-side-nav-tint pointer-events-none absolute inset-0 rounded-[inherit]"
          data-nav-tone={mobileBottomActive?.tone || undefined}
          style={{
            "--side-nav-glow-y": `${
              8 + Math.max(0, mobileBottomItems.indexOf(mobileBottomActive)) * 48 + 22
            }px`,
          }}
        />

        <BottomNavActiveLens
          activeKey={mobileBottomActive?.href || null}
          circleClassName={MOBILE_BOTTOM_LENS_CIRCLE_CLASS}
          tone={mobileBottomActive?.tone}
        />

        {mobileBottomItems.map((item, index) => {
          const Icon = MOBILE_BOTTOM_NAV_ICONS[item.key];
          const active = isActive(item.href);
          const label = t(item.labelKey, item.fallbackLabel);

          return (
            <Link
              key={item.key}
              href={item.href}
              prefetch
              {...navPrefetchHandlers(item.href)}
              className={`${navLinkClassMobileBottom(item.href, item.tone)} sv-side-nav-link !h-11 !w-11 !flex-none`}
              data-tone={item.tone}
              aria-current={active ? "page" : undefined}
              aria-label={label}
              title={label}
            >
              {/* Hover: lente de cristal del color de la sección que crece
                  desde el centro (ver `.sv-side-nav-hover` en globals.css). */}
              <span aria-hidden="true" className="sv-side-nav-hover" />
              <span
                className={`${mobileBottomIconSlotClass} sv-desktop-side-nav-icon`}
                style={{ "--sv-side-nav-index": index }}
              >
                <Icon
                  className={`h-[22px] w-[22px] shrink-0 transform-gpu transition-all duration-300 ease-out drop-shadow-[0_1px_2px_rgba(0,0,0,0.6)] ${active ? MOBILE_BOTTOM_NAV_ACTIVE_ICON_CLASSES[item.key] || "" : ""}`}
                  strokeWidth={MOBILE_BOTTOM_ICON_STROKE}
                  style={{ shapeRendering: "geometricPrecision" }}
                />
              </span>
            </Link>
          );
        })}
      </nav>
      )}

      {/* ===================== DRAWER MENÚ (MÓVIL) ===================== */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            className="fixed inset-0 z-50"
            onClick={() => setMobileMenuOpen(false)}
          >
            {/* El velo va en una capa HERMANA del drawer: con la `opacity` de
                entrada en el contenedor, el drawer se quedaba sin fondo que
                difuminar y el cristal se veía plano (ver la búsqueda móvil). */}
            <motion.div
              aria-hidden
              className="absolute inset-0 bg-black/30"
              {...mobileDrawerVeil}
            />
            {/* Mismo cristal que la barra inferior y el menú de secciones de
                la ficha: `LIQUID_GLASS_SURFACE` + capas ópticas. Entra solo
                con transform, que no apaga el `backdrop-filter`. El scroll va
                en un hijo porque la envoltura recorta (`overflow-hidden`). */}
            <motion.aside
              id="mobile-navigation-drawer"
              role="dialog"
              aria-modal="true"
              aria-label={t("mobile_bottom_nav_label", "Navegación principal")}
              // `transform` en cadena (WAAPI, compositor), no `x` con muelle:
              // ver drawerMotion.js.
              {...mobileDrawerPanel}
              className={`h-full w-[280px] sm:w-[300px] max-w-[85vw] rounded-r-3xl select-none ${LIQUID_GLASS_SURFACE}`}
              onClick={(e) => e.stopPropagation()}
            >
              <LiquidGlassOpticalLayers />
              <div className="relative flex h-full flex-col overflow-y-auto no-scrollbar px-4 pt-[calc(var(--sv-safe-top,0px)+0.75rem)] pb-6">
                {/* Header */}
                <div className="flex items-center justify-between gap-2 border-b border-white/5 pb-2 mb-2">
                  <Link
                    href="/"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex-1 min-w-0 h-24"
                  >
                    <OptimizedImage
                      src="/logo-final-titulo-sinFondo.png"
                      alt="The Show Verse"
                      width={248}
                      height={112}
                      className="h-full w-full object-contain object-left"
                    />
                  </Link>

                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-full bg-white/[0.06] text-zinc-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-[6px] transition-[color,background-color,transform] duration-200 hover:-translate-y-0.5 hover:bg-white/[0.1] hover:text-white active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/80"
                    aria-label="Cerrar menú"
                  >
                    <XIcon className="h-4 w-4" />
                  </button>
                </div>

                {/* Menu items */}
                <div className="space-y-1 pt-1">
                  <Link
                    href="/"
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all duration-200 ${
                      isActive("/")
                        ? "bg-white/15 text-white font-bold"
                        : "text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.9)] hover:bg-white/10"
                    }`}
                  >
                    <HomeIcon className="h-5 w-5 text-white" />
                    <span>{t("nav_home", "Inicio")}</span>
                  </Link>

                  <Link
                    href="/movies"
                    onClick={() => setMobileMenuOpen(false)}
                    onMouseEnter={() => prefetchNavRoute("/movies")}
                    onFocus={() => prefetchNavRoute("/movies")}
                    className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all duration-200 ${
                      isActive("/movies")
                        ? "bg-sky-500/20 text-sky-300 font-bold"
                        : "text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.9)] hover:bg-white/10"
                    }`}
                  >
                    <FilmIcon className="h-5 w-5 text-sky-400" />
                    <span>{t("nav_movies", "Películas")}</span>
                  </Link>

                  <Link
                    href="/series"
                    onClick={() => setMobileMenuOpen(false)}
                    onMouseEnter={() => prefetchNavRoute("/series")}
                    onFocus={() => prefetchNavRoute("/series")}
                    className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all duration-200 ${
                      isActive("/series")
                        ? "bg-fuchsia-500/20 text-fuchsia-300 font-bold"
                        : "text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.9)] hover:bg-white/10"
                    }`}
                  >
                    <TvIcon className="h-5 w-5 text-fuchsia-400" />
                    <span>{t("nav_series", "Series")}</span>
                  </Link>

                  <Link
                    href="/discover"
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all duration-200 ${
                      isActive("/discover")
                        ? "bg-indigo-500/20 text-indigo-300 font-bold"
                        : "text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.9)] hover:bg-white/10"
                    }`}
                  >
                    <Compass className="h-5 w-5 text-indigo-400" />
                    <span>{t("nav_discover", "Descubrir")}</span>
                  </Link>

                  <Link
                    href="/biblioteca"
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all duration-200 ${
                      isActive("/biblioteca")
                        ? "bg-amber-500/20 text-amber-300 font-bold"
                        : "text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.9)] hover:bg-white/10"
                    }`}
                  >
                    <FolderKanban className="h-5 w-5 text-amber-400" />
                    <span>{t("nav_library", "Biblioteca")}</span>
                  </Link>

                  <div className="my-2.5 h-px bg-white/5" />

                  <Link
                    href="/in-progress"
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all duration-200 ${
                      isActive("/in-progress")
                        ? "bg-emerald-500/20 text-emerald-300 font-bold"
                        : "text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.9)] hover:bg-white/10"
                    }`}
                  >
                    <Play className="h-5 w-5 text-emerald-400" fill="currentColor" />
                    <span>{t("nav_in_progress", "En Progreso")}</span>
                  </Link>

                  <Link
                    href="/history"
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all duration-200 ${
                      isActive("/history")
                        ? "bg-emerald-500/20 text-emerald-300 font-bold"
                        : "text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.9)] hover:bg-white/10"
                    }`}
                  >
                    <Eye className="h-5 w-5 text-emerald-400" />
                    <span>{t("nav_history", "Historial")}</span>
                  </Link>

                  <div className="my-2.5 h-px bg-white/5" />

                  <Link
                    href="/favorites"
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all duration-200 ${
                      isActive("/favorites")
                        ? "bg-red-500/20 text-red-300 font-bold"
                        : "text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.9)] hover:bg-white/10"
                    }`}
                  >
                    <Heart className="h-5 w-5 text-red-400" />
                    <span>{t("nav_favorites", "Favoritas")}</span>
                  </Link>

                  <Link
                    href="/watchlist"
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all duration-200 ${
                      isActive("/watchlist")
                        ? "bg-sky-500/20 text-sky-300 font-bold"
                        : "text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.9)] hover:bg-white/10"
                    }`}
                  >
                    <Bookmark className="h-5 w-5 text-sky-400" />
                    <span>{t("nav_watchlist", "Pendientes")}</span>
                  </Link>

                  <div className="my-2.5 h-px bg-white/5" />

                  <Link
                    href="/social"
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all duration-200 ${
                      isActive("/social")
                        ? "bg-pink-500/20 text-pink-300 font-bold"
                        : "text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.9)] hover:bg-white/10"
                    }`}
                  >
                    <Users className="h-5 w-5 text-pink-400" />
                    <span>{t("nav_social", "Social")}</span>
                  </Link>

                  <Link
                    href="/lists"
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all duration-200 ${
                      isActive("/lists")
                        ? "bg-purple-500/20 text-purple-300 font-bold"
                        : "text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.9)] hover:bg-white/10"
                    }`}
                  >
                    <ListVideo className="h-5 w-5 text-purple-400" />
                    <span>{t("nav_lists", "Listas")}</span>
                  </Link>

                  <Link
                    href="/calendar"
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all duration-200 ${
                      isActive("/calendar")
                        ? "bg-amber-500/20 text-amber-300 font-bold"
                        : "text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.9)] hover:bg-white/10"
                    }`}
                  >
                    <CalendarDaysIcon className="h-5 w-5 text-amber-400" />
                    <span>{t("nav_calendar", "Calendario")}</span>
                  </Link>

                  <div className="my-2.5 h-px bg-white/5" />

                  <section>
                    <Link
                      href="/recap"
                      onClick={() => setMobileMenuOpen(false)}
                      className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all duration-200 ${
                        isActive("/recap")
                          ? "bg-lime-500/20 text-lime-200 font-bold"
                          : "text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.9)] hover:bg-white/10"
                      }`}
                    >
                      <PartyPopper className="h-5 w-5 text-lime-300" />
                      <span>Recap</span>
                    </Link>


                    <Link
                      href="/assistant"
                      onClick={() => setMobileMenuOpen(false)}
                      className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all duration-200 ${
                        isActive("/assistant")
                          ? "bg-cyan-500/20 text-cyan-100 font-bold"
                          : "text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.9)] hover:bg-white/10"
                      }`}
                    >
                      <Sparkles className="h-5 w-5 text-cyan-400" />
                      <span>Asistente</span>
                    </Link>
                  </section>
                </div>
              </div>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ===================== OVERLAY BÚSQUEDA (MÓVIL) ===================== */}
      <AnimatePresence>
        {showMobileSearch && (
          <motion.div
            // `sv-mobile-search`: en la app de Android (sin barra de estado)
            // la barra de búsqueda va bajo la barra superior, que sigue
            // visible, en vez de arriba del todo bajo la cámara.
            className="sv-mobile-search fixed inset-0 z-50 flex flex-col p-4 pt-[calc(var(--sv-safe-top,0px)+1rem)]"
            data-immersive-route={isImmersiveRoute ? "" : undefined}
            onClick={() => setShowMobileSearch(false)}
          >
            {/* Igual que los modales de DetailsClient: atenúa y difumina la
                página. El velo va en una capa HERMANA de la barra, no en su
                contenedor: con `backdrop-blur` u `opacity` en un ancestro, la
                barra (LIQUID_GLASS_PANEL) se quedaba sin fondo que difuminar y
                se veía plana, distinta del desplegable de resultados (en
                portal). Por lo mismo la barra entra solo con transform. */}
            {/* Velo y barra comparten duración y curva: entran y salen como
                una sola pieza. La barra BAJA DESDE FUERA de la pantalla en vez
                de aparecer en su sitio: sin `opacity` (apagaría el cristal),
                aparecer 20px más arriba se leía como un salto. */}
            <motion.div
              aria-hidden
              {...MOBILE_SEARCH_VEIL}
              className="absolute inset-0"
            />
            <motion.div
              {...MOBILE_SEARCH_BAR}
              className="relative w-full origin-top"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="relative mb-4 w-full">
                <SearchBar
                  isMobile={true}
                  formClassName="pr-[3.75rem]"
                  onResultClick={() => setShowMobileSearch(false)}
                />
                <button
                  type="button"
                  onClick={() => setShowMobileSearch(false)}
                  className={`absolute right-0 top-0 flex h-12 w-12 items-center justify-center overflow-hidden rounded-full text-white/90 transition-[color,background-color,transform] duration-200 hover:bg-white/[0.12] hover:text-white active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/80 ${LIQUID_GLASS_PANEL}`}
                  aria-label="Cerrar búsqueda"
                >
                  <XIcon className="w-6 h-6" />
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      <NetflixSyncListener />
    </>
  );
}
