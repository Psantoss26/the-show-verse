"use client";
import { useScoreRowFit } from "@/components/details/useScoreRowFit";
import { useOfflineTitle } from "@/lib/offline/useOfflineTitle";
import { isServerReachable } from "@/lib/offline/client";
import { openSavedRoute } from "@/lib/offline/navigation";

// /src/components/dashboard/DetailModal.jsx
// Ficha rápida (vista previa) que se abre desde las tarjetas del dashboard sobre
// el fondo difuminado. Panel ancho anclado al borde inferior, con esquinas
// superiores redondeadas y scroll interno (oculto, como AddToListModal). Réplica
// del lenguaje visual de DetailsClient (paneles glassy, badges de puntuación,
// pestañas Detalles/Producción/Sinopsis, reparto, similares y
// sentimientos) SIN importar sus internos: se replican los estilos.

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  motion,
  AnimatePresence,
  useReducedMotion,
  useIsPresent,
  useMotionValue,
  useScroll,
  useTransform,
} from "framer-motion";
import Link from "next/link";
import { useRouter } from "@/lib/offline/useOfflineRouter";
import NextImage from "next/image";
import { createPortal } from "react-dom";
import OptimizedImage from "@/components/ui/OptimizedImage";
import {
  X,
  Play,
  Heart,
  BookmarkPlus,
  Pin,
  PanelRight,
  Pencil,
  Smartphone,
  ArrowUpRight,
  Trophy,
  Award,
  ThumbsUp,
  ThumbsDown,
  Sparkles,
  Building2,
  MonitorPlay,
  Link2,
  UsersRound,
  Globe,
  Languages,
  Film,
  Layers,
  Info,
  Users,
  ListPlus,
  Calendar,
  Clock,
  Star,
} from "lucide-react";
import PanelCenter from "@/components/ui/icons/PanelCenter";

import { useAuth } from "@/context/AuthContext";
import { usePersonalOrder } from "@/components/details/hooks/usePersonalOrder";
import {
  getSoundtrackFeedback,
  SOUNDTRACK_EXCLUDE_PARAM,
} from "@/lib/soundtrack/soundtrackFeedback";
import { LIQUID_GLASS_DETAIL_SURFACE, DETAIL_MODAL_GLASS_CONTROL } from "@/lib/ui/liquidGlass";
import DetailPeekLayout from "@/components/preview/DetailPeekLayout";
import SubrouteDetailsActionRow from "@/components/details/SubrouteDetailsActionRow";
import EpisodeStillStack, {
  useEpisodeStillStackLoad,
} from "@/components/details/EpisodeStillStack";
import {
  clampDrawerWidth,
  clampMobileDetailsWidth,
  MOBILE_DETAILS_ASPECT_RATIO,
  PHONE_SCALE_VARS_OFF,
  phoneScaleVars,
  writePhoneScaleVars,
} from "@/lib/ui/detailModalSizing";
import { getBackendItemStatus } from "@/lib/api/itemStatus";
import { markAsFavorite, markInWatchlist } from "@/lib/api/tmdb";
import {
  cacheAddRating,
  cacheRemoveRating,
} from "@/lib/userLists/optimisticListCache";
import {
  addMovieToList as backendAddMovieToList,
  createUserList as backendCreateUserList,
  removeMovieFromList as backendRemoveMovieFromList,
} from "@/lib/api/backendLists";
import useTmdbLists from "@/lib/hooks/useTmdbLists";
import LiquidButton from "@/components/ui/LiquidButton";
import {
  emitDrawerResize,
  isDrawerResizeActive,
} from "@/lib/ui/drawerResizeEvents";
import { useDrawerWidthVar } from "@/lib/ui/drawerWidthVar";
import { getPhoneScores, phoneScoresFor } from "@/lib/ui/phoneScoreboardScores";
import {
  DETAILS_ROUTE_TRANSITION_KEY,
  DETAILS_ROUTE_REVEAL_MIN_MS,
  wait,
  nextAnimationFrame,
  waitForDetailsRoot,
  waitForDetailsContent,
  markDetailsEntered,
  DRAWER_TO_DETAILS_REVEAL_MIN_MS,
  DRAWER_TO_DETAILS_FADE_MS,
  DRAWER_TO_DETAILS_ART_WAIT_MS,
  cleanupFullDetailsTransitionLayers,
  startFullDetailsTransition,
  backdropVariants,
  createPanelVariants,
  createPanelVariantsRight,
} from "@/components/dashboard/detailPanelMotion";
import {
  getWarmedSequenceBackdrop,
  warmDetailsSequenceTarget,
} from "@/lib/navigation/detailsSequenceWarmup";
import { markDetailsArrival } from "@/lib/navigation/detailsSequenceTransition";
import {
  mergeOwnedComments,
} from "@/lib/details/detailActionState";

import {
  buildImg,
  getMediaTypeForItem,
  getBestTrailerCached,
  fetchBestBackdrop,
  getBackdropCacheKey,
  getPreviewBackdropFallback,
  movieBackdropCache,
} from "@/lib/dashboard/media";
import { dashboardDetailHref } from "@/lib/dashboard/detailHref";

// Componentes reales de la ficha completa (standalone) para que las tarjetas,
// badges, pestañas y acciones sean IDÉNTICAS a DetailsClient.
import DetailsScoreboardPanel, { ScoreboardPill } from "@/components/details/DetailsScoreboardPanel";
import { ActionShareButton, ScoreboardTile } from "@/components/details/DetailHeaderBits";
import {
  FollowingActivityAvatars,
  FollowingActivityModal,
  hasFollowingActivity,
  useFollowingActivityState,
} from "@/components/details/FollowingActivity";
import TilesLayoutFlip from "@/components/details/TilesLayoutFlip";
import useRatingLinks, { useRatingScores } from "@/lib/details/useRatingLinks";
import { audienceScoreBadge } from "@/lib/details/ratingScores";
import {
  buildTmdbHref,
  buildTraktHref,
  buildImdbHref,
} from "@/lib/details/ratingLinks";
import {
  formatCountShort,
  slugifyForSeriesGraph,
} from "@/lib/details/formatters";
import { formatDashboardAwards } from "@/lib/details/awardsText";
import { buildShareCardPayload } from "@/lib/details/shareCard";
import AddToListModal from "@/components/details/AddToListModal";
import { lockedFromPayload, membershipFromPayload } from "@/lib/details/userLists";
import SoundtrackModal from "@/components/details/SoundtrackModal";
import VideoModal from "@/components/details/VideoModal";
import { loadTitleVideos } from "@/lib/details/titleVideos";
import TraktCommentModal from "@/components/details/TraktCommentModal";
import EpisodeRatingsModal from "@/components/details/EpisodeRatingsModal";
import DetailModalArtworkEditor from "@/components/dashboard/DetailModalArtworkEditor";
import { SectionSheetMaxWidth } from "@/components/details/sectionSheet/SectionSheet";
import TraktWatchedModal from "@/components/trakt/TraktWatchedModal";
import TraktEpisodesWatchedModal from "@/components/trakt/TraktEpisodesWatchedModal";
import DetailsMetaGenresRow from "@/components/details/DetailsMetaGenresRow";
// Tabs Detalles/Sinopsis + tarjetas meta (Serie/Emisión/Duración/Episodio) que usa
// EpisodeDetails; se reutilizan para la variante de episodio del modal.
import {
  VisualMetaCard,
  DetailsTabsMenu,
} from "@/components/details/DetailAtoms";
// Carrusel horizontal con flechas (Swiper) COMPARTIDO con DetailsClient: mismo
// desplazamiento, tamaños y organización de tarjetas. Con breakpointsBase
// "container", el nº de tarjetas se adapta al ancho disponible del modal.
import SeasonsSection from "@/components/details/SeasonsSection";
import { detailsRowImageLoading } from "@/lib/tmdb/imageSrcSet";
import useSeasonCardItems from "@/components/details/useSeasonCardItems";
import DetailsArrowCarousel, {
  SwiperSlide,
} from "@/components/details/DetailsArrowCarousel";
import PhoneDetailsSections from "@/components/dashboard/PhoneDetailsSections";
import ExternalLinksModal from "@/components/details/ExternalLinksModal";
import { pickExternalIds, withTitleExternalLinks } from "@/lib/details/titleExternalLinks";
import { linksWithoutVisibleScores, visibleScoreSources } from "@/lib/details/scoreboardLinks";
import { useMediaQuery } from "@/lib/hooks/useMediaQuery";
// Fila de botones de acción principal (tráiler, favorito, pendiente, puntuar,
// listas, reseñas, soundtrack…): MISMO componente presentacional que la ficha
// completa (DetailsClient) para que la fila sea IDÉNTICA.
import DetailActionsRow, { DETAIL_ACTION_DESKTOP_SIZE_CLASS } from "@/components/details/DetailActionsRow";
// Sección de pestañas (Detalles/Producción/Sinopsis) compartida con la
// ficha completa: renderiza EXACTAMENTE las mismas tarjetas que DetailsClient.
import DetailsInfoTabs from "@/components/details/DetailsInfoTabs";
import {
  MobileHeroCover,
  PANEL_STATS_REVEAL_ATTR,
  PANEL_STATS_REVEAL_BASE,
  usePanelHeroFit,
} from "@/components/details/MobileDetailsHero";
import useImageLoadReady from "@/lib/hooks/useImageLoadReady";
import {
  createPlatformItem,
  dedupeStreamingProviders,
} from "@/lib/streaming/providers";
import {
  createCinemaPlatformItems,
  resolveCinemaStatus,
} from "@/lib/streaming/cinema";
import { useTraktAuth } from "@/lib/trakt/useTraktAuth";
import {
  traktAddComment,
  traktUpdateComment,
  traktDeleteComment,
  traktGetComments,
  traktGetMyComments,
  traktGetItemStatus,
  traktAddWatchPlay,
  traktUpdateWatchPlay,
  traktRemoveWatchPlay,
  traktGetEpisodePlays,
  traktAddEpisodePlay,
} from "@/lib/api/traktClient";

import { useDetailModalData } from "@/components/dashboard/useDetailModalData";
import { useDetailModal } from "@/components/dashboard/DetailModalProvider";
// Máquina de episodios vistos (series) COMPARTIDA con DetailsClient: misma
// lógica de toggles, rewatches, plays y persistencia en localStorage.
import { useTraktEpisodesWatched } from "@/lib/hooks/useTraktEpisodesWatched";
import { statusRetryDelay } from "@/lib/trakt/statusRetry";
import { useIsHistoryNavigation } from "@/lib/hooks/useIsHistoryNavigation";
import { useCardArtworkState } from "@/lib/hooks/useOwnCardPoster";
import { PEEK_OVER_PAGE_Z } from "@/lib/ui/pageModal";
import { CRISP_ZOOM_FILL_STYLE } from "@/lib/ui/crispZoom";
import { useContinueWatchingPercent } from "@/hooks/useContinueWatchingPercent";
import { traktStateWithCompletedProgress } from "@/lib/details/traktHistoryMutations";
import { useLanguage } from "@/lib/language/LanguageProvider";

function normalizeUrl(url) {
  if (!url) return null;
  const value = String(url).trim();
  if (!value) return null;
  return value.startsWith("http://") || value.startsWith("https://")
    ? value
    : `https://${value}`;
}

async function fetchResolvedExternalLink(url, { signal } = {}) {
  const response = await fetch(url, { signal, cache: "no-store" });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(json?.error || `Request failed: ${response.status}`);
  }
  return json?.url || null;
}

// Imágenes de la portada de un episodio en la vista previa: las mismas bandas
// que su ficha móvil (ver EpisodeStillStack). `item` nulo = no hace falta.
const peekEpisodeStillsCache = new Map();

function usePeekEpisodeStills(item) {
  const showId = item?.showId ?? item?.id;
  const key =
    item && showId != null
      ? `${showId}:${item.seasonNumber}:${item.episodeNumber}`
      : null;
  const [state, setState] = useState(() =>
    key && peekEpisodeStillsCache.has(key)
      ? { key, paths: peekEpisodeStillsCache.get(key) }
      : null,
  );
  useEffect(() => {
    if (!key || peekEpisodeStillsCache.has(key)) {
      if (key) setState({ key, paths: peekEpisodeStillsCache.get(key) });
      return undefined;
    }
    const controller = new AbortController();
    const [show, season, episode] = key.split(":");
    fetch(
      `/api/tmdb/tv/${show}/season/${season}/episode/${episode}/hero-stills`,
      { signal: controller.signal },
    )
      .then((response) => response.json())
      .then((json) => {
        const paths = Array.isArray(json?.stills) ? json.stills : [];
        if (paths.length) peekEpisodeStillsCache.set(key, paths);
        setState({ key, paths });
      })
      .catch((error) => {
        if (error?.name !== "AbortError") setState({ key, paths: [] });
      });
    return () => controller.abort();
  }, [key]);
  const resolved = !!key && state?.key === key;
  return { resolved, paths: resolved ? state.paths : [] };
}

// ---- Redimensionado del drawer derecho -------------------------------------
// El usuario puede arrastrar el borde izquierdo para agrandar/encoger el ancho.
// Se persiste en localStorage y se acota a límites seguros que no rompen el
// layout (mínimo cómodo, y como mucho casi todo el viewport).
const RESIZE_STORAGE_KEY = "showverse:detailModalWidth";

// Límites del drawer.
//
// MÁXIMO: media pantalla.
//
// MÍNIMO: un ancho al que el panel sigue siendo legible.
//
// AQUÍ HABÍA 896px, Y CONGELABA EL REDIMENSIONADO.
// Ese valor no era un mínimo de usabilidad sino una PREFERENCIA DE MAQUETACIÓN:
// el punto exacto en el que la fila de Reparto pasa de 6 a 5 tarjetas (su Swiper
// usa `breakpointsBase="container"`, con el breakpoint de 6 tarjetas en 840px de
// contenedor, más 56px del padding horizontal del área de secciones).
// El problema es que el máximo es media pantalla: en cualquier ventana de menos
// de 1792px el mínimo ALCANZABA al máximo (p. ej. a 1440px: min 896 → acotado a
// 720, max 720) y el rango se quedaba en cero. Resultado: arrastrar el tirador
// no hacía absolutamente nada en prácticamente ningún portátil ni monitor.
// La fila de Reparto ya baja a 5 tarjetas por sí sola —para eso están sus
// breakpoints—, así que no hay nada que proteger con un mínimo tan alto.

function initialDrawerWidth() {
  if (typeof window === "undefined") return 1080;
  const vw = window.innerWidth;
  let stored = NaN;
  try {
    stored = Number(window.localStorage.getItem(RESIZE_STORAGE_KEY));
  } catch {
    // localStorage no disponible
  }
  const base =
    Number.isFinite(stored) && stored > 0
      ? stored
      : Math.min(Math.round(vw * 0.95), 1080);
  return clampDrawerWidth(base, vw);
}

// Ancho PREFERIDO del panel, antes de acotarlo a la ventana. La ficha de
// teléfono NO se redimensiona: ocupa el alto entero de la ventana y su ancho
// sale de la proporción de teléfono sobre ese alto. Solo el modal ancho guarda
// el ancho que deja el tirador.
function preferredPanelWidth(mobileDetails) {
  if (!mobileDetails) return initialDrawerWidth();
  return window.innerHeight * MOBILE_DETAILS_ASPECT_RATIO;
}

/* ============================== SUBCOMPONENTES ============================== */
function SkeletonBar({ className = "" }) {
  return (
    <div className={`animate-pulse rounded-full bg-white/10 ${className}`} />
  );
}

// La fila se monta ya en su posición final. Esperar sus consultas asíncronas
// antes de mostrarla introducía una pausa perceptible; cada control conserva su
// indicador de carga estable hasta que conoce su propio estado.
function DetailModalActionsReveal({ children, className = "" }) {
  return <div className={className}>{children}</div>;
}

/* =========================== TARJETA "SIMILAR" ============================= */
// Tarjeta de "Títulos similares": muestra SOLO el backdrop (con el título
// rotulado en inglés cuando existe). Solo se pinta la imagen DEFINITIVA:
// mientras se resuelve, la tarjeta queda vacía. Antes arrancaba con el
// `backdrop_path` por defecto del item (a menudo sin texto o en otro idioma) y
// lo cambiaba al llegar el elegido o el automático, que es el salto visible.
// Orden: el elegido en la ficha o el más votado (`cardBackdrop`, esperando su
// lote) → el mejor con idioma (fetchBestBackdrop: en → otro idioma →
// textless, compartido con el dashboard vía `movieBackdropCache`) → el del
// item solo si lo anterior no da nada.
//
// El automático se pide A LA VEZ que se espera el votado, no después: en
// serie, cada tarjeta sumaba la espera de la comunidad (hasta 1 s) y la del
// lote de arte (~0,9 s medidos). Si al final hay votado, el automático no se
// usa; la mayoría de títulos no tienen votos.
function SimilarBackdrop({ rec, onOpen }) {
  const recMediaType = getMediaTypeForItem(rec);
  const recTitle = rec?.title || rec?.name || "";
  const cacheKey = rec?.id ? getBackdropCacheKey(rec, recMediaType) : null;
  const { path: cardBackdrop, pending: cardBackdropPending } = useCardArtworkState(
    recMediaType,
    rec?.id,
    "cardBackdrop",
  );
  const [autoPath, setAutoPath] = useState(() =>
    cacheKey ? movieBackdropCache.get(cacheKey) : undefined,
  );
  // `undefined` = aún sin decidir (no se pinta nada); `null` = sin imagen.
  const path = cardBackdrop
    ? cardBackdrop
    : cardBackdropPending
      ? undefined
      : autoPath;
  const src = path ? buildImg(path, "w780") : null;

  useEffect(() => {
    if (!cacheKey || cardBackdrop) return undefined;
    const cached = movieBackdropCache.get(cacheKey);
    if (cached !== undefined) {
      setAutoPath(cached);
      return undefined;
    }
    let alive = true;
    setAutoPath(undefined);
    (async () => {
      let chosen;
      try {
        chosen = await fetchBestBackdrop(rec.id, recMediaType, {
          originalLanguage: rec.original_language,
        });
      } catch {
        chosen = null;
      }
      chosen = chosen || getPreviewBackdropFallback(rec);
      movieBackdropCache.set(cacheKey, chosen);
      if (alive) setAutoPath(chosen);
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cacheKey, cardBackdrop]);

  return (
    <div
      className="group relative aspect-video w-full cursor-pointer overflow-hidden rounded-card bg-neutral-800 shadow-md transition duration-300 hover:shadow-lg hover:shadow-black/40"
      role="button"
      tabIndex={onOpen ? 0 : -1}
      title={recTitle}
      onClick={() => onOpen?.(rec)}
      onKeyDown={(e) => {
        if (onOpen && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          onOpen(rec);
        }
      }}
    >
      {src ? (
        <NextImage
          src={src}
          alt={recTitle}
          fill
          sizes="(min-width:1024px) 260px, (min-width:640px) 320px, 72vw"
          className="object-cover transition-transform duration-500 ease-out sv-crisp-zoom [--sv-zoom:1.1] group-hover:scale-100"
          style={CRISP_ZOOM_FILL_STYLE}
          loading="lazy"
        />
      ) : path === null ? (
        <div className="flex h-full w-full items-center justify-center px-3 text-center text-xs font-bold text-zinc-500">
          {recTitle}
        </div>
      ) : null}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
    </div>
  );
}

// En el modal NO mostramos las flechas de navegación (quedan apretadas contra
// los bordes del panel estrecho): el desplazamiento se hace por arrastre /
// deslizamiento. En DetailsClient sí se muestran (valores por defecto).
//
// Sin `observeParents`, como en la vista teléfono (`PHONE_CAROUSEL`): con él,
// Swiper vigila los atributos de CADA ancestro y se recalcula entero ante
// cualquier cambio. Al desplazar el modal cambian solos (las secciones entran
// con `whileInView` y el panel marca `data-drawer-scrolling`): ~50 recálculos
// y ~1.700 escrituras de estilo en sus tarjetas en 8 s de scroll. Los cambios
// de ancho del panel los sigue cubriendo su ResizeObserver.
const MODAL_ARROW_PROPS = {
  showArrows: false,
  observeParents: false,
};

/* ================================== MODAL ================================== */
// Bloques de la ficha de teléfono que se escalan con el ancho del panel en
// escritorio (`--sv-phone-scale`, ver `phoneScaleVars`). `zoom` y no
// `transform`: cambia también el espacio que ocupan, así que no se solapan con
// lo de debajo, y sus reglas internas por ancho (container queries) siguen
// viendo "un teléfono" y se reparten igual en cualquier pantalla.
const PHONE_SCALED_BLOCK_STYLE = { zoom: "var(--sv-phone-scale, 1)" };

export default function DetailModal({
  item,
  onClose,
  placement = "center",
  switching = false,
  drawerView = "overlay",
  contentView = "modal",
  tabletViewport = false,
  onContentViewChange,
  onDrawerViewChange,
  onDrawerWidthChange,
  // Solo en los dashboards: alterna entre modal centrado y panel lateral.
  onPlacementChange,
  // VISTA PREVIA DE PULSACIÓN LARGA (móvil, ver MobileTitlePeek): en vez de la
  // ficha, una tarjeta flotante con la portada y su logo, la fila de botones y
  // el marcador. `peekOrigin` es el rectángulo de la tarjeta pulsada, desde el
  // que crece al abrirse y al que vuelve al cerrarse.
  peek = false,
  peekOrigin = null,
  // Ir a la ficha completa desde la vista previa: lo resuelve MobileTitlePeek,
  // que la mantiene encima hasta que la ficha está en pantalla.
  onPeekOpenFull,
  // Abierta desde un modal de la página (episodios agrupados del Historial…):
  // panel y modales hijos suben por encima de ese modal (z-[10000]).
  overModal = false,
}) {
  const { t } = useLanguage();
  const language = useLanguage();
  const { t: tr } = language;
  const isRightPlacement = placement === "right";
  const isDocked = isRightPlacement && drawerView === "docked";
  const mobileDetails = isRightPlacement && contentView === "mobile";
  // Disposición de teléfono de la fila de botones y del marcador: la ficha de
  // teléfono del drawer y la vista previa de pulsación larga.
  const phoneLayout = mobileDetails || peek;
  const clampPanelWidth = useCallback(
    (width, viewportWidth) => mobileDetails
      ? clampMobileDetailsWidth(width, viewportWidth, window.innerHeight)
      : clampDrawerWidth(width, viewportWidth, { tablet: tabletViewport }),
    [mobileDetails, tabletViewport],
  );
  const router = useRouter();
  const prefersReducedMotion = useReducedMotion();
  const isPresent = useIsPresent();
  const panelVariantsRight = useMemo(
    () => createPanelVariantsRight(prefersReducedMotion),
    [prefersReducedMotion],
  );
  const panelVariantsCenter = useMemo(
    () => createPanelVariants(prefersReducedMotion),
    [prefersReducedMotion],
  );
  const { session, account, preferences, hydrated: authHydrated = true } = useAuth();
  const { openDetailModal } = useDetailModal();
  const { loading, data, applyArtworkSelection } = useDetailModalData(item, {
    phoneView: phoneLayout,
  });
  const { recommendations, pending: recommendationsPending } = usePersonalOrder(
    data.recommendations,
    data.mediaType,
  );
  useOfflineTitle(item?.media_type || item?.mediaType || (item?.first_air_date ? "tv" : "movie"), item?.id || item?.tmdbId, data);

  const scrollContainerRef = useRef(null);
  const panelRef = useRef(null);
  // ¿Este clic es el REZAGADO del gesto que ABRIÓ la ficha?
  //
  // En táctil, quien abre lo hace en `pointerup` (ver FeaturedHero: el `click`
  // sintetizado llega tarde, o no llega, mientras el hero anima). El navegador
  // emite ese `click` justo después, cuando el drawer ya está montado y su cierre
  // por "clic fuera" ya escucha en `document`. Como su destino queda fuera del
  // panel —que acaba de taparlo—, se leía como un clic fuera: la ficha se abría y
  // se cerraba sola.
  //
  // No basta con que quien abre cancele su propio clic: ese clic puede dispararse
  // sobre otro elemento y no llegar a pasar por él. La ventana es corta a
  // propósito, solo cubre el arrastre del mismo gesto; nadie cierra a propósito un
  // modal 300 ms después de abrirlo.
  //
  // El modal CENTRADO no lo necesita: su velo solo cierra si la pulsación EMPEZÓ
  // en él (`backdropPressRef`), y la del gesto que abre empezó en el hero.
  const [openedAt] = useState(() => Date.now());
  const OPENING_CLICK_GRACE_MS = 350;
  // El hero táctil abre en pointerup. Su click posterior puede caer en el
  // backdrop recién montado: solo cerramos si el gesto empezó en este fondo.
  const backdropPressRef = useRef(false);
  const handleBackdropPointerDown = (event) => {
    backdropPressRef.current = event.button === 0 && event.isPrimary;
  };
  const handleBackdropPointerCancel = () => {
    backdropPressRef.current = false;
  };
  const handleBackdropClick = () => {
    const startedOnBackdrop = backdropPressRef.current;
    backdropPressRef.current = false;
    if (startedOnBackdrop && !navigatingToFullDetails) onClose?.();
  };
  const { scrollY } = useScroll({ container: scrollContainerRef });
  const [modalHostReady, setModalHostReady] = useState(false);

  useEffect(() => {
    setModalHostReady(true);
  }, []);

  // ANIMACIÓN DEL HERO AL HACER SCROLL.
  //
  // Con "reducir movimiento" los recorridos se quedan a cero: además de ser lo
  // correcto, ahorra el trabajo por fotograma a quien menos lo tolera. Los
  // valores se siguen creando siempre (son hooks) y solo cambia su rango.
  const heroRange = (value) => (prefersReducedMotion ? [0, 0] : [0, value]);

  // EN TABLET LA IMAGEN DEL HERO NO SE MUEVE CON EL SCROLL.
  //
  // El parallax y el zoom se aplican desde JS al recibir cada evento de
  // scroll. Con ratón van a la par, pero en táctil el scroll lo mueve el
  // compositor (inercia incluida) y los eventos llegan después: la imagen iba
  // siempre un paso por detrás, se veía deformarse al escalar y, con un gesto
  // brusco, se salía de sus límites antes de recolocarse. Fija, se desplaza
  // con el contenido como en la ficha móvil, sin depender de JS.
  const pinnedHero = prefersReducedMotion || tabletViewport;
  const pinnedHeroRange = (value) => (pinnedHero ? [0, 0] : [0, value]);

  // Parallax del hero: se mueve a 1/3 de la velocidad de scroll
  const yParallax = useTransform(scrollY, [0, 400], pinnedHeroRange(130));

  // Escala del hero: hace un sutil zoom-in al hacer scroll
  const scale = useTransform(
    scrollY,
    [0, 400],
    pinnedHero ? [1, 1] : [1, 1.08],
  );

  // Degradado oscuro: se oscurece sutilmente al hacer scroll
  const darkOverlayOpacity = useTransform(scrollY, [0, 300], heroRange(0.5));

  // Preview de EPISODIO: variante que reutiliza el mismo diseño (hero, valoraciones,
  // reparto, navegador de temporadas) pero con datos del episodio. Se detecta desde
  // el propio item (no solo desde `data`) para que la variante esté activa DESDE EL
  // PRIMER FRAME (evita un flash del layout de película antes de cargar los datos).
  const isEpisode = !!data.isEpisode || item?.media_type === "episode";
  const mediaType = isEpisode
    ? "tv"
    : data.mediaType || getMediaTypeForItem(item);
  // La misma actividad de seguidos que muestra DetailsClient. En el modal es
  // un acceso a la sección completa: el drawer no duplica el feed entero.
  const canAccessFollowingActivity = !!session && !!account?.id && !isEpisode;
  // `pending`: mientras AuthContext no hidrata vale la copia guardada, así el
  // bloque Actividad (y con él la rejilla 2×2 de los bloques) sale desde el
  // primer pintado y no entra después recolocando los demás.
  // `activityTile`: si los bloques llevan Actividad. La primera vez que se abre
  // un título no se sabe hasta que contesta la petición; mientras, se conservan
  // los bloques del título anterior y `<TilesLayoutFlip>` anima el cambio.
  const {
    data: followingActivity,
    resolved: followingActivityResolved,
    activityTile: showActivityTile,
  } = useFollowingActivityState(mediaType, item?.id, {
    enabled: canAccessFollowingActivity,
    pending: !authHydrated && !isEpisode,
  });
  const showFollowingActivity = hasFollowingActivity(followingActivity);
  // «Continuar viendo»: película o episodio a medias → el botón de visionado
  // pasa a «en curso» (reloj de arena ámbar con el %), como en sus fichas.
  const [continueWatchingPct, clearContinueWatchingPct] = useContinueWatchingPercent({
    enabled: !!session && (isEpisode || mediaType === "movie"),
    tmdbId: isEpisode ? (item?.showId ?? item?.id) : item?.id,
    mediaType: isEpisode ? "tv" : mediaType,
    season: isEpisode ? item?.seasonNumber : undefined,
    episode: isEpisode ? item?.episodeNumber : undefined,
  });
  const detailKey = `${mediaType}:${item?.id ?? ""}`;
  // Backdrop de «Vista previa» y logo de la cabecera ancha (botón Editar).
  const canEditHeaderArtwork =
    !mobileDetails &&
    !isEpisode &&
    item?.id != null &&
    (mediaType === "movie" || mediaType === "tv");
  const metadataLoading =
    !isEpisode &&
    (!data.detailsResolved || data.detailsKey !== detailKey);
  const episodeMeta = data.episodeMeta || null;
  const title = data.title || item?.title || item?.name || "";
  // Vista previa de un episodio: su portada es la de la ficha móvil del
  // episodio (dos imágenes apiladas), no el póster de la serie. Sin imágenes
  // propias, la del episodio (`still_path`).
  const peekEpisodeStills = usePeekEpisodeStills(
    peek && isEpisode ? item : null,
  );
  const peekEpisodeStillPaths =
    peekEpisodeStills.paths.length || !peekEpisodeStills.resolved
      ? peekEpisodeStills.paths
      : [data.backdropPath || item?.still_path].filter(Boolean);
  const peekEpisodeStillLoad = useEpisodeStillStackLoad(peekEpisodeStillPaths);
  const ratingLinks = useRatingLinks({
    type: mediaType,
    tmdbId: item?.id,
    enabled: !isEpisode,
  });
  const ratingScores = useRatingScores({
    type: mediaType,
    tmdbId: item?.id,
    enabled: !isEpisode,
  });
  // Insignia de Rotten Tomatoes / Metacritic para el marcador: la nota del
  // PÚBLICO (Popcornmeter / User Score) leída de su ficha, en escala 10 y con
  // sus votos (`audienceScoreBadge`).
  //
  // Mientras no se sabe si hay dato se manda `pending` en lugar de `null`: así
  // la insignia reserva su hueco en vez de ocupar cero. Sin eso, la barra nacía
  // con las puntuaciones ausentes, los botones de la derecha recibían más ancho
  // del que les va a tocar y se pintaban con etiqueta hasta que llegaban las
  // notas y se compactaban de golpe. Ya resuelto y sin dato vuelve a ser `null`:
  // la insignia no se pinta, que es lo correcto para un título sin nota allí.
  //
  // Ficha de teléfono: solo las que el usuario eligió para el marcador móvil
  // (ajuste «Puntuaciones en el móvil», `phoneScores`; cinco insignias no
  // caben en ese ancho). Tampoco en episodios: esas fichas son de la serie,
  // no del episodio.
  const phoneScores = phoneScoresFor(getPhoneScores(preferences), mediaType);
  const optionalScoreBadge = (scores, href, toBadge, name) => {
    if (isEpisode) return null;
    if (phoneLayout && !phoneScores.includes(name)) return null;
    // Cada insignia reserva su hueco solo hasta que llega SU nota.
    if (!ratingScores.settled[name]) return { pending: true };
    return toBadge(scores, href);
  };

  const backdropPath = data.backdropPath || item?.backdrop_path || null;
  // HERO: usa SOLO el arte FINAL (heroBackdropPath / heroPosterPath), que se fija
  // una única vez y YA PRECARGADO en useDetailModalData. Nunca la semilla del item:
  // hasta que el arte final existe se muestra el esqueleto, así se ve una sola
  // imagen (sin el parpadeo de cargar antes otra backdrop).
  // `original` (y no w1280): el hero ocupa ~1080px CSS, que en pantallas de alta
  // densidad pedía más resolución de la que daba el w1280. Se pide el MISMO
  // tamaño que precargó el hook, para reutilizar esa descarga y que la imagen
  // aparezca ya pintada.
  const heroBackdropSrc = data.heroBackdropPath
    ? buildImg(data.heroBackdropPath, "original")
    : null;
  const heroPosterSrc = data.heroPosterPath
    ? buildImg(data.heroPosterPath, "w780")
    : null;
  const desktopHeroSrc = heroBackdropSrc;
  // TELÉFONO: el hero ES la portada, igual que en la ficha móvil completa.
  //
  // El `|| heroBackdropSrc` de siempre es un respaldo para cuando un título no
  // tiene portada, pero aquí se leía desde el primer frame: la backdrop suele
  // resolverse antes que la portada —y más aún cuando hay una selección del
  // usuario, que añade la comprobación de overrides— así que se pintaba la
  // backdrop recortada a 9:19.5 y un instante después la sustituía la portada.
  // Ese es el parpadeo.
  //
  // Con `heroPosterResolved` el respaldo solo entra cuando se SABE que no hay
  // portada; hasta entonces se ve el esqueleto. Es exactamente lo que hace la
  // ficha móvil, que no calcula ningún arte "por defecto" mientras no ha
  // resuelto la selección del usuario (`remoteArtworkChecked`).
  const mobileHeroSrc = mobileDetails
    ? heroPosterSrc || (data.heroPosterResolved ? heroBackdropSrc : null)
    : heroPosterSrc || heroBackdropSrc;
  const hasHeroArt = mobileDetails
    ? !!mobileHeroSrc
    : !!(desktopHeroSrc || mobileHeroSrc);
  /* --------------------------- favorito / pendientes --------------------------- */
  const [favorite, setFavorite] = useState(false);
  const [watchlist, setWatchlist] = useState(false);
  // Arranca en `true`: el modal MONTA FRESCO por apertura (key en el provider), y
  // el estado favorito/pendiente se resuelve con un fetch post-montaje. Si empezara
  // en `false`, el botón mostraría icono → (efecto pone true) spinner → icono, es
  // decir un PARPADEO. Empezando en `true` es un único asentamiento spinner→icono
  // (normalmente ya resuelto durante la animación de apertura). La rama sin sesión
  // del efecto lo vuelve a poner en `false` para no quedarse colgado.
  const [loadingStates, setLoadingStates] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState("");
  // Moving backdrop filters must sample the dashboard again every frame,
  // even with a native transform animation. Keep the glass mounted but use
  // its opaque fallback while entering/exiting or scrolling (see globals.css).
  // Reabierto al VOLVER atrás/adelante (`?preview=` en la entrada del
  // historial): aparece ya en su sitio, sin deslizarse, como el resto de la
  // página, que se pinta estática.
  const restoredFromHistory = useIsHistoryNavigation();
  const [panelSettled, setPanelSettled] = useState(restoredFromHistory);

  useEffect(() => {
    if (!isRightPlacement) return undefined;
    const panel = panelRef.current;
    const scroller = scrollContainerRef.current;
    if (!panel || !scroller) return undefined;
    let idleTimer;
    let scrolling = false;
    const settle = () => {
      window.clearTimeout(idleTimer);
      if (!scrolling) return;
      scrolling = false;
      panel.removeAttribute("data-drawer-scrolling");
    };
    const onScroll = () => {
      // One local style invalidation per gesture, no React render per frame.
      if (!scrolling) {
        scrolling = true;
        panel.setAttribute("data-drawer-scrolling", "");
      }
      window.clearTimeout(idleTimer);
      // An idle gap also covers wheel bursts and browsers without scrollend.
      idleTimer = window.setTimeout(settle, 160);
    };
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      settle();
      scroller.removeEventListener("scroll", onScroll);
    };
  }, [isRightPlacement]);

  // Las secciones de la ficha de TELÉFONO no se montan hasta que el panel ha
  // terminado de entrar.
  //
  // Son diez secciones con sus carruseles, sus paneles de cristal y nueve
  // consultas de red que salen todas a la vez. Montándolas durante la entrada,
  // ese trabajo cae justo encima de los 320ms de la animación y se lleva por
  // delante los fotogramas: el panel entra a tirones. Esperando a que se
  // asiente, la entrada solo tiene que pintar portada, logo y botones -- que es
  // además lo único que se ve sin hacer scroll.
  //
  // El temporizador es una RED DE SEGURIDAD, no el camino normal: si la
  // animación se interrumpe (cambio de título a medias, pestaña en segundo
  // plano) `onAnimationComplete` puede no llegar nunca, y las secciones no
  // pueden quedarse sin montar por eso.
  //
  // Y tampoco antes de que se vea la portada (`phoneCoverSeen`, ver abajo):
  // sus imágenes son `lazy`, pero el navegador mide esa distancia contra la
  // ventana y no contra el scroll del panel, así que se pedían A LA VEZ que la
  // portada y le quitaban red. Una vez montadas, se quedan.
  const [phoneSectionsReady, setPhoneSectionsReady] = useState(false);
  const [phoneCoverSeen, setPhoneCoverSeen] = useState(false);
  const [requestedPhoneSection, setRequestedPhoneSection] = useState(null);
  useEffect(() => {
    if (!mobileDetails) {
      setPhoneSectionsReady(false);
      return undefined;
    }
    if (!phoneCoverSeen) return undefined;
    if (panelSettled) {
      setPhoneSectionsReady(true);
      return undefined;
    }
    const timer = window.setTimeout(() => setPhoneSectionsReady(true), 500);
    return () => window.clearTimeout(timer);
  }, [mobileDetails, panelSettled, phoneCoverSeen]);

  // Ancho del drawer derecho (redimensionable arrastrando el borde izquierdo).
  // El ancho DEFINITIVO se calcula ya en el primer render —con la vista
  // (teléfono o modal) y el dispositivo (tablet) correctos—. Antes se partía
  // del ancho del modal ancho y un efecto lo corregía tras pintar: el panel
  // entraba grande, encogía y la página se reorganizaba dos veces.
  const [panelWidth, setPanelWidth] = useState(() =>
    typeof window === "undefined"
      ? 1080
      : clampPanelWidth(preferredPanelWidth(mobileDetails), window.innerWidth),
  );
  const panelWidthRef = useRef(panelWidth);
  // ¿Se está arrastrando el tirador? (lo marca `beginResize`).
  const resizingRef = useRef(false);
  // EL ANCHO QUE PINTA EL PANEL vive en un MotionValue, no en el estado.
  //
  // Durante el arrastre del tirador el ancho se escribe en el DOM en cada
  // fotograma, pero el estado `panelWidth` no cambia hasta soltar. Con
  // `style={{ width: panelWidth }}`, cualquier render de este componente a
  // mitad del gesto hacía que Framer REAPLICARA el ancho antiguo: el panel
  // volvía un fotograma a su tamaño anterior y al siguiente saltaba al nuevo.
  // Ese era el parpadeo, y en tablet se disparaba mucho más porque un gesto
  // táctil provoca renders (el navegador emite `resize` al mostrar u ocultar su
  // barra, por ejemplo). Un MotionValue no lo toca React: un render ya no puede
  // devolver el panel a un ancho viejo.
  const panelWidthMotion = useMotionValue(panelWidth);
  useLayoutEffect(() => {
    // Fuera del arrastre, el estado manda (apertura, ajuste a la ventana).
    if (resizingRef.current) return;
    panelWidthMotion.set(panelWidth);
  }, [panelWidth, panelWidthMotion]);

  // De layout: el hueco de la página se publica en el mismo commit que monta el
  // panel, antes del primer fotograma, así que la página se reorganiza una sola
  // vez y ya con el ancho definitivo.
  useLayoutEffect(() => {
    if (isRightPlacement) onDrawerWidthChange?.(panelWidth);
  }, [isRightPlacement, panelWidth, onDrawerWidthChange]);

  // Reajusta el ancho si cambia el tamaño de la ventana (no desbordar / no romper).
  // De layout para que, al cambiar entre ficha de teléfono y modal ancho, el
  // nuevo ancho se aplique antes de pintar y no se vea un fotograma intermedio.
  useLayoutEffect(() => {
    if (!isRightPlacement || typeof window === "undefined") return undefined;
    const onResize = () => {
      // Arrastrando, el ancho lo lleva el gesto: este reajuste partiría del
      // ancho de ANTES del arrastre y lo devolvería a él a mitad del gesto.
      if (resizingRef.current) return;
      setPanelWidth((w) => {
        const next = clampPanelWidth(w, window.innerWidth);
        panelWidthRef.current = next;
        return next;
      });
    };
    const nextWidth = clampPanelWidth(
      preferredPanelWidth(mobileDetails),
      window.innerWidth,
    );
    panelWidthRef.current = nextWidth;
    setPanelWidth(nextWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [isRightPlacement, clampPanelWidth, mobileDetails]);

  // Ancho del drawer para los overlays superpuestos (`useDrawerWidth`)
  // (dueño compartido con el panel de temporada/episodio: ver el hook).
  useDrawerWidthVar(isRightPlacement, panelWidth, isPresent);

  // RECORRIDO DEL LOGO AL HACER SCROLL.
  //
  // Iba fijo en 300px para las dos vistas. En el modal ancho eso es buena parte
  // de su hero (2:3 o panorámico), pero la ficha de TELÉFONO tiene un hero de
  // la altura del panel entero: a los 300px la portada apenas ha empezado a
  // irse y el logo ya había desaparecido.
  //
  // En el teléfono el recorrido se ata al alto del panel, que va pegado arriba
  // y abajo: el de la ventana. Empieza a desvanecerse pasada la mitad y
  // termina justo cuando el logo sale por arriba, en vez de mucho antes.
  const phonePanelHeight =
    typeof window !== "undefined"
      ? window.innerHeight
      : panelWidth / MOBILE_DETAILS_ASPECT_RATIO;
  const logoFadeFrom = mobileDetails ? Math.round(phonePanelHeight * 0.4) : 0;
  const logoFadeTo = mobileDetails ? Math.round(phonePanelHeight * 0.75) : 300;

  // Opacidad del logo/título: se desvanece al acercarse al borde superior
  const logoOpacity = useTransform(
    scrollY,
    [logoFadeFrom, logoFadeTo],
    prefersReducedMotion ? [1, 1] : [1, 0],
  );

  // Parallax del logo/título: sube ligeramente al desvanecerse
  const logoY = useTransform(
    scrollY,
    [logoFadeFrom, logoFadeTo],
    pinnedHeroRange(-20),
  );

  // ---- FICHA DE TELÉFONO: cabecera de la ficha móvil (MobileDetailsHero) ----
  // La portada es una capa FIJA del panel, detrás del contenido con scroll,
  // ajustada para que logo, botones y marcador compacto se vean siempre a
  // 20px entre sí y del borde inferior (`usePanelHeroFit`). Al desplazar se
  // releva con el mismo póster difuminado de fondo, como en la ficha móvil.
  const phoneActionsRef = useRef(null);
  const phoneScoreboardRef = useRef(null);
  usePanelHeroFit(mobileDetails, {
    panelRef,
    scrollerRef: scrollContainerRef,
    actionsRef: phoneActionsRef,
    scoreboardRef: phoneScoreboardRef,
    resetKey: item?.id,
  });
  // La portada en dos pasos, como la ficha móvil (w500 → original): la ligera
  // (w342, la que precarga useDetailModalData) aparece en cuanto llega y la
  // w780 entra encima al decodificarse. Sin portada, el respaldo de siempre.
  const phoneCoverLowSrc = data.heroPosterPath
    ? buildImg(data.heroPosterPath, "w342")
    : mobileHeroSrc;
  const phoneCoverSrc = data.heroPosterPath ? heroPosterSrc : null;
  const phoneCover = useImageLoadReady(mobileDetails ? phoneCoverLowSrc : null);
  // Si la portada falla (CDN caído, imagen retirada) no puede quedarse el
  // esqueleto para siempre: MobileHeroCover pinta su hueco vacío.
  const [phoneCoverFailedSrc, setPhoneCoverFailedSrc] = useState(null);
  const phoneCoverFailed =
    Boolean(phoneCoverLowSrc) && phoneCoverFailedSrc === phoneCoverLowSrc;
  // La portada ya se ve (o se sabe que no hay ninguna). Hasta entonces, el
  // esqueleto; y el logo espera a ella, como en la ficha móvil: antes aparecía
  // solo sobre el panel vacío y, con la red lenta, pintándose a trozos.
  const phoneCoverShown = phoneCoverLowSrc
    ? phoneCover.ready || phoneCoverFailed
    : Boolean(data.heroPosterResolved);
  // Las secciones de debajo esperan a que se vea la portada (ver
  // `phoneSectionsReady`).
  useEffect(() => {
    if (phoneCoverShown) setPhoneCoverSeen(true);
  }, [phoneCoverShown]);
  const [phoneLogoLoaded, setPhoneLogoLoaded] = useState(null);
  const phoneLogoShown =
    phoneCoverShown &&
    (data.logoPath ? phoneLogoLoaded === data.logoPath : Boolean(data.logoResolved));
  // Recorrido del relevo: el de la ficha (55% del alto de la ventana), sobre el
  // alto del panel.
  const phoneRelayEnd = Math.max(1, Math.round(phonePanelHeight * 0.55));
  const phoneCoverOpacity = useTransform(scrollY, [0, phoneRelayEnd], [1, 0]);
  const phoneBackgroundOpacity = useTransform(scrollY, [0, phoneRelayEnd], [0, 1]);
  const phoneShadeOpacity = useTransform(scrollY, [0, phoneRelayEnd], [0, 0.6]);
  // Con animaciones ligadas a una línea de tiempo con nombre, el relevo lo
  // hace el compositor (`.sv-panel-relay-*` en globals.css) y framer no se
  // engancha: desde JS iba un paso por detrás del scroll y a golpes con el
  // hilo principal ocupado. Sin soporte (Firefox), framer como hasta ahora.
  const [phoneRelayInCss, setPhoneRelayInCss] = useState(false);
  useEffect(() => {
    setPhoneRelayInCss(
      typeof CSS !== "undefined" &&
        CSS.supports?.("(animation-timeline: --a) and (timeline-scope: --a)") === true,
    );
  }, []);
  const phoneRelayStyle = (opacity) => (phoneRelayInCss ? undefined : { opacity });
  // La cabecera ANCHA (imagen, velo y logo) sigue al scroll igual: con soporte,
  // `.sv-modal-hero-*`; sin él, estos mismos valores desde framer.
  const heroScrollStyle = (style) => (phoneRelayInCss ? null : style);

  const resizeCleanupRef = useRef(null);

  useEffect(() => () => resizeCleanupRef.current?.(), [isRightPlacement, isDocked, mobileDetails]);

  const nestedModalOpenRef = useRef(false);

  const stopNestedModalOpeningEvent = (event) => {
    if (!isRightPlacement) return;
    event?.preventDefault?.();
    event?.stopPropagation?.();
    event?.nativeEvent?.stopImmediatePropagation?.();
    nestedModalOpenRef.current = true;
  };

  const stopDrawerActionEvent = (event) => {
    if (!isRightPlacement) {
      event?.stopPropagation?.();
      return;
    }
    event?.preventDefault?.();
    event?.stopPropagation?.();
    event?.nativeEvent?.stopImmediatePropagation?.();
  };

  // Cierre al pulsar FUERA del drawer.
  //
  // El centrado ya se cierra así mediante su backdrop, pero el drawer derecho no
  // tiene backdrop a propósito: su contenedor es `pointer-events-none` para poder
  // seguir usando la página de fondo (hacer scroll y pulsar otro título). Por eso
  // el cierre se resuelve escuchando en el documento en vez de con una capa que
  // taparía la página y rompería justo eso.
  //
  // Se escucha en `click` (no en `pointerdown`) porque el descarte clave depende
  // de `defaultPrevented`, y eso solo está disponible una vez el clic ha burbujeado.
  useEffect(() => {
    if (!isRightPlacement || typeof document === "undefined") return undefined;

    if (isDocked) return undefined;

    const onDocumentClick = (event) => {
      // 0) El clic rezagado del gesto que abrió esta ficha (ver `openedAt`).
      if (Date.now() - openedAt < OPENING_CLICK_GRACE_MS) return;
      // 1) Otra tarjeta de preview: `usePreviewOpen` llama a preventDefault() justo
      //    en ese caso, así que el drawer CAMBIA de título en vez de cerrarse, que
      //    es el comportamiento que el diseño actual permite. Un clic con
      //    cmd/ctrl (que sí navega) no llega aquí como preventDefault y sí cierra.
      if (event.defaultPrevented) return;
      // 2) Se acaba de soltar un arrastre del tirador de redimensionado.
      if (resizingRef.current) return;
      // 3) Hay un modal hijo abierto o acaba de abrirse/cerrarse con este mismo
      //    click. En el drawer lateral esos modales viven en document.body, fuera
      //    del panel, así que el listener global debe ignorarlos.
      if (nestedModalOpenRef.current) return;
      // 4) Clic dentro del propio panel.
      if (panelRef.current?.contains(event.target)) return;
      // 5) Modales anidados (listas, soundtrack, tráiler, comentarios…): se montan
      //    con createPortal en document.body, así que quedan FUERA del panel y sin
      //    esto un clic dentro de ellos cerraría el drawer entero.
      if (event.target?.closest?.("[data-detail-modal-layer]")) return;

      onClose?.();
    };

    document.addEventListener("click", onDocumentClick);
    return () => document.removeEventListener("click", onDocumentClick);
  }, [isRightPlacement, isDocked, onClose, openedAt]);

  // Arrastre del borde izquierdo. Durante el gesto se escribe el ancho DIRECTAMENTE
  // en el DOM del panel (sin re-render del modal, para que sea fluido); al soltar se
  // reconcilia el estado y se persiste.
  const beginResize = (event) => {
    if (!isRightPlacement || typeof window === "undefined" || event.button !== 0) return;
    resizeCleanupRef.current?.();
    event.preventDefault();
    event.stopPropagation();
    // El cierre por clic fuera debe ignorar este gesto: si arrastras el tirador y
    // sueltas el puntero fuera del panel, el `click` resultante se dispara en el
    // ancestro común (el documento), que cuenta como "fuera" y cerraría el drawer
    // justo al terminar de redimensionar.
    resizingRef.current = true;
    const vw = window.innerWidth;
    const startX = event.clientX;
    const startWidth = panelWidth;
    panelWidthRef.current = panelWidth;
    const prevUserSelect = document.body.style.userSelect;
    const prevCursor = document.body.style.cursor;
    document.body.style.userSelect = "none";
    document.body.style.cursor = "col-resize";

    // TÁCTIL (tablet) → el ancho se aplica AL SOLTAR; mientras dura el gesto
    // solo se mueve una GUÍA del nuevo borde.
    //
    // Redimensionar en directo cambia en cada fotograma el ancho del panel y el
    // margen de la página acoplada: los dos se vuelven a maquetar y a pintar
    // enteros. Un ordenador lo absorbe; una tablet no llega a tiempo y enseña
    // zonas sin pintar o del fotograma anterior, que es el PARPADEO del panel y
    // de la página. La guía se mueve solo con `transform` —no maqueta ni
    // repinta nada—, así que sigue al dedo sin coste, y el panel y la página se
    // recolocan UNA vez. Con ratón (ordenador) nada cambia: sigue en directo.
    const ghostResize = event.pointerType !== "mouse";
    let ghost = null;
    let ghostStartLeft = 0;
    if (ghostResize && panelRef.current) {
      const rect = panelRef.current.getBoundingClientRect();
      ghostStartLeft = rect.left;
      ghost = document.createElement("div");
      ghost.setAttribute("aria-hidden", "true");
      Object.assign(ghost.style, {
        position: "fixed",
        left: "0px",
        top: `${rect.top}px`,
        height: `${rect.height}px`,
        // Más ancho que la ventana: lo que sobra a la derecha no se ve, y así
        // la guía cubre siempre hasta el borde sin recalcular su ancho.
        width: `${vw}px`,
        transform: `translate3d(${rect.left}px, 0, 0)`,
        zIndex: "10000",
        pointerEvents: "none",
        borderLeft: "2px solid rgba(255, 255, 255, 0.75)",
        borderTopLeftRadius: "1rem",
        borderBottomLeftRadius: "1rem",
        background: "rgba(255, 255, 255, 0.06)",
        boxShadow: "-8px 0 24px rgba(0, 0, 0, 0.45)",
        willChange: "transform",
      });
      document.body.appendChild(ghost);
    } else {
      // Marca el arrastre en <html> para que lo que sigue al ancho del panel
      // (hoy, el bloque derecho del navbar) se mueva PEGADO al tirador en vez
      // de ir 320ms por detrás con su transición de apertura.
      document.documentElement.dataset.svDrawerResizing = "";
      emitDrawerResize(true);
    }

    // SEGUIMIENTO 1:1 con el puntero, una escritura por fotograma.
    //
    // Aquí hubo un suavizado que acercaba el ancho al objetivo una fracción por
    // fotograma, para que un frame perdido no se viera como un salto. Absorbía
    // los saltos, sí, pero a cambio el canto del panel iba ~100ms por detrás
    // del tirador y el gesto se percibía lento y pesado, que es peor: un
    // tirador tiene que estar pegado al dedo. El coste hay que quitarlo de
    // donde está (ver `content-visibility` en las secciones), no disimularlo
    // retrasando el movimiento.
    let frame = 0;
    let appliedWidth = panelWidth;
    const pointerId = event.pointerId;
    const resizeHandle = event.currentTarget;
    resizeHandle.setPointerCapture?.(pointerId);

    const writeWidth = (width) => {
      // El MotionValue es la fuente de verdad del ancho pintado (ver su nota);
      // la escritura directa lo aplica en este mismo fotograma, sin esperar al
      // ciclo de Framer.
      panelWidthMotion.set(width);
      if (panelRef.current) {
        panelRef.current.style.width = `${width}px`;
        // La escala del contenido sigue al ancho también durante el gesto,
        // en pasos gruesos; al soltar se escribe el valor exacto.
        if (mobileDetails && !tabletViewport) {
          writePhoneScaleVars(
            panelRef.current,
            phoneScaleVars(width, { coarse: isDrawerResizeActive() }),
          );
        }
      }
      // También SUPERPUESTO: el margen del contenido solo importa acoplado,
      // pero el ancho publicado lo usa además el navbar para apartarse, y el
      // panel tapa su borde derecho en los dos modos.
      onDrawerWidthChange?.(width);
    };

    const applyWidth = () => {
      frame = 0;
      const next = panelWidthRef.current;
      if (next === appliedWidth) return;
      appliedWidth = next;
      writeWidth(next);
    };

    // Modo guía: solo se desplaza la guía (compositor), nada más.
    const moveGhost = () => {
      frame = 0;
      if (!ghost) return;
      const left = ghostStartLeft + (startWidth - panelWidthRef.current);
      ghost.style.transform = `translate3d(${left}px, 0, 0)`;
    };

    const onMove = (moveEvent) => {
      if (moveEvent.pointerId !== pointerId) return;
      panelWidthRef.current = clampPanelWidth(startWidth + startX - moveEvent.clientX, vw);
      // Agrupa los eventos de puntero: llegan más a menudo que los fotogramas,
      // así que se escribe una sola vez por frame, sin lecturas de layout ni
      // renders de React.
      if (!frame) {
        frame = window.requestAnimationFrame(ghostResize ? moveGhost : applyWidth);
      }
    };

    const cleanup = () => {
      if (frame) window.cancelAnimationFrame(frame);
      frame = 0;
      if (resizeHandle.hasPointerCapture?.(pointerId)) resizeHandle.releasePointerCapture(pointerId);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("blur", onCancel);
      document.body.style.userSelect = prevUserSelect;
      document.body.style.cursor = prevCursor;
      ghost?.remove();
      ghost = null;
      const wasLiveResize = isDrawerResizeActive();
      delete document.documentElement.dataset.svDrawerResizing;
      // Tras quitar la marca: quien escucha ya ve el gesto terminado y se
      // recoloca una vez con el ancho final.
      if (wasLiveResize) emitDrawerResize(false);
      resizeCleanupRef.current = null;
      // El click posterior al pointerup no debe cerrar el modo superpuesto.
      window.setTimeout(() => {
        resizingRef.current = false;
      }, 0);
    };
    const finish = () => {
      // `cleanup()` va PRIMERO: retira la marca de arrastre, que devuelve al
      // panel su cristal y a la página sus transiciones.
      cleanup();
      // Al soltar se cuadra con el ancho EXACTO del puntero: el último
      // fotograma pendiente puede no haberse aplicado todavía. `applyWidth`
      // se corta solo cuando el ancho no cambió —soltar sin mover—, así que la
      // publicación se repite para que el margen de la página acoplada (que
      // ya ha ido siguiendo al tirador durante el gesto) quede en su valor
      // final.
      // (En modo guía esta es la ÚNICA escritura del gesto: el panel y la
      // página pasan de una vez al ancho final.)
      if (!ghostResize) applyWidth();
      writeWidth(panelWidthRef.current);
      setPanelWidth(panelWidthRef.current);
      try {
        window.localStorage.setItem(RESIZE_STORAGE_KEY, String(panelWidthRef.current));
      } catch {
        // localStorage no disponible
      }
    };
    const onUp = (upEvent) => {
      if (upEvent.pointerId !== pointerId) return;
      panelWidthRef.current = clampPanelWidth(startWidth + startX - upEvent.clientX, vw);
      finish();
    };
    const onCancel = (cancelEvent) => {
      if (cancelEvent.type === "pointercancel" && cancelEvent.pointerId !== pointerId) return;
      finish();
    };
    resizeCleanupRef.current = cleanup;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("blur", onCancel);
  };

  const [externalLinksOpen, setExternalLinksOpen] = useState(false);
  const [platformsOpen, setPlatformsOpen] = useState(false);
  // Teléfono: actividad de tus amigos, desde su botón de la fila de iconos.
  const [followingOpen, setFollowingOpen] = useState(false);
  // Pestaña activa de la variante de episodio (Detalles / Sinopsis).
  const [episodeTab, setEpisodeTab] = useState("details");
  // Acciones de EPISODIO (visto Trakt + puntuación), como en EpisodeDetails.
  const [epWatch, setEpWatch] = useState({
    connected: false,
    watched: false,
    plays: 0,
    loading: true,
    busy: false,
  });
  const [episodePlaysOpen, setEpisodePlaysOpen] = useState(false);
  const [episodePlays, setEpisodePlays] = useState({
    plays: 0,
    history: [],
  });
  const [epRate, setEpRate] = useState({
    value: null,
    loading: true,
    connected: true,
  });
  const [officialSiteState, setOfficialSiteState] = useState({
    itemKey: "",
    url: null,
  });
  const [resolvedExternalLinks, setResolvedExternalLinks] = useState({
    justwatch: null,
    letterboxd: null,
  });
  const [userRating, setUserRating] = useState(null);
  const [ratingLoading, setRatingLoading] = useState(false);
  const [navigatingToFullDetails, setNavigatingToFullDetails] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const restorePreviewAfterBackNavigation = () => {
      cleanupFullDetailsTransitionLayers();
      setNavigatingToFullDetails(false);
    };
    window.addEventListener("pageshow", restorePreviewAfterBackNavigation);
    return () => {
      window.removeEventListener("pageshow", restorePreviewAfterBackNavigation);
    };
  }, []);
  // La ficha completa se abre ENCIMA de la página, que queda viva y oculta
  // (<Activity>, ver OverlayRouteHost): al volver no hay `pageshow` y el panel
  // reaparecía en su variante `navigate` (opacidad 0), invisible pero abierto.
  // La limpieza de un efecto de layout corre justo al ocultarse.
  useLayoutEffect(() => () => setNavigatingToFullDetails(false), []);

  useEffect(() => {
    let cancel = false;
    const load = async () => {
      if (!item || !session || !account?.id) {
        setFavorite(false);
        setWatchlist(false);
        // Sin sesión no hay fetch: salimos del estado de carga inicial (que arranca
        // en `true`) para que los botones no se queden con el spinner.
        setLoadingStates(false);
        return;
      }
      try {
        setLoadingStates(true);
        const st = await getBackendItemStatus({
          type: mediaType,
          tmdbId: item.id,
        });
        if (!cancel) {
          setFavorite(!!st.favorite);
          setWatchlist(!!st.watchlist);
          if (st.rating !== undefined) {
            const rating =
              st.rating == null || !Number.isFinite(Number(st.rating))
                ? null
                : Number(st.rating);
            setUserRating(rating);
          }
        }
      } catch {
        // silencio
      } finally {
        if (!cancel) setLoadingStates(false);
      }
    };
    load();
    return () => {
      cancel = true;
    };
  }, [item, session, account, mediaType]);

  const requireLogin = () => {
    if (!session || !account?.id) {
      window.location.href = `/login?next=${encodeURIComponent(
        window.location.pathname + window.location.search,
      )}`;
      return true;
    }
    return false;
  };

  // ===== EPISODIO: carga de estado (visto + puntuación del usuario) =====
  useEffect(() => {
    if (item?.media_type !== "episode") return undefined;
    const showId = item.showId ?? item.id;
    const season = item.seasonNumber;
    const episode = item.episodeNumber;
    if (showId == null || season == null || episode == null) return undefined;

    let alive = true;
    setEpWatch((s) => ({ ...s, loading: true }));
    (async () => {
      try {
        const plays = await traktGetEpisodePlays({
          tmdbId: showId,
          season,
          episode,
        });
        if (alive) {
          setEpisodePlays({
            plays: plays?.plays ?? 0,
            history: Array.isArray(plays?.history) ? plays.history : [],
          });
          setEpWatch((s) => ({
            ...s,
            connected: plays?.connected !== false,
            watched: (plays?.plays ?? 0) > 0,
            plays: plays?.plays ?? 0,
            loading: false,
          }));
        }
      } catch {
        if (alive) setEpWatch((s) => ({ ...s, loading: false }));
      }
      try {
        const res = await fetch(
          `/api/trakt/ratings?type=episode&tmdbId=${showId}&season=${season}&episode=${episode}`,
          { cache: "no-store" },
        );
        if (!alive) return;
        if (res.status === 401) {
          setEpRate({ value: null, loading: false, connected: false });
          return;
        }
        const j = await res.json().catch(() => ({}));
        setEpRate({
          value: typeof j?.rating === "number" ? j.rating : null,
          loading: false,
          connected: true,
        });
      } catch {
        if (alive) setEpRate((state) => ({ ...state, loading: false }));
      }
    })();
    return () => {
      alive = false;
    };
  }, [
    item?.media_type,
    item?.id,
    item?.showId,
    item?.seasonNumber,
    item?.episodeNumber,
  ]);

  const refreshEpisodePlays = async () => {
    if (item?.media_type !== "episode") return null;
    const showId = item.showId ?? item.id;
    if (
      showId == null ||
      item.seasonNumber == null ||
      item.episodeNumber == null
    ) {
      return null;
    }

    const plays = await traktGetEpisodePlays({
      tmdbId: showId,
      season: item.seasonNumber,
      episode: item.episodeNumber,
    });
    const nextPlays = Number(plays?.plays ?? 0);
    setEpisodePlays({
      plays: nextPlays,
      history: Array.isArray(plays?.history) ? plays.history : [],
    });
    setEpWatch((state) => ({
      ...state,
      connected: plays?.connected !== false,
      watched: nextPlays > 0,
      plays: nextPlays,
    }));
    return plays;
  };

  // La entrada de «Continuar viendo» se gestionó desde el modal de historial:
  // el botón deja «en curso» y, si se dio por vista, enseña ya el visionado
  // nuevo sin esperar a la recarga, que lo confirma después.
  const handleEpisodeProgressChange = (event) => {
    clearContinueWatchingPct();
    if (event?.type !== "completed") return;
    const next = traktStateWithCompletedProgress(episodePlays, event.historyItem);
    setEpisodePlays({ plays: next.plays, history: next.history });
    setEpWatch((s) => ({ ...s, watched: true, plays: next.plays }));
    void refreshEpisodePlays().catch(() => {});
  };

  const openEpisodePlays = async () => {
    if (item?.media_type !== "episode" || epWatch.busy) return;
    if (requireLogin()) return;
    setEpWatch((s) => ({ ...s, busy: true }));
    try {
      await refreshEpisodePlays();
    } catch {
      setError(tr("No se pudo cargar el historial de visionados."));
    } finally {
      setEpWatch((s) => ({ ...s, busy: false }));
      // Aunque la recarga puntual falle, el usuario debe poder abrir el gestor
      // y registrar un visionado nuevo, igual que en EpisodeDetails.
      setEpisodePlaysOpen(true);
    }
  };

  const handleEpisodeAddPlay = async (watchedAt) => {
    if (item?.media_type !== "episode" || epWatch.busy) return;
    const showId = item.showId ?? item.id;
    setEpWatch((s) => ({ ...s, busy: true }));
    setError("");
    try {
      await traktAddEpisodePlay({
        tmdbId: showId,
        season: item.seasonNumber,
        episode: item.episodeNumber,
        watchedAt,
        title: episodeMeta?.showName || title,
      });
      await refreshEpisodePlays();
    } catch {
      setError(tr("No se pudo añadir el visionado."));
    } finally {
      setEpWatch((s) => ({ ...s, busy: false }));
    }
  };

  const handleEpisodeUpdatePlay = async (historyId, watchedAt) => {
    if (item?.media_type !== "episode" || epWatch.busy) return;
    const showId = item.showId ?? item.id;
    setEpWatch((s) => ({ ...s, busy: true }));
    setError("");
    try {
      await traktRemoveWatchPlay({ historyId });
      await traktAddEpisodePlay({
        tmdbId: showId,
        season: item.seasonNumber,
        episode: item.episodeNumber,
        watchedAt,
        title: episodeMeta?.showName || title,
      });
      await refreshEpisodePlays();
    } catch {
      setError(tr("No se pudo actualizar el visionado."));
    } finally {
      setEpWatch((s) => ({ ...s, busy: false }));
    }
  };

  const handleEpisodeRemovePlay = async (historyId) => {
    if (item?.media_type !== "episode" || epWatch.busy) return;
    setEpWatch((s) => ({ ...s, busy: true }));
    setError("");
    try {
      await traktRemoveWatchPlay({ historyId });
      await refreshEpisodePlays();
    } catch {
      setError(tr("No se pudo eliminar el visionado."));
    } finally {
      setEpWatch((s) => ({ ...s, busy: false }));
    }
  };

  const handleEpisodeRate = async (val) => {
    if (item?.media_type !== "episode") return;
    if (requireLogin()) return;
    const showId = item.showId ?? item.id;
    const next = val == null || Number(val) <= 0 ? null : Number(val);
    setEpRate((r) => ({ ...r, saving: true }));
    try {
      const res = await fetch("/api/trakt/ratings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "episode",
          tmdbId: showId,
          season: item.seasonNumber,
          episode: item.episodeNumber,
          rating: next,
        }),
      });
      if (res.status === 401) {
        requireLogin();
        return;
      }
      if (res.ok) {
        setEpRate((r) => ({ ...r, value: next, connected: true }));
      }
    } catch {
      // error al puntuar
    } finally {
      setEpRate((r) => ({ ...r, saving: false }));
    }
  };

  const posterForMutation =
    data.posterPath ||
    item?.poster_path ||
    backdropPath ||
    item?.backdrop_path ||
    null;

  const handleToggleFavorite = async (e) => {
    stopDrawerActionEvent(e);
    if (requireLogin() || updating || !item) return;
    const wasInWatchlist = watchlist;
    try {
      setUpdating(true);
      setError("");
      const next = !favorite;
      setFavorite(next);
      // Un favorito sale de Pendientes (el backend lo quita a la vez).
      if (next) setWatchlist(false);
      await markAsFavorite({
        accountId: account.id,
        sessionId: session,
        type: mediaType,
        mediaId: item.id,
        favorite: next,
        title,
        posterPath: posterForMutation,
      });
    } catch {
      setFavorite((v) => !v);
      setWatchlist(wasInWatchlist);
      setError(tr("No se pudo actualizar favoritos."));
    } finally {
      setUpdating(false);
    }
  };

  const handleToggleWatchlist = async (e) => {
    stopDrawerActionEvent(e);
    if (requireLogin() || updating || !item) return;
    try {
      setUpdating(true);
      setError("");
      const next = !watchlist;
      setWatchlist(next);
      await markInWatchlist({
        accountId: account.id,
        sessionId: session,
        type: mediaType,
        mediaId: item.id,
        watchlist: next,
        title,
        posterPath: posterForMutation,
      });
    } catch {
      setWatchlist((v) => !v);
      setError(tr("No se pudo actualizar pendientes."));
    } finally {
      setUpdating(false);
    }
  };

  /* -------------------------------- puntuación -------------------------------- */
  const isLoggedIn = !!session && !!account?.id;

  // Al cambiar de título, resetea la nota local (no persiste entre items).
  useEffect(() => {
    setUserRating(null);
  }, [item]);

  const handleRate = async (value) => {
    const canRate = isLoggedIn || traktConnected || traktStatus.connected;
    if (!canRate) {
      requireLogin();
      return false;
    }
    if (ratingLoading || !item) return false;

    const previousRating =
      userRating ??
      (typeof traktStatus.rating === "number" ? traktStatus.rating : null);
    const optimisticRating = value == null ? null : Number(value);

    try {
      setRatingLoading(true);
      setError("");
      setUserRating(optimisticRating);
      setTraktStatus((prev) => ({ ...prev, rating: optimisticRating }));

      const res = await fetch("/api/trakt/item/rating", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          type: mediaType,
          tmdbId: item.id,
          rating: value,
          title,
          posterPath: posterForMutation,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 401) {
          window.location.assign(
            `/login?next=${encodeURIComponent(
              window.location.pathname + window.location.search,
            )}`,
          );
          return false;
        }
        throw new Error(json?.error || tr("No se pudo guardar la puntuación."));
      }

      const savedRating = json.rating == null ? null : Number(json.rating);
      if (savedRating == null) {
        cacheRemoveRating({ type: mediaType, mediaId: item.id });
      } else {
        const resolvedPosterPath =
          json?.source === "backend" && json?.item
            ? json.item.posterPath || null
            : posterForMutation;
        cacheAddRating({
          type: mediaType,
          mediaId: item.id,
          title,
          posterPath: resolvedPosterPath,
          rating: savedRating,
        });
      }
      setUserRating(savedRating);
      setTraktStatus((prev) => ({
        ...prev,
        connected: true,
        rating: savedRating,
      }));
      return true;
    } catch {
      setUserRating(previousRating);
      setTraktStatus((prev) => ({ ...prev, rating: previousRating }));
      setError(tr("No se pudo guardar la puntuación."));
      return false;
    } finally {
      setRatingLoading(false);
    }
  };

  /* ------------------------------- añadir a lista ------------------------------ */
  const {
    lists: ownLists,
    shared: sharedLists,
    loading: listsLoadingHook,
    error: listsHookError,
    refresh: refreshLists,
  } = useTmdbLists();
  // Las propias y, detrás, las ajenas en las que colabora.
  const userLists = useMemo(
    () => [...ownLists, ...sharedLists],
    [ownLists, sharedLists],
  );
  const [listModalOpen, setListModalOpen] = useState(false);
  const [listQuery, setListQuery] = useState("");
  const [membershipMap, setMembershipMap] = useState({});
  const [lockedMap, setLockedMap] = useState({});
  const [listsPresenceLoading, setListsPresenceLoading] = useState(true);
  const [busyListId, setBusyListId] = useState(null);
  const [listsError, setListsError] = useState("");
  const [creatingList, setCreatingList] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [newListName, setNewListName] = useState("");
  const [newListDesc, setNewListDesc] = useState("");

  // Al cambiar de título, olvida la pertenencia local mientras se consulta el
  // estado persistido de todas las listas del usuario.
  useEffect(() => {
    setMembershipMap({});
    setLockedMap({});
    setListsPresenceLoading(true);
  }, [item?.id, mediaType]);

  useEffect(() => {
    let cancelled = false;

    if (listsLoadingHook) {
      setListsPresenceLoading(true);
      return () => {
        cancelled = true;
      };
    }

    const lists = Array.isArray(userLists) ? userLists : [];
    if (!item?.id || lists.length === 0) {
      setMembershipMap({});
      setListsPresenceLoading(false);
      return () => {
        cancelled = true;
      };
    }

    setListsPresenceLoading(true);
    const controller = new AbortController();
    const membershipParams = new URLSearchParams({
      tmdbId: String(item.id),
      mediaType: mediaType === "tv" ? "tv" : "movie",
    });

    fetch(`/api/lists?${membershipParams.toString()}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(payload?.error || payload?.message || tr("Error cargando listas"));
        }
        return payload;
      })
      .then((payload) => {
        if (cancelled) return;
        setMembershipMap(membershipFromPayload(payload));
        setLockedMap(lockedFromPayload(payload));
      })
      .catch((error) => {
        if (cancelled || error?.name === "AbortError") return;
        setMembershipMap({});
      })
      .finally(() => {
        if (!cancelled) setListsPresenceLoading(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [item?.id, listsLoadingHook, mediaType, userLists, tr]);

  const openListsModal = (event) => {
    stopNestedModalOpeningEvent(event);
    if (requireLogin() || !item) return;
    setListsError("");
    setListQuery("");
    setListModalOpen(true);
  };

  const closeListsModal = () => {
    setListModalOpen(false);
    setListQuery("");
    setListsError("");
    setCreateOpen(false);
    setNewListName("");
    setNewListDesc("");
  };

  const handleAddToSpecificList = async (listId) => {
    const lid = listId != null ? String(listId) : null;
    if (!lid || !item || membershipMap[lid]) return;
    setBusyListId(lid);
    setListsError("");
    try {
      await backendAddMovieToList({
        listId: lid,
        movieId: item.id,
        mediaType,
        title: title || undefined,
        posterPath: posterForMutation || undefined,
      });
      setMembershipMap((prev) => ({ ...prev, [lid]: true }));
    } catch (e) {
      setListsError(e?.message || tr("Error añadiendo a la lista"));
    } finally {
      setBusyListId(null);
    }
  };

  const handleRemoveFromSpecificList = async (listId) => {
    const lid = listId != null ? String(listId) : null;
    if (!lid || !item || !membershipMap[lid]) return;
    setBusyListId(lid);
    setListsError("");
    try {
      await backendRemoveMovieFromList({
        listId: lid,
        movieId: item.id,
        mediaType,
      });
      setMembershipMap((prev) => ({ ...prev, [lid]: false }));
    } catch (e) {
      setListsError(e?.message || tr("Error quitando de la lista"));
    } finally {
      setBusyListId(null);
    }
  };

  const handleCreateListAndAdd = async () => {
    const n = newListName.trim();
    if (!n || !item) return;
    setCreatingList(true);
    setListsError("");
    try {
      const created = await backendCreateUserList({
        name: n,
        description: newListDesc.trim(),
      });
      const newListId =
        created?.list_id != null ? String(created.list_id) : null;
      if (!newListId) throw new Error(tr("No se pudo crear la lista"));
      await backendAddMovieToList({
        listId: newListId,
        movieId: item.id,
        mediaType,
        title: title || undefined,
        posterPath: posterForMutation || undefined,
      });
      await refreshLists();
      setMembershipMap((prev) => ({ ...prev, [newListId]: true }));
      setCreateOpen(false);
      setNewListName("");
      setNewListDesc("");
    } catch (e) {
      setListsError(e?.message || t("Error creando lista"));
    } finally {
      setCreatingList(false);
    }
  };

  /* --------------------------------- trailer --------------------------------- */
  // El tráiler se abre en el MISMO modal de vídeo que la ficha completa
  // (DetailsClient), con sus controles y su sonido. Antes se reproducía dentro
  // de la portada del propio drawer, sustituyendo a la imagen.
  const [showTrailer, setShowTrailer] = useState(false);
  const [trailer, setTrailer] = useState(null);
  const [trailerLoading, setTrailerLoading] = useState(false);
  // Todos los vídeos del título, para recorrerlos desde el modal con
  // Anterior / Siguiente. Se piden al abrir el tráiler, sin hacerle esperar:
  // hasta que llegan, el modal tiene solo el tráiler.
  const [titleVideos, setTitleVideos] = useState([]);
  const titleVideosKey = `${mediaType}:${item?.id}`;
  const [titleVideosFor, setTitleVideosFor] = useState(null);
  const titleVideosRequestRef = useRef(null);

  const handleToggleTrailer = async (e) => {
    stopNestedModalOpeningEvent(e);
    if (titleVideosRequestRef.current !== titleVideosKey) {
      const requestedKey = titleVideosKey;
      titleVideosRequestRef.current = requestedKey;
      loadTitleVideos(mediaType, item?.id, item?.original_language).then((list) => {
        // Solo si sigue siendo el título abierto (el drawer puede cambiar).
        if (titleVideosRequestRef.current !== requestedKey) return;
        setTitleVideos(list);
        setTitleVideosFor(requestedKey);
      });
    }
    try {
      setTrailerLoading(true);
      setError("");
      const t = await getBestTrailerCached(item.id, mediaType, item.original_language);
      if (!t?.key) {
        setTrailer(null);
        setShowTrailer(false);
        setError(tr("No hay tráiler disponible para este título."));
        return;
      }
      setTrailer({ ...t, name: t.name || tr("Tráiler - {title}", { title }) });
      setShowTrailer(true);
    } catch {
      setTrailer(null);
      setShowTrailer(false);
      setError(tr("No se pudo cargar el tráiler."));
    } finally {
      setTrailerLoading(false);
    }
  };

  /* --------------------------------- soundtrack -------------------------------- */
  const [soundtrackOpen, setSoundtrackOpen] = useState(false);
  const [soundtrackInitialTrackId, setSoundtrackInitialTrackId] = useState(null);
  const [soundtrackTracks, setSoundtrackTracks] = useState([]);
  const [soundtrackLoading, setSoundtrackLoading] = useState(false);
  const [soundtrackError, setSoundtrackError] = useState("");

  // Consulta de búsqueda igual que DetailsClient (título + año + "soundtrack").
  // En EPISODIO el soundtrack es el de la SERIE (no el del episodio concreto).
  const soundtrackTitle = isEpisode ? episodeMeta?.showName || title : title;
  // Valoración del soundtrack que el usuario hizo en la ficha completa (👍 / 👎 /
  // ocultar, src/lib/soundtrack/soundtrackFeedback.js). Aquí solo se respeta:
  // los descartados no vuelven y "oculto" quita el soundtrack. Solo títulos: el
  // de un episodio es otra búsqueda.
  const soundtrackFeedback = useMemo(
    () =>
      isEpisode || !item?.id
        ? { excluded: [], status: null }
        : getSoundtrackFeedback(preferences?.uiSettings, mediaType, item.id),
    [isEpisode, item?.id, mediaType, preferences?.uiSettings],
  );
  const soundtrackHidden = soundtrackFeedback.status === "hidden";
  const soundtrackExcludeKey = soundtrackFeedback.excluded.join(",");

  const soundtrackSearchQuery = useMemo(() => {
    if (!soundtrackTitle || soundtrackHidden) return "";
    return [
      soundtrackTitle,
      isEpisode ? null : data.year,
      mediaType === "tv" ? "series soundtrack" : "movie soundtrack",
    ]
      .filter(Boolean)
      .join(" ");
  }, [soundtrackTitle, soundtrackHidden, data.year, mediaType, isEpisode]);

  const soundtrackSpotifyUrl = soundtrackSearchQuery
    ? `https://open.spotify.com/search/${encodeURIComponent(
        soundtrackSearchQuery,
      )}`
    : "";

  // Versión mínima de la carga de soundtrack de DetailsClient: pide a
  // /api/soundtrack y alimenta el SoundtrackModal (que ya reproduce previews).
  // UNA petición por título, compartida por todos los que la piden.
  //
  // Llaman aquí el botón de la fila de acciones, el reproductor y la sección de
  // Soundtrack de la ficha de teléfono. Sin guardián, cada uno lanzaba su propia
  // consulta a `/api/soundtrack`, y la sección —que la pide al pintarse— la
  // repetía además en cada render, porque esta función se recrea en cada uno.
  //
  // Se guarda la PROMESA, no solo una bandera: dos llamadas simultáneas (abrir
  // el reproductor mientras la sección aún está cargando) comparten la misma
  // petición en vez de encadenar dos. El fallo limpia la referencia para que
  // reintentarlo desde el botón vuelva a pedirla.
  const soundtrackRequestRef = useRef({ key: null, promise: null });

  const loadSoundtrack = ({ force = false } = {}) => {
    if (!soundtrackTitle || soundtrackHidden) return Promise.resolve();

    const requestKey = [
      soundtrackTitle,
      mediaType,
      isEpisode ? "episode" : "title",
      item?.id ?? "",
      soundtrackExcludeKey,
    ].join("|");
    const pending = soundtrackRequestRef.current;
    if (!force && pending.key === requestKey && pending.promise) {
      return pending.promise;
    }

    const promise = runSoundtrackRequest();
    soundtrackRequestRef.current = { key: requestKey, promise };
    return promise;
  };

  const runSoundtrackRequest = async () => {
    setSoundtrackLoading(true);
    setSoundtrackError("");
    try {
      const params = new URLSearchParams({
        title: soundtrackTitle,
        type: mediaType === "tv" ? "tv" : "movie",
        country: "ES",
      });
      if (
        !isEpisode &&
        data.originalTitle &&
        data.originalTitle !== soundtrackTitle
      ) {
        params.set("originalTitle", data.originalTitle);
      }
      if (!isEpisode && data.year) params.set("year", String(data.year));
      if (item?.id) params.set("tmdbId", String(item.id));
      if (soundtrackExcludeKey) {
        params.set(SOUNDTRACK_EXCLUDE_PARAM, soundtrackExcludeKey);
      }

      const res = await fetch(`/api/soundtrack?${params.toString()}`);
      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload?.error || tr("No se pudo cargar el soundtrack"));
      }
      const tracks = Array.isArray(payload?.tracks) ? payload.tracks : [];
      setSoundtrackTracks(tracks);
      if (!tracks.length) {
        setSoundtrackError(
          soundtrackExcludeKey
            ? tr("No quedan más alternativas para este soundtrack.")
            : tr("No se encontraron canciones para este título."),
        );
      }
    } catch (e) {
      setSoundtrackTracks([]);
      setSoundtrackError(
        e?.message || tr("No se pudo cargar la música del título."),
      );
      // Una petición fallida no se cachea: si no, el botón de reintentar
      // devolvería siempre el mismo error sin volver a pedir nada.
      soundtrackRequestRef.current = { key: null, promise: null };
    } finally {
      setSoundtrackLoading(false);
    }
  };

  useEffect(() => {
    soundtrackRequestRef.current = { key: null, promise: null };
  }, [item?.id, mediaType]);

  const openSoundtrack = (event) => {
    stopNestedModalOpeningEvent(event);
    setSoundtrackOpen(true);
    void loadSoundtrack();
  };

  /* ------------------------------- reseñas Trakt ------------------------------- */
  // Estado de conexión de Trakt en cliente (localStorage). Sirve para mostrar el
  // botón de reseñas solo cuando procede, igual criterio que DetailsClient
  // (allí `trakt.connected` viene del servidor; aquí usamos la señal de cliente).
  const { isConnected: traktConnected } = useTraktAuth();
  const [commentModalOpen, setCommentModalOpen] = useState(false);
  const traktType = mediaType === "tv" ? "show" : "movie";
  const [titleComments, setTitleComments] = useState([]);
  const [ownedCommentIds, setOwnedCommentIds] = useState(() => new Set());
  const [traktUsername, setTraktUsername] = useState(null);
  // Reseñas propias pedidas aparte: la lista de comentarios solo trae los 50
  // más recientes de la ventana de "Recientes" y una reseña más antigua no
  // aparecía, dejando el botón sin estado (igual que en DetailsClient).
  const [viewerComments, setViewerComments] = useState([]);
  const myComments = useMemo(
    () =>
      mergeOwnedComments(viewerComments, titleComments, {
        appUsername: account?.username,
        traktUsername,
        ownedCommentIds,
      }),
    [account?.username, ownedCommentIds, titleComments, traktUsername, viewerComments, t],
  );

  useEffect(() => {
    if (!traktConnected) {
      setTraktUsername(null);
      return undefined;
    }

    let cancelled = false;
    fetch("/api/trakt/profile?userOnly=1", { cache: "no-store" })
      .then((response) => response.json())
      .then((payload) => {
        if (!cancelled) {
          setTraktUsername(payload?.user?.username || null);
        }
      })
      .catch(() => {
        if (!cancelled) setTraktUsername(null);
      });

    return () => {
      cancelled = true;
    };
  }, [traktConnected]);

  useEffect(() => {
    setTitleComments([]);
    setOwnedCommentIds(new Set());
    if (!item?.id || isEpisode) return undefined;

    let cancelled = false;
    traktGetComments({
      type: traktType,
      tmdbId: item.id,
      sort: "newest",
      page: 1,
      limit: 50,
    })
      .then((payload) => {
        if (!cancelled) {
          setTitleComments(
            Array.isArray(payload?.items) ? payload.items : [],
          );
        }
      })
      .catch(() => {
        if (!cancelled) setTitleComments([]);
      });

    return () => {
      cancelled = true;
    };
  }, [isEpisode, item?.id, traktType]);

  const canLoadViewerComments = !!session && !!account?.id;
  useEffect(() => {
    setViewerComments([]);
    if (!item?.id || isEpisode || !canLoadViewerComments) return undefined;

    let cancelled = false;
    traktGetMyComments({ type: traktType, tmdbId: item.id })
      .then((items) => {
        if (!cancelled) setViewerComments(items);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [canLoadViewerComments, isEpisode, item?.id, traktType]);

  const handleCommentSubmit = async ({ comment, spoiler }) => {
    const result = await traktAddComment({
      type: traktType,
      tmdbId: item.id,
      comment,
      spoiler,
    });
    const commentId = result?.id || Date.now();
    const nextComment = {
      ...result,
      id: commentId,
      comment: result?.comment || comment,
      spoiler: result?.spoiler ?? spoiler,
      created_at: result?.created_at || new Date().toISOString(),
      user: result?.user || {
        username: account?.username || tr("Tú"),
        name: account?.name || account?.username || tr("Tú"),
        images: { avatar: { full: account?.avatarUrl || "" } },
      },
    };

    setOwnedCommentIds((previous) => {
      const next = new Set(previous);
      next.add(String(commentId));
      return next;
    });
    setTitleComments((previous) => [
      nextComment,
      ...previous.filter(
        (entry) => String(entry?.id) !== String(commentId),
      ),
    ]);
    return result;
  };
  const handleCommentUpdate = async ({ commentId, comment, spoiler }) => {
    const result = await traktUpdateComment({
      commentId,
      comment,
      spoiler,
      type: traktType,
      tmdbId: item.id,
    });
    const applyUpdate = (previous) =>
      previous.map((entry) =>
        String(entry?.id) === String(commentId)
          ? {
              ...entry,
              ...result,
              comment: result?.comment || comment,
              spoiler: result?.spoiler ?? spoiler,
            }
          : entry,
      );
    setTitleComments(applyUpdate);
    setViewerComments(applyUpdate);
    return result;
  };
  const handleCommentDelete = async ({ commentId }) => {
    await traktDeleteComment({ commentId, type: traktType, tmdbId: item.id });
    setOwnedCommentIds((previous) => {
      const next = new Set(previous);
      next.delete(String(commentId));
      return next;
    });
    const removeComment = (previous) =>
      previous.filter((entry) => String(entry?.id) !== String(commentId));
    setTitleComments(removeComment);
    setViewerComments(removeComment);
  };

  /* ------------------------------ visto en Trakt ------------------------------ */
  // Estado de visionado del título en Trakt. Un único endpoint genérico
  // (/api/trakt/item/status) devuelve connected/watched/plays/lastWatchedAt/
  // traktUrl/history tanto para películas como para series, así que sirve para
  // pintar el botón (ojo/ojo tachado) y alimentar el TraktWatchedModal (gestor de
  // reproducciones). No replicamos la máquina de episodios de DetailsClient (para
  // TV allí se abre TraktEpisodesWatchedModal); aquí el botón muestra visto/no
  // visto y abre el gestor de reproducciones, que es funcional en ambos tipos.
  const [traktStatus, setTraktStatus] = useState({
    connected: false,
    found: false,
    watched: false,
    plays: 0,
    lastWatchedAt: null,
    traktUrl: null,
    history: [],
    rating: null,
  });
  // Arranca en `true` por el mismo motivo que `loadingStates`: evita el parpadeo
  // icono→spinner→icono en los botones de "visto" y valoración al abrir. El efecto
  // de montaje siempre hace el fetch y lo cierra a `false` (item garantizado aquí).
  const [traktStatusLoading, setTraktStatusLoading] = useState(true);
  const [traktBusy, setTraktBusy] = useState("");
  const [traktWatchedOpen, setTraktWatchedOpen] = useState(false);
  // Modal de episodios vistos (solo series). Su máquina de estado vive en el
  // hook compartido; aquí solo controlamos abrir/cerrar.
  const [traktEpisodesOpen, setTraktEpisodesOpen] = useState(false);
  const episodesWatched = useTraktEpisodesWatched({
    mediaType,
    tmdbId: item?.id,
    title,
    connected: traktConnected || traktStatus.connected,
    seasons: data.seasons,
    episodesModalOpen: traktEpisodesOpen,
    onStatusShouldRefresh: () => refreshTraktStatus(true),
  });
  const seasonDetailsHref = (seasonNumber) =>
    `/details/tv/${item?.id}/season/${seasonNumber}`;
  // Tarjetas de la fila «Temporadas» de la vista ancha. En la ficha de
  // teléfono las calcula PhoneDetailsSections: aquí no se pide nada.
  const { seasonCardItems } = useSeasonCardItems({
    type: mediaType === "tv" && !isEpisode && !mobileDetails ? "tv" : null,
    item,
    data,
    imdbId: data.imdbId,
    episodesWatched,
    // La temporada abre su ficha COMPLETA (SeasonDetails), con la misma
    // transición que «Ver ficha completa», y no su panel lateral.
    onOpenSeason: (seasonNumber) =>
      goToDetailsRoute(seasonDetailsHref(seasonNumber)),
    onPrefetchSeason: (seasonNumber) =>
      router.prefetch(seasonDetailsHref(seasonNumber)),
  });

  const applyTraktStatus = (st) => {
    const rating =
      st?.rating == null || !Number.isFinite(Number(st.rating))
        ? null
        : Number(st.rating);

    setTraktStatus({
      connected: !!st?.connected,
      found: !!st?.found,
      watched: !!st?.watched,
      plays: Number(st?.plays || 0),
      lastWatchedAt: st?.lastWatchedAt || null,
      traktUrl: st?.traktUrl || null,
      history: Array.isArray(st?.history) ? st.history : [],
      rating,
    });
    setUserRating(rating);
  };

  // Relectura con el estado ya en pantalla (abrir el historial, confirmar un
  // cambio): nunca enciende `traktStatusLoading`, que comparten los botones de
  // visionado y puntuación; solo la carga inicial enseña el spinner.
  const refreshTraktStatus = async (force = false) => {
    if (!item) return;
    try {
      const st = await traktGetItemStatus({
        type: traktType,
        tmdbId: item.id,
        force,
      });
      applyTraktStatus(st);
    } catch {
      // silencio: dejamos el estado por defecto (no visto)
    } finally {
      setTraktStatusLoading(false);
    }
  };

  useEffect(() => {
    let cancel = false;
    let retryTimer = null;
    let intentos = 0;
    const load = async () => {
      if (!item) return;
      try {
        setTraktStatusLoading(true);
        const st = await traktGetItemStatus({
          type: traktType,
          tmdbId: item.id,
          force: intentos > 0,
        });
        if (cancel) return;
        applyTraktStatus(st);
        setTraktStatusLoading(false);
      } catch (e) {
        if (cancel) return;
        // `traktGetItemStatus` solo lanza ante fallos que no dicen nada del
        // estado real (503 degradado, 429, red, timeout). Se reintenta como en
        // DetailsClient en vez de dar el título por "no visto".
        const status = e?.status;
        const reintentable =
          e?.code === "TRAKT_TRANSIENT" ||
          e?.name === "TimeoutError" ||
          typeof status !== "number" ||
          status >= 500 ||
          status === 429 ||
          status === 401;
        if (reintentable) {
          intentos += 1;
          retryTimer = window.setTimeout(load, statusRetryDelay(intentos));
          return;
        }
        // sin estado de Trakt: botón en "no visto"
        setTraktStatusLoading(false);
      }
    };
    void load();
    return () => {
      cancel = true;
      if (retryTimer) window.clearTimeout(retryTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item, traktType]);

  // Igual que `handleEpisodeProgressChange`, para películas.
  const handleMovieProgressChange = (event) => {
    clearContinueWatchingPct();
    if (event?.type !== "completed") return;
    setTraktStatus((prev) => traktStateWithCompletedProgress(prev, event.historyItem));
    void refreshTraktStatus(true);
  };

  const openTraktWatched = (event) => {
    stopNestedModalOpeningEvent(event);
    if (!traktStatus.connected && !traktConnected) {
      requireLogin();
      return;
    }
    // Series → modal de EPISODIOS vistos (temporadas, rewatches, plays), igual
    // que DetailsClient. Películas → gestor de reproducciones.
    if (mediaType === "tv") {
      setTraktEpisodesOpen(true);
      return;
    }
    setTraktWatchedOpen(true);
    void refreshTraktStatus(true);
  };

  const handleTraktAddPlay = async (watchedAt) => {
    setTraktBusy("add");
    setError("");
    try {
      await traktAddWatchPlay({
        type: traktType,
        tmdbId: item.id,
        watchedAt,
        title,
        posterPath: posterForMutation,
      });
      await refreshTraktStatus(true);
    } catch {
      setError(tr("No se pudo añadir la reproducción."));
    } finally {
      setTraktBusy("");
    }
  };

  const handleTraktUpdatePlay = async (historyId, watchedAt) => {
    setTraktBusy("update");
    setError("");
    try {
      await traktUpdateWatchPlay({
        type: traktType,
        tmdbId: item.id,
        historyId,
        watchedAt,
        title,
        posterPath: posterForMutation,
      });
      await refreshTraktStatus(true);
    } catch {
      setError(tr("No se pudo actualizar la reproducción."));
    } finally {
      setTraktBusy("");
    }
  };

  const handleTraktRemovePlay = async (historyId) => {
    setTraktBusy("remove");
    setError("");
    try {
      await traktRemoveWatchPlay({ historyId });
      await refreshTraktStatus(true);
    } catch {
      setError(tr("No se pudo eliminar la reproducción."));
    } finally {
      setTraktBusy("");
    }
  };

  /* --------------------------- valoración de episodios (TV) --------------------------- */
  const [episodeRatingsOpen, setEpisodeRatingsOpen] = useState(false);
  // Editor de las imágenes de la cabecera ancha (Vista previa y Logo).
  const [artworkEditorOpen, setArtworkEditorOpen] = useState(false);

  /* ------------------------------ ficha completa ------------------------------ */
  // Prefetch de la ficha completa al abrir el modal: así, al pulsar "Ver ficha
  // completa", DetailsClient ya está (casi) listo y la espera antes de deslizar
  // el modal es mínima (transición sin cortes ni pausas perceptibles).
  useEffect(() => {
    if (!item?.id) return;
    try {
      router.prefetch(dashboardDetailHref(item, mediaType));
      // Drawer de las páginas de usuario: elegir y decodificar ya el fondo y
      // el póster que pintará la ficha (ver `goToDetailsRoute`).
      if (isRightPlacement) warmDetailsSequenceTarget(dashboardDetailHref(item, mediaType));
      // La temporada se precarga igual: es el otro destino del mismo grupo de
      // botones y comparte su transición, así que debe llegar igual de listo.
      const showId = data.episodeMeta?.showId;
      const seasonNumber = data.episodeMeta?.seasonNumber;
      if (showId != null && seasonNumber != null) {
        router.prefetch(`/details/tv/${showId}/season/${seasonNumber}`);
      }
    } catch {
      // prefetch best-effort
    }
  }, [
    item?.id,
    mediaType,
    router,
    isRightPlacement,
    data.episodeMeta?.showId,
    data.episodeMeta?.seasonNumber,
  ]);

  // Navegación del modal a una ruta de `/details` con la transición de morfeo.
  // Está extraída de `goToFullDetails` porque ahora hay DOS destinos: la ficha
  // del episodio y la de su temporada. `transitionKey` solo lo usa
  // DetailsClient para reconocer que viene de aquí; la ruta de temporada no
  // participa en ese apretón de manos, así que no lo escribe (dejar una clave
  // que nadie consume la deja colgada en sessionStorage).
  const goToDetailsRoute = async (href, transitionKey) => {
    if (navigatingToFullDetails || !href) return;
    if (!isServerReachable()) {
      await openSavedRoute(href);
      return;
    }

    if (transitionKey) {
      try {
        window.sessionStorage?.setItem(
          DETAILS_ROUTE_TRANSITION_KEY,
          transitionKey,
        );
      } catch {
        // sessionStorage best-effort
      }
    }

    if (prefersReducedMotion) {
      router.push(href);
      return;
    }

    // Drawer de las páginas de usuario (vistas normal y teléfono) hacia la
    // ficha de una película o serie: el mismo relevo que Anterior/Siguiente.
    // El precalentamiento (al abrir el panel) eligió el fondo que pintará la
    // ficha —selección propia o el mejor de la galería COMPLETA— y dejó
    // decodificados ese fondo y el póster. El velo es ese fondo (no el del
    // panel, que puede ser otro y se cambiaba al llegar), y la ficha monta con
    // `markDetailsArrival`: ya lista, sin su cortina negra y con ese mismo
    // fondo, así que la capa funde en cuanto la ficha tiene su póster.
    const warmTask = isRightPlacement ? warmDetailsSequenceTarget(href) : undefined;
    const drawerArrival = Boolean(warmTask);
    const routeTransition = startFullDetailsTransition(
      panelRef.current,
      isRightPlacement ? "right" : "center",
      { art: drawerArrival },
    );
    setNavigatingToFullDetails(true);

    if (routeTransition) {
      await nextAnimationFrame();
    }

    // La marca de llegada recalcula los estilos del documento entero (es un
    // atributo en <html>): en el clic retrasaba el primer fotograma del
    // relevo. Basta con que esté antes de `router.push`.
    const releaseArrival = drawerArrival ? markDetailsArrival() : null;

    if (drawerArrival) {
      if (!getWarmedSequenceBackdrop(href)) {
        await Promise.race([warmTask, wait(DRAWER_TO_DETAILS_ART_WAIT_MS)]);
      }
      const warmedPath = getWarmedSequenceBackdrop(href);
      routeTransition?.showArt(
        warmedPath
          ? `https://image.tmdb.org/t/p/w1280${warmedPath}`
          : heroBackdropSrc || heroPosterSrc || null,
      );
    }

    router.push(href);

    if (drawerArrival) {
      Promise.all([waitForDetailsContent(href), wait(DRAWER_TO_DETAILS_REVEAL_MIN_MS)])
        .catch(() => {})
        .finally(() => {
          markDetailsEntered(document, href);
          routeTransition?.reveal();
          // La marca se retira con la capa ya fundida: mientras está, la
          // ficha no arranca sus entradas ni recibe clics a medio fundido.
          window.setTimeout(releaseArrival, routeTransition ? DRAWER_TO_DETAILS_FADE_MS + 40 : 0);
        });
    } else if (routeTransition) {
      Promise.all([waitForDetailsRoot(), wait(DETAILS_ROUTE_REVEAL_MIN_MS)])
        .catch(() => {})
        .finally(routeTransition.reveal);
    }
  };

  const goToFullDetails = () =>
    goToDetailsRoute(
      dashboardDetailHref(item, mediaType),
      `${mediaType}:${item?.id ?? ""}`,
    );

  // La actividad de tus amigos vive solo en su modal (ya no hay sección
  // "Tus amigos" ni en la ficha ni en el panel de teléfono).
  const openFollowingActivity = (event) => {
    stopNestedModalOpeningEvent(event);
    // Bloque conservado del título anterior mientras llega la actividad de
    // este: no hay nada que abrir todavía.
    if (!showFollowingActivity) return;
    setFollowingOpen(true);
  };

  // Ficha de la TEMPORADA a la que pertenece el episodio. Solo existe en la
  // variante de episodio y cuando se conocen serie y temporada: en un episodio
  // suelto (sin `showId`) no hay a dónde ir, y es mejor no pintar el botón que
  // pintarlo roto.
  const seasonHref =
    isEpisode &&
    episodeMeta?.showId != null &&
    episodeMeta?.seasonNumber != null
      ? `/details/tv/${episodeMeta.showId}/season/${episodeMeta.seasonNumber}`
      : null;

  // Episodio abierto desde «Continuar viendo» del dashboard: «Ver temporada»
  // va a la ficha completa de la temporada (no al panel) y «Ver serie» apila
  // la serie en este mismo panel, con su presentación (centrado o lateral).
  const fromContinueWatching =
    isEpisode && item?.previewSource === "continue-watching";

  const goToSeasonDetails = () =>
    fromContinueWatching
      ? goToDetailsRoute(seasonHref)
      : openDetailModal?.({ media_type: "season", id: episodeMeta.showId, showId: episodeMeta.showId, seasonNumber: episodeMeta.seasonNumber }, { drill: true });

  const openSeriesPreview =
    fromContinueWatching && episodeMeta?.showId != null
      ? () =>
          openDetailModal?.(
            { media_type: "tv", id: episodeMeta.showId },
            { drill: true },
          )
      : null;

  /* --------------------------------- derivados --------------------------------- */
  // Las pestañas (estado activo + cuerpos) las gestiona <DetailsInfoTabs>.
  const production = data.production || {};
  const statusLabel = production.status || null;

  const scoreboard = data.scoreboard || null;
  const scoreStats = scoreboard?.stats || {};
  const hasMetaRow =
    !!data.year ||
    !!data.runtime ||
    !!data.seasonEpisodeValue ||
    !!statusLabel ||
    data.genres?.length > 0;

  const streamingProviders = useMemo(() => {
    const providers = Array.isArray(data.providers) ? data.providers : [];
    return dedupeStreamingProviders(providers)
      .map((provider) =>
        createPlatformItem(provider, {
          endpointType: mediaType,
          justwatchUrl: null,
          title,
        }),
      )
      .filter((provider) => provider.icon && provider.hasValidLink);
  }, [data.providers, mediaType, title, t]);

  // Modal «Plataformas disponibles»: primero los cines (en cartelera o en
  // preventa), una fila por cadena, y después el streaming. Igual que en
  // DetailsClient; el estado se calcula aquí con la fecha de hoy.
  const platformModalItems = useMemo(() => {
    const cinemaStatus =
      mediaType === "movie" ? resolveCinemaStatus(data.cinema) : null;
    return [...createCinemaPlatformItems(cinemaStatus, language), ...streamingProviders];
  }, [data.cinema, mediaType, streamingProviders, language]);

  const titleQuery = title.trim();
  const yearIso = data.year ? String(data.year).trim() : "";
  const isMovie = mediaType === "movie";
  const externalItemKey = `${mediaType || ""}:${item?.id ?? ""}`;
  const tmdbOfficialSiteUrl = useMemo(
    () => normalizeUrl(data.homepage),
    [data.homepage],
  );
  const officialSiteUrl =
    officialSiteState.itemKey === externalItemKey
      ? officialSiteState.url
      : tmdbOfficialSiteUrl;

  useEffect(() => {
    setOfficialSiteState({
      itemKey: externalItemKey,
      url: tmdbOfficialSiteUrl,
    });
  }, [externalItemKey, tmdbOfficialSiteUrl]);

  useEffect(() => {
    if (!item?.id || !mediaType) return undefined;

    const ac = new AbortController();

    (async () => {
      try {
        const params = new URLSearchParams({
          type: mediaType === "tv" ? "tv" : "movie",
          tmdbId: String(item.id),
        });
        const resolved = await fetchResolvedExternalLink(
          `/api/trakt/official-site?${params.toString()}`,
          { signal: ac.signal },
        );
        if (!ac.signal.aborted && resolved) {
          setOfficialSiteState({
            itemKey: externalItemKey,
            url: normalizeUrl(resolved),
          });
        }
      } catch {
        // El enlace oficial es best-effort; se conserva el fallback de TMDb.
      }
    })();

    return () => ac.abort();
  }, [externalItemKey, item?.id, mediaType]);

  useEffect(() => {
    if (!titleQuery) {
      setResolvedExternalLinks((prev) => ({ ...prev, justwatch: null }));
      return undefined;
    }

    const ac = new AbortController();

    (async () => {
      try {
        const params = new URLSearchParams({
          country: "es",
          title: titleQuery,
        });
        if (yearIso) params.set("year", yearIso);

        const resolved = await fetchResolvedExternalLink(
          `/api/links/justwatch?${params.toString()}`,
          { signal: ac.signal },
        );
        if (!ac.signal.aborted) {
          setResolvedExternalLinks((prev) => ({
            ...prev,
            justwatch: resolved || null,
          }));
        }
      } catch {
        if (!ac.signal.aborted) {
          setResolvedExternalLinks((prev) => ({ ...prev, justwatch: null }));
        }
      }
    })();

    return () => ac.abort();
  }, [titleQuery, yearIso]);

  useEffect(() => {
    if (!isMovie || (!titleQuery && !data.imdbId)) {
      setResolvedExternalLinks((prev) => ({ ...prev, letterboxd: null }));
      return undefined;
    }

    const ac = new AbortController();

    (async () => {
      try {
        const params = new URLSearchParams();
        if (data.imdbId) params.set("imdb", data.imdbId);
        else params.set("title", titleQuery);

        const resolved = await fetchResolvedExternalLink(
          `/api/links/letterboxd?${params.toString()}`,
          { signal: ac.signal },
        );
        if (!ac.signal.aborted) {
          setResolvedExternalLinks((prev) => ({
            ...prev,
            letterboxd: resolved || null,
          }));
        }
      } catch {
        if (!ac.signal.aborted) {
          setResolvedExternalLinks((prev) => ({ ...prev, letterboxd: null }));
        }
      }
    })();

    return () => ac.abort();
  }, [data.imdbId, isMovie, titleQuery]);

  const justWatchFallbackUrl = titleQuery
    ? `https://www.justwatch.com/es/buscar?q=${encodeURIComponent(titleQuery)}`
    : null;
  const justWatchHref = resolvedExternalLinks.justwatch || justWatchFallbackUrl;
  const letterboxdFallbackUrl =
    isMovie && titleQuery
      ? data.imdbId
        ? `https://letterboxd.com/imdb/${encodeURIComponent(data.imdbId)}/`
        : `https://letterboxd.com/search/${encodeURIComponent(titleQuery)}/`
      : null;
  const letterboxdHref =
    resolvedExternalLinks.letterboxd || letterboxdFallbackUrl;
  const seriesGraphTitle = data.originalTitle || titleQuery;
  const seriesGraphUrl =
    mediaType === "tv" && item?.id && seriesGraphTitle
      ? `https://seriesgraph.com/show/${item.id}-${slugifyForSeriesGraph(
          seriesGraphTitle,
        )}`
      : null;
  const titleExternalIds = useMemo(
    () => pickExternalIds(data.externalIds),
    [data.externalIds],
  );
  // Wikipedia la resuelven el modal de enlaces y el marcador (ver DetailsClient).
  const wikipediaQuery = useMemo(
    () =>
      isEpisode
        ? null
        : {
            wikidataId: titleExternalIds.wikidataId,
            imdbId: data.imdbId || titleExternalIds.imdbId,
            type: mediaType,
            tmdbId: item?.id,
          },
    [isEpisode, titleExternalIds, data.imdbId, mediaType, item?.id],
  );
  const filmAffinitySearchUrl = titleQuery
    ? `https://www.filmaffinity.com/es/search.php?stext=${encodeURIComponent(
        titleQuery,
      )}&stype=title`
    : null;
  const externalLinks = useMemo(() => {
    const links = [];

    if (officialSiteUrl) {
      links.push({
        id: "web",
        label: t("Web oficial"),
        title: t("Web oficial"),
        icon: "/logo-Web.png",
        href: officialSiteUrl,
      });
    }

    if (justWatchHref) {
      links.push({
        id: "jw",
        label: "JustWatch",
        title: "JustWatch",
        icon: "/logo-JustWatch.png",
        href: justWatchHref,
        fallbackHref: justWatchFallbackUrl,
      });
    }

    if (isMovie && letterboxdHref) {
      links.push({
        id: "lb",
        label: "Letterboxd",
        title: "Letterboxd",
        icon: "/logo-Letterboxd.png",
        href: letterboxdHref,
      });
    }

    if (mediaType === "tv" && seriesGraphUrl) {
      links.push({
        id: "sg",
        label: t("SeriesGraph"),
        title: t("SeriesGraph"),
        icon: "/logoseriesgraph.png",
        href: seriesGraphUrl,
      });
    }

    if (filmAffinitySearchUrl) {
      links.push({
        id: "fa",
        label: "FilmAffinity",
        title: "FilmAffinity",
        icon: "/logoFilmaffinity.png",
        href: filmAffinitySearchUrl,
      });
    }

    // Instagram como en la ficha completa. Las fuentes de puntuación se
    // ajustan al marcador más abajo (`detailsExternalLinks`). En la preview de un episodio
    // tampoco Instagram: sus ids serían los del episodio, no los del título.
    if (isEpisode) return links;
    return withTitleExternalLinks(links, {
      instagramId: titleExternalIds.instagramId,
    });
  }, [
    isEpisode,
    titleExternalIds,
    filmAffinitySearchUrl,
    isMovie,
    justWatchFallbackUrl,
    justWatchHref,
    letterboxdHref,
    mediaType,
    officialSiteUrl,
    seriesGraphUrl, t,
  ]);

  const ratingActionValue =
    userRating ??
    (typeof traktStatus.rating === "number" ? traktStatus.rating : null);
  const ratingActionLoading = ratingLoading || traktStatusLoading;
  const ratingActionConnected =
    isLoggedIn || traktConnected || traktStatus.connected;

  // Puntuaciones del marcador. Se sacan aquí porque la imagen compartible
  // enseña las mismas que se ven.
  const scoreboardTmdb = {
    value:
      data.tmdbRating != null
        ? data.tmdbRating
        : data.tmdbRatingResolved
          ? null
          : undefined,
    sub: data.tmdbRating != null ? formatCountShort(data.tmdbVotes) : undefined,
    href: buildTmdbHref({ type: mediaType, tmdbId: item?.id }),
    pending: !data.tmdbRatingResolved && data.tmdbRating == null,
  };
  // Trakt conserva enlace (canónico o búsqueda por TMDb). El badge no aparece
  // mientras la nota está pendiente; "-" queda solo para ausencia confirmada.
  const scoreboardTrakt = {
    value:
      typeof scoreboard?.rating === "number"
        ? Number(scoreboard.rating).toFixed(1)
        : data.scoreboardResolved
          ? null
          : undefined,
    sub: scoreboard?.votes ? formatCountShort(scoreboard.votes) : undefined,
    href: buildTraktHref({
      href: scoreboard?.traktUrl || traktStatus?.traktUrl,
      title,
    }),
    pending: !data.scoreboardResolved && typeof scoreboard?.rating !== "number",
  };
  const scoreboardImdb = {
    value:
      typeof data.imdbRating === "number"
        ? data.imdbRating.toFixed(1)
        : data.imdbRatingResolved
          ? null
          : undefined,
    sub:
      typeof data.imdbRating === "number"
        ? formatCountShort(data.imdbVotes)
        : undefined,
    href: buildImdbHref({ imdbId: data.imdbId, title }),
    pending: !data.imdbRatingResolved && typeof data.imdbRating !== "number",
  };
  // Insignias opcionales del marcador (ver `optionalScoreBadge`). Se sacan
  // aquí porque los enlaces se ajustan a las que se ven.
  const scoreboardRt = optionalScoreBadge(ratingScores.rt, ratingLinks.rt, audienceScoreBadge, "rt");
  const scoreboardMc = optionalScoreBadge(ratingScores.mc, ratingLinks.mc, audienceScoreBadge, "mc");

  // Enlaces (modal y menú «…» del marcador): sin las fuentes que ya enseña el
  // marcador, que enlazan desde su insignia, y con las que no enseña, como en
  // la ficha completa (lib/details/scoreboardLinks.js). En la vista teléfono
  // mandan las «Puntuaciones en el móvil»; en la ancha, TMDb, Trakt e IMDb más
  // RT / Metacritic desde `sm`. Los episodios se quedan como
  // estaban: su marcador es el del episodio.
  const scoreboardWide = useMediaQuery("(min-width: 640px)");
  const scoreboardVisibleKey = isEpisode
    ? ""
    : [
        ...visibleScoreSources({
          phone: phoneLayout,
          phoneScores,
          optional: scoreboardWide,
          available: {
            tmdb: scoreboardTmdb,
            trakt: scoreboardTrakt,
            imdb: scoreboardImdb,
            rt: scoreboardRt,
            mc: scoreboardMc,
          },
        }),
      ]
        .sort()
        .join(",");
  const ratingSourceLinksKey = JSON.stringify({
    tmdb: scoreboardTmdb.href,
    trakt: scoreboardTrakt.href,
    imdb: scoreboardImdb.href,
    rt: ratingLinks.rt,
    mc: ratingLinks.mc,
    lb: isMovie ? ratingLinks.lb || letterboxdHref : null,
  });
  const detailsExternalLinks = useMemo(
    () =>
      isEpisode
        ? externalLinks
        : linksWithoutVisibleScores(externalLinks, {
            visible: new Set(scoreboardVisibleKey.split(",")),
            scoreLinks: JSON.parse(ratingSourceLinksKey),
          }),
    [isEpisode, externalLinks, scoreboardVisibleKey, ratingSourceLinksKey],
  );

  // COMPARTIR: la misma hoja que la ficha completa (imagen + vídeo), con los
  // datos que tiene el modal. Mismos payloads que DetailsClient (shareCard y
  // shareStory). Los episodios se quedan con el enlace: no tienen ficha
  // compartible.
  const tvWatched =
    mediaType === "tv"
      ? episodesWatched.hasAnyWatchedEpisode(episodesWatched.watchedBySeason)
      : traktStatus.watched;
  const watchedLoading =
    mediaType === "tv"
      ? traktStatusLoading ||
        ((traktConnected || traktStatus.connected) &&
          !episodesWatched.watchedBySeasonLoaded)
      : traktStatusLoading;
  const listActive = Object.values(membershipMap || {}).some(Boolean);
  // Misma portada que el hero de teléfono (textless) y su logo, sin logo si la
  // portada ya trae el título impreso.
  const shareCardPosterPath = data.heroPosterPath || data.posterPath || null;
  const shareCardHasBurnedTitle = data.heroPosterPath
    ? !!data.heroPosterHasBurnedTitle
    : !!shareCardPosterPath;
  const shareCard = useMemo(
    () =>
      isEpisode
        ? null
        : buildShareCardPayload({
            type: mediaType,
            title,
            posterPath: shareCardPosterPath,
            logoPath: shareCardHasBurnedTitle ? null : data.logoPath,
            showTitle: !shareCardHasBurnedTitle,
            // El modal busca el tráiler al pulsar: el botón siempre está.
            trailerAvailable: true,
            soundtrackAvailable: !!soundtrackSearchQuery,
            trakt: {
              watched: tvWatched,
              plays: mediaType === "tv" ? 0 : traktStatus.plays,
              badge: mediaType === "tv" ? episodesWatched.tvProgressBadge : null,
              loading: watchedLoading,
            },
            rating: ratingActionValue,
            favorite,
            watchlist,
            listActive,
            commentsActive: myComments.length > 0,
            scores: {
              tmdb: scoreboardTmdb,
              trakt: scoreboardTrakt,
              imdb: scoreboardImdb,
            },
          }),
    // Los objetos de puntuación se recrean en cada render: se depende de sus
    // valores visibles.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      isEpisode,
      mediaType,
      title,
      shareCardPosterPath,
      shareCardHasBurnedTitle,
      data.logoPath,
      soundtrackSearchQuery,
      tvWatched,
      traktStatus.plays,
      episodesWatched.tvProgressBadge,
      watchedLoading,
      ratingActionValue,
      favorite,
      watchlist,
      listActive,
      myComments.length,
      scoreboardTmdb.value,
      scoreboardTmdb.sub,
      scoreboardTrakt.value,
      scoreboardTrakt.sub,
      scoreboardImdb.value,
      scoreboardImdb.sub,
    ],
  );
  const shareStoryReview = myComments[0] || null;
  const shareStory = useMemo(
    () =>
      isEpisode
        ? null
        : {
            type: mediaType,
            // Con el id, la hoja pide al abrirse lo que el modal no tiene
            // (progreso de «Continuar viendo», notas de episodios).
            tmdbId: item?.id,
            watchedBySeason:
              mediaType === "tv" ? episodesWatched.watchedBySeason : null,
            // Las notas de IMDb por episodio solo las carga su propio modal.
            episodeImdbRatings: null,
            watched: tvWatched,
            plays: mediaType === "tv" ? 0 : traktStatus.plays,
            history: traktStatus.history,
            lastWatchedAt: traktStatus.lastWatchedAt,
            tvProgress: watchedLoading ? null : episodesWatched.tvProgress,
            review: shareStoryReview
              ? {
                  comment: shareStoryReview.comment,
                  spoiler: !!shareStoryReview.spoiler,
                  created_at: shareStoryReview.created_at,
                }
              : null,
            details: {
              year: Number(String(data.year || "").slice(0, 4)) || null,
              runtime: data.runtimeMinutes,
              seasons: mediaType === "tv" ? data.numberOfSeasons : null,
              episodes: mediaType === "tv" ? data.numberOfEpisodes : null,
              genres: data.genreObjects || [],
              peopleLabel: mediaType === "movie" ? t("Director") : t("Creadores"),
              people: data.creditNames || [],
              overview: data.overview,
              facts: {
                originalTitle: data.originalTitle,
                release: data.releaseDateValue,
                end: data.lastAirDateValue,
                format: mediaType === "tv" ? data.seasonEpisodeValue : null,
                duration:
                  mediaType === "tv" ? data.episodeRuntimeValue : data.runtime,
                status: data.production?.status || null,
                network: data.network,
                budget: data.budgetValue,
                revenue: data.revenueValue,
                awards: data.awards ? formatDashboardAwards(data.awards) : null,
                production: data.productionText,
              },
              endLabel:
                data.status === "Ended" ? tr("Finalización") : tr("Última emisión"),
            },
          },
    [
      isEpisode,
      mediaType,
      item?.id,
      episodesWatched.watchedBySeason,
      episodesWatched.tvProgress,
      tvWatched,
      traktStatus.plays,
      traktStatus.history,
      traktStatus.lastWatchedAt,
      watchedLoading,
      shareStoryReview,
      data.year,
      data.runtimeMinutes,
      data.numberOfSeasons,
      data.numberOfEpisodes,
      data.genreObjects,
      data.creditNames,
      data.overview,
      data.originalTitle,
      data.releaseDateValue,
      data.lastAirDateValue,
      data.seasonEpisodeValue,
      data.episodeRuntimeValue,
      data.runtime,
      data.production?.status,
      data.network,
      data.budgetValue,
      data.revenueValue,
      data.awards,
      data.productionText,
      data.status,
      tr, t,
    ],
  );

  const sentiment = data.sentiment || { pros: [], cons: [] };
  const hasSentiment =
    (sentiment.pros?.length || 0) > 0 || (sentiment.cons?.length || 0) > 0;
  const showSeasonsSection =
    mediaType === "tv" && !isEpisode && seasonCardItems.length > 0;
  const stopNestedModalEvent = (event) => {
    event.stopPropagation();
    event.nativeEvent?.stopImmediatePropagation?.();
  };
  const hasNestedModalOpen =
    listModalOpen ||
    soundtrackOpen ||
    commentModalOpen ||
    externalLinksOpen ||
    platformsOpen ||
    followingOpen ||
    traktWatchedOpen ||
    traktEpisodesOpen ||
    episodeRatingsOpen ||
    showTrailer;

  useEffect(() => {
    if (hasNestedModalOpen) {
      nestedModalOpenRef.current = true;
      return undefined;
    }

    const timeoutId = window.setTimeout(() => {
      nestedModalOpenRef.current = false;
    }, 0);

    return () => window.clearTimeout(timeoutId);
  }, [hasNestedModalOpen]);

  // Fila de acciones (película/serie y episodio). Vive en una constante y no
  // suelta dentro del JSX porque tiene DOS sitios posibles: en la vista normal
  // encabeza la columna de contenido, bajo el hero; en la ficha de TELÉFONO es
  // la segunda mitad del primer pantallazo, pegada a la portada, y el resto del
  // contenido queda por debajo (scroll). Es la MISMA fila configurada una sola
  // vez: duplicarla en las dos ramas habría dejado dos copias de ~120 líneas de
  // props que se separarían al primer cambio.
  const actionsNode = (
    <>
    {/* Fila de acciones — MISMO componente presentacional que la ficha
        completa (DetailsClient). Todas las acciones, tráiler incluido,
        abren los mismos modales reutilizables. Se omiten el
        control de "visto" de Trakt y la valoración de episodios (no se
        pasan sus handlers), por lo que no se renderizan. */}
    {!isEpisode && (
    <DetailModalActionsReveal
      className={`flex items-center gap-4 ${
        phoneLayout
          ? "w-full justify-center text-center"
          : "flex-col text-center sm:flex-row sm:items-center sm:justify-between sm:text-left"
      }`}
    >
      <div
        className={
          phoneLayout
            // `sv-phone-actions-reveal` escalona a sus NIETOS, así que tiene que
            // ir en el elemento que envuelve la fila: `este > fila > botón`.
            ? "sv-phone-actions-reveal w-full min-w-0"
            : "w-[calc(100%_+_1rem)] min-w-0 sm:w-auto sm:flex-1"
        }
      >
        <DetailActionsRow
          // Vista previa: la separación de la ficha móvil (DetailsClient).
          mobileGapClass={peek ? "gap-1" : "gap-1.5"}
          forceMobile={phoneLayout}
          // Escritorio: los botones de la ficha (DetailsClient), 52 px con
          // iconos de 24 px y 8 px entre ellos. La vista teléfono conserva
          // los suyos.
          className={phoneLayout ? "" : DETAIL_ACTION_DESKTOP_SIZE_CLASS}
          onTrailer={handleToggleTrailer}
          trailerAvailable
          trailerLoading={trailerLoading}
          onSoundtrack={openSoundtrack}
          soundtrackAvailable={!!soundtrackSearchQuery}
          onEpisodeRatings={
            mediaType === "tv"
              ? (event) => {
                  stopNestedModalOpeningEvent(event);
                  setEpisodeRatingsOpen(true);
                }
              : undefined
          }
          episodeRatingsOpen={episodeRatingsOpen}
          trakt={{
            connected: traktConnected || traktStatus.connected,
            // Series: el ojo refleja "algún episodio visto" (misma señal que
            // DetailsClient). Películas: estado de visionado del título.
            watched:
              mediaType === "tv"
                ? episodesWatched.hasAnyWatchedEpisode(
                    episodesWatched.watchedBySeason,
                  )
                : traktStatus.watched,
            // Para series no mostramos recuento de plays en el ojo (igual que
            // DetailsClient, que allí usa un badge de progreso %).
            plays: mediaType === "tv" ? 0 : traktStatus.plays,
            // Series En progreso: % de episodios vistos en el botón, igual
            // que DetailsClient (mismo cálculo, desde el hook compartido).
            badge:
              mediaType === "tv" ? episodesWatched.tvProgressBadge : null,
            busy: !!traktBusy,
            // Para TV esperamos también a que cargue el estado de episodios
            // (evita el parpadeo "visto sin %"): mismo criterio que el
            // watchedActionLoading de DetailsClient.
            loading:
              mediaType === "tv"
                ? traktStatusLoading ||
                  ((traktConnected || traktStatus.connected) &&
                    !episodesWatched.watchedBySeasonLoaded)
                : traktStatusLoading,
            pending: watchedLoading,
            onOpen: openTraktWatched,
            continueWatchingPercent:
              mediaType === "movie" ? continueWatchingPct : null,
          }}
          rate={{
            rating: ratingActionValue,
            max: 10,
            loading: ratingActionLoading,
            pending: traktStatusLoading,
            onRate: handleRate,
            community: isEpisode ? null : { type: mediaType, tmdbId: item?.id },
            connected: ratingActionConnected,
            onConnect: () => requireLogin(),
          }}
          favorite={favorite}
          favoriteLoading={loadingStates || updating}
          favoritePending={loadingStates}
          onToggleFavorite={handleToggleFavorite}
          watchlist={watchlist}
          watchlistLoading={loadingStates || updating}
          watchlistPending={loadingStates}
          onToggleWatchlist={handleToggleWatchlist}
          onAddToList={openListsModal}
          listBusy={listsLoadingHook || listsPresenceLoading}
          listPending={listsLoadingHook || listsPresenceLoading}
          listActive={Object.values(membershipMap || {}).some(Boolean)}
          // La vista previa enseña siempre las reseñas, como la ficha móvil
          // (DetailsClient): sin sesión, pulsar lleva al login.
          showComments={peek || ratingActionConnected}
          commentsActive={myComments.length > 0}
          onComments={(event) => {
            stopNestedModalOpeningEvent(event);
            if (!ratingActionConnected && requireLogin()) return;
            setCommentModalOpen(true);
          }}
        />
      </div>
    </DetailModalActionsReveal>
    )}

    {/* EPISODIO: fila de acciones FUERA del ScoreboardBar (como en pelis/
        series): botones de visionado y puntuación. */}
    {isEpisode && (
      <DetailModalActionsReveal
        className={`flex items-center gap-4 ${
          phoneLayout
            ? "w-full justify-center text-center"
            : "flex-col text-center sm:flex-row sm:items-center sm:justify-between sm:text-left"
        }`}
      >
        <div
          className={
            phoneLayout
              ? "sv-phone-actions-reveal w-full min-w-0"
              : "w-[calc(100%_+_1rem)] min-w-0 sm:w-auto sm:flex-1"
          }
        >
          {peek ? (
            // Vista previa: la fila de la ficha del episodio (EpisodeDetails),
            // con sus mismos modales, sin Anterior / Siguiente.
            <SubrouteDetailsActionRow
              sequence={false}
              seriesHref={`/details/tv/${episodeMeta?.showId ?? item?.showId ?? item?.id}`}
              seasonHref={`/details/tv/${episodeMeta?.showId ?? item?.showId ?? item?.id}/season/${episodeMeta?.seasonNumber ?? item?.seasonNumber}`}
              trakt={{
                connected: epWatch.connected,
                watched: epWatch.watched,
                plays: epWatch.plays,
                badge: null,
                busy: epWatch.busy,
                loading: epWatch.loading,
                pending: epWatch.loading,
                onOpen: openEpisodePlays,
                continueWatchingPercent: continueWatchingPct,
              }}
              rate={{
                rating: epRate.value,
                loading: epRate.loading || !!epRate.saving,
                pending: epRate.loading,
                connected: epRate.connected,
                onConnect: requireLogin,
                onRate: handleEpisodeRate,
              }}
            />
          ) : (
          <DetailActionsRow
            mobileGapClass={peek ? "gap-1" : "gap-1.5"}
            forceMobile={phoneLayout}
            className={phoneLayout ? "" : DETAIL_ACTION_DESKTOP_SIZE_CLASS}
            onTrailer={handleToggleTrailer}
            trailerAvailable
            trailerLoading={trailerLoading}
              onSoundtrack={openSoundtrack}
            soundtrackAvailable={!!soundtrackSearchQuery}
            onEpisodeRatings={(event) => {
              stopNestedModalOpeningEvent(event);
              setEpisodeRatingsOpen(true);
            }}
            episodeRatingsOpen={episodeRatingsOpen}
            trakt={{
              connected: epWatch.connected,
              watched: epWatch.watched,
              plays: epWatch.plays,
              badge: null,
              busy: epWatch.busy,
              loading: epWatch.loading,
                pending: epWatch.loading,
              onOpen: openEpisodePlays,
              continueWatchingPercent: continueWatchingPct,
            }}
            rate={{
              rating: epRate.value,
              max: 10,
              loading: epRate.loading || !!epRate.saving,
              pending: epRate.loading,
              onRate: handleEpisodeRate,
              connected: epRate.connected,
              onConnect: requireLogin,
            }}
          />
          )}
        </div>
      </DetailModalActionsReveal>
    )}
    </>
  );

  // Marcador de puntuaciones. Función y no constante porque lo pintan dos
  // diseños: la ficha (normal o de teléfono) y la vista previa de pulsación
  // larga, cada uno con su propia clase.
  const shareTitleProps = {
    title,
    text: tr("Echa un vistazo a {title} en The Show Verse", { title }),
    url:
      typeof window !== "undefined" && item?.id
        ? `${window.location.origin}/details/${mediaType}/${item.id}`
        : undefined,
    card: shareCard,
    story: shareStory,
  };
  const openPlatformsFromPanel = (event) => {
    stopNestedModalOpeningEvent(event);
    setPlatformsOpen(true);
  };
  const openLinksFromPanel = (event) => {
    stopNestedModalOpeningEvent(event);
    setExternalLinksOpen(true);
  };

  // `separateTiles`: ficha de ESCRITORIO del panel. Plataformas, Enlaces y
  // Compartir salen del marcador y van a su derecha como tres bloques de
  // cristal con su mismo alto (como en la ficha normal). Deciden por el ancho
  // de la fila (`@container/sbrow`), no por el de la ventana: el drawer se
  // estrecha arrastrando. Estrecha = apilados (con cuatro, rejilla 2×2 de
  // cuadrados: `data-tile-count` en globals.css); ancha = uno al lado del otro.
  // Reparto marcador / bloques por el ancho natural del marcador (ver hook).
  const scoreRowFitRef = useScoreRowFit();
  // `scoresOnly`: vista previa móvil de películas y series. Solo las
  // puntuaciones, sin la fila de estadísticas ni su hueco (como SeasonPeek y
  // el marcador de la ficha móvil al entrar).
  const renderScoreboardPanel = (
    className,
    { separateTiles = false, scoresOnly = false } = {},
  ) => {
    const panel = (
    <DetailsScoreboardPanel
      loading={loading}
      // El pie de estadísticas de Trakt llega en su propia consulta
      // y, al montarse, hacía crecer el panel y empujaba hacia
      // abajo las pestañas. Con esto el panel nace ya con su alto
      // final. `scoreboardResolved` se marca en TODAS las salidas
      // de esa consulta —incluida "este título no está en
      // Trakt"—, así que el hueco siempre acaba liberándose.
      statsPending={!scoresOnly && !data.scoreboardResolved}
      tmdb={scoreboardTmdb}
      trakt={scoreboardTrakt}
      traktPublic={null}
      imdb={scoreboardImdb}
      // Ver `optionalScoreBadge`: en la ficha de teléfono solo las elegidas,
      // y con hueco reservado mientras se leen las fichas.
      rt={scoreboardRt}
      mc={scoreboardMc}
      mobileScoresOnly={phoneLayout}
      phoneScores={isEpisode ? null : phoneScores}
      // En tablet la ventana supera `sm` aunque el drawer sea
      // estrecho: sin esto el marcador salía con la disposición
      // ancha y puntuaciones y stats se partían en dos filas.
      phoneLayout={phoneLayout}
      externalLinks={separateTiles ? null : detailsExternalLinks}
      externalLinksWikipedia={wikipediaQuery}
      onMorePlatforms={separateTiles ? undefined : openPlatformsFromPanel}
      platformsMenuOnly
      onMoreLinks={separateTiles ? undefined : openLinksFromPanel}
      externalLinksMenuOnly
      showExternalLinksLabel
      narrowStatLabels={separateTiles}
      share={separateTiles ? null : shareTitleProps}
      stats={scoresOnly ? null : scoreStats}
      statsTrailing={
        showFollowingActivity && !separateTiles && !scoresOnly ? (
          <FollowingActivityAvatars
            data={followingActivity}
            mediaType={mediaType}
            onOpen={openFollowingActivity}
          />
        ) : null
      }
      showFavoritedStat={!isEpisode}
      className={separateTiles ? "min-w-0 flex-1" : className}
    />
    );
    if (!separateTiles) return panel;
    return (
      <div className={`@container/sbrow ${className}`}>
        <div ref={scoreRowFitRef} className="sv-score-row flex items-stretch gap-3">
          {panel}
          <TilesLayoutFlip
            layoutKey={showActivityTile ? 4 : 3}
            data-tile-count={showActivityTile ? 4 : 3}
            data-tiles-resolving={followingActivityResolved ? undefined : ""}
            className="sv-score-tiles flex shrink-0 flex-col gap-2 @4xl/sbrow:flex-row @4xl/sbrow:gap-2"
          >
            <ScoreboardTile
              wideBy="container"
              icon={MonitorPlay}
              label={t("Plataformas")}
              onClick={openPlatformsFromPanel}
              aria-haspopup="dialog"
              aria-label={tr("Abrir plataformas")}
            />
            {showActivityTile && (
              <ScoreboardTile
                wideBy="container"
                icon={UsersRound}
                label={t("Actividad")}
                onClick={openFollowingActivity}
                aria-haspopup="dialog"
                aria-label={tr("Ver la actividad de quienes sigues")}
              />
            )}
            <ScoreboardTile
              wideBy="container"
              icon={Link2}
              label={t("Enlaces")}
              onClick={openLinksFromPanel}
              aria-haspopup="dialog"
              aria-label={tr("Abrir enlaces externos")}
            />
            <ActionShareButton variant="tile" tileWideBy="container" {...shareTitleProps} />
          </TilesLayoutFlip>
        </div>
      </div>
    );
  };

  const modalLayer = (
    <>
      {/* Tráiler: el MISMO modal de vídeo que la ficha completa. */}
      <VideoModal
        open={showTrailer}
        onClose={() => setShowTrailer(false)}
        video={trailer}
        videos={
          titleVideosFor === titleVideosKey && titleVideos.length > 0
            ? titleVideos
            : trailer
              ? [trailer]
              : []
        }
        onVideoChange={setTrailer}
      />

      {/* Modal "Añadir a una lista" — mismo componente que la ficha completa */}
      <AddToListModal
        open={listModalOpen}
        onClose={closeListsModal}
        lists={userLists}
        loading={listsLoadingHook}
        error={listsError || listsHookError}
        query={listQuery}
        setQuery={setListQuery}
        membershipMap={membershipMap}
        lockedMap={lockedMap}
        busyListId={busyListId}
        onAddToList={handleAddToSpecificList}
        onRemoveFromList={handleRemoveFromSpecificList}
        creating={creatingList}
        createOpen={createOpen}
        setCreateOpen={setCreateOpen}
        newName={newListName}
        setNewName={setNewListName}
        newDesc={newListDesc}
        setNewDesc={setNewListDesc}
        onCreateList={handleCreateListAndAdd}
      />

      {/* Soundtrack — mismo modal reproductor que la ficha completa */}
      <SoundtrackModal
        open={soundtrackOpen}
        initialTrackId={soundtrackInitialTrackId}
        onClose={() => setSoundtrackOpen(false)}
        title={title}
        tracks={soundtrackTracks}
        loading={soundtrackLoading}
        error={soundtrackError}
        searchUrl={soundtrackSpotifyUrl}
      />

      {/* Reseñas en Trakt — mismo modal que la ficha completa */}
      <TraktCommentModal
        open={commentModalOpen}
        onClose={() => setCommentModalOpen(false)}
        onSubmit={handleCommentSubmit}
        onUpdate={handleCommentUpdate}
        onDelete={handleCommentDelete}
        title={title}
        myComments={myComments}
      />

      <ExternalLinksModal
        open={platformsOpen}
        onClose={() => setPlatformsOpen(false)}
        links={platformModalItems}
        mode="platforms"
        loading={!data.providersResolved}
      />

      {/* Enlaces externos — mismo listado que la ficha completa */}
      <ExternalLinksModal
        open={externalLinksOpen}
        onClose={() => setExternalLinksOpen(false)}
        links={detailsExternalLinks}
        wikipedia={wikipediaQuery}
      />

      {/* Actividad de tus amigos, con el diseño del de plataformas: la abren el
          botón Actividad (teléfono) y los avatares junto a las estadísticas. */}
      <FollowingActivityModal
        open={followingOpen}
        onClose={() => setFollowingOpen(false)}
        data={followingActivity}
        mediaType={mediaType}
      />

      {/* Visto en Trakt — gestor de reproducciones (mismo modal que la ficha
          completa para películas). Muestra plays/historial y permite añadir,
          editar y borrar visionados. */}
      <TraktWatchedModal
        open={traktWatchedOpen}
        onClose={() => {
          setTraktWatchedOpen(false);
          setTraktBusy("");
        }}
        title={title}
        connected={traktStatus.connected}
        found={traktStatus.found}
        traktUrl={traktStatus.traktUrl}
        watched={traktStatus.watched}
        plays={traktStatus.plays}
        lastWatchedAt={traktStatus.lastWatchedAt}
        history={traktStatus.history}
        busyKey={traktBusy}
        onAddPlay={handleTraktAddPlay}
        onUpdatePlay={handleTraktUpdatePlay}
        onRemovePlay={handleTraktRemovePlay}
        // Su entrada de "Continuar viendo", si la hay; al darla por vista entra
        // en el historial y se refresca el estado.
        progressTarget={mediaType === "movie" && item?.id ? { tmdbId: Number(item.id), mediaType: "movie" } : null}
        onProgressChange={handleMovieProgressChange}
      />

      {/* Historial de visionados del episodio: el mismo gestor que usa
          EpisodeDetails, para añadir, editar o borrar plays explícitamente. */}
      <TraktWatchedModal
        open={episodePlaysOpen}
        onClose={() => {
          setEpisodePlaysOpen(false);
          void refreshEpisodePlays().catch(() => {});
        }}
        plays={episodePlays.plays}
        history={episodePlays.history}
        busy={epWatch.busy}
        onAddPlay={handleEpisodeAddPlay}
        onUpdatePlay={handleEpisodeUpdatePlay}
        onRemovePlay={handleEpisodeRemovePlay}
        progressTarget={
          isEpisode && (item?.showId ?? item?.id) != null && item?.seasonNumber != null && item?.episodeNumber != null
            ? {
                tmdbId: Number(item.showId ?? item.id),
                mediaType: "tv",
                season: Number(item.seasonNumber),
                episode: Number(item.episodeNumber),
              }
            : null
        }
        onProgressChange={handleEpisodeProgressChange}
      />

      {/* Visto en Trakt (SERIES) — modal de EPISODIOS vistos: temporadas,
          rewatches y plays. MISMO componente + MISMA lógica (hook compartido)
          que DetailsClient. */}
      {mediaType === "tv" && (
        <TraktEpisodesWatchedModal
          key={`${item?.id}-episodes`}
          open={traktEpisodesOpen}
          onClose={() => {
            setTraktEpisodesOpen(false);
            episodesWatched.reconcileAfterClose();
          }}
          mediaType={mediaType}
          tmdbId={Number(item?.id)}
          title={title}
          connected={traktConnected || traktStatus.connected}
          seasons={Array.isArray(data.seasons) ? data.seasons : []}
          watchedBySeason={episodesWatched.watchedBySeason}
          busyKey={episodesWatched.episodeBusyKey}
          episodeBusyKey={episodesWatched.episodeBusyKey}
          onToggleEpisodeWatched={episodesWatched.toggleEpisodeWatched}
          onToggleShowWatched={episodesWatched.onToggleShowWatched}
          showPlays={episodesWatched.showPlays}
          showReleaseDate={data.showReleaseDate || null}
          onAddShowPlay={episodesWatched.onAddShowPlay}
          rewatchRuns={episodesWatched.rewatchRuns}
          activeView={episodesWatched.activeEpisodesView}
          activeEpisodesView={episodesWatched.activeEpisodesView}
          onChangeView={episodesWatched.changeEpisodesView}
          onChangeEpisodesView={episodesWatched.changeEpisodesView}
          onCreateRewatchRun={episodesWatched.createRewatchRun}
          onDeleteRewatchRun={episodesWatched.deleteRewatchRun}
          rewatchStartAt={episodesWatched.rewatchStartAt}
          watchedBySeasonRewatch={episodesWatched.rewatchWatchedBySeason}
          rewatchWatchedBySeason={episodesWatched.rewatchWatchedBySeason}
          onToggleEpisodeRewatch={episodesWatched.toggleEpisodeRewatch}
          onRefreshPlays={episodesWatched.refreshShowPlays}
        />
      )}

      {artworkEditorOpen && canEditHeaderArtwork && (
        <DetailModalArtworkEditor
          key={detailKey}
          type={mediaType}
          id={Number(item?.id)}
          active={{ backdrop: data.heroBackdropPath, logo: data.logoPath }}
          defaults={{ backdrop: data.criterionHeroBackdropPath, logo: data.criterionLogoPath }}
          onApply={applyArtworkSelection}
          onClose={() => setArtworkEditorOpen(false)}
        />
      )}

      {/* Valoración de episodios (solo series) — mismo modal que la ficha
          completa; se autoabastece (ratings + temporadas) al abrirse. */}
      {mediaType === "tv" && (
        <EpisodeRatingsModal
          open={episodeRatingsOpen}
          onClose={() => setEpisodeRatingsOpen(false)}
          showId={Number(item?.id)}
          title={isEpisode ? episodeMeta?.showName || title : title}
        />
      )}
    </>
  );

  // Capa de los modales que abren los botones (tráiler, listas, plataformas…).
  // `data-detail-modal-layer` marca esta capa para que el cierre por clic
  // fuera del drawer la reconozca como "dentro". Al ir portada a
  // document.body queda fuera del panel, y sin esta marca un clic en
  // cualquiera de estos modales cerraría el drawer que hay debajo.
  // El div envoltorio es inerte: no crea contexto de apilamiento (sin
  // transform/opacity/z-index) y todos sus hijos son `fixed`, así que no
  // altera su posicionamiento.
  const portaledModalLayer = modalHostReady
    ? createPortal(
        <div
          data-detail-modal-layer=""
          // Sobre un modal de la página el panel sube a z-[10001] y estos
          // modales (z-[10000]) quedarían debajo de él: el envoltorio sube con
          // ellos. Sin desplazamiento ni tamaño, sus hijos `fixed` no cambian.
          // La vista previa del móvil sobre un modal sube por encima de todo
          // (PEEK_OVER_PAGE_Z) y estos modales con ella.
          style={
            overModal
              ? { position: "relative", zIndex: peek ? PEEK_OVER_PAGE_Z : 10001 }
              : undefined
          }
          onPointerDown={stopNestedModalEvent}
          onMouseDown={stopNestedModalEvent}
          onClick={stopNestedModalEvent}
        >
          {modalLayer}
        </div>,
        document.body,
      )
    : modalLayer;

  if (peek) {
    // Portada de teléfono, la misma que la ficha de teléfono del drawer: la
    // backdrop solo cuando se SABE que no hay portada (ver `mobileHeroSrc`).
    const peekPosterSrc =
      heroPosterSrc || (data.heroPosterResolved ? heroBackdropSrc : null);
    // La w342 ya está descargada cuando llega `heroPosterPath`: con ella la
    // tarjeta puede abrirse sin esperar a la nítida.
    const peekPosterLowSrc = data.heroPosterPath
      ? buildImg(data.heroPosterPath, "w342")
      : null;
    // Sin logo cuando la portada ya trae el título impreso (mismo criterio).
    const peekLogo =
      data.heroPosterHasBurnedTitle && peekPosterSrc ? null : data.logoPath ? (
        <NextImage
          key={data.logoPath}
          src={buildImg(data.logoPath, "w500")}
          alt={title}
          width={500}
          height={200}
          sizes="320px"
          className="sv-hero-art-in h-auto max-h-24 w-auto max-w-[80%] object-contain object-center drop-shadow-[0_3px_14px_rgba(0,0,0,0.85)]"
          loading="eager"
          priority
        />
      ) : data.logoResolved && title ? (
        <h2 className="mx-auto max-w-[85%] text-2xl font-black leading-tight text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.8)]">
          {title}
        </h2>
      ) : null;

    // Episodio: la portada y el rótulo de su ficha móvil (EpisodeDetails),
    // «Episodio N · Temporada M» y el nombre al pie de las imágenes apiladas.
    const peekEpisodeNumber = episodeMeta?.episodeNumber ?? item?.episodeNumber;
    const peekSeasonNumber = episodeMeta?.seasonNumber ?? item?.seasonNumber;
    const peekEpisodeCaption = isEpisode ? (
      <div className="flex flex-col items-center">
        <div className="mb-2 text-xs font-bold uppercase tracking-widest text-zinc-300 drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">
          {tr("Episodio")} {peekEpisodeNumber} {tr("· Temporada")} {peekSeasonNumber}
        </div>
        {data.isEpisode && title ? (
          <h2 className="line-clamp-2 max-w-[92%] text-3xl font-black leading-[1.05] tracking-tight text-white text-balance drop-shadow-[0_2px_12px_rgba(0,0,0,0.85)]">
            {title}
          </h2>
        ) : null}
      </div>
    ) : null;

    const peekHref = isEpisode
      ? `/details/tv/${episodeMeta?.showId ?? item?.showId ?? item?.id}/season/${episodeMeta?.seasonNumber ?? item?.seasonNumber}/episode/${episodeMeta?.episodeNumber ?? item?.episodeNumber}`
      : dashboardDetailHref(item, mediaType);

    return (
      <DetailPeekLayout
        title={title}
        origin={peekOrigin}
        posterLowSrc={isEpisode ? null : peekPosterLowSrc}
        posterSrc={isEpisode ? null : peekPosterSrc}
        cover={
          isEpisode ? (
            <EpisodeStillStack load={peekEpisodeStillLoad} fade />
          ) : null
        }
        coverReady={
          peekEpisodeStills.resolved &&
          peekEpisodeStillPaths.length > 0 &&
          peekEpisodeStillLoad.ready
        }
        logo={isEpisode ? peekEpisodeCaption : peekLogo}
        actions={actionsNode}
        compactScoreboard={!isEpisode}
        scoreboard={renderScoreboardPanel("", { scoresOnly: !isEpisode })}
        onBackdropPointerDown={handleBackdropPointerDown}
        onBackdropPointerCancel={handleBackdropPointerCancel}
        onBackdropClick={handleBackdropClick}
        scrollRef={scrollContainerRef}
        prefetchHref={peekHref}
        onOpenFull={() => {
          const href = peekHref;
          if (onPeekOpenFull) {
            onPeekOpenFull(href);
            return;
          }
          onClose?.();
          router.push(href);
        }}
      >
        {portaledModalLayer}
      </DetailPeekLayout>
    );
  }

  return (
    <div
      // Mientras sale (animación de cierre), el velo y el panel ya no son la
      // pantalla activa: sin esto se tragaban el primer toque sobre la página.
      className={`fixed inset-y-0 ${overModal ? "z-[10001]" : "z-[9999]"} flex ${
        isPresent ? "" : "pointer-events-none [&_*]:pointer-events-none "
      }${
        // El panel lateral ancla a `left-0 w-screen`, que llega al borde de la
        // ventana aunque el sistema pinte una barra de scroll con hueco
        // (colores forzados). El modal centrado no ancla a un borde.
        isRightPlacement
          ? "left-0 w-screen justify-end pointer-events-none"
          : "inset-x-0 justify-center"
      }`}
      role="dialog"
      aria-modal={isRightPlacement ? undefined : "true"}
      aria-label={title || tr("Ficha rápida")}
    >
      {/* Backdrop difuminado — clic fuera cierra. Al ir a la ficha completa el
          modal real se oculta y la transición la asume una capa temporal sin
          backdrop-filter, para que el blur no pueda filtrarse bajo la ruta nueva.
          En el drawer derecho NO hay backdrop: se ve y se puede usar la página de
          fondo (scroll + pulsar otro título). */}
      {!isRightPlacement && (
        <motion.div
          variants={backdropVariants}
          initial="hidden"
          animate={navigatingToFullDetails ? "navigate" : "visible"}
          exit="exit"
          // SIN velo oscuro: solo desenfoque.
          //
          // El drawer de las páginas de usuario no tiene overlay, así que su
          // cristal muestrea la página directamente y por eso se lee como
          // cristal. Aquí, cualquier velo se acumula con el 35% del propio fondo
          // del panel y aplana el efecto: con /70 el cristal veía un 80% de negro
          // y quedaba muerto; con /40 seguía en 61%. Como el velo entra con
          // fundido, ese oscurecido se percibía además como algo que "se aplica
          // al terminar la animación".
          //
          // Sin velo, el cristal del panel ve exactamente el mismo 35% que en el
          // drawer: los dos modales quedan igualados.
          //
          // La separación con el fondo la da `backdrop-blur-xl`, que es lo que de
          // verdad aísla el modal. El elemento se mantiene (sin fondo) porque es
          // la superficie que captura el clic-fuera para cerrar.
          className="fixed inset-0 backdrop-blur-xl"
          onPointerDown={handleBackdropPointerDown}
          onPointerCancel={handleBackdropPointerCancel}
          onClick={handleBackdropClick}
        />
      )}

      {/* Panel ancho anclado al borde inferior, esquinas superiores redondeadas.
          La transición a la ficha completa anima un clon inerte de este panel. */}
      <motion.div
        ref={panelRef}
        data-drawer-moving={isRightPlacement && (!panelSettled || !isPresent) ? "" : undefined}
        // `custom` alimenta las variantes del panel ENTRANTE (hidden/visible).
        // Con `switching` true → fundido cruzado (opacity); false → deslizar.
        // El panel SALIENTE recibe su `custom` del AnimatePresence del provider.
        custom={switching}
        variants={isRightPlacement ? panelVariantsRight : panelVariantsCenter}
        initial={restoredFromHistory ? false : "hidden"}
        animate={navigatingToFullDetails ? "navigate" : "visible"}
        exit="exit"
        onAnimationComplete={(definition) => {
          if (definition === "visible") setPanelSettled(true);
        }}
        onClick={(e) => e.stopPropagation()}
        style={{
          // La apertura del drawer y del panel centrado mantiene opacidad 1:
          // anunciar `opacity` aquí atenuaría el cristal y además crearía una
          // capa con alfa que encarece el backdrop-filter durante el recorrido.
          // Se RETIRA al asentarse (`auto`), no solo se ajusta por placement.
          //
          // `will-change: opacity` crea un Backdrop Root: los descendientes dejan
          // de poder muestrear más allá de este panel. Las tarjetas de info son
          // casi transparentes y viven de ver el fondo, por eso solo anticipamos
          // la transformación geométrica.
          //
          // Mantenerlo tras la animación tampoco aporta nada: `will-change` es
          // una pista para lo que está POR animarse. Ya quieto, sobra.
          willChange: panelSettled ? "auto" : "transform",
          // Drawer derecho: ancho controlado (redimensionable). Centrado: Tailwind.
          ...(isRightPlacement ? { width: panelWidthMotion } : null),
          // Escala de puntuaciones, pestañas y tarjetas de la ficha de
          // teléfono (ver `phoneScaleVars`). Solo en ordenador: en tablet el
          // panel ya tiene el tamaño de un teléfono real.
          ...(mobileDetails
            ? {
                ...(tabletViewport ? PHONE_SCALE_VARS_OFF : phoneScaleVars(panelWidth)),
                // Recorrido del relevo portada → fondo (`.sv-panel-relay-*`).
                "--sv-panel-relay-end": `${phoneRelayEnd}px`,
              }
            : null),
        }}
        // OJO: el panel NO lleva `backdrop-blur`. Su desenfoque lo pinta la capa
        // hermana de abajo. Motivo: un elemento con `backdrop-filter` crea un
        // "Backdrop Root", y sus DESCENDIENTES ya no pueden muestrear más allá
        // de él. El scoreboard y las tarjetas de info son casi transparentes
        // (bg-black/[0.08] + backdrop-blur-[4px]): dependen de ver la página
        // detrás. Con el blur aquí, solo veían el propio fondo oscuro del panel
        // y perdían el cristal — y solo al ASENTARSE la animación, que es cuando
        // se activaba. Con el blur en una capa hermana, el panel deja de ser
        // backdrop root y los hijos vuelven a muestrear el fondo, igual que en
        // DetailsClient.
        // Fondo del cristal: 0.35 → 0.47. El liquid glass dejaba ver demasiado
        // fondo. Este es el ÚNICO sitio donde se fija, así que sube por igual en
        // el modal centrado y en el drawer y siguen siendo idénticos.
        className={`sv-drawer-panel relative z-10 flex flex-col overflow-hidden ${mobileDetails ? "sv-panel-scroll-scope" : ""} ${LIQUID_GLASS_DETAIL_SURFACE} ${
          isRightPlacement
            ? mobileDetails
              // PEGADA AL BORDE DERECHO, igual que el panel ancho.
              //
              // Antes flotaba separada del canto (24px a cada lado y las cuatro
              // esquinas redondeadas). Eso dejaba un hueco muerto contra el
              // borde y, sumado al margen que la propia página deja a su
              // derecha, el panel se veía descentrado en el hueco libre.
              // Repartir ese hueco moviendo el panel solo cambiaba el problema
              // de sitio: o seguía descuadrado, o se metía encima de los
              // botones del navbar. Pegada al borde no hay hueco que repartir.
              //
              // Las esquinas de la derecha no se ven, así que no se redondean.
              //
              // Y PEGADA ARRIBA Y ABAJO: no se redimensiona (sin tirador); el
              // alto es el de la ventana y el ancho sale de la proporción de
              // teléfono sobre él (`preferredPanelWidth`). Si los límites de
              // `clampMobileDetailsWidth` lo acotan, cambia la proporción, no
              // el alto: la portada es `object-cover`.
              ? "h-full rounded-l-2xl pointer-events-auto"
              : "h-full rounded-l-2xl pointer-events-auto"
            : "mt-[4vh] h-[96vh] w-[95vw] max-w-[1080px] rounded-t-2xl"
        }`}
      >
        {/* Cristal del panel — SOLO en el drawer.
            Va aquí y no en el panel para no convertirlo en Backdrop Root (ver
            nota arriba). `-z-10` lo deja por detrás del contenido pero por
            delante del fondo del panel; es hermano, así que no limita el
            backdrop-filter de las tarjetas de info.

            El CENTRADO no lo lleva: su overlay ya aplica `backdrop-blur-xl` a
            toda la página, así que el fondo que el panel deja ver YA está
            desenfocado. Añadir aquí un segundo desenfoque sobre el primero era
            redundante y ensuciaba el resultado — y como esta capa solo se monta
            al asentarse, se percibía como "un extra oscuro que se aplica al
            terminar la carga", mientras que durante la transición (aún sin
            montar) el cristal se veía correcto.

            El drawer sí la necesita: no tiene overlay detrás, así que sin esto
            no habría desenfoque ninguno. La capa permanece montada; durante
            el movimiento el CSS sustituye el filtro por un fondo estable. */}
        {isRightPlacement && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 -z-10 backdrop-blur-md"
          />
        )}

        {/* Tirador de redimensionado: arrastra el borde izquierdo (solo el
            drawer ancho; la ficha de teléfono tiene tamaño fijo). */}
        {isRightPlacement && !mobileDetails && (
          <div
            onPointerDown={beginResize}
            role="separator"
            aria-orientation="vertical"
            aria-label={t("Redimensionar panel")}
            title={tr("Arrastra para redimensionar")}
            className={`group absolute inset-y-0 left-0 z-40 flex cursor-col-resize touch-none items-center justify-center ${tabletViewport ? "w-6" : "w-3"}`}
          >
            <div className={`h-16 w-1 rounded-full transition-colors duration-200 group-hover:bg-white/45 ${tabletViewport ? "bg-white/35" : "bg-white/15"}`} />
          </div>
        )}

        <div className="relative z-10 flex min-h-0 flex-1 flex-col">
          {/* Botón superior izquierdo: cierra el modal */}
          <button
            type="button"
            onClick={onClose}
            disabled={navigatingToFullDetails}
            className={`absolute left-4 top-4 z-30 flex h-10 w-10 select-none items-center justify-center rounded-full transition-all duration-300 group ${DETAIL_MODAL_GLASS_CONTROL}`}
            aria-label={tr("Cerrar modal")}
          >
            <X className="h-5 w-5 transition-transform duration-300 group-hover:rotate-90" />
          </button>

          {/* Controles superiores derechos.
              Van en un contenedor ANCLADO A LA DERECHA en vez de posicionar
              cada botón por su cuenta: las píldoras se ensanchan al pasar por
              encima (hasta 166px), así que con dos posiciones absolutas fijas se
              solaparían. Anclado solo por `right`, el contenedor mide lo que
              miden sus hijos y crece hacia la izquierda, de modo que al
              expandirse una, la otra se aparta sola. */}
          <div className="absolute right-4 top-4 z-30 flex items-center gap-2">
            {/* Centrado ↔ lateral (solo dashboards). En lateral aparecen además
                los mismos controles que en las páginas de usuario: acoplar y
                vista de teléfono. */}
            {onPlacementChange && (
              <button
                type="button"
                onClick={(event) => {
                  stopNestedModalOpeningEvent(event);
                  onPlacementChange(isRightPlacement ? "center" : "right");
                }}
                disabled={navigatingToFullDetails}
                aria-label={
                  isRightPlacement
                    ? t("Mostrar como modal centrado")
                    : t("Mostrar como panel lateral")
                }
                title={
                  isRightPlacement
                    ? t("Mostrar como modal centrado")
                    : t("Mostrar como panel lateral")
                }
                aria-pressed={isRightPlacement}
                className={`group flex h-10 w-10 shrink-0 select-none items-center justify-center rounded-full transition-all duration-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${DETAIL_MODAL_GLASS_CONTROL}`}
              >
                {/* El icono anticipa la vista a la que lleva: panel lateral
                    desde el modal centrado y ventana centrada desde el lateral. */}
                {isRightPlacement ? (
                  <PanelCenter
                    aria-hidden="true"
                    className="h-5 w-5 text-white transition-transform duration-300 group-hover:scale-110 motion-reduce:transition-none"
                  />
                ) : (
                  <PanelRight
                    aria-hidden="true"
                    className="h-5 w-5 transition-transform duration-300 group-hover:scale-110 motion-reduce:transition-none"
                  />
                )}
              </button>
            )}
            {isRightPlacement && onDrawerViewChange && (
              <button
                type="button"
                onClick={() => onDrawerViewChange(isDocked ? "overlay" : "docked")}
                disabled={navigatingToFullDetails}
                aria-label={t("Acoplar panel lateral")}
                aria-pressed={isDocked}
                className={`sv-optical group flex h-10 w-10 shrink-0 select-none items-center justify-center rounded-full transition-all duration-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${DETAIL_MODAL_GLASS_CONTROL}`}
              >
                <Pin
                  aria-hidden="true"
                  fill={isDocked ? "currentColor" : "none"}
                  className={`h-5 w-5 transition-transform duration-300 group-hover:scale-110 motion-reduce:transition-none ${isDocked ? "text-white" : ""}`}
                />
              </button>
            )}
            {isRightPlacement && onContentViewChange && (
              <button
                type="button"
                onClick={() => onContentViewChange(mobileDetails ? "modal" : "mobile")}
                disabled={navigatingToFullDetails}
                aria-label={tr("Mostrar ficha móvil")}
                aria-pressed={mobileDetails}
                className={`group flex h-10 w-10 shrink-0 select-none items-center justify-center rounded-full transition-all duration-300 ${DETAIL_MODAL_GLASS_CONTROL}`}
              >
                <Smartphone
                  aria-hidden="true"
                  fill={mobileDetails ? "currentColor" : "none"}
                  className={`h-5 w-5 transition-transform duration-300 group-hover:scale-110 motion-reduce:transition-none ${mobileDetails ? "text-white" : ""}`}
                />
              </button>
            )}
            {/* Ficha de la temporada: solo en la variante de episodio. */}
            {seasonHref && (
              <button
                type="button"
                onClick={goToSeasonDetails}
                disabled={navigatingToFullDetails}
                className={`group flex h-10 w-10 select-none items-center justify-center gap-0 overflow-hidden rounded-full px-0 transition-all duration-300 ease-out ${mobileDetails ? "" : "hover:w-[150px] hover:gap-1.5 hover:px-3"} ${DETAIL_MODAL_GLASS_CONTROL}`}
                // La temporada 0 son los especiales: "Ver temporada 0" no dice
                // nada a quien lo escuche en un lector de pantalla.
                aria-label={
                  episodeMeta.seasonNumber === 0
                    ? tr("Ver especiales")
                    : tr("Ver temporada {seasonNumber}", { seasonNumber: episodeMeta.seasonNumber })
                }
                aria-busy={navigatingToFullDetails ? "true" : undefined}
              >
                <div className="flex h-5 w-5 shrink-0 items-center justify-center transition-transform duration-300 group-hover:scale-110">
                  <Layers className="h-5 w-5 shrink-0" />
                </div>
                <span className={`max-w-0 overflow-hidden whitespace-nowrap text-xs font-bold leading-normal tracking-wide opacity-0 transition-[max-width,opacity] duration-200 ${mobileDetails ? "hidden" : "group-hover:max-w-[104px] group-hover:opacity-100"} translate-y-[1px]`}>
                  {tr("Ver temporada")}
                </span>
              </button>
            )}
            {/* La serie del episodio, en el mismo panel: solo desde
                «Continuar viendo» del dashboard. */}
            {openSeriesPreview && (
              <button
                type="button"
                onClick={openSeriesPreview}
                disabled={navigatingToFullDetails}
                className={`group flex h-10 w-10 select-none items-center justify-center gap-0 overflow-hidden rounded-full px-0 transition-all duration-300 ease-out ${mobileDetails ? "" : "hover:w-[124px] hover:gap-1.5 hover:px-3"} ${DETAIL_MODAL_GLASS_CONTROL}`}
                aria-label={tr("Ver serie")}
              >
                <div className="flex h-5 w-5 shrink-0 items-center justify-center transition-transform duration-300 group-hover:scale-110">
                  <MonitorPlay className="h-5 w-5 shrink-0" />
                </div>
                <span className={`max-w-0 overflow-hidden whitespace-nowrap text-xs font-bold leading-normal tracking-wide opacity-0 transition-[max-width,opacity] duration-200 ${mobileDetails ? "hidden" : "group-hover:max-w-[80px] group-hover:opacity-100"} translate-y-[1px]`}>
                  {tr("Ver serie")}
                </span>
              </button>
            )}

            {/* Editar las imágenes de esta cabecera: el backdrop de «Vista
                previa» y el logo. Solo en la vista ancha, que es la que los
                pinta (la ficha de teléfono edita las suyas en «Portadas y
                fondos»). */}
            {canEditHeaderArtwork && (
              <button
                type="button"
                onClick={(event) => {
                  stopNestedModalOpeningEvent(event);
                  setArtworkEditorOpen(true);
                }}
                disabled={navigatingToFullDetails}
                aria-label={tr("Editar imágenes")}
                title={tr("Editar imágenes")}
                aria-haspopup="dialog"
                aria-expanded={artworkEditorOpen}
                className={`group flex h-10 w-10 select-none items-center justify-center gap-0 overflow-hidden rounded-full px-0 transition-all duration-300 ease-out hover:w-[148px] hover:gap-1.5 hover:px-3 ${DETAIL_MODAL_GLASS_CONTROL}`}
              >
                <div className="flex h-5 w-5 shrink-0 items-center justify-center transition-transform duration-300 group-hover:-rotate-12">
                  <Pencil className="h-[18px] w-[18px] shrink-0" />
                </div>
                <span className="max-w-0 translate-y-[1px] overflow-hidden whitespace-nowrap text-xs font-bold leading-normal tracking-wide opacity-0 transition-[max-width,opacity] duration-200 group-hover:max-w-[104px] group-hover:opacity-100">
                  {tr("Editar imágenes")}
                </span>
              </button>
            )}

            {/* Abre la ficha completa */}
            <button
              type="button"
              onClick={goToFullDetails}
              disabled={navigatingToFullDetails}
              className={`group flex h-10 w-10 select-none items-center justify-center gap-0 overflow-hidden rounded-full px-0 transition-all duration-300 ease-out ${mobileDetails ? "" : "hover:w-[166px] hover:gap-1.5 hover:px-3"} ${DETAIL_MODAL_GLASS_CONTROL}`}
              aria-label={tr("Ver ficha completa")}
              aria-busy={navigatingToFullDetails ? "true" : undefined}
            >
              <div className="flex h-5 w-5 shrink-0 items-center justify-center transition-transform duration-300 group-hover:rotate-45">
                <ArrowUpRight className="h-5 w-5 shrink-0" />
              </div>
              <span className={`max-w-0 overflow-hidden whitespace-nowrap text-xs font-bold leading-normal tracking-wide opacity-0 transition-[max-width,opacity] duration-200 ${mobileDetails ? "hidden" : "group-hover:max-w-[120px] group-hover:opacity-100"} translate-y-[1px]`}>
                {tr("Ver ficha completa")}
              </span>
            </button>
          </div>

          {/* FICHA DE TELÉFONO: el fondo fijo de la ficha móvil, en el panel.
              De abajo arriba, como en DetailsClient: el mismo póster
              difuminado (aparece al desplazar), los sombreados de legibilidad
              (hasta 0.6) y la portada nítida, que se desvanece a la vez. No se
              desplaza: el contenido con scroll pasa por encima. */}
          {mobileDetails && (
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
              {phoneCoverLowSrc ? (
                <motion.div
                  className="sv-panel-relay-in absolute inset-0 bg-cover bg-center"
                  style={{
                    ...phoneRelayStyle(phoneBackgroundOpacity),
                    // Difuminado: la ligera basta (y ya está descargada).
                    backgroundImage: `url(${phoneCoverLowSrc})`,
                    // `.hero-bg-base` de la ficha móvil (va en su media query).
                    transform: "scale(1.12)",
                    filter: "brightness(0.9) saturate(1.03) blur(4px)",
                  }}
                />
              ) : null}
              <motion.div className="sv-panel-relay-shade absolute inset-0" style={phoneRelayStyle(phoneShadeOpacity)}>
                <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-transparent to-transparent" />
                <div className="absolute inset-0 bg-gradient-to-r from-[#101010]/60 via-transparent to-transparent" />
                <div className="absolute inset-0 bg-gradient-to-l from-[#101010]/60 via-transparent to-transparent" />
                <div className="absolute inset-0 bg-gradient-to-t from-[#101010] via-[#101010]/60 to-black/20" />
                <div className="absolute inset-0 bg-gradient-to-r from-[#101010] via-transparent to-transparent opacity-30" />
              </motion.div>
              <motion.div className="sv-panel-relay-out absolute inset-0" style={phoneRelayStyle(phoneCoverOpacity)}>
                {/* Esqueleto mientras llega la portada, con el mismo fundido
                    inferior. Deja de latir en cuanto la portada se ve (queda
                    debajo, transparente): un `animate-pulse` invisible sigue
                    costando un recálculo por fotograma. */}
                <div
                  className={`absolute inset-x-0 top-0 transition-opacity duration-500 motion-reduce:transition-none ${
                    phoneCoverShown ? "opacity-0" : "opacity-100"
                  }`}
                  style={{
                    height: "var(--mobile-cover-h)",
                    WebkitMaskImage: "var(--sv-poster-fade)",
                    maskImage: "var(--sv-poster-fade)",
                  }}
                >
                  <div
                    className={`absolute inset-0 bg-gradient-to-br from-neutral-900 via-neutral-800 to-neutral-900 ${
                      phoneCoverShown ? "" : "animate-pulse"
                    }`}
                  />
                </div>
                <MobileHeroCover
                  inPanel
                  lowSrc={phoneCoverLowSrc}
                  src={phoneCoverSrc}
                  imgRef={phoneCover.imgRef}
                  onLoad={phoneCover.onLoad}
                  onError={() => setPhoneCoverFailedSrc(phoneCoverLowSrc)}
                  failed={phoneCoverFailed}
                  ready={phoneCoverShown}
                  animate={!phoneCover.instant && !prefersReducedMotion}
                  collage={null}
                  blurredUnderlay
                  adaptiveContrast
                />
              </motion.div>
            </div>
          )}
          {/* Contenedor con scroll interno (barra oculta).

              SIN REBOTE DE OVERSCROLL (`overscroll-y-none`). Al llegar al tope, el
              estirado elástico mueve la imagen del hero unos píxeles pero NO su
              máscara, que vive en el contenedor: al desincronizarse se marca el
              canto del difuminado y la portada parece deformarse en ese último
              tirón, en vez de quedarse quieta. Sin rebote no hay estirado.

              En globals.css hay una nota que dice no volver a poner esto: es para
              el póster de la ficha MÓVIL, que se desplaza con el documento y ahí
              `overscroll-behavior` desactivaría además el «tirar para recargar» de
              Chrome. Aquí el scroll es de un CONTENEDOR interno, y el gesto de
              recarga solo lo gobierna el scroller raíz, así que esa contrapartida
              no existe. De paso, el gesto tampoco se encadena a la página de
              debajo al llegar al tope. */}
          <div
            ref={scrollContainerRef}
            className={`sv-modal-scroller ${mobileDetails ? "sv-panel-scroller relative" : ""} min-h-0 flex-1 overflow-y-auto overscroll-y-none [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden`}
          >
          {/* PRIMER PANTALLAZO DE LA FICHA DE TELÉFONO, el de la ficha móvil.

              Sin hacer scroll se ven portada + logo + botones + marcador
              compacto, a 20px entre sí y del borde inferior del panel. La
              portada es la capa fija de detrás (MobileHeroCover); aquí solo
              queda su hueco, de `--mobile-cover-h` (lo ajusta
              `usePanelHeroFit`), con el logo al pie.

              `contents` deja la vista normal EXACTAMENTE como estaba: el
              envoltorio desaparece de la maquetación y hero y contenido siguen
              siendo hermanos directos de la columna con scroll. */}
          <div className={mobileDetails ? "flex flex-col" : "contents"}>
          {/* HERO: póster textless en móvil, backdrop panorámico en sm+.
              El fondo se desvanece a transparente por abajo (sin borde) para que la
              imagen (enmascarada) se funda con el panel translúcido de contenido y
              NO se vea una línea/escalón entre portada e información. */}
          {/* La máscara va en ESTE contenedor, no en la capa de parallax de
              dentro.

              Motivo: esa capa se traslada con el scroll (`y: yParallax`). Si la
              máscara viaja con ella, el difuminado se despega del borde inferior
              del contenedor y deja de coincidir con él: a partir de ahí manda el
              `overflow-hidden`, que recorta la imagen EN SECO. Eso es la línea
              horizontal de corte que aparecía al hacer scroll.

              En el contenedor, la máscara es fija respecto al borde: el parallax
              mueve la imagen por debajo, pero el difuminado se queda siempre
              donde debe. Enmascarar también su degradado de fondo es inocuo:
              abajo ya es transparente.

              `sv-hero-fade` usa la misma CURVA (smoothstep) que el póster móvil de
              DetailsClient, pero corta (85%-100%): aquí solo hay que esconder el canto,
              no fundir media imagen. Sustituye a una rampa lineal inline: una rampa pasa
              de alfa constante a decreciente de golpe, y esa discontinuidad de
              pendiente se percibe como un corte donde arranca el difuminado. */}
          {/* El degradado de fondo muere en el 78%, justo donde ARRANCA el
              difuminado de la imagen (`--sv-hero-fade`), y no en el 100%.

              Antes llegaba hasta abajo, así que dentro de la zona de difuminado
              todavía aportaba ~21% de negro que iba cayendo a 0. Al desvanecerse
              la imagen no aparecía el panel limpio, sino el panel MÁS ese velo:
              un gradiente oscuro extra que no existe por debajo, y que sobre
              imágenes claras se leía como una banda/línea oscura. Sobre imágenes
              oscuras no se notaba, de ahí que solo pasara "en algunos casos".

              Terminándolo en el 85%, la máscara revela el panel y nada más: la
              transición es la de la imagen al panel, sin oscuros añadidos. */}
          <div
            className={
              mobileDetails
                // Teléfono: solo el hueco de la portada, que es la capa fija
                // del panel (con su prolongación difuminada y el velo bajo
                // los botones de MobileHeroCover).
                ? "relative w-full shrink-0"
                : "relative aspect-[2/3] w-full overflow-hidden bg-gradient-to-b from-neutral-950 from-30% to-transparent to-78% sm:aspect-video"
            }
            // Teléfono: el hueco de la portada fija (ver `usePanelHeroFit`).
            style={mobileDetails ? { height: "var(--mobile-cover-h, 75%)" } : undefined}
          >
            {/* Wrapper ESTÁTICO y enmascarado: contiene SOLO la imagen.
                - Estático (no lleva el parallax): la máscara queda fija
                  respecto al borde inferior, así que al hacer scroll el
                  difuminado no se despega y no aparece el corte en seco.
                - Envuelve solo la imagen: el logo y las demás capas quedan
                  FUERA, así que no se difuminan. Antes la máscara estaba en
                  el contenedor y se comía el logo, que es su hermano. */}
            {/* Teléfono: nada de esto; la portada es la capa fija del panel. */}
            {!mobileDetails && (
            <>
            <div className="absolute inset-0 sv-hero-fade">
            <motion.div
              style={{
                ...heroScrollStyle({ y: yParallax, scale }),
                // CAPA PROPIA, o la imagen se rasteriza entera en cada
                // fotograma del scroll.
                //
                // Esta capa se mueve Y se escala dentro de un contenedor
                // ENMASCARADO (`sv-hero-fade` / `sv-phone-fade`), y en la
                // variante ancha la propia imagen lleva además su máscara de
                // canto (`sv-hero-art-edge`). Sin promocionarla, cada paso del
                // scroll obliga a repintar el mapa de bits y a volver a aplicar
                // las máscaras sobre el resultado: eso es lo que se veía como
                // una imagen que se deforma y un desplazamiento a tirones.
                // Promocionada, se rasteriza UNA vez y el compositor la mueve y
                // la escala sin repintar nada.
                //
                // OJO con la nota del panel sobre `will-change` y los Backdrop
                // Root: allí el problema era anunciar `opacity` en un elemento
                // con descendientes de cristal, que dejaban de muestrear el
                // fondo. Aquí solo hay imágenes, ningún `backdrop-filter`
                // debajo, y se anuncia `transform`, que es justo lo que se
                // anima.
                //
                // CON EL HERO FIJO (tablet, reducir movimiento) NO hay capa
                // propia: no hay nada que animar, y en Chrome de Android esa
                // capa dentro del contenedor enmascarado solo se rasterizaba
                // por la zona visible. Al bajar y volver arriba, la parte que
                // había salido de pantalla se quedaba sin repintar: la imagen
                // aparecía cortada, con un trozo en negro.
                ...(pinnedHero
                  ? null
                  : { willChange: "transform", backfaceVisibility: "hidden" }),
              }}
              className={`absolute inset-0 w-full h-full ${pinnedHero ? "" : "sv-modal-hero-art"}`}
            >
              {hasHeroArt && (
                <>
                  {mobileHeroSrc && (
                    <img
                      key={`mobile-${mobileHeroSrc}`}
                      src={mobileHeroSrc}
                      alt={title}
                      className={`sv-hero-art-in block h-full w-full ${
                        // `sm:hidden` mira el VIEWPORT: en el drawer de un
                        // escritorio casa siempre y ocultaría justo la imagen
                        // que la ficha de teléfono tiene que enseñar.
                        mobileDetails ? "object-cover" : "object-contain sm:hidden"
                      }`}
                      loading="eager"
                      fetchPriority="high"
                    />
                  )}

                  {desktopHeroSrc && !mobileDetails && (
                    <img
                      key={`desktop-${desktopHeroSrc}`}
                      src={desktopHeroSrc}
                      alt={title}
                      className={`sv-hero-art-in sv-hero-art-edge h-full w-full ${
                        mobileHeroSrc
                          ? "hidden object-cover sm:block"
                          : backdropPath
                            ? "block object-contain sm:object-cover"
                            : "hidden object-cover sm:block"
                      }`}
                      loading="eager"
                      fetchPriority="high"
                    />
                  )}
                </>
              )}

              {!hasHeroArt && (
                <div className="absolute inset-0 animate-pulse bg-gradient-to-br from-neutral-900 via-neutral-800 to-neutral-900" />
              )}

            </motion.div>
            </div>

            {/* Oscurecido que crece con el scroll. Lleva la MISMA máscara que
                la imagen (`sv-hero-fade`): sin ella acababa en seco en el
                borde inferior del contenedor y, en cuanto subía su opacidad,
                ese canto se veía como una línea horizontal sobre el panel. */}
            <motion.div
              style={{
                opacity: phoneRelayInCss ? 0 : darkOverlayOpacity,
                willChange: "opacity",
              }}
              className={`sv-hero-fade pointer-events-none absolute inset-0 bg-black/60 z-10 ${
                prefersReducedMotion ? "" : "sv-modal-hero-shade"
              }`}
            />
            </>
            )}

            {/* El arte de portada abre la ficha completa con la misma transición
                que el control superior derecho. El botón queda bajo el logo y
                los controles, para no interceptar sus interacciones. */}
            {hasHeroArt && (
              <button
                type="button"
                onClick={goToFullDetails}
                disabled={navigatingToFullDetails}
                aria-label={tr("Ver ficha completa")}
                aria-busy={navigatingToFullDetails ? "true" : undefined}
                className="absolute inset-0 z-[11] cursor-pointer touch-pan-y focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-yellow-400 disabled:cursor-default"
              />
            )}

            {/* Aquí había una sombra de 10rem para el logo, la MISMA que ya se
                retiró del póster móvil de DetailsClient por este mismo motivo.

                No era un degradado anclado sino una FRANJA flotante: transparente
                arriba, 45% de negro en su punto medio y transparente abajo. Al no
                estar anclada a ningún borde, sobre imágenes claras se leía como
                una zona/banda oscura suspendida en mitad de la portada — y sobre
                oscuras pasaba desapercibida, de ahí que solo se viera en algunos
                títulos.

                No hace falta: el logo lleva su propio drop-shadow fuerte
                (0.85 alfa, 14px) para el contraste local, exactamente igual que
                en DetailsClient. */}

            {/* Logo del título sobre el hero (fallback al texto si no hay logo).

                En la ficha de TELÉFONO desaparece cuando la portada ya trae el
                título impreso: `heroPosterPath` cae a un póster localizado en
                los títulos sin ninguna versión textless, y ahí el logo
                duplicaba el título. Mismo criterio que la ficha móvil completa
                (`mobilePosterHasBurnedTitle`). */}
            {!(mobileDetails && data.heroPosterHasBurnedTitle && mobileHeroSrc) && (
            <motion.div
              // Mismo motivo que la capa del póster: el logo se desvanece y se
              // desplaza a la vez, y su imagen lleva un `drop-shadow` fuerte.
              // Un filtro dentro de un elemento que cambia de opacidad se
              // recalcula en cada fotograma si la capa no está promocionada, y
              // ese recálculo es lo que hacía que el logo pareciera
              // distorsionarse al hacer scroll.
              // Teléfono: sin fundido, como en la ficha móvil, donde el logo
              // va en el flujo y sale con el contenido al desplazar.
              style={
                mobileDetails
                  ? undefined
                  : {
                      ...heroScrollStyle({ opacity: logoOpacity, y: logoY }),
                      willChange: "opacity, transform",
                    }
              }
              className={`absolute inset-x-0 bottom-0 z-15 flex justify-center text-center ${
                // Teléfono: al pie de la portada con 8px de aire, que con los
                // 12px de margen de la fila de botones dejan los 20px de la
                // ficha móvil entre logo y botones. Entra con la portada y ya
                // descargado entero (`phoneLogoShown`).
                mobileDetails
                  ? `px-4 pb-2 pt-4 transition-opacity duration-500 motion-reduce:transition-none ${
                      phoneLogoShown ? "opacity-100" : "opacity-0"
                    }`
                  : `p-5 sm:block sm:p-7 sm:text-left ${
                      prefersReducedMotion
                        ? ""
                        : pinnedHero
                          ? "sv-modal-hero-logo-fade"
                          : "sv-modal-hero-logo"
                    }`
              }`}
            >
              {data.logoPath ? (
                <NextImage
                  key={data.logoPath}
                  src={buildImg(data.logoPath, "w500")}
                  alt={title}
                  width={500}
                  height={200}
                  sizes="(min-width:920px) 460px, 70vw"
                  className={`h-auto max-h-28 w-auto max-w-[85%] object-contain object-center drop-shadow-[0_3px_14px_rgba(0,0,0,0.85)] ${
                    mobileDetails ? "" : "sm:max-h-36 sm:object-left"
                  }`}
                  loading="eager"
                  priority
                  onLoad={() => setPhoneLogoLoaded(data.logoPath)}
                />
              ) : data.logoResolved ? (
                // El título de texto SOLO cuando la búsqueda del logo ha
                // TERMINADO y no hay ninguno. Antes colgaba solo de
                // `data.logoPath`, que empieza en null: mientras el logo
                // cargaba se mostraba el texto y luego saltaba al logo.
                // Con `logoPath` a secas no se distingue "aún no llegó" de
                // "no existe"; `logoResolved` sí.
                <h2
                  className={`mx-auto max-w-[85%] text-3xl font-black leading-tight text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.8)] ${
                    mobileDetails ? "" : "sm:mx-0 sm:text-5xl"
                  }`}
                >
                  {title || <SkeletonBar className="h-8 w-64" />}
                </h2>
              ) : null}
            </motion.div>
            )}
          </div>

          {/* TELÉFONO: la fila de botones, justo bajo la portada, y debajo
              el marcador compacto, como en la ficha móvil. Si la fila cambia
              de alto, la portada se reajusta (`usePanelHeroFit`). */}
          {mobileDetails && (
            // 12px bajo la portada; hasta el marcador, los 20px del relleno
            // superior del contenido (`p-5`). Se mide (`usePanelHeroFit`).
            <div ref={phoneActionsRef} className="mt-3 shrink-0 px-5">
              {actionsNode}
            </div>
          )}
          </div>

          {/* CONTENIDO */}
          <div className={`space-y-8 p-5 ${mobileDetails ? "" : "sm:p-7"}`}>
            {mobileDetails ? null : actionsNode}

            {/* La línea de premios y la fila de meta+géneros NO se pintan en la
                ficha de TELÉFONO: en la ficha móvil completa van dentro de un
                bloque `hidden sm:flex`, porque esos mismos datos ya están en
                las pestañas de información que hay justo debajo. Repetirlos
                aquí sería información duplicada que allí no aparece. */}
            <div className={mobileDetails ? "hidden" : "space-y-3"}>
              {/* Premios / nominaciones: misma línea verde que las previews del
                  dashboard (InlinePreviewCard). Se alimenta de la cadena cruda de
                  OMDb (data.awards) formateada con formatDashboardAwards. */}
              {data.awards ? (
                <motion.div
                  initial={restoredFromHistory ? false : { opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: "-10px" }}
                  transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                  className="flex items-center justify-center gap-2 text-center text-xs font-bold text-emerald-300 drop-shadow-md sm:justify-start sm:text-left sm:text-sm"
                >
                  <Award className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="line-clamp-1">
                    {formatDashboardAwards(data.awards)}
                  </span>
                </motion.div>
              ) : !data.imdbRatingResolved ? (
                /* HUECO RESERVADO mientras OMDb no ha contestado.
                   Los premios llegan en un efecto INDEPENDIENTE que termina
                   después del resto, así que esta fila aparecía la última y
                   empujaba hacia abajo características, marcador y pestañas.
                   `imdbRatingResolved` se marca en las DOS salidas de ese
                   efecto (con y sin imdbId) y en el mismo `setData` que
                   `awards`, así que es exactamente su señal de "ya se sabe".
                   El hueco se clona de la fila real —mismas clases, mismo
                   icono, una línea— en vez de fijar una altura a mano: así no
                   puede descuadrarse si cambia la tipografía. */
                <div
                  aria-hidden="true"
                  className="invisible flex items-center justify-center gap-2 text-center text-xs font-bold sm:justify-start sm:text-left sm:text-sm"
                >
                  <Award className="h-4 w-4 shrink-0" />
                  <span className="line-clamp-1">&nbsp;</span>
                </div>
              ) : null}

              {error && (
                <p className="line-clamp-1 text-xs font-medium text-red-400">
                  {t(error)}
                </p>
              )}

              {/* Fila meta + géneros (componente real compartido con DetailsClient).
                  En EPISODIO: serie · T{n}·E{n} · fecha · duración. */}
              {isEpisode ? (
                <motion.div
                  initial={restoredFromHistory ? false : { opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: "-10px" }}
                  transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                  className="space-y-1.5 text-center sm:text-left"
                >
                  {episodeMeta?.seasonNumber != null &&
                    episodeMeta?.episodeNumber != null && (
                      <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                        {tr("Episodio")} {episodeMeta.episodeNumber} {tr("· Temporada")}{" "}
                        {episodeMeta.seasonNumber}
                      </div>
                    )}
                  <h2 className="text-2xl font-black leading-tight text-white sm:text-3xl">
                    {title || <SkeletonBar className="h-7 w-52" />}
                  </h2>
                </motion.div>
              ) : hasMetaRow ? (
                <motion.div
                  initial={restoredFromHistory ? false : { opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: "-10px" }}
                  transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                >
                  <DetailsMetaGenresRow
                    yearIso={data.year}
                    displayRuntimeValue={
                      mediaType === "tv" ? data.seasonEpisodeValue : data.runtime
                    }
                    status={data.status}
                    genres={data.genreObjects}
                  />
                </motion.div>
              ) : (
                loading && <SkeletonBar className="h-4 w-52" />
              )}
            </div>

            {/* Panel de puntuaciones + plataformas: MISMO componente
                presentacional que DetailsClient (badges CompactBadge + fila de
                stats), con plataformas integradas en la barra superior.
                FICHA DE TELÉFONO: el diseño móvil de DetailsClient. El marcador
                solo lleva puntuaciones y stats repartidas a lo ancho
                (`mobileScoresOnly`) y debajo van Plataformas y Compartir como
                dos píldoras a media línea y la franja de amigos. */}
            <div
              ref={mobileDetails ? phoneScoreboardRef : undefined}
              style={mobileDetails ? PHONE_SCALED_BLOCK_STYLE : undefined}
              // Teléfono: hasta las pestañas, los mismos 12px que separan el
              // marcador de su fila de botones (en vez de los 32px de la
              // columna, que `mb-3` gana porque `space-y-8` no pesa).
              // Marcador COMPACTO hasta que se desplaza: la barra de stats y
              // las píldoras aparecen al empezar a bajar (`usePanelHeroFit`).
              className={mobileDetails ? `mb-3 grid grid-cols-2 gap-x-3 ${PANEL_STATS_REVEAL_BASE}` : undefined}
              {...(mobileDetails ? { [PANEL_STATS_REVEAL_ATTR]: "hidden" } : null)}
            >
              {renderScoreboardPanel(mobileDetails ? "col-span-2" : "max-sm:-mx-2 max-sm:w-[calc(100%+1rem)]", { separateTiles: !phoneLayout })}
              {/* TELÉFONO: Plataformas, Actividad (si tus amigos han tocado
                  el título), Enlaces y Compartir en una fila de iconos bajo
                  el marcador, como en la ficha móvil. Cada uno abre su modal. */}
              {mobileDetails ? (
                <div data-panel-reveal="" className="col-span-2 mt-3">
                  <TilesLayoutFlip layoutKey={showActivityTile ? 4 : 3} className="flex gap-3 [&>*]:flex-1">
                    <ScoreboardPill
                      iconOnly
                      icon={MonitorPlay}
                      label={t("Plataformas")}
                      onClick={(event) => {
                        stopNestedModalOpeningEvent(event);
                        setPlatformsOpen(true);
                      }}
                      aria-haspopup="dialog"
                      aria-label={tr("Abrir plataformas disponibles")}
                    />
                    {showActivityTile ? (
                      <ScoreboardPill
                        iconOnly
                        icon={UsersRound}
                        label={t("Actividad")}
                        onClick={openFollowingActivity}
                        aria-haspopup="dialog"
                        aria-label={tr("Ver la actividad de tus amigos")}
                      />
                    ) : null}
                    <ScoreboardPill
                      iconOnly
                      icon={Link2}
                      label={t("Enlaces")}
                      onClick={(event) => {
                        stopNestedModalOpeningEvent(event);
                        setExternalLinksOpen(true);
                      }}
                      aria-haspopup="dialog"
                      aria-label={tr("Abrir enlaces externos")}
                    />
                    <ActionShareButton
                      variant="pill"
                      iconOnly
                      title={title}
                      text={tr("Echa un vistazo a {title} en The Show Verse", { title })}
                      url={
                        typeof window !== "undefined" && item?.id
                          ? `${window.location.origin}/details/${mediaType}/${item.id}`
                          : undefined
                      }
                      card={shareCard}
                      story={shareStory}
                    />
                  </TilesLayoutFlip>
                </div>
              ) : null}
            </div>

            {/* EPISODIO: pestañas Detalles/Sinopsis (mismos componentes que
                EpisodeDetails). Detalles = Serie/Emisión/Duración/Episodio. */}
            {/* El menú de pestañas y sus tarjetas forman un bloque, pero necesitan
                aire antes de la siguiente sección. La columna deja 32px entre
                secciones y este margen mantiene una transición intermedia. */}
            {isEpisode ? (
              <motion.div
                className="mb-5"
                style={mobileDetails ? PHONE_SCALED_BLOCK_STYLE : undefined}
                initial={restoredFromHistory ? false : { opacity: 0, y: 15 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-10px" }}
                transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
              >
                <DetailsTabsMenu
                  tabs={[
                    { id: "details", label: t("Detalles") },
                    { id: "synopsis", label: t("Sinopsis") },
                  ]}
                  activeTab={episodeTab}
                  onChangeTab={setEpisodeTab}
                  layoutId="detailModalEpisodeTab"
                />
                <div className="relative min-h-[80px] pt-4">
                  <AnimatePresence mode="wait" initial={false}>
                    {episodeTab === "synopsis" ? (
                      <motion.div
                        key="synopsis"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.2 }}
                      >
                        <p className="text-sm leading-relaxed text-zinc-300 whitespace-pre-line">
                          {data.overview?.trim() ||
                            tr("No hay descripción disponible.")}
                        </p>
                      </motion.div>
                    ) : (
                      <motion.div
                        key="details"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.2 }}
                        className="flex flex-col gap-3 sm:flex-row sm:flex-wrap"
                      >
                        <VisualMetaCard
                          icon={MonitorPlay}
                          label={tr("Serie")}
                          value={episodeMeta?.showName || "—"}
                          className="w-full sm:w-auto sm:flex-1"
                        />
                        <VisualMetaCard
                          icon={Calendar}
                          label={tr("Emisión")}
                          value={episodeMeta?.airDate || "—"}
                          className="w-full sm:w-auto sm:flex-1"
                        />
                        <VisualMetaCard
                          icon={Clock}
                          label={tr("Duración")}
                          value={episodeMeta?.runtime || "—"}
                          className="w-full sm:w-auto sm:flex-1"
                        />
                        <VisualMetaCard
                          icon={Star}
                          label={tr("Episodio")}
                          value={
                            episodeMeta?.seasonNumber != null &&
                            episodeMeta?.episodeNumber != null
                              ? tr("T{season} · E{episode}", { season: episodeMeta.seasonNumber, episode: episodeMeta.episodeNumber })
                              : "—"
                          }
                          className="w-full sm:w-auto sm:flex-1"
                        />
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </motion.div>
            ) : (
              <div
                className="mb-5"
                style={mobileDetails ? PHONE_SCALED_BLOCK_STYLE : undefined}
              >
                <DetailsInfoTabs
                  variant="normal"
                  layoutId="detailModalTab"
                  // TELÉFONO: las tarjetas se APILAN en vez de ir en una fila
                  // que se desplaza. Esa fila es `lg:flex-row`, y ese `lg:`
                  // mira el viewport: en el drawer casa siempre, así que las
                  // tarjetas salían en horizontal y se cortaban contra el borde
                  // del panel. Son las mismas props que usa la ficha móvil.
                  mobileLayout={mobileDetails}
                  enableMobileTabSwipe={mobileDetails}
                  phoneMenu={mobileDetails}
                  // Las tarjetas ENVUELVEN en vez de irse a una fila que se
                  // desplaza: el panel se puede estrechar, y en esa fila las
                  // últimas quedaban fuera de vista a la derecha, alcanzables
                  // solo desplazando algo que no parece desplazable.
                  wrapCards
                  showPlatformsTab={false}
                  // TELÉFONO: los enlaces externos no son pestaña: van en su
                  // botón de la fila bajo el marcador, como en la ficha móvil.
                  mediaType={mediaType}
                  originalTitle={data.originalTitle}
                  // `formatValue` NO significa lo mismo en las dos
                  // disposiciones de <DetailsInfoTabs>, y hay que pasarle lo
                  // que espera cada una:
                  //  - ancha: solo hay tarjeta "Duración" y solo en series, y
                  //    sale de aquí (la duración de una película vive en la
                  //    fila de meta, no en una tarjeta).
                  //  - teléfono: en películas esta ES la "Duración", y en
                  //    series es el "Formato" (temporadas · capítulos), con la
                  //    duración del episodio aparte en `durationValue`.
                  //
                  // La ficha completa no se topa con esto porque monta DOS
                  // instancias, una por disposición; el modal monta una sola y
                  // conmuta. Pasando el valor de la instancia ancha, en el
                  // teléfono las películas se quedaban con un "—" y las series
                  // enseñaban la duración en "Formato" y nada en "Duración".
                  formatValue={
                    mobileDetails
                      ? mediaType === "tv"
                        ? data.seasonEpisodeValue || "—"
                        : data.runtime || "—"
                      : mediaType === "tv"
                        ? data.episodeRuntimeValue || "—"
                        : "—"
                  }
                  durationValue={
                    mediaType === "tv" ? data.episodeRuntimeValue || "—" : null
                  }
                  // La tarjeta "Premios" de Producción se alimenta de aquí. Sin
                  // esta prop se quedaba en "—" aunque el título tuviera
                  // premios: es la MISMA cadena de OMDb que ya formatea la
                  // línea verde de la cabecera.
                  awardsValue={
                    data.awards ? formatDashboardAwards(data.awards) : null
                  }
                  releaseDateValue={data.releaseDateValue}
                  status={data.status}
                  lastAirDateValue={data.lastAirDateValue}
                  budgetValue={data.budgetValue}
                  revenueValue={data.revenueValue}
                  director={data.director}
                  creators={data.creators}
                  network={data.network}
                  productionText={data.productionText}
                  tagline={data.tagline}
                  overview={data.overview}
                  awards={data.awards}
                  showAwardsTab={false}
                  genres={data.genres}
                  metadataLoading={metadataLoading}
                />
              </div>
            )}

            {/* SECCIONES DEL MODAL (vista normal).

                En la ficha de TELÉFONO no se pintan: allí van las secciones de
                la ficha móvil completa, que son más y con otro diseño (ver
                <PhoneDetailsSections/> justo debajo). */}
            {!mobileDetails && (
            <>
            {/* Reparto */}
            {data.cast?.length > 0 && (
              <motion.section
                initial={restoredFromHistory ? false : { opacity: 0, y: 15 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-15px" }}
                transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                className="sv-drawer-section space-y-4"
              >
                <h3 className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  <Users className="h-4 w-4" aria-hidden="true" />
                  {tr("Reparto")}
                </h3>
                <DetailsArrowCarousel
                  {...MODAL_ARROW_PROPS}
                  spaceBetween={12}
                  slidesPerView={3}
                  breakpointsBase="container"
                  breakpoints={{
                    460: { slidesPerView: 4, spaceBetween: 12 },
                    640: { slidesPerView: 5, spaceBetween: 14 },
                    840: { slidesPerView: 6, spaceBetween: 16 },
                  }}
                  className="!overflow-visible pb-1"
                >
                  {data.cast.slice(0, 20).map((person, personIndex) => {
                    const photo = person?.profile_path
                      ? buildImg(person.profile_path, "w342")
                      : null;
                    return (
                      <SwiperSlide key={person?.id ?? person?.credit_id ?? person?.name}>
                        <Link
                          href={`/details/person/${person.id}`}
                          className="block group relative bg-zinc-900 rounded-card overflow-hidden shadow-md lg:hover:shadow-yellow-900/20 transition-all duration-300"
                        >
                          <div className="aspect-[2/3] overflow-hidden relative">
                            {photo ? (
                              <OptimizedImage
                                src={photo}
                                alt={person?.name || ""}
                                {...detailsRowImageLoading(personIndex)}
                                className="w-full h-full object-cover transition-transform duration-500 ease-out sv-crisp-zoom [--sv-zoom:1.1] group-hover:scale-100 grayscale-[15%] group-hover:grayscale-0"
                              />
                            ) : (
                              <div className="w-full h-full bg-neutral-800 flex items-center justify-center text-neutral-500 transition-colors duration-500 group-hover:bg-neutral-700">
                                <Users className="h-10 w-10" />
                              </div>
                            )}

                            <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/10 to-transparent opacity-80 transition-opacity duration-500 group-hover:opacity-100" />

                            <div className="absolute bottom-0 left-0 right-0 p-3 pb-4 transition-transform duration-500 ease-out translate-y-2 group-hover:translate-y-0">
                              <p className="text-white font-extrabold text-[11px] sm:text-xs leading-tight line-clamp-1 drop-shadow-sm">
                                {person?.name}
                              </p>
                              {person?.character && (
                                <p className="mt-0.5 text-zinc-300 group-hover:text-yellow-400 text-[9px] sm:text-[10px] font-semibold leading-tight line-clamp-1 transition-colors duration-300 drop-shadow-sm">
                                  {person.character}
                                </p>
                              )}
                            </div>
                          </div>
                        </Link>
                      </SwiperSlide>
                    );
                  })}
                </DetailsArrowCarousel>
              </motion.section>
            )}

            {/* Títulos similares */}
            {recommendations?.length > 0 && (
              <motion.section
                initial={restoredFromHistory ? false : { opacity: 0, y: 15 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-15px" }}
                transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                className="sv-drawer-section space-y-4"
              >
                <h3 className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  <MonitorPlay className="h-4 w-4" aria-hidden="true" />
                  {tr("Títulos similares")}
                </h3>
                <DetailsArrowCarousel
                  {...MODAL_ARROW_PROPS}
                  spaceBetween={12}
                  slidesPerView={1.3}
                  breakpointsBase="container"
                  breakpoints={{
                    460: { slidesPerView: 2, spaceBetween: 12 },
                    640: { slidesPerView: 2.4, spaceBetween: 14 },
                    840: { slidesPerView: 3, spaceBetween: 16 },
                  }}
                  className="!overflow-visible pb-2"
                >
                  {/* Orden aún sin decidir: huecos del mismo tamaño. */}
                  {recommendations.slice(0, 14).map((rec, index) =>
                    recommendationsPending ? (
                      <SwiperSlide key={`pending-${index}`} aria-hidden="true">
                        <div className="aspect-video w-full rounded-card bg-neutral-800 shadow-md" />
                      </SwiperSlide>
                    ) : (
                      <SwiperSlide key={`${getMediaTypeForItem(rec)}-${rec?.id}`}>
                        <SimilarBackdrop rec={rec} onOpen={openDetailModal} />
                      </SwiperSlide>
                    ),
                  )}
                </DetailsArrowCarousel>
              </motion.section>
            )}

            {/* Sentimientos de la comunidad (pros / cons) */}
            {hasSentiment && (
              <motion.section
                initial={restoredFromHistory ? false : { opacity: 0, y: 15 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-15px" }}
                transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                className="sv-drawer-section space-y-4"
              >
                <h3 className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  {tr("Sentimientos de la comunidad")}
                </h3>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {/* MISMAS TARJETAS QUE EN LA FICHA (`DetailsClient`, sección
                      "Análisis de sentimientos"): solo TINTE de color, sin
                      contorno y sin cristal propio.
                      - El borde se va porque dibujaba un canto por columna y el
                        bloque dejaba de leerse como una superficie continua.
                      - El `backdrop-blur` propio también: el cristal lo pone la
                        superficie de debajo (allí el panel de sección, aquí el
                        del modal con su capa hermana de desenfoque). Repetirlo
                        por tarjeta es lo que en la ficha se retiró por añadir un
                        canto luminoso a cada una.
                      - El tinte sube a `/15` con una parada intermedia, que es
                        lo que compensa el cristal que ya no aporta la tarjeta. */}
                  {sentiment.pros?.length > 0 && (
                    <div className="relative isolate overflow-hidden rounded-card p-5 bg-gradient-to-br from-emerald-500/15 via-emerald-500/[0.04] to-transparent">
                      <div className="mb-4 flex items-center gap-3">
                        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500 text-white shadow-lg shadow-emerald-500/20">
                          <ThumbsUp className="h-4 w-4" />
                        </div>
                        <span className="font-bold tracking-wide text-emerald-100">
                          {tr("Positivo")}
                        </span>
                      </div>
                      <ul className="space-y-3">
                        {sentiment.pros.map((s, i) => (
                          <li
                            key={i}
                            className="flex items-start gap-3 text-sm leading-relaxed text-zinc-300"
                          >
                            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.6)]" />
                            <span>{s}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {sentiment.cons?.length > 0 && (
                    <div className="relative isolate overflow-hidden rounded-card p-5 bg-gradient-to-br from-rose-500/15 via-rose-500/[0.04] to-transparent">
                      <div className="mb-4 flex items-center gap-3">
                        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-500 text-white shadow-lg shadow-rose-500/20">
                          <ThumbsDown className="h-4 w-4" />
                        </div>
                        <span className="font-bold tracking-wide text-rose-100">
                          {tr("Negativo")}
                        </span>
                      </div>
                      <ul className="space-y-3">
                        {sentiment.cons.map((s, i) => (
                          <li
                            key={i}
                            className="flex items-start gap-3 text-sm leading-relaxed text-zinc-300"
                          >
                            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.6)]" />
                            <span>{s}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </motion.section>
            )}

            {/* Temporadas: la misma fila que la ficha completa, con su vista
                por defecto según el número de temporadas (ver
                `computeDefaultSeasonsView`). Cada temporada abre su panel. */}
            {showSeasonsSection && (
              <motion.div
                initial={restoredFromHistory ? false : { opacity: 0, y: 15 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-15px" }}
                transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                className="sv-drawer-section pb-4"
              >
                <SeasonsSection items={seasonCardItems} modalLayout />
              </motion.div>
            )}
            </>
            )}

            {/* Todo lo que va por debajo de los botones en la ficha de
                TELÉFONO: menú de secciones y secciones, igual que la vista
                móvil de DetailsClient. */}
            {mobileDetails && phoneSectionsReady && (
              <SectionSheetMaxWidth.Provider value={panelWidth}>
                <PhoneDetailsSections
                  item={item}
                  data={data}
                  mediaType={mediaType}
                  title={title}
                  scrollContainerRef={scrollContainerRef}
                  requestedSection={requestedPhoneSection}
                  onSectionRequestHandled={setRequestedPhoneSection}
                  onOpenTitle={(rec) => openDetailModal?.(rec)}
                  onOpenPerson={(person) =>
                    openDetailModal?.({ media_type: "person", id: person.id, name: person.name }, { drill: true })
                  }
                  onOpenSeason={(seasonNumber) =>
                    openDetailModal?.({ media_type: "season", id: item?.id, showId: item?.id, seasonNumber }, { drill: true })
                  }
                  episodesWatched={episodesWatched}
                  imdbId={data.imdbId}
                  canLikeComments={ratingActionConnected}
                  onArtworkSelection={applyArtworkSelection}
                  soundtrack={{
                    query: soundtrackSearchQuery,
                    tracks: soundtrackTracks,
                    loading: soundtrackLoading,
                    error: soundtrackError,
                    spotifyUrl: soundtrackSpotifyUrl,
                    // La sección pide las pistas la primera vez que se pinta: sin
                    // esto solo se cargarían al abrir el modal de soundtrack, y
                    // aquí se ven en la propia ficha.
                    onEnsureLoaded: loadSoundtrack,
                    onOpen: (trackId) => {
                      setSoundtrackInitialTrackId(trackId || null);
                      setSoundtrackOpen(true);
                      void loadSoundtrack();
                    },
                  }}
                />
              </SectionSheetMaxWidth.Provider>
            )}
          </div>
          </div>
        </div>
      </motion.div>

      {portaledModalLayer}
    </div>
  );
}
