// src/components/DetailsClient.jsx
// ---------------------------------------------------------------------------
// Componente principal de detalle de pelicula/serie.
// Renderiza toda la pagina de detalle: poster, backdrop, metadatos,
// puntuaciones (TMDb, Trakt, IMDb, RT, Metacritic), gestion de listas,
// episodios, temporadas, colecciones, comentarios, cast, recomendaciones,
// integracion con Trakt (watched, rewatch, plays) y Plex.
// ---------------------------------------------------------------------------
"use client";

import AdSlot from "@/components/billing/AdSlot";
import OptimizedImage from "@/components/OptimizedImage";
import { CoverLayer, ProgressiveCover } from "@/components/details/CoverCrossfade";
// Premios y encabezados de sección viven en `@/components/details`: la ficha de
// TELÉFONO del DetailModal muestra las MISMAS secciones y no puede partir de
// una copia, o se separarían al primer retoque.
import AwardCard, {
  flattenAwardItems,
  sortAwardItemsForDisplay,
} from "@/components/details/AwardCard";
import SectionTitle from "@/components/details/SectionTitle";
import { createValueStore } from "@/lib/details/valueStore";
import useDeferredBelowHero from "@/lib/details/useDeferredBelowHero";
import {
  FollowingActivityModal,
  hasFollowingActivity,
  useFollowingActivityState,
} from "@/components/details/FollowingActivity";
import TilesLayoutFlip from "@/components/details/TilesLayoutFlip";
import Avatar from "@/components/ui/Avatar";
// -- Hooks de React --
import {
  useRef,
  useState,
  useEffect,
  useLayoutEffect,
  useMemo,
  useCallback,
  useTransition,
  useSyncExternalStore,
} from "react";
import { createPortal, preload } from "react-dom";

const TITLE_LISTS_PAGE_SIZE = 12;

// -- Navegacion de Next.js --
import { useRouter } from "@/lib/offline/useOfflineRouter";

// -- Carrusel Swiper --
import { Swiper, SwiperSlide } from "swiper/react";
import "swiper/swiper-bundle.css";
// Carrusel con flechas COMPARTIDO (mismo componente que usa DetailModal).
import DetailsArrowCarousel from "@/components/details/DetailsArrowCarousel";
import StreamingProviderLogo from "@/components/details/StreamingProviderLogo";

// -- Animaciones con Framer Motion --
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";

// -- Componentes internos del proyecto --
import EpisodeRatingsModal from "@/components/details/EpisodeRatingsModal";
import {
  fetchArtworkOverride,
  fetchCommunityArtwork,
  forgetCommunityArtwork,
  readArtworkPreference,
  readPersistedArtworkOverride,
  rememberCommunityCardArtwork,
  resolveCachedArtworkOverride,
  retractOwnArtworkVotes,
  saveArtworkOverride,
  saveArtworkOverrides,
  shouldSkipRemoteArtwork,
  subscribeCommunityArtwork,
  withoutArtworkVotes,
  writeArtworkPreference,
} from "@/lib/artworkApi";
import Link from "next/link";
import { isDetailsSequenceTransitionActive } from "@/lib/navigation/detailsSequenceTransition";
import { getWarmedSequenceBackdrop } from "@/lib/navigation/detailsSequenceWarmup";
import {
  PEEK_HANDOFF_PART_ATTR,
  PEEK_HANDOFF_PENDING_ATTR,
  PEEK_HANDOFF_READY_ATTR,
  isPeekHandoffTarget,
} from "@/lib/navigation/peekHandoff";
import { isDetailsTapShellTarget } from "@/lib/navigation/detailsTapShell";
import DetailsSequenceNav from "@/components/details/DetailsSequenceNav";

// Componentes de animacion reutilizables para secciones con entrada animada
import {
  AnimatedSection,
  DetailsStaticMotionProvider,
  FadeIn,
  ScaleIn,
  StaggerContainer,
  StaggerItem,
} from "@/components/details/AnimatedSection";
import RecommendationHoverIndicator from "@/components/details/RecommendationHoverIndicator";
import {
  restoredValue,
  useDetailsSnapshot,
  useRestorableEffect,
  useRestorableLayoutEffect,
  useSnapshotValues,
} from "@/lib/details/detailsBackSnapshot";

// -- Iconos de Lucide React usados en todo el componente --
import {
  CalendarIcon,
  ClockIcon,
  FilmIcon,
  StarIcon,
  MessageSquareIcon,
  BadgeDollarSignIcon,
  ImageIcon,
  ImageOff,
  Heart,
  BookmarkPlus,
  BookmarkMinus,
  Loader2,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  MonitorPlay,
  TrendingUp,
  Layers,
  Users,
  UsersRound,
  Link2,
  Building2,
  MapPin,
  Award,
  ListVideo,
  Check,
  X,
  Plus,
  Search,
  RotateCcw,
  Play,
  Music2,
  ThumbsUp,
  ThumbsDown,
  Sparkles,
  Eye,
  LibraryBig,
  MessageSquare,
  Trophy,
} from "lucide-react";

// Boton con efecto liquido para acciones principales
import LiquidButton from "@/components/LiquidButton";

// -- Autenticacion y APIs de cuenta (TMDb) --
import { useAuth } from "@/context/AuthContext";
import TraktCommentCard from "@/components/details/TraktCommentCard";
import DetailsSectionSheets, {
  hasSectionSheet,
  openSectionSheet,
} from "@/components/details/sectionSheet/DetailsSectionSheets";
import { getSoundtrackSourceBadge } from "@/lib/details/soundtrackSource";
import {
  titleStateKey,
  useViewerTitleStates,
} from "@/components/social/useViewerTitleStates";
import { mergeOwnedComments } from "@/lib/details/detailActionState";
import LiquidGlassOpticalLayers from "@/components/ui/LiquidGlassOpticalLayers";
import CommentFilterBar from "@/components/details/CommentFilterBar";
import {
  cachedCommentsResponse,
  commentsPageFromResponse,
  prefetchOtherCommentFilters,
  readCommentsPage,
  writeCommentsPage,
} from "@/lib/details/commentsPageCache";
import {
  DEFAULT_COMMENT_TAB,
  commentFiltersKey,
  normalizeCommentFilters,
} from "@/lib/details/commentFilters";
import {
  LIQUID_GLASS_BAR,
  LIQUID_GLASS_CARD,
  LIQUID_GLASS_ELEVATION,
  LIQUID_GLASS_HOST,
  LIQUID_GLASS_PANEL,
} from "@/lib/ui/liquidGlass";
import { getLocalInProgress } from "@/lib/api/progressClient";
import {
  getImages,
  getVideos,
  getMediaAccountStates,
  markAsFavorite,
  markInWatchlist,
  getExternalIds,
} from "@/lib/api/tmdb";
import { fetchOmdbByImdb } from "@/lib/api/omdb"; // Datos extra de OMDb (RT, MC, premios)
import { useOfflineTitle } from "@/lib/offline/useOfflineTitle";
import { cacheAddRating, cacheRemoveRating } from "@/lib/userLists/optimisticListCache";
import { fetchImdbRatingByImdb } from "@/lib/api/imdbRatings";
import { fetchTmdbAwards } from "@/lib/api/tmdbAwards";
import { formatDashboardAwards } from "@/lib/details/awardsText";
import StarRating from "./StarRating"; // Componente de puntuacion con estrellas
import TraktWatchedControl from "@/components/trakt/TraktWatchedControl"; // Boton de marcar visto en Trakt
import TraktWatchedModal from "@/components/trakt/TraktWatchedModal"; // Modal de historial de visionados
import TraktEpisodesWatchedModal from "@/components/trakt/TraktEpisodesWatchedModal"; // Modal de episodios vistos
import { useTraktEpisodesWatched } from "@/lib/hooks/useTraktEpisodesWatched";
import { useSharedGlassBlur } from "@/lib/hooks/useSharedGlassBlur";
import { useMediaQuery } from "@/lib/hooks/useMediaQuery";
import { linksWithoutVisibleScores, visibleScoreSources } from "@/lib/details/scoreboardLinks";
import { SHARED_CHIP_GLASS_BLUR, SHARED_GLASS_FULL_FILTER } from "@/lib/ui/sharedGlassBlur";
import { statusRetryDelay } from "@/lib/trakt/statusRetry";
// -- API client de Trakt: estado, visionados, ratings, comentarios, listas, temporadas --
import {
  traktGetItemStatus,
  traktSetWatched,
  traktAddWatchPlay,
  traktUpdateWatchPlay,
  traktRemoveWatchPlay,
  traktGetComments,
  traktGetMyComments,
  traktAddComment,
  traktUpdateComment,
  traktDeleteComment,
  traktGetSentiments,
  traktGetLists,
  traktGetShowSeasons,
  traktGetScoreboard,
  traktGetStats,
  traktSetRating,
  invalidateTraktGetCache,
} from "@/lib/api/traktClient";

// Menu lateral/sticky de navegacion por secciones
import DetailsSectionMenu from "./DetailsSectionMenu";
import {
  DETAILS_STICKY_TOP_DESKTOP,
  DETAILS_STICKY_TOP_MOBILE,
  useSafeTopPx,
} from "@/hooks/useDetailsStickyTop";

// Cache de datos OMDb en localStorage para evitar peticiones repetidas
import {
  pickFresherImdbScore,
  readOmdbCache,
  writeOmdbCache,
  extractOmdbExtraScores,
  extractOmdbImdbScore,
} from "@/lib/details/omdbCache";
import {
  buildCastDataForUI,
  formatCreditNames,
  getMovieDirectorsFromCrew,
  normalizeCastFromTmdb,
} from "@/lib/details/cast";

// -- Utilidades de imagenes TMDb: seleccion inteligente de poster/backdrop --
import {
  mergeUniqueImages,
  buildOriginalImageUrl,
  preloadTmdb,
  pickLadderPoster,
  pickLadderBackdrop,
  pickMobileNeutralPoster,
  isLanguageNeutralImage,
  pickHeroBackdropPath,
  pickBestBackdropByLangResVotes,
  pickBestBackdropTVNeutralFirst,
} from "@/lib/details/tmdbImages";
import { tmdbImageLanguages } from "@/lib/tmdb/imageLanguageLadder";
import {
  getTitleLogos,
  HERO_LOGO_LANGS,
} from "@/lib/dashboard/media";

// -- Funciones de formato: numeros, fechas, HTML, conteos --
import {
  slugifyForSeriesGraph,
  formatDateEs,
  formatVoteCount,
  formatCountShort,
  stripHtml,
  sumCount,
  translateGenre,
} from "@/lib/details/formatters";

// -- Gestion de listas de usuario en el backend propio (CRUD) --
// Migrado desde TMDb v3: "Mis Listas" ahora vive en nuestro backend/BBDD, igual
// que la página /lists. La auth va por cookie de sesión del backend (no TMDb),
// por eso ya no se pasan apiKey/sessionId.
import {
  fetchUserLists as backendFetchUserLists,
  createUserList as backendCreateUserList,
  addMovieToList as backendAddMovieToList,
  removeMovieFromList as backendRemoveMovieFromList,
} from "@/lib/api/backendLists";

// -- Utilidades de video: filtrado, ranking, URLs de embed/thumbnail --
import {
  uniqBy,
  isPlayableVideo,
  videoExternalUrl,
  videoEmbedUrl,
  videoThumbUrl,
  rankVideo,
  pickPreferredVideo,
} from "@/lib/details/videos";
import { getSeriesGraphSeasonAverages } from "@/lib/details/seriesGraphRatings";
import { seasonStructuresAlign } from "@/lib/details/episodeRatingsStructure";

// -- Componentes atomicos para la UI de detalle --
import {
  VisualMetaCard,
  MetaItem,
  ScoreBadge,
  StatChip,
  DetailsTabsMenu,
} from "@/components/details/DetailAtoms";
// Sección de pestañas (Detalles/Producción/Sinopsis/Premios) compartida con la
// ficha rápida del dashboard (DetailModal) para que rendericen las MISMAS tarjetas.
import DetailsInfoTabs from "@/components/details/DetailsInfoTabs";
import { ActionShareButton, ScoreboardTile, UnifiedRateButton } from "@/components/details/DetailHeaderBits";
import DetailsScoreboardPanel, { ScoreboardPill } from "@/components/details/DetailsScoreboardPanel";
import {
  MOBILE_SCOREBOARD_ENTRY_ANIMATION,
  MOBILE_STATS_REVEAL_BASE,
  MobileHeroCover,
  DETAILS_MOBILE_COVER_PROPS,
  useMobileDetailsHero,
} from "@/components/details/MobileDetailsHero";
import useRatingLinks, { useRatingScores } from "@/lib/details/useRatingLinks";
import { audienceScoreBadge } from "@/lib/details/ratingScores";
import { letterboxdScoreBadge } from "@/lib/details/letterboxdScore";
import { buildShareCardPayload } from "@/lib/details/shareCard";
import {
  buildTmdbHref,
  buildTraktHref,
  buildImdbHref,
} from "@/lib/details/ratingLinks";
// Fila de botones de acción principal (tráiler, favorito, pendiente, puntuar,
// listas, reseñas, soundtrack…): componente PRESENTACIONAL compartido con la
// ficha rápida del dashboard (DetailModal) para que la fila sea IDÉNTICA.
import DetailActionsRow, { DETAIL_ACTION_DESKTOP_SIZE_CLASS } from "@/components/details/DetailActionsRow";


// -- Modales del componente --
import AddToListModal from "@/components/details/AddToListModal";
import VideoModal from "@/components/details/VideoModal";
import SoundtrackModal from "@/components/details/SoundtrackModal";
import useAmbientSoundtrack from "@/lib/details/useAmbientSoundtrack";
import { isSoundtrackAutoplayOn, withSoundtrackAutoplay } from "@/lib/soundtrack/autoplayPreference";
import { getPhoneScores, phoneScoresFor } from "@/lib/ui/phoneScoreboardScores";
import {
  getSoundtrackFeedback,
  SOUNDTRACK_EXCLUDE_PARAM,
  trackCollectionKeys,
  withSoundtrackFeedback,
} from "@/lib/soundtrack/soundtrackFeedback";
import TraktCommentModal from "@/components/details/TraktCommentModal";
import PosterStack from "@/components/details/PosterStack";
import ExternalLinksModal from "@/components/details/ExternalLinksModal";
import SeasonsSection from "@/components/details/SeasonsSection";
import { buildArtworkSheetTabs } from "@/lib/details/artworkSheetTabs";
import CardPosterImage from "@/components/CardPosterImage";
import {
  animateArtworkRowHeight,
  artworkImagesReady,
  createControlsFlip,
  fadeOutArtworkRow,
  placeTabPill,
  playArtworkRowEntrance,
  preloadArtworkImages,
} from "@/lib/details/artworkRowTransition";
import {
  DETAILS_GALLERY_BACKDROP_SIZES,
  DETAILS_GALLERY_POSTER_SIZES,
  DETAILS_POSTER_ROW_SIZES,
  detailsRowImageLoading,
  tmdbSrcSet,
} from "@/lib/tmdb/imageSrcSet";
import { pickExternalIds, withTitleExternalLinks } from "@/lib/details/titleExternalLinks";
import StreamingHoverOverlay from "@/components/details/StreamingHoverOverlay";
import DetailsMetaGenresRow, {
  getStatusLabel,
  getStatusBadgeClass,
} from "@/components/details/DetailsMetaGenresRow";
import { pickPrimaryProvider } from "@/lib/streaming/platformWordmark";
import { sendEmbeddedDetailsAction } from "@/lib/navigation/embeddedDetails";
import {
  createPlatformItem,
  dedupeStreamingProviders,
} from "@/lib/streaming/providers";
import {
  createCinemaPlatformItems,
  resolveCinemaStatus,
} from "@/lib/streaming/cinema";
import { fetchStreamingAvailability } from "@/lib/streaming/streamingClient";
import { useEnglishPosterItems } from "@/lib/tmdb/useEnglishPosterItems";
import { useLadderListPreviews } from "@/lib/lists/useLadderListPreviews";
import ListCountPills from "@/components/lists/ListCountPills";


// ---------------------------------------------------------------------------
// CONSTANTES GLOBALES
// ---------------------------------------------------------------------------

// Tarjetas de la fila Recomendaciones (la vista lateral muestra todas).
const RECOMMENDATIONS_ROW_LIMIT = 30;
// Capas del cristal compartido de la columna de info (app de Android): ver
// useSharedGlassBlur y SHARED_GLASS_FULL_FILTER.
const SHARED_GLASS_LAYER_OPTIONS = {
  filter: SHARED_GLASS_FULL_FILTER,
  exact: true,
  group: "full",
};
const SHARED_CHIP_GLASS_LAYER_OPTIONS = {
  selector: '[class*="backdrop-blur-[6px]"]',
  blur: SHARED_CHIP_GLASS_BLUR,
  exact: true,
  group: "chip",
};

// Clave de API de TMDb inyectada como variable de entorno publica
const TMDB_API_KEY = process.env.NEXT_PUBLIC_TMDB_API_KEY;

// `src`, `srcSet` y `sizes` de una tarjeta de «Portadas y fondos». Los usan la
// tarjeta y su precarga: tienen que ser los mismos para que el navegador elija
// el mismo candidato y la tarjeta lo encuentre ya descargado.
function artworkCardImage({ isPoster, isLogoTab, size }, filePath) {
  return {
    src: `https://image.tmdb.org/t/p/${size}${filePath}`,
    srcSet: isPoster
      ? tmdbSrcSet(filePath, "poster")
      : isLogoTab
        ? `https://image.tmdb.org/t/p/w185${filePath} 185w, https://image.tmdb.org/t/p/w500${filePath} 500w, https://image.tmdb.org/t/p/original${filePath} 1000w`
        : tmdbSrcSet(filePath, "backdrop"),
    sizes: isPoster
      ? DETAILS_GALLERY_POSTER_SIZES
      : isLogoTab
        ? "(max-width: 640px) 50vw, (max-width: 1024px) 30vw, 240px"
        : DETAILS_GALLERY_BACKDROP_SIZES,
  };
}

// Fila de «Portadas y fondos» con relevo suave. Al cambiar de tipo de imagen o
// de filtro (`identity`), la fila que se ve se queda hasta que la nueva tiene
// sus primeras imágenes descargadas y decodificadas (`preloadImages`, con el
// mismo `srcset` que la tarjeta: ver `artworkCardImage`); entonces se apaga y
// la nueva entra en cascada, sin esqueletos ni tarjetas en negro. El esqueleto
// solo sale la primera vez, cuando aún no hay ninguna fila que enseñar.
//
// La fila que se ve es estado de ESTE componente y no de DetailsClient: el
// relevo vuelve a pintar solo la fila (con la ficha entera eran ~70 ms de
// render en mitad de la animación). `render(selection, tab, stale)` pinta la
// fila con la ficha; mientras `stale`, la anterior, sin poder pulsarla (sus
// tarjetas son de otro tipo de imagen).
function ArtworkRowSwap({
  identity,
  selection,
  tab,
  imagesLoading,
  ready,
  onReady,
  rowRef,
  preloadImages,
  render,
}) {
  const [shown, setShown] = useState(null);
  // Durante la entrada solo se montan las tarjetas que se ven (y unas pocas
  // más): montar las 100-140 de golpe eran ~70 ms de render y estilos en
  // mitad del relevo. El resto, al terminar la entrada.
  const [mountLimit, setMountLimit] = useState(null);
  const entranceRef = useRef(null);
  const latestRef = useRef(null);
  // Va ANTES del efecto de abajo (los efectos corren en orden): ese lee los
  // datos de este render sin depender de ellos.
  useEffect(() => {
    latestRef.current = { identity, selection, tab, ready, shown, onReady, preloadImages };
  });

  // SOLO cuando cambia QUÉ imágenes hay, nunca al elegir una: elegir la
  // reordena (animación FLIP de DetailsClient) con la fila ya a la vista.
  useEffect(() => {
    if (typeof window === "undefined" || imagesLoading) return undefined;
    const latest = latestRef.current;
    const target = { identity: latest.identity, selection: latest.selection, tab: latest.tab };
    const images = latest.preloadImages(target.selection);

    let cancelled = false;
    const commit = async () => {
      const row = rowRef.current;
      const current = latestRef.current;
      // Primera fila (o vuelta atrás con la fila restaurada), o la misma que
      // ya se ve (p. ej. al volver a la pestaña antes del relevo): sin
      // transición.
      if (!current.ready || !row || current.shown?.identity === target.identity) {
        row?.getAnimations?.().forEach((animation) => animation.cancel());
        setMountLimit(null);
        setShown(target);
        if (!current.ready) current.onReady();
        return;
      }
      const fromHeight = row.getBoundingClientRect().height;
      await fadeOutArtworkRow(row);
      if (cancelled) return;
      entranceRef.current = { identity: target.identity, fromHeight };
      setMountLimit(images.length + 4);
      setShown(target);
    };

    if (!images.length || artworkImagesReady(images)) {
      commit();
    } else {
      preloadArtworkImages(images).then(() => {
        if (!cancelled) commit();
      });
    }
    return () => {
      cancelled = true;
    };
  }, [imagesLoading, identity, rowRef]);

  const stale = ready && !!shown && shown.identity !== identity;

  // Si la nueva tarda (red lenta), la anterior se atenúa: la pestaña ya
  // cambió y así se ve que está cargando. Con WAAPI, como el apagado que la
  // sigue, para que una transición CSS no se cruce con él.
  useEffect(() => {
    if (!stale) return undefined;
    const row = rowRef.current;
    if (!row?.animate) return undefined;
    const timer = setTimeout(() => {
      row.animate([{ opacity: 0.55 }], { duration: 260, easing: "ease-out", fill: "forwards" });
    }, 180);
    return () => clearTimeout(timer);
  }, [stale, rowRef]);

  // Entrada de la fila nueva, ya en el DOM y antes de pintarla: cascada de
  // tarjetas y alto animado (póster ↔ apaisada). La entrada cancela antes el
  // apagado de la fila; el alto, después.
  useLayoutEffect(() => {
    const entrance = entranceRef.current;
    if (!entrance || stale || entrance.identity !== shown?.identity) return;
    entranceRef.current = null;
    const row = rowRef.current;
    if (!row) return;
    // Sin `swiper.update()`: Swiper ya se recoloca al montar o al cambiar sus
    // diapositivas, y aquí solo añadiría otro layout forzado de la ficha.
    const toHeight = row.getBoundingClientRect().height;
    playArtworkRowEntrance(row, row.querySelectorAll("[data-artwork-path]"));
    animateArtworkRowHeight(row, entrance.fromHeight, toHeight);
  }, [shown, stale, rowRef]);

  useEffect(() => {
    if (mountLimit == null) return undefined;
    const timer = setTimeout(() => setMountLimit(null), 700);
    return () => clearTimeout(timer);
  }, [mountLimit, shown]);

  return render(
    stale ? shown.selection : selection,
    stale ? shown.tab : tab,
    stale,
    stale ? null : mountLimit,
  );
}
const SOUNDTRACK_ALGORITHM_VERSION = "soundtrack-ranking-v47";
const EMPTY_SOUNDTRACK_TRACKS = [];
const DETAILS_ROUTE_TRANSITION_KEY = "showverse:details-route-transition";

// Cache en memoria para el scoreboard publico (evita refetches durante la sesion)
const PUBLIC_SCORE_CACHE = new Map(); // clave -> { ts, data }
const TTL = 1000 * 60 * 5; // Tiempo de vida del cache: 5 minutos

// Revelado por posición del bloque secundario en móvil (marcador + pestañas).
// `visibility` evita pintar o interactuar antes del umbral. La entrada se
// aplica a los hijos: el envoltorio medido por el hero permanece estable.
//
// El estado visual lo lleva el atributo `data-mobile-reveal`, que la cabecera
// compartida (`useMobileDetailsHero`, details/MobileDetailsHero) escribe
// DIRECTAMENTE en el DOM en el mismo evento de scroll; las variantes
// `data-[mobile-reveal=hidden]` de MOBILE_REVEAL_BASE lo convierten en oculto.
// (Van como utilidades y no como regla suelta en globals.css: allí el
// compilador de CSS de Next la descartaba y el marcador salía siempre visible.) Antes dependía solo de un setState: cada cruce re-renderizaba
// esta ficha entera y, en la PWA de móviles modestos, el marcador tardaba en
// irse. La regla CSS además anula las transiciones de los descendientes
// mientras está oculto: `visibility` es animable y los botones de plataformas
// y compartir (`transition-all duration-300`) la heredaban animada, así que
// seguían visibles 300 ms después que el panel.
const MOBILE_REVEAL_BASE =
  "transform-gpu max-sm:data-[mobile-reveal=hidden]:invisible max-sm:data-[mobile-reveal=hidden]:pointer-events-none max-sm:data-[mobile-reveal=hidden]:**:!transition-none";

// Solo desplazamiento: la opacidad de un ancestro apagaría el cristal de
// botones y tarjetas. Sin retardo ni transform residual al acabar, y sin
// animar el propio contenedor que utiliza el cálculo del revelado.
const MOBILE_SECONDARY_REVEAL_ANIMATION =
  "max-sm:motion-safe:data-[mobile-reveal=shown]:*:animate-sv-mobile-secondary-reveal";

// FILA DE ACCIONES CON BARRA DE PROGRESO («Viendo»). Espera al primer scroll,
// pero con SU PROPIA señal: se revela en cuanto ELLA asoma por encima del
// navbar inferior. Antes compartía la del marcador, cuyo centinela está más
// abajo, y no aparecía hasta llevar ~130px de scroll aunque ya estuviera a la
// vista desde los ~60. Al revelarse entra con la misma cascada que sin
// progreso (`sv-mobile-actions-scroll-reveal` en globals.css), no de golpe.
const MOBILE_ACTIONS_REVEAL_ATTR = "data-mobile-actions-reveal";
const MOBILE_ACTIONS_REVEAL_BASE =
  "sv-mobile-actions-scroll-reveal transform-gpu max-sm:data-[mobile-actions-reveal=hidden]:invisible max-sm:data-[mobile-actions-reveal=hidden]:pointer-events-none max-sm:data-[mobile-actions-reveal=hidden]:**:!transition-none";

// Aparición animada del marcador al revelarse. Se reproduce cada vez
// que el atributo pasa a "shown", como las secciones de los dashboards.
const MOBILE_SCOREBOARD_REVEAL_ANIMATION =
  "max-sm:motion-safe:data-[mobile-reveal=shown]:*:animate-sv-mobile-scoreboard-reveal max-sm:*:[animation-duration:280ms]";

// Umbral mínimo que evita revelar el bloque antes de que el usuario haya
// abandonado el inicio de la ficha. El cruce visual preciso lo calcula el
// centinela contra el borde superior de la navegación inferior.
const MOBILE_REVEAL_SHOW_AT_PX = 16;

// MÓVIL: margen entre el pie del logo y los botones, entre los botones y el
// marcador compacto y entre este y el navbar inferior (ver `fitCover` en
// details/MobileDetailsHero). El logo se coloca a este margen de los botones:
// su capa va al pie de la portada con `pb-2` (8px) y la fila de botones empieza
// 12px por debajo (el `gap-5` de la columna menos su `-top-2`).
const MOBILE_HERO_FIT_GAP_PX = 20;

// El título del hero mantiene su jerarquía normal cuando cabe en una fila. Si
// no cabe, se compacta un paso medido para compensar la segunda línea sin
// convertirlo en un estilo distinto. La medición se hace con una copia invisible
// sin saltos de línea: el h1 visible sigue usando `text-balance` para repartir
// bien las palabras cuando finalmente se parte.
function DetailsHeroTitle({ children }) {
  const titleRef = useRef(null);
  const measureRef = useRef(null);
  const [isCompact, setIsCompact] = useState(false);

  const syncCompactSize = useCallback(() => {
    const titleNode = titleRef.current;
    const measureNode = measureRef.current;
    if (!titleNode || !measureNode) return;

    const availableWidth = titleNode.getBoundingClientRect().width;
    const naturalWidth = measureNode.getBoundingClientRect().width;
    const nextIsCompact = availableWidth > 0 && naturalWidth > availableWidth;

    setIsCompact((current) =>
      current === nextIsCompact ? current : nextIsCompact,
    );
  }, []);

  useLayoutEffect(() => {
    const titleNode = titleRef.current;
    if (!titleNode) return undefined;

    syncCompactSize();
    const observer = new ResizeObserver(syncCompactSize);
    observer.observe(titleNode);

    let cancelled = false;
    document.fonts?.ready?.then(() => {
      if (!cancelled) syncCompactSize();
    });

    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [children, syncCompactSize]);

  return (
    <h1
      ref={titleRef}
      className={`hidden sm:block font-black leading-[1] tracking-tight text-balance text-white drop-shadow-xl mb-3 ${
        isCompact
          ? "text-[2.125rem] md:text-[2.75rem] lg:text-[3.35rem]"
          : "text-4xl md:text-5xl lg:text-6xl"
      }`}
    >
      {children}
      <span
        ref={measureRef}
        aria-hidden="true"
        className="pointer-events-none absolute invisible whitespace-nowrap text-4xl md:text-5xl lg:text-6xl font-black leading-[1] tracking-tight"
      >
        {children}
      </span>
    </h1>
  );
}

function normalizePlayableVideos(rawVideos) {
  const source = Array.isArray(rawVideos?.results)
    ? rawVideos.results
    : Array.isArray(rawVideos)
      ? rawVideos
      : [];

  const merged = uniqBy(source, (v) => `${v?.site}:${v?.key}`).filter(
    isPlayableVideo,
  );
  merged.sort((a, b) => rankVideo(a) - rankVideo(b));
  return merged;
}

/**
 * Obtiene el scoreboard publico (puntuaciones agregadas de multiples fuentes).
 * Llama al endpoint /api/scoreboard/public con type, id e imdbId.
 */
async function fetchPublicScoreboard({ type, id, imdbId, signal }) {
  const url = `/api/scoreboard/public?type=${encodeURIComponent(type)}&id=${encodeURIComponent(id)}&imdb=${encodeURIComponent(imdbId || "")}`;
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error(`scoreboard ${r.status}`);
  return r.json();
}

/**
 * Ejecuta una promesa con timeout. Si se excede el tiempo, rechaza con error de timeout.
 * @param {Promise} promise - Promesa a ejecutar
 * @param {number} timeoutMs - Tiempo máximo en milisegundos
 * @returns {Promise} - Promesa con timeout
 */
function withTimeout(promise, timeoutMs) {
  return Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error("Timeout")), timeoutMs),
    ),
  ]);
}

function formatRuntimeMinutes(minutes) {
  const total = Number(minutes);
  if (!Number.isFinite(total) || total <= 0) return null;
  const rounded = Math.round(total);
  const hours = Math.floor(rounded / 60);
  const mins = rounded % 60;
  if (hours <= 0) return `${mins}m`;
  if (mins <= 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
}

function getEpisodeRuntimeValues(data) {
  const episodeRuntimes = Array.isArray(data?.episode_run_time)
    ? data.episode_run_time
        .map((value) => Number(value))
        .filter((value) => Number.isFinite(value) && value > 0)
    : [];

  return [...new Set(episodeRuntimes)].sort((a, b) => a - b);
}

function formatEpisodeRuntime(data) {
  const uniqueRuntimes = getEpisodeRuntimeValues(data);

  if (uniqueRuntimes.length === 1) {
    const value = formatRuntimeMinutes(uniqueRuntimes[0]);
    return value;
  }

  if (uniqueRuntimes.length > 1) {
    const min = formatRuntimeMinutes(uniqueRuntimes[0]);
    const max = formatRuntimeMinutes(uniqueRuntimes[uniqueRuntimes.length - 1]);
    return min && max ? `${min}-${max}` : null;
  }

  const lastEpisodeRuntime = formatRuntimeMinutes(
    data?.last_episode_to_air?.runtime,
  );
  return lastEpisodeRuntime;
}

function formatEpisodeRuntimePerEpisode(data) {
  const uniqueRuntimes = getEpisodeRuntimeValues(data);
  const formatMinutes = (value) => {
    const total = Number(value);
    return Number.isFinite(total) && total > 0
      ? `${Math.round(total)} min`
      : null;
  };

  if (uniqueRuntimes.length === 1) {
    const value = formatMinutes(uniqueRuntimes[0]);
    return value;
  }

  if (uniqueRuntimes.length > 1) {
    const min = formatMinutes(uniqueRuntimes[0]);
    const max = formatMinutes(uniqueRuntimes[uniqueRuntimes.length - 1]);
    return min && max ? `${min}-${max}` : null;
  }

  const lastEpisodeRuntime = formatMinutes(
    data?.last_episode_to_air?.runtime,
  );
  return lastEpisodeRuntime;
}

function hasResolvedTraktBootstrap(value) {
  if (!value || typeof value.connected !== "boolean") return false;
  if (value.connected === false) return true;
  return !value.error;
}

function hasMeaningfulTraktSnapshot(value) {
  if (!value || typeof value !== "object") return false;

  return (
    !!value.found ||
    !!value.watched ||
    Number(value.plays || 0) > 0 ||
    !!value.lastWatchedAt ||
    (Array.isArray(value.history) && value.history.length > 0)
  );
}

function isDegradedTraktPayload(value) {
  if (!value || typeof value !== "object") return false;
  return value.degraded === true || (!!value.error && value.found !== true);
}

function shouldPreservePreviousTraktStatus(nextValue, prevValue) {
  if (!isDegradedTraktPayload(nextValue)) return false;
  if (nextValue.connected === false) return false;
  return hasMeaningfulTraktSnapshot(prevValue);
}

function normalizeTraktHistoryEntries(history = []) {
  const arr = Array.isArray(history) ? history : [];
  return arr
    .map((entry) => {
      const id = entry?.id ?? entry?.historyId ?? entry?.history_id ?? null;
      const watchedAt =
        entry?.watched_at ?? entry?.watchedAt ?? entry?.watchedAtIso ?? null;
      if (!id || !watchedAt) return null;
      return {
        ...entry,
        id,
        watched_at: watchedAt,
        watchedAt,
      };
    })
    .filter(Boolean)
    .sort((a, b) => {
      const ta = new Date(a?.watched_at || 0).getTime();
      const tb = new Date(b?.watched_at || 0).getTime();
      return (Number.isFinite(tb) ? tb : 0) - (Number.isFinite(ta) ? ta : 0);
    });
}

function buildTraktStateFromHistory(value) {
  const history = normalizeTraktHistoryEntries(value?.history);
  const historyCount = history.length;
  const hasHistory = historyCount > 0;
  const basePlays = Math.max(0, Number(value?.plays || 0));
  const nextPlays = hasHistory ? Math.max(basePlays, historyCount) : basePlays;
  const nextLastWatchedAt = hasHistory
    ? history[0]?.watched_at || null
    : nextPlays > 0
      ? value?.lastWatchedAt || null
      : null;
  const nextWatched = hasHistory || nextPlays > 0;

  return {
    ...value,
    history,
    watched: nextWatched,
    plays: nextPlays,
    lastWatchedAt: nextLastWatchedAt,
  };
}

function isPossiblyStaleEmptyMovieTraktStatus(
  nextValue,
  prevValue,
  endpointType,
) {
  if (endpointType !== "movie") return false;
  if (!nextValue || !prevValue) return false;
  if (!nextValue.connected || !nextValue.found) return false;
  if (nextValue.watched || Number(nextValue.plays || 0) > 0) return false;
  if (Array.isArray(nextValue.history) && nextValue.history.length > 0)
    return false;
  if (nextValue.lastWatchedAt) return false;
  return hasMeaningfulTraktSnapshot(prevValue);
}


// AwardsPanel se extrajo a `@/components/details/AwardsPanel` y ahora se renderiza
// dentro de <DetailsInfoTabs> (sección de pestañas compartida con DetailModal).

function normalizeOmdbAwards(value) {
  const text = String(value || "").trim();
  if (!text || text === "N/A") return null;
  return text;
}

function normalizeSentimentKey(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function formatTraktSentimentList(items = [], max = 4) {
  const seen = new Set();
  const out = [];

  for (const item of Array.isArray(items) ? items : []) {
    const text = String(item?.sentiment_es || "").trim();
    const key = normalizeSentimentKey(text);
    if (!text || seen.has(key)) continue;
    seen.add(key);
    out.push(text);
    if (out.length >= max) break;
  }

  return out;
}

function toRatingNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function getSeasonNumber(season) {
  const parsed = Number(
    season?.number ?? season?.season_number ?? season?.seasonNumber,
  );
  return Number.isFinite(parsed) ? parsed : null;
}

// Tarjeta de un premio (usada por la sección "Premios", tras Colección).


// Mismo criterio visual del hero: PNG primero (suele mantener el color original),
// después inglés, sin idioma y español; por último, votos de TMDb.
function pickDefaultHeroLogo(logos) {
  if (!Array.isArray(logos) || logos.length === 0) return null;
  const languageOrder = HERO_LOGO_LANGS;
  const score = (logo) => {
    const lang = logo?.iso_639_1 ?? null;
    const languageIndex = languageOrder.indexOf(lang);
    const languageScore =
      languageIndex === -1 ? 0 : (languageOrder.length - languageIndex) * 1000;
    const pngScore = /\.png$/i.test(logo?.file_path || "") ? 1_000_000 : 0;
    return pngScore + languageScore + (logo?.vote_count || 0);
  };

  return [...logos].sort((a, b) => score(b) - score(a))[0]?.file_path || null;
}

const ORIGINAL_UPGRADE_BLOCKED_CONNECTIONS = new Set([
  "slow-2g",
  "2g",
  "3g",
]);

function canRequestOriginalWithoutContention() {
  if (typeof navigator === "undefined") return false;
  const connection =
    navigator.connection ||
    navigator.mozConnection ||
    navigator.webkitConnection;

  if (!connection) return true;
  if (connection.saveData) return false;
  return !ORIGINAL_UPGRADE_BLOCKED_CONNECTIONS.has(connection.effectiveType);
}

// Autoriza una mejora no crítica solo cuando la página y la imagen ligera ya
// están listas. En navegadores con requestIdleCallback se espera a un hueco real
// del hilo principal; el fallback se ejecuta después de `load` y conserva la
// petición con prioridad de red baja en el elemento que consume el resultado.
function useDeferredOriginalUpgrade({ path, previewLoaded, enabled = true }) {
  const [approvedPath, setApprovedPath] = useState(null);

  useEffect(() => {
    if (!enabled || !path || !previewLoaded || approvedPath === path) {
      return undefined;
    }

    let cancelled = false;
    let idleId = null;
    let fallbackTimer = null;
    let scheduled = false;
    const connection =
      navigator.connection ||
      navigator.mozConnection ||
      navigator.webkitConnection;

    const approve = () => {
      scheduled = false;
      if (
        cancelled ||
        document.visibilityState !== "visible" ||
        !canRequestOriginalWithoutContention()
      ) {
        return;
      }
      setApprovedPath(path);
    };

    const scheduleWhenIdle = () => {
      if (
        cancelled ||
        scheduled ||
        document.visibilityState !== "visible" ||
        !canRequestOriginalWithoutContention()
      ) {
        return;
      }

      scheduled = true;
      if (typeof window.requestIdleCallback === "function") {
        // Sin timeout: una página ocupada no debe forzar esta descarga opcional.
        idleId = window.requestIdleCallback(approve);
      } else {
        // Safari no implementa requestIdleCallback. Al llegar aquí `load` ya ha
        // terminado; el margen adicional evita competir con tareas poscarga.
        fallbackTimer = window.setTimeout(approve, 1500);
      }
    };

    const scheduleAfterLoad = () => {
      if (document.readyState === "complete") scheduleWhenIdle();
    };

    if (document.readyState === "complete") {
      scheduleWhenIdle();
    } else {
      window.addEventListener("load", scheduleAfterLoad, { once: true });
    }
    document.addEventListener("visibilitychange", scheduleWhenIdle);
    connection?.addEventListener?.("change", scheduleWhenIdle);

    return () => {
      cancelled = true;
      window.removeEventListener("load", scheduleAfterLoad);
      document.removeEventListener("visibilitychange", scheduleWhenIdle);
      connection?.removeEventListener?.("change", scheduleWhenIdle);
      if (idleId != null) window.cancelIdleCallback?.(idleId);
      if (fallbackTimer != null) window.clearTimeout(fallbackTimer);
    };
  }, [approvedPath, enabled, path, previewLoaded]);

  return approvedPath === path;
}

// Muestra primero una variante ligera del logo y conserva la calidad original
// como estado final. La original se descarga a baja prioridad después de que
// w500, la página y el hilo principal estén listos, y se intercambia solo cuando
// está cargada y decodificada.
// `onReady`: la primera versión que se pinta ya está cargada Y decodificada
// (la entrada del logo espera a esto: antes se animaba la caja vacía y el
// logo aparecía de golpe a mitad). `onFailed`: no hay ninguna que mostrar.
function ProgressiveHeroLogo({ path, title, onReady, onFailed }) {
  const [previewPathLoaded, setPreviewPathLoaded] = useState(null);
  const [previewPathFailed, setPreviewPathFailed] = useState(null);
  const [originalPathReady, setOriginalPathReady] = useState(null);
  const previewLoaded = previewPathLoaded === path;
  const previewFailed = previewPathFailed === path;
  const useOriginal = originalPathReady === path || previewFailed;
  const canStartOriginal = useDeferredOriginalUpgrade({
    path,
    previewLoaded,
  });

  useEffect(() => {
    if (!path || !canStartOriginal || useOriginal) return undefined;

    let cancelled = false;
    const image = new Image();
    image.decoding = "async";
    image.fetchPriority = "low";
    image.onload = async () => {
      try {
        await image.decode?.();
      } catch {
        // La imagen cargada sigue siendo válida aunque decode() no esté disponible.
      }
      if (!cancelled) setOriginalPathReady(path);
    };
    image.src = `https://image.tmdb.org/t/p/original${path}`;

    return () => {
      cancelled = true;
    };
  }, [canStartOriginal, path, useOriginal]);

  if (!path) return null;

  return (
    <OptimizedImage
      src={`https://image.tmdb.org/t/p/${useOriginal ? "original" : "w500"}${path}`}
      alt={title}
      priority={!useOriginal || previewFailed}
      unoptimized
      decoding="async"
      fetchPriority={useOriginal && !previewFailed ? "low" : "high"}
      onLoad={(event) => {
        if (!useOriginal) setPreviewPathLoaded(path);
        if (useOriginal && !previewFailed) return;
        const img = event.currentTarget;
        const done = () => onReady?.(path);
        if (typeof img.decode === "function") img.decode().then(done, done);
        else done();
      }}
      onError={() => {
        // Mantiene el fallback que existía: si TMDb no sirve w500, se prueba la
        // ruta original directamente.
        if (!useOriginal) setPreviewPathFailed(path);
        else if (previewFailed) onFailed?.(path);
      }}
      className="relative z-10 h-auto max-h-24 w-auto max-w-[85%] object-contain drop-shadow-[0_3px_14px_rgba(0,0,0,0.85)]"
    />
  );
}

// MÓVIL: logo (o título) al pie de la portada, a MOBILE_HERO_FIT_GAP_PX de
// los botones. Entra con una animación CSS (`sv-mobile-logo-reveal`):
// opacidad y transform los anima el compositor aunque el hilo principal esté
// ocupado con la carga. Antes la llevaba framer con `y`/`scale` sueltos, que
// no pasan a WAAPI y se calculaban fotograma a fotograma en el hilo principal
// (medido con CPU x4: saltos de 33-83 ms). Espera a que el logo esté
// decodificado; el estado vive aquí para no re-renderizar la ficha entera a
// mitad de la entrada.
//
// Es pieza del relevo desde la vista previa (`PEEK_HANDOFF_PART_ATTR`): hasta
// estar decodificado, pendiente, para que la vista previa lo espere.
function MobileHeroLogoReveal({ path, title, showTitle, animate }) {
  const [readyPath, setReadyPath] = useState(null);
  const [failedPath, setFailedPath] = useState(null);
  const failed = Boolean(path) && failedPath === path;
  const ready = !path || failed || readyPath === path;
  return (
    <div
      {...{ [PEEK_HANDOFF_PART_ATTR]: "logo" }}
      {...(ready ? null : { [PEEK_HANDOFF_PENDING_ATTR]: "" })}
      className={`pointer-events-none absolute inset-x-0 bottom-0 z-[16] flex items-end justify-center px-4 pt-4 pb-2 sm:p-4 ${
        ready ? (animate ? "sv-mobile-logo-reveal" : "") : "opacity-0"
      }`}
    >
      {path && !failed ? (
        <ProgressiveHeroLogo
          path={path}
          title={title}
          onReady={setReadyPath}
          onFailed={setFailedPath}
        />
      ) : showTitle || failed ? (
        <h2 className="relative z-10 max-w-[90%] text-center text-2xl font-black leading-tight text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.85)]">
          {title}
        </h2>
      ) : null}
    </div>
  );
}

// Fondo de escritorio progresivo: mostrar w1280 y decodificar la mejora
// original fuera del camino crítico de la navegación.
// Lectura del breakpoint móvil para el estado inicial de `isMobileViewport`
// (los cambios posteriores los sigue el efecto de capacidades del dispositivo).
const noopViewportSubscribe = () => () => {};
const readMobileViewport = () => window.matchMedia?.("(max-width: 640px)")?.matches === true;
const readMobileViewportOnServer = () => false;

function useDesktopBackgroundSize(path, enabled) {
  const [previewReady, setPreviewReady] = useState(null);
  const [originalReady, setOriginalReady] = useState(null);
  const upgrade = useDeferredOriginalUpgrade({ path, previewLoaded: previewReady === path, enabled });
  useEffect(() => {
    if (!enabled || !path || !matchMedia("(min-width: 640px)").matches) return;
    let cancelled = false;
    const image = new Image();
    image.fetchPriority = "high";
    image.src = `https://image.tmdb.org/t/p/w1280${path}`;
    image.decode().catch(() => {}).then(() => {
      if (!cancelled) setPreviewReady(path);
    });
    return () => { cancelled = true; };
  }, [path, enabled]);
  useEffect(() => {
    if (!enabled || !path || !upgrade) return;
    let cancelled = false;
    const image = new Image();
    image.fetchPriority = "low";
    image.src = `https://image.tmdb.org/t/p/original${path}`;
    image.decode().then(() => {
      if (!cancelled) setOriginalReady(path);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [path, enabled, upgrade]);
  return originalReady === path ? "original" : "w1280";
}

// Fundido entre fondos de escritorio. Cualquier cambio de imagen (la
// selección definitiva que sustituye a la provisional, una elegida en
// «Portadas y fondos») cambiaba el `background-image` en el sitio, de golpe.
// Devuelve la capa anterior, que se desvanece encima en cuanto la nueva está
// decodificada. Pasar de w1280 a original es la misma imagen: no funde.
const BACKDROP_CROSSFADE_MS = 450;
function useBackdropCrossfade(path, url) {
  const [fade, setFade] = useState(null);
  const shown = useRef({ path, url });
  const latestUrl = useRef(url);
  useEffect(() => {
    latestUrl.current = url;
    if (shown.current.path === path) shown.current = { path, url };
  }, [path, url]);
  useEffect(() => {
    const before = shown.current;
    shown.current = { path, url: latestUrl.current };
    if (!before.path || !path || before.path === path || !before.url) return undefined;
    setFade({ key: path, url: before.url, started: false });
    let cancelled = false;
    const start = () => {
      if (!cancelled) setFade((current) => (current?.key === path ? { ...current, started: true } : current));
    };
    const image = new Image();
    image.src = latestUrl.current;
    image.decode().then(start, start);
    return () => { cancelled = true; };
  }, [path]);
  const clear = useCallback(() => setFade(null), []);
  return [fade, clear];
}

// Componente de badge de estadística con diseño premium optimizado y ultra-compacto (sin tarjeta/fondo)
// =====================================================================
// COMPONENTE PRINCIPAL: DetailsClient
// =====================================================================

// Menú de secciones con la sección activa suscrita al almacén del scroll-spy:
// al cambiar de sección se re-renderiza este menú y nada más (ver
// `activeSectionStore` en DetailsClient).
// Abrir una vista lateral NO cambia la sección marcada: el menú queda detrás
// del panel y, si la píldora saltaba a la sección de la vista (o se ocultaba,
// cuando la vista no tiene entrada propia en el menú: Portadas, Vídeos,
// Soundtrack, Sentimientos…), se veía la página de detrás alterarse mientras
// el panel entraba y salía.
function StickySectionMenu({ store, items, onChange }) {
  const activeId = useSyncExternalStore(store.subscribe, store.get, store.get);
  return <DetailsSectionMenu items={items} activeId={activeId} onChange={onChange} />;
}

/**
 * DetailsClient - Componente principal de la pagina de detalle.
 *
 * Props:
 * @param {string}  type            - Tipo de contenido: "movie" o "tv"
 * @param {string}  id              - ID de TMDb del contenido
 * @param {Object}  data            - Objeto completo de datos de TMDb (titulo, sinopsis, fechas, etc.)
 * @param {Array}   recommendations - Lista de contenido recomendado similar
 * @param {Array}   castData        - Datos del reparto (actores, directores)
 * @param {Object}  providers       - Proveedores de streaming disponibles
 * @param {string}  watchLink       - URL directa para ver el contenido
 */
export default function DetailsClient({
  type,
  id,
  data,
  recommendations,
  castData,
  providers,
  watchLink,
  initialScoreboard,
  initialTraktStatus,
  initialShowWatched,
  initialSentiment,
  initialComments,
  initialLists,
  initialCommunityArtwork = null,
}) {
  useOfflineTitle(type, id, data);
  // Al VOLVER a esta ficha (atrás/adelante) se recupera el estado con el que se
  // dejó y no se repiten sus cargas ni sus animaciones de entrada: ver
  // `detailsBackSnapshot`. `detailsRestored` marca ese montaje.
  const backSnapshot = useDetailsSnapshot(`${type === "tv" ? "tv" : "movie"}:${id}`);
  const detailsRestored = backSnapshot.restored;
  const router = useRouter();
  const prefetchSeasonDetails = useCallback(
    (seasonNumber) => {
      const sn = Number(seasonNumber);
      if (!Number.isFinite(sn)) return;
      const href = `/details/tv/${id}/season/${sn}`;
      router.prefetch(href);
      if (typeof window !== "undefined") {
        fetch(href, { priority: "low" }).catch(() => {});
      }
    },
    [router, id],
  );

  // -- Datos basicos derivados de las props --
  const title = data.title || data.name; // Peliculas usan "title", series usan "name"
  const originalTitle = data.original_title || data.original_name || ""; // Titulo original para mejorar busquedas musicales
  const endpointType = type === "tv" ? "tv" : "movie"; // Tipo normalizado para endpoints de API
  // Llegada desde la vista previa de pulsación larga (MobileTitlePeek): su
  // logo, su fila de botones y su marcador vuelan a los de aquí (ver
  // lib/navigation/peekHandoff), así que estos se pintan sin animación de
  // entrada. Si no, se verían desaparecer y volver a entrar.
  const [peekHandoffEntry] = useState(
    () => typeof window !== "undefined" && isPeekHandoffTarget(`/details/${endpointType}/${id}`),
  );
  // Llegada tapada por la capa de toque (lib/navigation/detailsTapShell): el
  // velo de entrada de abajo se quita sin su fundido de 200 ms. La capa espera
  // a que ese velo esté a 0 antes de fundirse; si aún se estuviera desvaneciendo
  // debajo, el cruce de los dos fundidos oscurecía la portada un instante
  // (medido en la APK: velo al ~5 % al empezar el fundido de la capa).
  const [tapShellEntry] = useState(
    () => typeof window !== "undefined" && isDetailsTapShellTarget(`/details/${endpointType}/${id}`),
  );
  const yearIso = (data.release_date || data.first_air_date || "")?.slice(0, 4); // Año de estreno
  const filmAffinitySearchUrl = `https://www.filmaffinity.com/es/search.php?stext=${encodeURIComponent((title || "").trim())}&stype=title`;
  const initialVideos = useMemo(
    () => normalizePlayableVideos(data?.videos?.results),
    [data?.videos?.results],
  );

  // URLs de TMDb para enlace externo y pagina de "donde ver"
  const tmdbDetailUrl =
    type && id ? `https://www.themoviedb.org/${type}/${id}` : null;

  const tmdbWatchUrl =
    watchLink ||
    (type && id ? `https://www.themoviedb.org/${type}/${id}/watch` : null);

  // -- Estado general de la UI --
  const [showAdminImages, setShowAdminImages] = useState(false); // Panel admin de imagenes (solo admin)
  const [useBackdrop, setUseBackdrop] = useState(() => restoredValue(backSnapshot, "useBackdrop", true)); // Alternar entre backdrop y poster como fondo

  // -- Autenticacion y permisos --
  const {
    session,
    account,
    authenticated = false,
    hydrated: authHydrated = true,
    preferences,
    preferencesCached = false,
    cacheArtworkOverrides,
    updatePreference,
  } = useAuth();
  const isAdmin =
    account?.username === "psantos26" || account?.name === "psantos26";
  // Marcador de teléfono: puntuaciones elegidas en Ajustes (TMDb, Trakt e IMDb
  // por defecto, hasta cuatro) para el tipo de este título.
  const phoneScores = useMemo(
    () => phoneScoresFor(getPhoneScores(preferences), endpointType),
    [preferences, endpointType],
  );

  // ¿Se pueden MOSTRAR los botones de acción con estado (visto, puntuación,
  // favorito, pendiente, listas, reseña)?
  //
  // Depende de tener SESIÓN, no de cómo haya ido la consulta de estado de este
  // título. Colgarlo de `trakt.connected` hacía que un fallo pasajero en esa
  // consulta —un 401 durante el refresco del token, un timeout, una petición
  // abortada al retroceder rápido— dejara los botones sin dibujar o
  // desmarcados, y encima en un montaje nuevo no hay estado previo que
  // conservar. El estado de estos botones lo sirve el backend; la conexión con
  // Trakt es otra cosa.

  // -- Estado de favoritos y watchlist (TMDb) --
  const [favLoading, setFavLoading] = useState(false); // Cargando accion de favorito
  const [wlLoading, setWlLoading] = useState(false); // Cargando accion de watchlist
  const [favorite, setFavorite] = useState(() => restoredValue(backSnapshot, "favorite", false)); // Es favorito del usuario
  const [watchlist, setWatchlist] = useState(() => restoredValue(backSnapshot, "watchlist", false)); // Esta en la watchlist del usuario
  const [hasBackendSession, setHasBackendSession] = useState(() => {
    if (typeof window === "undefined") return false;
    const cookie = document.cookie || "";
    return cookie.includes("showverse_access_token=") ||
           cookie.includes("backend_access_token=") ||
           cookie.includes("access_token=");
  });
  // Pósters de Recomendaciones (y de su vista lateral) con la escalera de idioma
  // de toda la app, por el lote de /api/tmdb/artwork; el de TMDb llega en
  // español. Con el tipo de la ficha si TMDb no trae `media_type`.
  const typedRecommendations = useMemo(
    () =>
      (Array.isArray(recommendations) ? recommendations : []).map((rec) =>
        rec?.media_type ? rec : { ...rec, media_type: type === "tv" ? "tv" : "movie" },
      ),
    [recommendations, type],
  );
  const ladderRecommendations = useEnglishPosterItems(typedRecommendations, true, {
    holdOriginalPosters: true,
  });
  const recommendationViewerItems = useMemo(
    () =>
      (Array.isArray(recommendations) ? recommendations : []).map((rec) => ({
        tmdbId: rec?.id,
        mediaType:
          rec?.media_type === "movie" || rec?.media_type === "tv"
            ? rec.media_type
            : type === "tv"
              ? "tv"
              : "movie",
      })),
    [recommendations, type],
  );
  // Espejo en ref para poder consultarlo desde los `catch` sin añadirlo a las
  // dependencias de los callbacks (cambiarían de identidad y re-dispararían la
  // carga inicial).
  const hasBackendSessionRef = useRef(false);
  // Columna de info y capas del desenfoque compartido de sus piezas de cristal
  // (solo app de Android): ver useSharedGlassBlur. Una para el cristal de 7 px
  // (con su brillo y su saturación: las piezas se quedan sin backdrop-filter)
  // y otra para las etiquetas y botones de 6 px, que solo desenfocan.
  const infoColumnRef = useRef(null);
  const sharedGlassLayerRef = useRef(null);
  const sharedChipGlassLayerRef = useRef(null);
  useSharedGlassBlur(infoColumnRef, sharedGlassLayerRef, [type, id], SHARED_GLASS_LAYER_OPTIONS);
  useSharedGlassBlur(infoColumnRef, sharedChipGlassLayerRef, [type, id], SHARED_CHIP_GLASS_LAYER_OPTIONS);
  useEffect(() => {
    hasBackendSessionRef.current = !!session || hasBackendSession;
  }, [session, hasBackendSession]);

  const recommendationViewerStates = useViewerTitleStates(
    recommendationViewerItems,
    authenticated || hasBackendSession,
    restoredValue(backSnapshot, "recommendationViewerStates", null),
  );

  // -- Puntuacion del usuario en TMDb --
  const [userRating, setUserRating] = useState(() => restoredValue(backSnapshot, "userRating", null)); // Rating actual (1-10)
  const [ratingLoading, setRatingLoading] = useState(false);
  const [ratingError, setRatingError] = useState("");

  // Indica si se estan cargando los estados de cuenta (favorito, watchlist, rating)
  const [accountStatesLoading, setAccountStatesLoading] = useState(
    !authHydrated || (!!session && session !== "showverse"),
  );

  // Pestana activa en la seccion de metadatos (details/produccion/sinopsis/premios)
  const [activeTab, setActiveTab] = useState(() => restoredValue(backSnapshot, "activeTab", "details"));

  // ====== CLAVES DE LOCALSTORAGE PARA PREFERENCIAS DE IMAGENES ======
  // Cada clave es unica por tipo de contenido e ID para persistir selecciones del usuario
  const posterStorageKey = `showverse:${endpointType}:${id}:poster`;
  const mobilePosterStorageKey = `showverse:${endpointType}:${id}:mobilePoster`;
  const logoStorageKey = `showverse:${endpointType}:${id}:logo`;
  const previewBackdropStorageKey = `showverse:${endpointType}:${id}:backdrop`;
  // Backdrop CON idioma de la portada en modo backdrop y de las tarjetas
  // backdrop de páginas y dashboards (pestaña «Backdrop»).
  const cardBackdropStorageKey = `showverse:${endpointType}:${id}:cardBackdrop`;
  const backgroundStorageKey = `showverse:${endpointType}:${id}:background`;
  // Modo de vista global (poster o preview) - se comparte entre todos los contenidos
  const globalViewModeStorageKey = "showverse:global:posterViewMode";
  const traktStatusStorageKey = `showverse:trakt:status:${endpointType}:${id}`;
  const traktShowWatchedStorageKey = `showverse:trakt:showWatched:${id}`;
  const artworkPreferenceRevisionRef = useRef(0);

  const persistArtworkPreference = (storageKey, filePath) => {
    artworkPreferenceRevisionRef.current += 1;
    writeArtworkPreference(storageKey, filePath);
  };

  // -- Rutas de imagen seleccionadas por el usuario --
  const [selectedPosterPath, setSelectedPosterPath] = useState(() => restoredValue(backSnapshot, "selectedPosterPath", null));
  const [selectedMobilePosterPath, setSelectedMobilePosterPath] =
    useState(() => restoredValue(backSnapshot, "selectedMobilePosterPath", null));
  const [selectedPreviewBackdropPath, setSelectedPreviewBackdropPath] =
    useState(() => restoredValue(backSnapshot, "selectedPreviewBackdropPath", null));
  const [selectedCardBackdropPath, setSelectedCardBackdropPath] =
    useState(() => restoredValue(backSnapshot, "selectedCardBackdropPath", null));

  // El primer render debe ser determinista para evitar hydration mismatch.
  // La preferencia real del usuario se restaura en cliente justo después.
  const [posterViewMode, setPosterViewMode] = useState(() => restoredValue(backSnapshot, "posterViewMode", "poster"));

  // Control separado del layout para secuenciar las transiciones de ratio.
  const [posterLayoutMode, setPosterLayoutMode] = useState(() => restoredValue(backSnapshot, "posterLayoutMode", "poster"));
  const [posterModeHydrated, setPosterModeHydrated] = useState(() => restoredValue(backSnapshot, "posterModeHydrated", false));

  const [isPosterHovered, setIsPosterHovered] = useState(false);
  // Se ha alternado póster ↔ backdrop en esta ficha. Las pestañas de
  // información cambian de sitio con el modo (junto al póster o bajo la
  // cabecera) y se vuelven a montar: sin esto repetían la entrada de la página
  // (120 ms de espera y 520 ms subiendo) en cada cambio, mientras que en listas
  // y colecciones la descripción se recoloca sin animar. Guarda el título
  // (`id`) para que el siguiente vuelva a entrar con su animación.
  const [posterModeToggledId, setPosterModeToggledId] = useState(null);
  const posterModeToggled = posterModeToggledId === id;
  // -- Imagen de fondo (background) con transicion suave --
  const [selectedBackgroundPath, setSelectedBackgroundPath] = useState(() => restoredValue(backSnapshot, "selectedBackgroundPath", null));

  // -- Imagenes base: evitan SSR/primer render con un poster provisional --
  const [basePosterPath, setBasePosterPath] = useState(() => restoredValue(backSnapshot, "basePosterPath", null));
  const [baseBackdropPath, setBaseBackdropPath] = useState(() => restoredValue(backSnapshot, "baseBackdropPath", null));
  // Portada y fondo AUTOMÁTICOS que calcula `initArtwork`. Las bases de arriba
  // nacen con la selección guardada en este dispositivo (para pintarla sin
  // esperar), así que al restablecer hay que devolverlas a estos.
  const autoArtworkRef = useRef({ key: null, poster: null, backdrop: null });
  // La misma portada automática, como estado: el indicador «Por defecto» de
  // «Portadas y fondos».
  const [autoPosterPath, setAutoPosterPath] = useState(() => restoredValue(backSnapshot, "autoPosterPath", null));
  const [artworkInitialized, setArtworkInitialized] = useState(() => restoredValue(backSnapshot, "artworkInitialized", false)); // Se pone a true tras la carga inicial
  // Un usuario autenticado puede tener poster/backdrop/preview/logo personalizados
  // guardados en el servidor (sección "Portadas y fondos"). En una sesión nueva
  // (sin caché local todavía) no hay forma de saberlo hasta que responda
  // GET /api/user/preferences. Mientras esa comprobación está en curso, las
  // imágenes "por defecto" (calculadas o de TMDb) se mantienen ocultas: sin
  // esto, se pintaban de inmediato y luego el override llegaba y las
  // sustituía, provocando el parpadeo "por defecto -> seleccionada". Empieza
  // en `false` siempre (SSR/primer render) y pasa a `true` en cuanto se sabe
  // que no hace falta esperar (usuario no autenticado) o en cuanto responde
  // la comprobación remota (autenticado).
  const [remoteArtworkChecked, setRemoteArtworkChecked] = useState(() => restoredValue(backSnapshot, "remoteArtworkChecked", false));
  // VISTA MÓVIL + RED EXTERNA: la ficha no ESPERA a la consulta remota de
  // overrides de artwork. Es una ida y vuelta al NAS por el túnel y era lo único
  // que separaba a la ficha de empezar a descargar la portada (ver
  // `shouldSkipRemoteArtwork`). Se decide en el efecto de layout de abajo, no
  // aquí: en el primer render no se puede leer `window`.
  //
  // Lo que NO se hace es renunciar a la selección del usuario: la copia de este
  // dispositivo y la instantánea de la sesión se leen sin red y se aplican
  // igual que en escritorio. Antes también se descartaban, así que la portada
  // elegida en "Portadas y fondos" se veía al elegirla pero, al recargar, la
  // ficha volvía a la automática.
  const [artworkOverridesSkipped, setArtworkOverridesSkipped] = useState(() => restoredValue(backSnapshot, "artworkOverridesSkipped", false));
  // ...salvo que se llegue a "Portadas y fondos": esa galería sí necesita saber
  // qué tienes elegido, así que al acercarse a pantalla se hace la consulta que
  // nos habíamos ahorrado. Para entonces la portada lleva rato pintada.
  const [artworkGalleryReached, setArtworkGalleryReached] = useState(() => restoredValue(backSnapshot, "artworkGalleryReached", false));

  // Imágenes MÁS VOTADAS del título («Portadas y fondos»): cada selección de
  // un usuario es un voto, y la ganadora de cada tipo es la imagen por defecto
  // para todo el mundo (backend/src/lib/artworkVotes.js). Llegan en el SSR;
  // solo si allí no se pudieron leer (`null`) se piden desde el cliente.
  // La selección PROPIA (`selected*Path`) sigue mandando sobre ellas, y se
  // aplican detrás de la misma puerta (`remoteArtworkChecked`) para no pintar
  // la de la comunidad y saltar luego a la del usuario.
  const [communityArtwork, setCommunityArtwork] = useState(
    () => initialCommunityArtwork,
  );
  useEffect(() => {
    if (initialCommunityArtwork) {
      setCommunityArtwork(initialCommunityArtwork);
      // La del SSR es la más reciente: las tarjetas del título (Favoritos,
      // Pendientes…) la usan ya en vez de su copia por lotes.
      rememberCommunityCardArtwork({ type: endpointType, id }, initialCommunityArtwork);
      return;
    }
    let cancelled = false;
    setCommunityArtwork(null);
    fetchCommunityArtwork({ type: endpointType, id }).then((artwork) => {
      if (!cancelled && artwork) setCommunityArtwork(artwork);
    });
    return () => {
      cancelled = true;
    };
  }, [initialCommunityArtwork, endpointType, id]);
  // Restablecer (aquí o en otra vista del mismo título) retira el voto propio:
  // se quita ya de la copia y, guardado, se vuelve a preguntar al servidor.
  useEffect(() => {
    let cancelled = false;
    const unsubscribe = subscribeCommunityArtwork(
      { type: endpointType, id },
      (event) => {
        if (event.retract) {
          setCommunityArtwork((current) =>
            withoutArtworkVotes(current, event.retract),
          );
        }
        if (event.refresh) {
          fetchCommunityArtwork({ type: endpointType, id }).then((artwork) => {
            if (!cancelled && artwork) setCommunityArtwork(artwork);
          });
        }
      },
    );
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [endpointType, id]);
  const communityArtworkFor = (kind) =>
    remoteArtworkChecked ? communityArtwork?.[kind] || null : null;
  const communityPosterPath = communityArtworkFor("poster");
  const communityMobilePosterPath = communityArtworkFor("mobilePoster");
  const communityPreviewBackdropPath = communityArtworkFor("backdrop");
  const communityCardBackdropPath = communityArtworkFor("cardBackdrop");
  const communityBackgroundPath = communityArtworkFor("background");
  const communityLogoPath = communityArtworkFor("logo");

  // -- Estados de carga progresiva del poster --
  // Se usan para mostrar primero una version de baja calidad y luego la alta
  const [posterResolved, setPosterResolved] = useState(() => restoredValue(backSnapshot, "posterResolved", false)); // Ruta del poster determinada
  const [posterLowLoaded, setPosterLowLoaded] = useState(() => restoredValue(backSnapshot, "posterLowLoaded", false)); // Imagen baja calidad cargada
  const [posterHighLoaded, setPosterHighLoaded] = useState(() => restoredValue(backSnapshot, "posterHighLoaded", false)); // Imagen alta calidad cargada
  // Ref (no state, para poder leerla desde `initArtwork` sin closures obsoletas):
  // true cuando la portada actual YA terminó su fundido de entrada. Cuando no
  // hay `images` en el SSR (portada aun no cacheada en el servidor) hace falta
  // un fetch cliente a `/images` para elegir el mejor póster en inglés; si ese
  // fetch tarda más que el fundido, el póster inicial (`data.poster_path`) ya
  // se ve estable cuando llega el "mejor" póster, y sustituirlo en ese momento
  // provoca un parpadeo (la portada cambia de golpe). Con esta ref, una vez
  // estabilizada la portada visible ya NO se sustituye por una "mejor".
  const posterSettledRef = useRef(false);
  const [posterImgError, setPosterImgError] = useState(false); // Error al cargar poster

  // -- Progreso de reproduccion local ("Continuar viendo") de ESTE titulo --
  // Si hay una fila en watch_progress (mismo tmdbId y tipo), guardamos su % para
  // pintar una barra de progreso sobre el poster. null = no esta en curso.
  // Solo aplica a PELICULAS: el progreso de una serie es por episodio (se
  // muestra en EpisodeDetails), no tiene sentido a nivel de ficha de serie.
  const [inProgressPct, setInProgressPct] = useState(() => restoredValue(backSnapshot, "inProgressPct", null));
  // Se resuelve con un fetch real (`/api/progress`), así que no está listo en
  // el primer render. Mientras no lo está, la fila de acciones móvil se
  // mantiene con `max-sm:invisible` (ver el render): invisible pero SIN salir
  // del flujo, para que `mobileActionRowRef`/ResizeObserver sigan midiendo su
  // alto real y no descoloquen el póster. Así no aparece primero en la
  // posición "sin progreso" para saltar en cuanto se resuelve la barra.
  // Arranca SIEMPRE en `false`: `authenticated` también tarda en hidratarse
  // (useAuth cachea en localStorage, pero eso ocurre en un efecto del
  // AuthProvider que se ejecuta DESPUÉS del primer efecto de este componente,
  // así que en el primer render `authenticated` todavía es `false` aunque el
  // usuario esté loggeado). Usar `authenticated` para decidir el valor inicial
  // aquí mostraría la fila igualmente y la ocultaría/rebotaría un instante
  // después al confirmarse la sesión — el mismo salto que se quiere evitar.
  const [inProgressChecked, setInProgressChecked] = useState(() => restoredValue(backSnapshot, "inProgressChecked", false));

  useRestorableEffect(backSnapshot, "inProgress", () => {
    // Sin confirmar aún si hay sesión: no sabemos si hará falta el fetch de
    // progreso, así que tampoco se puede dar por comprobado.
    if (!authHydrated) return;
    if (!authenticated || !id || endpointType !== "movie") {
      setInProgressPct(null);
      setInProgressChecked(true);
      return;
    }
    // Nuevo id/título (o sesión recién confirmada): oculta de nuevo la fila de
    // acciones móvil hasta que este fetch resuelva.
    setInProgressChecked(false);
    let abort = false;
    (async () => {
      const rows = await getLocalInProgress();
      if (abort) return;
      const match = (Array.isArray(rows) ? rows : []).find(
        (r) => Number(r.tmdbId) === Number(id) && r.mediaType === endpointType,
      );
      const pct =
        match && typeof match.percent === "number"
          ? Math.round(Math.min(1, Math.max(0, match.percent)) * 100)
          : 0;
      setInProgressPct(pct >= 1 && pct < 100 ? pct : null);
      setInProgressChecked(true);
    })();
    return () => {
      abort = true;
    };
  }, [authHydrated, authenticated, id, endpointType], inProgressChecked);

  // -- Estados de carga progresiva del backdrop (misma logica que poster) --
  const [backdropResolved, setBackdropResolved] = useState(() => restoredValue(backSnapshot, "backdropResolved", false));
  const [backdropLowLoaded, setBackdropLowLoaded] = useState(() => restoredValue(backSnapshot, "backdropLowLoaded", false));
  const [backdropHighLoaded, setBackdropHighLoaded] = useState(() => restoredValue(backSnapshot, "backdropHighLoaded", false));
  const [backdropImgError, setBackdropImgError] = useState(false);

  // -- Estado de imagenes disponibles (posters y backdrops) --
  // Se inicializa con la imagen principal de TMDb y se enriquece con fetchs adicionales
  const [imagesState, setImagesState] = useState(() => restoredValue(backSnapshot, "imagesState", () => ({
    posters: data.poster_path
      ? [{ file_path: data.poster_path, from: "main" }]
      : [],
    backdrops: data.backdrop_path
      ? [{ file_path: data.backdrop_path, from: "main" }]
      : [],
  })));
  const [imagesLoading, setImagesLoading] = useState(() => restoredValue(backSnapshot, "imagesLoading", false));
  const [imagesError, setImagesError] = useState("");
  const [activeImagesTab, setActiveImagesTab] = useState(() => restoredValue(backSnapshot, "activeImagesTab", "posters")); // "posters" | "backdrops" | "backgrounds"

  // ====== PROVEEDORES DE STREAMING (JustWatch) ======
  const [streamingProviders, setStreamingProviders] = useState(() => restoredValue(backSnapshot, "streamingProviders", [])); // Lista de servicios disponibles
  const [providersLoading, setProvidersLoading] = useState(() => restoredValue(backSnapshot, "providersLoading", true));
  const [justwatchUrl, setJustwatchUrl] = useState(() => restoredValue(backSnapshot, "justwatchUrl", null)); // URL directa a JustWatch
  const [cinemaInfo, setCinemaInfo] = useState(() => restoredValue(backSnapshot, "cinemaInfo", null)); // Cines (JustWatch) + estreno en España

  // ====== INTEGRACION CON PLEX ======
  const [plexAvailable, setPlexAvailable] = useState(() => restoredValue(backSnapshot, "plexAvailable", false)); // Contenido disponible en Plex local
  const [plexUrl, setPlexUrl] = useState(() => restoredValue(backSnapshot, "plexUrl", null)); // URL para abrir en Plex (web/app)
  const [plexLoading, setPlexLoading] = useState(() => restoredValue(backSnapshot, "plexLoading", true));

  // -- Refs y estado para scroll horizontal de la galeria de imagenes --
  const imagesScrollRef = useRef(null);
  const contentTopRef = useRef(null);
  // En una navegación desde la ficha rápida, la transición vive fuera de este
  // componente (`DetailModal`). En una recarga esa capa no existe y las
  // animaciones CSS podían agotarse mientras llegaban el HTML y los bundles,
  // antes de que la ficha fuese visible/interactiva. Esta fase conserva la
  // superficie de carga y activa la entrada cuando el cliente ya está listo.
  const sequenceTransitionActive = isDetailsSequenceTransitionActive();
  const detailsEntryKey = `${endpointType}:${id}`;
  const [detailsEntry, setDetailsEntry] = useState(() => restoredValue(backSnapshot, "detailsEntry", () => ({
    key: detailsEntryKey,
    ready: false,
  })));
  const detailsEntryReady =
    detailsEntry.key === detailsEntryKey && detailsEntry.ready;
  // Fondo ya elegido y precargado por DetailsSequenceNav para este destino.
  // Solo al llegar con la transición (navegación en cliente, sin hidratar) y
  // fijado al montar: no cambia cuando la transición termina.
  const [sequenceWarm] = useState(() => ({
    key: detailsEntryKey,
    path: sequenceTransitionActive ? getWarmedSequenceBackdrop(`/details/${endpointType}/${id}`) : null,
  }));
  const sequenceWarmBackdrop = sequenceWarm.key === detailsEntryKey ? sequenceWarm.path : null;

  useRestorableEffect(backSnapshot, "detailsEntry", () => {
    let firstFrame = 0;
    let secondFrame = 0;

    // La instantánea saliente ya protege la carga entre títulos; no hace
    // falta pintar otra cortina ni consumir dos frames antes de la entrada.
    if (isDetailsSequenceTransitionActive()) {
      setDetailsEntry({ key: detailsEntryKey, ready: true });
      return undefined;
    }
    setDetailsEntry({ key: detailsEntryKey, ready: false });
    firstFrame = window.requestAnimationFrame(() => {
      // Dos frames garantizan que la capa de carga se haya pintado antes de
      // revelar el contenido. Así la animación empieza después de hidratar,
      // tanto al abrir la ficha como al usar Recargar.
      secondFrame = window.requestAnimationFrame(() => {
        setDetailsEntry({ key: detailsEntryKey, ready: true });
      });
    });

    return () => {
      window.cancelAnimationFrame(firstFrame);
      window.cancelAnimationFrame(secondFrame);
    };
  }, [detailsEntryKey], detailsEntryReady);

  // En móvil el alto real de los botones cambia con el ancho disponible y con
  // las acciones que tenga cada título. Se mide para que el hero termine justo
  // antes del navbar inferior, sin dejar metadatos entre ambos.
  const mobileActionRowRef = useRef(null);
  const [isHoveredImages, setIsHoveredImages] = useState(false);
  const [canPrevImages, setCanPrevImages] = useState(false); // Hay scroll a la izquierda
  const [canNextImages, setCanNextImages] = useState(false); // Hay scroll a la derecha

  /**
   * Extrae la ruta de TMDb de un valor que puede ser string o { file_path }.
   * Devuelve null si el valor no es valido.
   */
  const asTmdbPath = (v) => {
    if (!v) return null;
    if (typeof v === "string") return v;
    if (typeof v === "object" && typeof v.file_path === "string")
      return v.file_path;
    return null;
  };

  /**
   * Normaliza una URL anadiendo https:// si no tiene protocolo.
   */
  const normalizeUrl = (u) => {
    if (!u) return null;
    const s = String(u).trim();
    if (!s) return null;
    return s.startsWith("http://") || s.startsWith("https://")
      ? s
      : `https://${s}`;
  };

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const transitionKey = `${endpointType}:${id}`;
    let shouldFocus = false;

    try {
      shouldFocus =
        window.sessionStorage.getItem(DETAILS_ROUTE_TRANSITION_KEY) ===
        transitionKey;
      if (shouldFocus) {
        window.sessionStorage.removeItem(DETAILS_ROUTE_TRANSITION_KEY);
      }
    } catch {
      shouldFocus = false;
    }

    if (!shouldFocus) return undefined;

    const focusTimer = window.setTimeout(() => {
      contentTopRef.current?.focus({ preventScroll: true });
    }, 0);

    return () => window.clearTimeout(focusTimer);
  }, [endpointType, id]);

  // =====================================================================
  // LISTAS PROPIAS DEL USUARIO — persistidas en nuestro backend. Permiten
  // guardar tanto películas como series; TMDb solo aporta sus metadatos.
  // =====================================================================

  const canUseLists = authenticated || hasBackendSession;

  /**
   * Lleva al login recordando la ficha desde la que se salió, para volver aquí
   * al entrar. Lo usan los botones que se muestran SIN sesión: enseñar lo que la
   * app puede hacer y pedir la cuenta al pulsar es mejor que esconderlos, que
   * deja la fila de acciones incompleta y sin explicación.
   */
  const irAlLogin = useCallback(() => {
    const destino =
      typeof window !== "undefined"
        ? `${window.location.pathname}${window.location.search}`
        : "/";
    router.push(`/login?next=${encodeURIComponent(destino)}`);
  }, [router]);

  // -- Estado del modal de listas --
  const [listModalOpen, setListModalOpen] = useState(false);
  const [listsLoading, setListsLoading] = useState(false);
  const [listsError, setListsError] = useState("");
  const [userLists, setUserLists] = useState([]); // Todas las listas del usuario
  const [listQuery, setListQuery] = useState(""); // Filtro de busqueda en el modal

  // Mapa de pertenencia: { listId: true/false } indica si el título está en cada lista.
  const [membershipMap, setMembershipMap] = useState(() => restoredValue(backSnapshot, "membershipMap", {}));
  const [listsPresenceLoading, setListsPresenceLoading] = useState(false);
  const [busyListId, setBusyListId] = useState(null); // Lista en proceso de modificacion

  // -- Estado para crear nueva lista desde el modal --
  const [createOpen, setCreateOpen] = useState(false);
  const [creatingList, setCreatingList] = useState(false);
  const [newListName, setNewListName] = useState("");
  const [newListDesc, setNewListDesc] = useState("");

  // Ref del wrapper de rating para detectar clicks fuera en movil
  const ratingWrapRef = useRef(null);

  // -- Deteccion de capacidades del dispositivo --
  const [supportsHover, setSupportsHover] = useState(() => restoredValue(backSnapshot, "supportsHover", false)); // true = desktop con raton
  const [mobileClearOpen, setMobileClearOpen] = useState(false); // Boton de limpiar rating visible en movil

  // En una navegación de cliente (no al hidratar) el ancho ya se sabe en el
  // PRIMER render. Antes arrancaba siempre en `false` hasta el efecto de
  // abajo: ese primer render de «escritorio» pintaba el fondo con el backdrop
  // en w1280 (CSS `background-image`) y sus capas, y el móvil descargaba
  // ~300 KB que nunca enseña mientras bajaba la portada. Al hidratar sigue
  // siendo `false` (lo que pintó el servidor) y lo corrige el efecto.
  const mobileViewportAtMount = useSyncExternalStore(
    noopViewportSubscribe,
    readMobileViewport,
    readMobileViewportOnServer,
  );
  const [isMobileViewport, setIsMobileViewport] = useState(() => restoredValue(backSnapshot, "isMobileViewport", mobileViewportAtMount)); // Viewport <= 640px
  // La fila de acciones con barra de progreso lleva su propia señal (ver
  // MOBILE_ACTIONS_REVEAL_ATTR).
  const pointerCardHoverEnabled = supportsHover && !isMobileViewport;

  // Con barra de progreso ("Viendo XX%") la fila de acciones (y el marcador)
  // esperaban al primer scroll: con el póster a pantalla completa la barra ya
  // ocupaba esa zona. Desde que la portada se ajusta para dejar SIEMPRE a la
  // vista logo, botones y marcador compacto (`fitCover`), la barra solo le
  // quita alto a la portada y todo entra junto. Volver a `inProgressPct != null`
  // recupera la espera (su revelado sigue montado: MOBILE_ACTIONS_REVEAL_ATTR).
  const mobileActionsWaitForScroll = false;

  // Logo del título (arte, textless) para la cabecera MÓVIL (sobre la portada),
  // igual que DetailModal. Best-effort; si no hay logo, cae al título de texto.
  const [heroLogoPath, setHeroLogoPath] = useState(() => restoredValue(backSnapshot, "heroLogoPath", null));
  const [selectedLogoPath, setSelectedLogoPath] = useState(() => restoredValue(backSnapshot, "selectedLogoPath", null));
  // Rutas elegidas en esta visita, por tipo: cada una pudo ser el voto propio
  // que trae la más votada leída al entrar (ver `subscribeCommunityArtwork`).
  const ownArtworkVotesRef = useRef({ key: null, votes: {} });
  useEffect(() => {
    const key = `${endpointType}:${id}`;
    if (ownArtworkVotesRef.current.key !== key) {
      ownArtworkVotesRef.current = { key, votes: {} };
    }
    const { votes } = ownArtworkVotesRef.current;
    for (const [kind, path] of [
      ["poster", selectedPosterPath],
      ["mobilePoster", selectedMobilePosterPath],
      ["backdrop", selectedPreviewBackdropPath],
      ["cardBackdrop", selectedCardBackdropPath],
      ["background", selectedBackgroundPath],
      ["logo", selectedLogoPath],
    ]) {
      if (path) (votes[kind] ??= new Set()).add(path);
    }
  }, [
    endpointType,
    id,
    selectedPosterPath,
    selectedMobilePosterPath,
    selectedPreviewBackdropPath,
    selectedCardBackdropPath,
    selectedBackgroundPath,
    selectedLogoPath,
  ]);
  const [titleLogos, setTitleLogos] = useState(() => restoredValue(backSnapshot, "titleLogos", []));
  // ¿Ya terminó el fetch del logo? El título de TEXTO solo se muestra cuando el
  // logo se ha resuelto y NO existe; durante la carga no se muestra nada (el
  // 99% de los títulos tienen logo, así que evitamos el parpadeo texto→logo).
  const [heroLogoResolved, setHeroLogoResolved] = useState(() => restoredValue(backSnapshot, "heroLogoResolved", false));

  /**
   * Extrae un ID consistente de una lista (puede venir como objeto o como valor directo).
   * Soporta formatos de TMDb y Trakt.
   */
  const getListId = useCallback((lOrId) => {
    if (lOrId == null) return null;
    if (typeof lOrId === "string" || typeof lOrId === "number")
      return String(lOrId);

    const l = lOrId;
    const id = l?.id ?? l?._id ?? l?.ids?.tmdb ?? l?.slug ?? l?.name;
    return id != null ? String(id) : null;
  }, []);

  // Detecta las capacidades del dispositivo: hover (desktop) y viewport movil.
  // Usa matchMedia para reaccionar a cambios en tiempo real (ej. rotar tablet).
  //
  // ES `useLayoutEffect` A PROPÓSITO, y es lo que decide QUÉ PORTADA pide el
  // navegador primero. Con un `useEffect` normal esto corría DESPUÉS del primer
  // pintado, así que en un móvil el primer render seguía creyéndose escritorio:
  // `mobilePosterPath` valía `null` y la portada se pedía como
  // `w342/<poster principal>`. Al resolverse el viewport, la ruta pasaba al
  // póster sin idioma en `w500`+`w780` -- otra imagen distinta. Resultado: en
  // móvil se descargaba una portada de más, y encima antes que la buena,
  // compitiendo con ella por el ancho de banda. Resolviéndolo antes de pintar,
  // la primera y única URL que se pide ya es la definitiva.
  useLayoutEffect(() => {
    if (typeof window === "undefined") return;

    // hover + puntero fino => escritorio con raton
    const mqHover = window.matchMedia("(hover: hover) and (pointer: fine)");
    const updateHover = () => setSupportsHover(!!mqHover.matches);
    updateHover();
    if (mqHover.addEventListener)
      mqHover.addEventListener("change", updateHover);
    else mqHover.addListener(updateHover);

    // Viewport movil (breakpoint sm = 640px)
    const mqMobile = window.matchMedia("(max-width: 640px)");
    const updateMobile = () => setIsMobileViewport(!!mqMobile.matches);
    updateMobile();
    if (mqMobile.addEventListener)
      mqMobile.addEventListener("change", updateMobile);
    else mqMobile.addListener(updateMobile);

    return () => {
      if (mqHover.removeEventListener)
        mqHover.removeEventListener("change", updateHover);
      else mqHover.removeListener(updateHover);

      if (mqMobile.removeEventListener)
        mqMobile.removeEventListener("change", updateMobile);
      else mqMobile.removeListener(updateMobile);
    };
  }, []);

  // Si pasamos a desktop, cerramos el boton de limpiar rating movil
  useEffect(() => {
    if (supportsHover) setMobileClearOpen(false);
  }, [supportsHover]);

  // El progreso del fondo y su respaldo se gestionan en useMobileDetailsHero.

  // MÓVIL: la fila de acciones con barra de progreso («Viendo») espera al
  // primer scroll y se revela en cuanto ELLA asoma por encima del navbar
  // inferior. El resto de lo revelado con scroll (barra de stats del marcador
  // compacto, píldoras y pestañas) lo lleva la cabecera compartida
  // (`useMobileDetailsHero`), como en listas, colecciones y temporadas.
  //
  // Agrupar eventos en un fotograma y escribir solo en el DOM evita volver
  // a renderizar la ficha completa durante el gesto.
  useEffect(() => {
    if (!isMobileViewport) {
      return undefined;
    }

    let actionsApplied = null;
    let frame = 0;
    // Se busca en cada evento porque monta después, al resolverse
    // /api/progress.
    const syncActions = () => {
      const row = document.querySelector(`[${MOBILE_ACTIONS_REVEAL_ATTR}]`);
      if (!row) {
        actionsApplied = null;
        return;
      }
      const nextVisible =
        window.scrollY > MOBILE_REVEAL_SHOW_AT_PX &&
        (actionsApplied === true || row.getBoundingClientRect().top <= window.innerHeight - 88);
      if (nextVisible === actionsApplied) return;
      actionsApplied = nextVisible;
      row.setAttribute(MOBILE_ACTIONS_REVEAL_ATTR, nextVisible ? "shown" : "hidden");
      row.inert = !nextVisible;
    };

    const scheduleActions = () => {
      if (!frame) frame = window.requestAnimationFrame(() => {
        frame = 0;
        syncActions();
      });
    };
    const mutations = new MutationObserver(scheduleActions);
    if (mobileActionRowRef.current) mutations.observe(mobileActionRowRef.current, { childList: true, subtree: true });
    syncActions();
    window.addEventListener("scroll", scheduleActions, { passive: true });
    window.addEventListener("resize", scheduleActions, { passive: true });

    return () => {
      mutations.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", scheduleActions);
      window.removeEventListener("resize", scheduleActions);
    };
  }, [id, isMobileViewport]);

  // Logos disponibles para la cabecera y la galería móvil. Se cargan una vez y
  // la selección manual se aplica por encima del logo recomendado.
  useRestorableEffect(backSnapshot, "heroLogos", () => {
    const showId = data?.id;
    if (!showId) return undefined;
    let alive = true;
    const embeddedLogos = Array.isArray(data?.images?.logos)
      ? data.images.logos
      : [];
    setHeroLogoPath(pickDefaultHeroLogo(embeddedLogos));
    setTitleLogos(embeddedLogos);
    // `getDetails(... append_to_response=images)` ya trae los logos preferidos.
    // Si hay alguno, puede pintarse sin esperar otra petición desde el móvil.
    setHeroLogoResolved(embeddedLogos.length > 0);
    getTitleLogos(showId, endpointType, { priority: "high" })
      .then((logos) => {
        if (!alive) return;
        const availableLogos = mergeUniqueImages(
          embeddedLogos,
          Array.isArray(logos) ? logos : [],
        );
        setTitleLogos(availableLogos);
        setHeroLogoPath(pickDefaultHeroLogo(availableLogos));
        setHeroLogoResolved(true);
      })
      .catch(() => {
        if (alive) setHeroLogoResolved(true);
      });
    return () => {
      alive = false;
    };
  }, [data?.id, data?.images?.logos, endpointType], heroLogoResolved);

  // Cierra el boton de limpiar rating al tocar fuera del wrapper en movil
  useEffect(() => {
    if (supportsHover || !mobileClearOpen) return;
    const onDown = (e) => {
      if (!ratingWrapRef.current) return;
      if (!ratingWrapRef.current.contains(e.target)) setMobileClearOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [supportsHover, mobileClearOpen]);

  // ID numérico del título guardado en la BBDD propia.
  const movieId = useMemo(() => {
    const n = Number(id);
    return Number.isFinite(n) ? n : null;
  }, [id]);

  // Comprueba si la pelicula esta en alguna lista del usuario
  const inAnyList = useMemo(() => {
    const vals = Object.values(membershipMap || {});
    return vals.some(Boolean);
  }, [membershipMap]);

  // Indicador visual: la pelicula esta en al menos una lista (y ya se cargo la presencia)
  const listActive = !listsPresenceLoading && inAnyList;

  /**
   * Redirige a login si el usuario no esta autenticado.
   * Devuelve true si se redirigió (para abortar la accion en curso).
   */
  const requireLogin = () => {
    if (authenticated || hasBackendSession) {
      return false;
    }
    if (!session || !account?.id) {
      window.location.href = `/login?next=${encodeURIComponent(
        window.location.pathname + window.location.search,
      )}`;
      return true;
    }
    return false;
  };

  /**
   * Carga las listas del usuario desde el backend propio si aun no se han cargado.
   * Usa un abortRef para cancelar si el componente se desmonta.
   */
  const loadListsIfNeeded = async ({ abortRef } = {}) => {
    if (!canUseLists) return [];
    if (Array.isArray(userLists) && userLists.length > 0) return userLists;

    const json = await backendFetchUserLists();
    const lists = Array.isArray(json?.results) ? json.results : [];

    if (abortRef?.current) return [];
    setUserLists(lists);
    return lists;
  };

  /**
   * Comprueba en cuáles listas está presente el título actual.
   * Resuelve la presencia con una sola petición autenticada, sin descargar el
   * contenido completo de cada lista.
   * @param {Object} options
   * @param {Array}  options.lists    - Listas a comprobar (si no se pasa, las carga)
   * @param {boolean} options.silent  - true = no muestra spinner de carga principal
   * @param {Object} options.abortRef - Referencia para cancelar si se desmonta
   */
  const loadPresenceForLists = async ({
    lists,
    silent = false,
    abortRef,
  } = {}) => {
    if (!canUseLists || !movieId) return;

    if (!silent) setListsLoading(true);
    else setListsPresenceLoading(true);

    setListsError("");

    try {
      const base =
        Array.isArray(lists) && lists.length
          ? lists
          : await loadListsIfNeeded({ abortRef });
      if (abortRef?.current) return;

      if (base.length === 0) {
        setMembershipMap({});
        return;
      }

      const controller = new AbortController();
      if (abortRef) abortRef.abortMembership = () => controller.abort();
      const membershipParams = new URLSearchParams({
        tmdbId: String(movieId),
        mediaType: endpointType,
      });
      const response = await fetch(`/api/lists?${membershipParams.toString()}`, {
        cache: "no-store",
        signal: controller.signal,
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload?.error || payload?.message || "Error cargando listas");
      }
      if (abortRef?.current) return;
      const membership = payload?.membership;
      setMembershipMap(
        membership && typeof membership === "object" && !Array.isArray(membership)
          ? membership
          : {},
      );
    } catch (e) {
      if (!abortRef?.current && e?.name !== "AbortError")
        setListsError(e?.message || "Error cargando listas");
    } finally {
      if (abortRef) delete abortRef.abortMembership;
      if (!abortRef?.current) {
        if (!silent) setListsLoading(false);
        else setListsPresenceLoading(false);
      }
    }
  };

  // Carga la presencia en listas al montar o al cambiar de contenido/sesion.
  // Se ejecuta en modo silencioso (sin spinner principal).
  useEffect(() => {
    const abortRef = { current: false };
    if (!canUseLists || !movieId) {
      setMembershipMap({});
      setListsPresenceLoading(false);
      return;
    }

    loadPresenceForLists({ silent: true, abortRef });
    return () => {
      abortRef.current = true;
      abortRef.abortMembership?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canUseLists, movieId, endpointType]);

  // Abre el modal de listas: carga listas y presencia
  const openListsModal = async () => {
    if (requireLogin()) return;
    if (!canUseLists || !movieId) return;

    setListModalOpen(true);
    setListsError("");
    setListQuery("");

    const abortRef = { current: false };
    await loadPresenceForLists({ silent: false, abortRef });
  };

  // Cierra el modal y resetea todos los estados temporales
  const closeListsModal = () => {
    setListModalOpen(false);
    setListQuery("");
    setListsError("");
    setCreateOpen(false);
    setNewListName("");
    setNewListDesc("");
  };

  // Agrega el título actual a una lista específica con actualización optimista.
  const handleAddToSpecificList = async (listId) => {
    if (!canUseLists || !movieId) return;

    const lid = getListId(listId);
    if (!lid) return;
    if (membershipMap?.[lid]) return;

    setBusyListId(lid);
    setListsError("");

    try {
      await backendAddMovieToList({
        listId: lid,
        movieId,
        mediaType: endpointType,
        title: title || undefined,
        posterPath: data?.poster_path || undefined,
        voteAverage: data?.vote_average,
      });

      // Actualizacion optimista: marca como presente antes de confirmar. Solo se
      // llega aquí cuando NO estaba presente (guard arriba), así que +1 item.
      setMembershipMap((prev) => ({ ...(prev || {}), [lid]: true }));
      setUserLists((prev) =>
        (prev || []).map((l) => {
          const id = getListId(l);
          return id === lid
            ? { ...l, item_count: (l.item_count || 0) + 1 }
            : l;
        }),
      );
    } catch (e) {
      setListsError(e?.message || "Error añadiendo a la lista");
    } finally {
      setBusyListId(null);
    }
  };

  // Quita el título de una lista desde el mismo selector. El estado local y el
  // contador se actualizan tras confirmar la eliminación en la BBDD para que el
  // botón de acción y el modal permanezcan sincronizados.
  const handleRemoveFromSpecificList = async (listId) => {
    if (!canUseLists || !movieId) return;

    const lid = getListId(listId);
    if (!lid || !membershipMap?.[lid]) return;

    setBusyListId(lid);
    setListsError("");

    try {
      await backendRemoveMovieFromList({
        listId: lid,
        movieId,
        mediaType: endpointType,
      });

      setMembershipMap((prev) => ({ ...(prev || {}), [lid]: false }));
      setUserLists((prev) =>
        (prev || []).map((list) => {
          const id = getListId(list);
          return id === lid
            ? { ...list, item_count: Math.max(0, (list.item_count || 0) - 1) }
            : list;
        }),
      );
    } catch (e) {
      setListsError(e?.message || "Error quitando de la lista");
    } finally {
      setBusyListId(null);
    }
  };

  // Crea una nueva lista propia en el backend y agrega el título actual.
  const handleCreateListAndAdd = async () => {
    if (!canUseLists || !movieId) return;

    const n = newListName.trim();
    if (!n) return;

    setCreatingList(true);
    setListsError("");

    try {
      const created = await backendCreateUserList({
        name: n,
        description: newListDesc.trim(),
      });

      const newListId = getListId(created?.list_id);
      if (!newListId) throw new Error("No se pudo crear la lista");

      await backendAddMovieToList({
        listId: newListId,
        movieId,
        mediaType: endpointType,
        title: title || undefined,
        posterPath: data?.poster_path || undefined,
        voteAverage: data?.vote_average,
      });

      // Refresca todas las listas del usuario para reflejar la nueva lista
      const json = await backendFetchUserLists();
      const lists = Array.isArray(json?.results) ? json.results : [];
      setUserLists(lists);

      // Marca la pelicula como presente en la nueva lista
      setMembershipMap((prev) => ({ ...(prev || {}), [newListId]: true }));

      setCreateOpen(false);
      setNewListName("");
      setNewListDesc("");
    } catch (e) {
      setListsError(e?.message || "Error creando lista");
    } finally {
      setCreatingList(false);
    }
  };

  // =====================================================================
  // VIDEOS / TRAILERS
  // Carga videos desde TMDb (en espanol e ingles), los fusiona, ordena
  // por relevancia y permite reproducirlos en un modal.
  // =====================================================================

  const [videos, setVideos] = useState(() => restoredValue(backSnapshot, "videos", initialVideos)); // Lista de videos disponibles
  const [videosLoading, setVideosLoading] = useState(() => restoredValue(backSnapshot, "videosLoading", 
    () => !!TMDB_API_KEY && initialVideos.length === 0,
  ));
  const [videosResolved, setVideosResolved] = useState(() => restoredValue(backSnapshot, "videosResolved", 
    () => !TMDB_API_KEY || initialVideos.length > 0,
  ));
  const [videosError, setVideosError] = useState(() => restoredValue(backSnapshot, "videosError", ""));
  const [videoModalOpen, setVideoModalOpen] = useState(false);
  const [activeVideo, setActiveVideo] = useState(null); // Video seleccionado para el modal
  const [soundtrackModalOpen, setSoundtrackModalOpen] = useState(false);
  const [commentModalOpen, setCommentModalOpen] = useState(false);
  const [episodeRatingsModalOpen, setEpisodeRatingsModalOpen] = useState(false);
  const [modalHostReady, setModalHostReady] = useState(false);
  const [activeSoundtrackId, setActiveSoundtrackId] = useState(null);
  const [soundtrackTracks, setSoundtrackTracks] = useState(() => restoredValue(backSnapshot, "soundtrackTracks", []));
  const [soundtrackLoading, setSoundtrackLoading] = useState(false);
  const [soundtrackResolved, setSoundtrackResolved] = useState(() => restoredValue(backSnapshot, "soundtrackResolved", false));
  const [soundtrackError, setSoundtrackError] = useState(() => restoredValue(backSnapshot, "soundtrackError", ""));
  const soundtrackAbortRef = useRef(null);
  const soundtrackInFlightRef = useRef(null);
  const soundtrackLoadedKeyRef = useRef("");

  useEffect(() => {
    setModalHostReady(true);
  }, []);
  // Las secciones de debajo de la cabecera, tras su primer fotograma al
  // llegar navegando en el móvil (ver useDeferredBelowHero).
  const belowHeroReady = useDeferredBelowHero();

  // Selecciona automaticamente el mejor video (trailer oficial preferido)
  const preferredVideo = useMemo(() => pickPreferredVideo(videos), [videos]);
  // Valoración del soundtrack de este título por el usuario (👍 / 👎 / ocultar
  // en el reproductor). Los descartes viajan a /api/soundtrack para que busque
  // otra alternativa; "oculto" apaga todo lo del soundtrack en la ficha.
  const soundtrackFeedback = useMemo(
    () => getSoundtrackFeedback(preferences?.uiSettings, endpointType, id),
    [endpointType, id, preferences?.uiSettings],
  );
  const soundtrackHidden = soundtrackFeedback.status === "hidden";
  const soundtrackExcludeKey = soundtrackFeedback.excluded.join(",");
  const soundtrackSearchQuery = useMemo(() => {
    // Oculto: sin consulta no hay botón, ni sección, ni carga.
    if (!title || soundtrackHidden) return "";
    return [
      title,
      yearIso,
      endpointType === "tv" ? "series soundtrack" : "movie soundtrack",
    ]
      .filter(Boolean)
      .join(" ");
  }, [endpointType, soundtrackHidden, title, yearIso]);
  const soundtrackSpotifySearchUrl = useMemo(() => {
    if (!soundtrackSearchQuery) return "";
    return `https://open.spotify.com/search/${encodeURIComponent(soundtrackSearchQuery)}`;
  }, [soundtrackSearchQuery]);
  const soundtrackRequestKey = useMemo(
    () =>
      [
        SOUNDTRACK_ALGORITHM_VERSION,
        endpointType,
        id,
        title,
        originalTitle,
        yearIso,
        soundtrackExcludeKey && `x:${soundtrackExcludeKey}`,
      ]
        .filter(Boolean)
        .join("|"),
    [endpointType, id, originalTitle, soundtrackExcludeKey, title, yearIso],
  );

  const loadSoundtrack = useCallback(
    async ({ background = false, force = false } = {}) => {
      if (!soundtrackSearchQuery) {
        setSoundtrackTracks([]);
        setSoundtrackError("");
        setSoundtrackLoading(false);
        setSoundtrackResolved(true);
        return;
      }

      if (
        !force &&
        soundtrackLoadedKeyRef.current === soundtrackRequestKey &&
        soundtrackResolved
      ) {
        return;
      }

      const inFlight = soundtrackInFlightRef.current;
      if (!force && inFlight?.key === soundtrackRequestKey) {
        if (!background) {
          setSoundtrackLoading(true);
          try {
            await inFlight.promise;
          } catch {
            // The original request path owns the visible error state.
          } finally {
            setSoundtrackLoading(false);
          }
        }
        return inFlight.promise.catch(() => undefined);
      }

      if (force) {
        soundtrackAbortRef.current?.abort();
      }

      const controller = new AbortController();
      soundtrackAbortRef.current = controller;

      if (!background) {
        setSoundtrackLoading(true);
      }
      setSoundtrackResolved(false);
      setSoundtrackError("");

      const promise = (async () => {
        const params = new URLSearchParams({
          title,
          type: endpointType,
          country: "ES",
          algorithm: SOUNDTRACK_ALGORITHM_VERSION,
        });
        if (originalTitle && originalTitle !== title) {
          params.set("originalTitle", originalTitle);
        }
        if (yearIso) params.set("year", yearIso);
        if (id) params.set("tmdbId", String(id));
        if (soundtrackExcludeKey) {
          params.set(SOUNDTRACK_EXCLUDE_PARAM, soundtrackExcludeKey);
        }

        const response = await fetch(`/api/soundtrack?${params.toString()}`, {
          signal: controller.signal,
          priority: background ? "low" : "high",
        });
        const payload = await response.json();
        if (!response.ok) {
          throw new Error(payload?.error || "No se pudo cargar el soundtrack");
        }
        return payload;
      })();

      soundtrackInFlightRef.current = {
        key: soundtrackRequestKey,
        promise,
      };

      try {
        const payload = await promise;
        const normalized = Array.isArray(payload?.tracks) ? payload.tracks : [];
        const spotifyConfigured = Boolean(payload?.spotifyConfigured);
        const spotifyActive = payload?.spotifyActive !== false;
        const spotifyRateLimited = Boolean(payload?.spotifyRateLimited);
        const retryAfterSecs = Number(payload?.spotifyRetryAfter || 0);

        if (!controller.signal.aborted) {
          soundtrackLoadedKeyRef.current = soundtrackRequestKey;
          setSoundtrackTracks(normalized);
          setSoundtrackError(
            normalized.length
              ? ""
              : soundtrackExcludeKey
                ? "No quedan más alternativas para este soundtrack."
                : !spotifyConfigured
                ? "Spotify no está configurado en el servidor."
                : spotifyRateLimited
                  ? retryAfterSecs > 3600
                    ? `Límite de Spotify alcanzado. Disponible en aprox. ${Math.ceil(retryAfterSecs / 3600)}h.`
                    : retryAfterSecs > 60
                      ? `Límite de Spotify alcanzado. Disponible en aprox. ${Math.ceil(retryAfterSecs / 60)} min.`
                      : "Spotify ha limitado temporalmente las búsquedas. Reinténtalo en breve."
                  : spotifyActive
                    ? "No se encontraron canciones de Spotify para este título."
                    : "Spotify está configurado, pero no se pudo autenticar con la API.",
          );
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setSoundtrackTracks([]);
          setSoundtrackError(
            error?.message || "No se pudo cargar la música del título.",
          );
        }
      } finally {
        if (soundtrackInFlightRef.current?.promise === promise) {
          soundtrackInFlightRef.current = null;
        }
        if (!controller.signal.aborted) {
          if (!background) {
            setSoundtrackLoading(false);
          }
          setSoundtrackResolved(true);
        }
      }
    },
    [
      endpointType,
      id,
      originalTitle,
      soundtrackExcludeKey,
      soundtrackRequestKey,
      soundtrackResolved,
      soundtrackSearchQuery,
      title,
      yearIso,
    ],
  );

  const openSoundtrack = useCallback(
    (trackId = null) => {
      setActiveSoundtrackId(trackId);
      setSoundtrackModalOpen(true);
      void loadSoundtrack({ background: false });
    },
    [loadSoundtrack],
  );

  // MODO SOUNDTRACK: la banda sonora suena de fondo al entrar en la ficha. Se
  // pausa con el tráiler o el reproductor completo abiertos (tienen su propio
  // sonido); en el reproductor se activa o desactiva la reproducción
  // automática.
  const soundtrackAmbient = useAmbientSoundtrack({
    // Oculto en esta ficha: tampoco suena de fondo.
    tracks: soundtrackHidden ? EMPTY_SOUNDTRACK_TRACKS : soundtrackTracks,
    // Ajustes > Reproducción automática del soundtrack.
    enabled: isSoundtrackAutoplayOn(preferences),
    suspended: soundtrackModalOpen || videoModalOpen,
    resetKey: `${endpointType}:${id}`,
  });

  // Interruptor del reproductor del soundtrack: es la MISMA preferencia que
  // Ajustes, así que los dos siempre dicen lo mismo. Al activarlo se borra
  // además el silencio local que dejaba el altavoz cuando hacía de interruptor
  // (versiones anteriores); si no, seguiría sin sonar sin forma de saber por qué.
  const soundtrackAutoplayPref = isSoundtrackAutoplayOn(preferences);
  const { setAutoplay: setAmbientAutoplay } = soundtrackAmbient;
  const handleSoundtrackAutoplayChange = useCallback(
    (value) => {
      if (value) setAmbientAutoplay(true);
      if (value === soundtrackAutoplayPref) return;
      updatePreference?.({
        uiSettings: withSoundtrackAutoplay(preferences?.uiSettings, value),
      });
    },
    [preferences?.uiSettings, setAmbientAutoplay, soundtrackAutoplayPref, updatePreference],
  );

  // 👍 / 👎 / revertir / ocultar del reproductor. Se guarda en la cuenta, por
  // título. `pending` es la acción cuya búsqueda está en curso (el reproductor
  // lo dice en su espera y desactiva el botón mientras tanto).
  const [soundtrackPendingAction, setSoundtrackPendingAction] = useState(null);
  const handleSoundtrackFeedback = useCallback(
    (action) => {
      const current = soundtrackFeedback;
      let next;
      if (action === "confirm") {
        // Pulsar otra vez deja el soundtrack sin valorar.
        next = { ...current, status: current.status === "confirmed" ? null : "confirmed" };
      } else if (action === "dislike") {
        // Apila un rechazo con las colecciones de las que sale el resultado
        // actual; al cambiar los descartes, el efecto de abajo pide otro.
        const rejected = trackCollectionKeys(soundtrackTracks).filter(
          (key) => !current.excluded.includes(key),
        );
        if (!rejected.length) return;
        next = { rejections: [...current.rejections, rejected], status: null };
      } else if (action === "undo") {
        // Revertir: quita el último rechazo y vuelve EXACTAMENTE al soundtrack
        // anterior (es la misma búsqueda de antes y suele estar en caché).
        if (!current.rejections.length) return;
        next = { rejections: current.rejections.slice(0, -1), status: null };
      } else if (action === "reset") {
        next = { rejections: [], status: null };
      } else if (action === "hide") {
        next = { ...current, status: "hidden" };
        setSoundtrackModalOpen(false);
      } else {
        return;
      }
      if (action === "dislike" || action === "undo" || action === "reset") {
        setSoundtrackPendingAction(action);
        setActiveSoundtrackId(null);
        setSoundtrackTracks([]);
        setSoundtrackLoading(true);
      }
      updatePreference?.({
        uiSettings: withSoundtrackFeedback(preferences?.uiSettings, endpointType, id, next),
      });
    },
    [endpointType, id, preferences?.uiSettings, soundtrackFeedback, soundtrackTracks, updatePreference],
  );

  // Cambiaron los descartes (👎, revertir o volver a empezar): pedir el
  // soundtrack con la lista nueva, en primer plano si el reproductor está
  // abierto.
  const lastSoundtrackExcludeKeyRef = useRef(soundtrackExcludeKey);
  useEffect(() => {
    if (lastSoundtrackExcludeKeyRef.current === soundtrackExcludeKey) return;
    lastSoundtrackExcludeKeyRef.current = soundtrackExcludeKey;
    if (!soundtrackSearchQuery) {
      setSoundtrackPendingAction(null);
      return;
    }
    void loadSoundtrack({ background: false, force: true }).finally(() =>
      setSoundtrackPendingAction(null),
    );
  }, [loadSoundtrack, soundtrackExcludeKey, soundtrackSearchQuery]);

  // Abre el modal de video con el video seleccionado
  const openVideo = (v) => {
    if (!v) return;
    setActiveVideo(v);
    setVideoModalOpen(true);
  };

  // Cierra el modal de video
  const closeVideo = () => {
    setVideoModalOpen(false);
    setActiveVideo(null);
  };

  // Resetea el modal de video al cambiar de contenido
  useRestorableEffect(backSnapshot, "soundtrackReset", () => {
    setVideoModalOpen(false);
    setActiveVideo(null);
    setSoundtrackModalOpen(false);
    setCommentModalOpen(false);
    setEpisodeRatingsModalOpen(false);
    setActiveSoundtrackId(null);
    setSoundtrackTracks([]);
    setSoundtrackLoading(false);
    setSoundtrackResolved(false);
    setSoundtrackError("");
    soundtrackLoadedKeyRef.current = "";
    soundtrackInFlightRef.current = null;
    soundtrackAbortRef.current?.abort();
    soundtrackAbortRef.current = null;
  }, [id, endpointType]);

  useEffect(() => {
    if (
      !soundtrackSearchQuery ||
      soundtrackResolved ||
      soundtrackTracks.length
    ) {
      return undefined;
    }

    let idleId = null;
    const timer = window.setTimeout(() => {
      if ("requestIdleCallback" in window) {
        idleId = window.requestIdleCallback(
          () => void loadSoundtrack({ background: true }),
          { timeout: 3500 },
        );
      } else {
        void loadSoundtrack({ background: true });
      }
    }, 1400);

    return () => {
      window.clearTimeout(timer);
      if (idleId !== null && "cancelIdleCallback" in window) {
        window.cancelIdleCallback(idleId);
      }
    };
  }, [
    loadSoundtrack,
    soundtrackResolved,
    soundtrackSearchQuery,
    soundtrackTracks.length,
  ]);

  useRestorableLayoutEffect(backSnapshot, "videosReset", () => {
    if (!TMDB_API_KEY || !id) {
      setVideos(initialVideos);
      setVideosError("");
      setVideosLoading(false);
      setVideosResolved(true);
      return;
    }

    setVideos(initialVideos);
    setVideosError("");
    setVideosLoading(initialVideos.length === 0);
    setVideosResolved(initialVideos.length > 0);
  }, [id, endpointType, initialVideos], videosResolved);

  // Carga los videos de TMDb en espanol e ingles, los fusiona eliminando
  // duplicados, filtra los reproducibles y los ordena por relevancia.
  useRestorableEffect(backSnapshot, "videos", () => {
    let ignore = false;

    // Fetch seguro que devuelve array vacio en caso de error
    const safeFetchVideos = async (language) => {
      if (!TMDB_API_KEY) return [];
      try {
        const json = await getVideos(endpointType, id, language);
        return Array.isArray(json?.results) ? json.results : [];
      } catch {
        return [];
      }
    };

    const load = async () => {
      if (!TMDB_API_KEY || !id) {
        setVideos([]);
        setVideosError("");
        setVideosLoading(false);
        setVideosResolved(true);
        return;
      }

      setVideosLoading(initialVideos.length === 0);
      setVideosError("");

      try {
        const [es, en] = await Promise.all([
          safeFetchVideos("es-ES"),
          safeFetchVideos("en-US"),
        ]);
        if (ignore) return;

        const merged = uniqBy(
          [...initialVideos, ...es, ...en],
          (v) => `${v.site}:${v.key}`,
        ).filter(isPlayableVideo);

        merged.sort((a, b) => rankVideo(a) - rankVideo(b));
        setVideos(merged);
      } catch (e) {
        if (!ignore && initialVideos.length === 0) {
          setVideosError(e?.message || "Error cargando vídeos");
        }
      } finally {
        if (!ignore) {
          setVideosLoading(false);
          setVideosResolved(true);
        }
      }
    };

    load();
    return () => {
      ignore = true;
    };
  }, [id, endpointType, initialVideos], videosResolved && !videosLoading);

  // =====================================================================
  // FILTROS DE PORTADAS Y FONDOS
  // Controla la galeria de imagenes con filtros de resolucion e idioma.
  // =====================================================================

  const [imagesResFilter, setImagesResFilter] = useState(() => restoredValue(backSnapshot, "imagesResFilter", "all")); // Filtro de resolucion: all | 720p | 1080p | 2k | 4k
  const [langES, setLangES] = useState(() => restoredValue(backSnapshot, "langES", true)); // Mostrar imagenes en espanol
  const [langEN, setLangEN] = useState(() => restoredValue(backSnapshot, "langEN", true)); // Mostrar imagenes en ingles
  const [artworkPreloadCount, setArtworkPreloadCount] = useState(() => restoredValue(backSnapshot, "artworkPreloadCount", 4)); // Numero de imagenes a precargar antes de mostrar

  // Controla si la fila de artwork esta lista para mostrarse (precarga completada)
  const [artworkRowReady, setArtworkRowReady] = useState(() => restoredValue(backSnapshot, "artworkRowReady", false));

  // Ref del wrapper de controles de artwork para detectar click fuera
  const artworkControlsWrapRef = useRef(null);
  // ¿Hay algo que cerrar? (panel de filtros o menú de resolución; se actualiza
  // en cada render, ver `resMenuOpen` abajo). El cierre al pulsar fuera escucha
  // TODOS los `mousedown` de la página: cerrar lo ya cerrado volvía a ejecutar
  // la ficha entera en cada clic (p. ej. al alternar póster ↔ backdrop, justo
  // antes del morph).
  const artworkMenusOpenRef = useRef(false);

  // Cierra el panel de filtros de artwork y el menu de resolucion con Escape
  // o al hacer click/touch fuera del wrapper
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") {
        setResMenuOpen?.(false);
      }
    };

    const onDown = (e) => {
      if (!artworkMenusOpenRef.current) return;
      const wrap = artworkControlsWrapRef.current;
      if (!wrap) return;
      if (!wrap.contains(e.target)) {
        setResMenuOpen?.(false);
      }
    };

    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown, { passive: true });

    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
    };
  }, []);

  // -- Dropdown de resolucion --
  const [resMenuOpen, setResMenuOpen] = useState(false);
  artworkMenusOpenRef.current = resMenuOpen;
  const resMenuRef = useRef(null);

  // Cierra el menu de resolucion al hacer click fuera
  useEffect(() => {
    if (!resMenuOpen) return;
    const onDown = (e) => {
      if (!resMenuRef.current) return;
      if (!resMenuRef.current.contains(e.target)) setResMenuOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [resMenuOpen]);

  // Cierra el menu de resolucion al cambiar de pestana de imagenes
  useEffect(() => {
    setResMenuOpen(false);
  }, [activeImagesTab]);

  // Barra de filtros de «Portadas y fondos» (escritorio): la pastilla de la
  // pestaña activa se desliza entre botones y, al cambiar de tipo, los
  // controles que se mueven (ES/EN solo existe en Portada, Backdrop y Logo) se
  // deslizan a su sitio en vez de saltar (FLIP: `capture` antes, `play` tras
  // pintar).
  const artworkControlsBarRef = useRef(null);
  const artworkTabsRef = useRef(null);
  const artworkTabPillRef = useRef(null);
  const [artworkControlsFlip] = useState(createControlsFlip);
  const artworkTabPillPlacedRef = useRef(false);
  const selectArtworkTab = (tab) => {
    if (tab === activeImagesTab) return;
    artworkControlsFlip.capture(artworkControlsBarRef.current);
    // La pastilla sale ya, en el clic: el render de la ficha que sigue (~50 ms)
    // no la retrasa.
    placeTabPill(
      artworkTabPillRef.current,
      artworkTabsRef.current?.querySelector(`[data-artwork-tab="${tab}"]`),
    );
    setActiveImagesTab(tab);
  };
  useLayoutEffect(() => {
    artworkControlsFlip.play(artworkControlsBarRef.current);
    const tabs = artworkTabsRef.current;
    const button = tabs?.querySelector(`[data-artwork-tab="${activeImagesTab}"]`);
    placeTabPill(artworkTabPillRef.current, button, {
      animate: artworkTabPillPlacedRef.current,
    });
    if (button?.offsetWidth) artworkTabPillPlacedRef.current = true;
  }, [activeImagesTab, artworkControlsFlip]);
  // La sección se monta al acercarse (después de este efecto) y, oculta en el
  // móvil (`hidden sm:flex`), mide 0: la pastilla se coloca al montar la barra
  // y cada vez que cambia de tamaño, sin animar.
  const artworkTabsObserverRef = useRef(null);
  const setArtworkTabsNode = useCallback((node) => {
    artworkTabsRef.current = node;
    artworkTabsObserverRef.current?.disconnect();
    artworkTabsObserverRef.current = null;
    if (!node) return;
    const place = () => {
      const button = node.querySelector('[data-artwork-tab][aria-pressed="true"]');
      placeTabPill(artworkTabPillRef.current, button, { animate: false });
      if (button?.offsetWidth) artworkTabPillPlacedRef.current = true;
    };
    place();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(place);
    observer.observe(node);
    artworkTabsObserverRef.current = observer;
  }, []);

  // -- Utilidades de resolucion de imagen --

  // Devuelve el lado mas largo de una imagen (ancho o alto)
  const imgLongSide = (img) =>
    Math.max(Number(img?.width || 0), Number(img?.height || 0));

  // Clasifica la resolucion de una imagen en categorias: 4k, 2k, 1080p, 720p, sd
  const imgResBucket = (img) => {
    const long = imgLongSide(img);
    if (long >= 3840) return "4k";
    if (long >= 2560) return "2k";
    if (long >= 1920) return "1080p";
    if (long >= 1280) return "720p";
    return "sd";
  };

  // Formatea las dimensiones de una imagen como "WxH" para mostrar en la UI
  const imgResLabel = (img) => {
    const w = Number(img?.width || 0);
    const h = Number(img?.height || 0);
    return w > 0 && h > 0 ? `${w}×${h}` : null;
  };

  // Calcula el numero de slides visibles en el carrusel segun el viewport y tipo de imagen
  const getArtworkSlidesPerView = (width, isPoster) => {
    if (isPoster) {
      if (width >= 1280) return 7;
      if (width >= 1024) return 6;
      if (width >= 768) return 5;
      if (width >= 640) return 4;
      if (width >= 500) return 3;
      return 3;
    }
    if (width >= 1280) return 6;
    if (width >= 1024) return 5;
    return 4;
  };

  /**
   * Selecciona el mejor backdrop para el modo preview.
   * Combina todas las fuentes de backdrops disponibles y usa un algoritmo
   * que comparte con DetailModal: prioriza backdrops sin idioma para que el
   * logo se pueda superponer sin texto duplicado.
   * Evita parpadeos: no devuelve fallback generico hasta que la inicializacion termine.
   */
  const detailModalPreviewBackdropFallback = useMemo(() => {
    // Durante la inicializacion no mostramos el backdrop base de TMDb:
    // puede ser una imagen secundaria que sera reemplazada por la seleccion final.
    if (!artworkInitialized) return null;

    // 1. Combinar todas las fuentes posibles de backdrops.
    const allBackdrops = [
      ...(imagesState?.backdrops || []),
      ...(data?.images?.backdrops ? data.images.backdrops : []),
    ];

    // 2. El MISMO helper que el fondo de la ficha y el héroe de DetailModal, en
    // vez de repetir aquí el filtro y el selector: esta copia tenía el fallo del
    // `from: "main"` —descartaba la portada principal aunque viniera fundida con
    // su entrada real de la galería— y una copia que se arregla sola no existe.
    return pickHeroBackdropPath({
      backdropPath: data?.backdrop_path,
      backdrops: allBackdrops,
    });
  }, [
    imagesState?.backdrops,
    data?.images?.backdrops,
    data?.backdrop_path,
    artworkInitialized,
  ]);

  // Backdrop de FONDO de la ficha.
  //
  // MISMO CRITERIO QUE DetailModal, y con la misma función: `pickHeroBackdropPath`
  // (ver tmdbImages.js) resuelve selección del usuario -> mejor textless de la
  // galería -> portada principal. Antes esta ruta usaba `resolveNeutralBackdropPath`
  // —que ordena por ÁREA— y el modal ordenaba por ANCHO, así que para el mismo
  // título la ficha y su vista previa podían enseñar imágenes distintas.
  //
  // `baseBackdropPath` ya NO entra como preferida: era el cálculo de la política
  // anterior (`pickBestBackdropTVNeutralFirst` en la inicialización), y colarlo
  // aquí como "preferido" mantenía viva justo la elección que se está sustituyendo.
  const displayBackdropPath = useMemo(() => {
    // Sin override remoto conocido todavía, no se elige un backdrop "por
    // defecto" de la galería: se vería sustituido al llegar la selección del
    // usuario. `selectedBackgroundPath` ya es seguro de usar en cuanto se
    // conoce (caché local o respuesta remota), pase lo que pase con el resto.
    if (!remoteArtworkChecked && !selectedBackgroundPath) return null;
    return pickHeroBackdropPath({
      backdropPath: data?.backdrop_path,
      backdrops: imagesState?.backdrops,
      preferredPaths: [selectedBackgroundPath, communityBackgroundPath],
    });
  }, [
    imagesState?.backdrops,
    selectedBackgroundPath,
    communityBackgroundPath,
    data?.backdrop_path,
    remoteArtworkChecked,
  ]);

  // El cambio de modo de la portada es independiente de la pestaña «Vista
  // previa». Usa la escalera de idioma de toda la app (inglés → español →
  // original → sin idioma) al alternar entre Póster y Backdrop.
  const posterBackdropFallback = useMemo(() => {
    // Además de esperar a la inicialización, se espera a saber si hay un
    // backdrop de preview personalizado remoto (`remoteArtworkChecked`): si
    // no, este fallback "por defecto" pintaría antes que la selección del
    // usuario y luego sería sustituido -- el parpadeo que se quiere evitar.
    if (!artworkInitialized || !remoteArtworkChecked) return null;

    // El backdrop elegido en la pestaña «Backdrop» (propio y, sin él, el más
    // votado) manda sobre el de la escalera de idiomas.
    if (selectedCardBackdropPath) return selectedCardBackdropPath;
    if (communityCardBackdropPath) return communityCardBackdropPath;

    const allBackdrops = [
      ...(imagesState?.backdrops || []),
      ...(data?.images?.backdrops ? data.images.backdrops : []),
    ];
    const bestPath = pickLadderBackdrop(allBackdrops, {
      originalLanguage: data?.original_language,
    })?.file_path;
    // `data.backdrop_path` no trae su metadato de idioma, así que no puede ser
    // un fallback seguro para este modo: sin ningún backdrop de la escalera no
    // se abre la vista previa.
    return bestPath || null;
  }, [
    imagesState?.backdrops,
    data?.images?.backdrops,
    data?.original_language,
    artworkInitialized,
    remoteArtworkChecked,
    selectedCardBackdropPath,
    communityCardBackdropPath,
  ]);

  // Póster del hero móvil. Se prioriza el arte sin idioma para no duplicar el
  // logo, pero algunas series (por ejemplo realities) solo tienen pósteres
  // localizados en TMDb. En ese caso usamos el mejor disponible: dejar la ruta
  // vacía ocultaba por completo la capa móvil y dejaba la pantalla negra.
  const mobileNeutralPosterPath = useMemo(() => {
    if (selectedMobilePosterPath) return selectedMobilePosterPath;
    // Aún no se sabe si hay un póster móvil personalizado remoto: no calcular
    // el "por defecto" todavía, o parpadearía al llegar el override.
    if (!remoteArtworkChecked) return null;
    if (communityMobilePosterPath) return communityMobilePosterPath;

    // La imagen principal carece de metadatos de idioma, así que no puede
    // considerarse neutra. Se excluye hasta el fallback final para preservar la
    // preferencia por una imagen confirmada por TMDb como textless.
    const galleryPosters = (imagesState?.posters || []).filter(
      (poster) => poster?.file_path && poster.from !== "main",
    );
    const bestFromGallery =
      pickMobileNeutralPoster(galleryPosters)?.file_path || null;

    return (
      bestFromGallery ||
      asTmdbPath(basePosterPath) ||
      asTmdbPath(data?.poster_path) ||
      asTmdbPath(data?.profile_path) ||
      null
    );
  }, [
    imagesState?.posters,
    selectedMobilePosterPath,
    communityMobilePosterPath,
    remoteArtworkChecked,
    basePosterPath,
    data?.poster_path,
    data?.profile_path,
  ]);

  // `heroLogoPath` es el logo "recomendado" (calculado de TMDb): no se muestra
  // hasta saber si hay un logo personalizado remoto, para no parpadear.
  const displayHeroLogoPath =
    selectedLogoPath ||
    communityLogoPath ||
    (remoteArtworkChecked ? heroLogoPath : null) ||
    null;

  /**
   * Procesa y filtra la galeria de artwork segun la pestana activa (posters/backdrops/background),
   * filtros de resolucion e idioma. Devuelve la lista ordenada, el aspect ratio,
   * el tamano de imagen y la ruta activa actual.
   */
  const artworkSelection = useMemo(() => {
    const isLogoTab = activeImagesTab === "logos";
    // MÓVIL: dos pestañas para la MISMA capa (la portada del hero): «Portada»
    // (sin idioma, con el logo encima) y «Con idioma» (trae el título impreso,
    // así que el logo se oculta: ver `mobilePosterHasBurnedTitle`).
    const isLocalizedPosterTab =
      isMobileViewport && activeImagesTab === "localizedPosters";
    const isMobilePosterTab =
      isMobileViewport && (activeImagesTab === "posters" || isLocalizedPosterTab);
    // MÓVIL: «Tarjetas» elige la portada de las tarjetas de páginas y
    // dashboards, que es la de escritorio (kind `poster`); la del hero móvil
    // no sale de la ficha.
    const isCardPosterTab = activeImagesTab === "cardPosters";
    // «Backdrop»: backdrop CON idioma de la portada en modo backdrop y de las
    // tarjetas backdrop (kind `cardBackdrop`).
    const isCardBackdropTab = activeImagesTab === "cardBackdrops";
    const isPoster =
      activeImagesTab === "posters" || isLocalizedPosterTab || isCardPosterTab;
    const rawList = isLogoTab
      ? titleLogos
      : isPoster
        ? imagesState?.posters
        : imagesState?.backdrops;

    const isBackdropTab = activeImagesTab === "backdrops";
    const isBackgroundTab = activeImagesTab === "background";
    const aspect = isPoster ? "aspect-[2/3]" : "aspect-[16/9]";
    const size = isPoster ? "w342" : isLogoTab ? "w500" : "w780";

    const currentPosterActive =
      (selectedPosterPath || communityPosterPath || basePosterPath || data?.profile_path) ?? null;
    const currentMobilePosterActive =
      selectedMobilePosterPath || mobileNeutralPosterPath || null;

    // Vista previa de la galería: mismo backdrop neutro que DetailModal.
    const previewFallback = detailModalPreviewBackdropFallback;

    const currentPreviewActive =
      selectedPreviewBackdropPath || communityPreviewBackdropPath || previewFallback;

    // Fondo: la MISMA ruta que pinta el hero de escritorio (ver
    // `displayBackdropPath` y `heroBackgroundPath`). Antes se marcaba
    // `baseBackdropPath || data.backdrop_path`, la política anterior que el
    // fondo ya no usa, así que la galería señalaba una imagen distinta de la
    // que se estaba viendo detrás de la ficha.
    const currentBackgroundActive =
      displayBackdropPath || data?.backdrop_path || null;

    const activePath = isLogoTab
      ? displayHeroLogoPath
      : isMobilePosterTab
        ? currentMobilePosterActive
      : isCardPosterTab
        ? // Solo la elegida a propósito: sin ella cada tarjeta usa su
          // portada automática, que no tiene por qué ser la de la ficha.
          selectedPosterPath || null
      : isCardBackdropTab
        ? // La que enseña la portada en modo backdrop.
          posterBackdropFallback || null
      : isPoster
        ? currentPosterActive
      : isBackdropTab
        ? currentPreviewActive
        : currentBackgroundActive;

    const withPath = (rawList || []).filter((img) => !!img?.file_path);

    const normLang = (lang) =>
      String(lang || "")
        .trim()
        .toLowerCase();

    const isLangES = (lang) => lang === "es" || lang === "es-es";
    const isLangEN = (lang) => lang === "en" || lang === "en-us";

    const matchesLang = (img) => {
      const lang = normLang(img?.iso_639_1);
      if (!lang) return false;
      return (langES && isLangES(lang)) || (langEN && isLangEN(lang));
    };

    // Filtrar imagenes por resolucion e idioma, siempre incluyendo la imagen activa
    // Las dos pestañas de portada móvil solo enseñan las suyas (también la
    // elegida: se marca en la que le corresponde, no en las dos).
    // «Con idioma» y «Tarjetas»: solo portadas en español e inglés (los
    // botones de idioma de la hoja); si el título no tiene ninguna, las de los
    // idiomas que haya y, en «Tarjetas», sin ninguna con idioma, todas.
    const localizedPool = (() => {
      if (!isLocalizedPosterTab && !isCardPosterTab && !isCardBackdropTab) return null;
      const localized = withPath.filter((img) => !isLanguageNeutralImage(img));
      const spanishOrEnglish = localized.filter(matchesLang);
      const pool = spanishOrEnglish.length ? spanishOrEnglish : localized;
      // «Tarjetas» y «Backdrop» no se quedan vacías sin imágenes con idioma.
      const orAll = (isCardPosterTab || isCardBackdropTab) && !pool.length;
      return new Set((orAll ? withPath : pool).map((img) => img.file_path));
    })();
    const inMobilePosterTab = (img) =>
      isLocalizedPosterTab ? !isLanguageNeutralImage(img) : isLanguageNeutralImage(img);

    const filtered = withPath.filter((img) => {
      const fp = img?.file_path;
      if (isMobilePosterTab && !inMobilePosterTab(img)) return false;
      if (fp === activePath) return true; // Siempre incluir la imagen activa
      if (localizedPool && !localizedPool.has(fp)) return false;

      if (imagesResFilter !== "all") {
        const b = imgResBucket(img);
        const target = imagesResFilter === "2k" ? "2k" : imagesResFilter;
        if (b !== target) return false;
      }

      if (isBackgroundTab) {
        return !img?.iso_639_1;
      }

      if (isMobilePosterTab || localizedPool) return true;

      if (isLogoTab) return matchesLang(img);

      if (isBackdropTab) {
        // Vista previa: el mismo arte neutro que DetailModal para poder mostrar
        // un logo encima. El fallback relajado cubre títulos que no lo tengan.
        return img.from !== "main" && isLanguageNeutralImage(img);
      }

      // Posters: solo ES/EN según filtros activos
      return matchesLang(img);
    });

    // Fallback relajado: si los filtros son demasiado restrictivos, se relajan
    const relaxed = (() => {
      if (!withPath.length) return [];
      // Portada móvil y «Tarjetas»: se relaja la resolución, nunca el idioma.
      if (localizedPool) {
        return withPath.filter(
          (img) =>
            (!isMobilePosterTab || inMobilePosterTab(img)) &&
            (localizedPool.has(img.file_path) || img.file_path === activePath),
        );
      }
      if (isMobilePosterTab) return withPath.filter(inMobilePosterTab);
      if (isBackgroundTab) {
        const neutral = withPath.filter((img) => !img?.iso_639_1);
        return neutral.length ? neutral : withPath;
      }
      if (isBackdropTab) {
        const galleryBackdrops = withPath.filter(
          (img) => img.from !== "main",
        );
        const neutral = galleryBackdrops.filter(isLanguageNeutralImage);
        if (neutral.length) return neutral;
        return galleryBackdrops.length ? galleryBackdrops : withPath;
      }
      if (isPoster) {
        const neutral = withPath.filter((img) => !img?.iso_639_1);
        return neutral.length ? neutral : withPath;
      }
      if (isLogoTab) {
        const matching = withPath.filter(matchesLang);
        return matching.length ? matching : withPath;
      }
      return withPath;
    })();

    const usable = filtered.length ? filtered : relaxed;

    // Reordenar: en TODAS las pestañas la imagen seleccionada va primero y el
    // resto conserva su orden relativo (al elegir otra, la anterior vuelve a
    // su sitio original, no se queda en cabeza).
    const ordered = (() => {
      if (activePath && usable.length > 0) {
        const activeIdx = usable.findIndex((x) => x?.file_path === activePath);
        if (activeIdx > 0) {
          // Mover el activo al principio
          return [
            usable[activeIdx],
            ...usable.slice(0, activeIdx),
            ...usable.slice(activeIdx + 1),
          ];
        }
      }
      return usable;
    })();

    return {
      ordered,
      isPoster,
      isMobilePosterTab,
      isLocalizedPosterTab,
      isCardPosterTab,
      isCardBackdropTab,
      isLogoTab,
      isBackdropTab,
      isBackgroundTab,
      aspect,
      size,
      activePath,
    };
  }, [
    activeImagesTab,
    communityPosterPath,
    communityPreviewBackdropPath,
    isMobileViewport,
    imagesState?.posters,
    imagesState?.backdrops,
    titleLogos,
    imagesResFilter,
    langES,
    langEN,
    selectedPosterPath,
    selectedMobilePosterPath,
    basePosterPath,
    data?.profile_path,
    mobileNeutralPosterPath,
    displayHeroLogoPath,
    detailModalPreviewBackdropFallback,
    selectedPreviewBackdropPath,
    displayBackdropPath,
    data?.backdrop_path,
    posterBackdropFallback,
  ]);

  // «Con idioma» solo existe en móvil: en escritorio la portada es otra capa.
  useEffect(() => {
    if (
      // «Vista previa» ya no está en la ficha (se edita en DetailModal): una
      // vuelta atrás que la restaure cae en la portada.
      activeImagesTab === "backdrops" ||
      // En el móvil la fila del título no tiene botones: la galería enseña
      // siempre la portada y el resto de pestañas está en la vista lateral.
      (isMobileViewport && activeImagesTab !== "posters") ||
      (!isMobileViewport &&
        (activeImagesTab === "localizedPosters" || activeImagesTab === "cardPosters"))
    ) {
      setActiveImagesTab("posters");
    }
  }, [isMobileViewport, activeImagesTab]);

  // REORDENACIÓN ANIMADA (FLIP) al elegir una imagen de la galería.
  //
  // La seleccionada pasa a ser la primera y el resto se desplaza un hueco. Sin
  // animación, las tarjetas «saltaban» de sitio y la elegida desaparecía de la
  // vista si el carrusel estaba desplazado. Al pulsar se fotografía la posición
  // en pantalla de cada tarjeta (First); tras el re-render con el nuevo orden,
  // el carrusel vuelve al inicio y se mide otra vez (Last). Cada tarjeta arranca
  // desplazada a donde estaba (Invert) y se desliza a su sitio (Play). Al medir
  // en coordenadas de pantalla, la vuelta al inicio del carrusel queda incluida
  // en el mismo movimiento.
  const artworkRowRef = useRef(null);
  const artworkSwiperRef = useRef(null);
  const artworkFlipRef = useRef(null);

  const captureArtworkFlip = useCallback(() => {
    const row = artworkRowRef.current;
    if (!row) return;
    const rects = new Map();
    row.querySelectorAll("[data-artwork-path]").forEach((el) => {
      rects.set(el.dataset.artworkPath, el.getBoundingClientRect());
    });
    artworkFlipRef.current = { rects, at: performance.now() };
  }, []);

  useLayoutEffect(() => {
    const snapshot = artworkFlipRef.current;
    if (!snapshot) return;
    artworkFlipRef.current = null;
    // Un clic que no cambia el orden (p. ej. la imagen ya activa) no debe
    // animar un re-render posterior que no tenga nada que ver.
    if (performance.now() - snapshot.at > 1000) return;

    const swiper = artworkSwiperRef.current;
    if (swiper && !swiper.destroyed) {
      swiper.update?.();
      swiper.slideTo?.(0, 0);
    }

    const row = artworkRowRef.current;
    if (!row) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

    row.querySelectorAll("[data-artwork-path]").forEach((el) => {
      const before = snapshot.rects.get(el.dataset.artworkPath);
      if (!before) return;
      const after = el.getBoundingClientRect();
      const dx = before.left - after.left;
      if (Math.abs(dx) < 1) return;
      el.animate(
        [
          { transform: `translateX(${dx}px)` },
          { transform: "translateX(0)" },
        ],
        { duration: 480, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
      );
    });
  }, [artworkSelection.ordered]);

  // IDENTIDAD de la fila: qué imágenes hay (pestaña, tamaño y el CONJUNTO de
  // rutas), sin su orden. Elegir una imagen solo la REORDENA —pasa a la
  // primera posición con la animación FLIP de arriba—, así que la identidad no
  // cambia y la precarga de abajo no vuelve a ocultar el carrusel.
  const artworkRowIdentity = useMemo(
    () =>
      [
        activeImagesTab,
        artworkSelection.size,
        ...(artworkSelection.ordered || [])
          .map((img) => img?.file_path)
          .filter(Boolean)
          .sort(),
      ].join("|"),
    [activeImagesTab, artworkSelection.size, artworkSelection.ordered],
  );

  // Imágenes que se esperan antes de enseñar una fila (ver `ArtworkRowSwap`):
  // las que caben en la de ESA pestaña (+1, la que asoma). No se usa
  // `artworkPreloadCount`, que aún es el de la pestaña anterior.
  const artworkRowPreloadImages = (selection) => {
    const { ordered, isPoster } = selection;
    const visibleCount = getArtworkSlidesPerView(window.innerWidth, isPoster) + 1;
    return (ordered || [])
      .slice(0, visibleCount)
      .map((img) => img?.file_path)
      .filter(Boolean)
      .map((filePath) => artworkCardImage(selection, filePath));
  };

  // Recalcula cuantas imagenes precargar al cambiar el tamano del viewport
  useEffect(() => {
    if (typeof window === "undefined") return;

    const updateCount = () => {
      const { isPoster } = artworkSelection;
      const count = getArtworkSlidesPerView(window.innerWidth, isPoster);
      setArtworkPreloadCount(count);
    };

    updateCount();
    window.addEventListener("resize", updateCount);
    return () => window.removeEventListener("resize", updateCount);
  }, [artworkSelection]);

  /**
   * useLayoutEffect de inicializacion de artwork.
   * Resetea todos los estados de imagen y carga las preferencias guardadas
   * del usuario desde localStorage (poster, backdrop, background seleccionados).
   * Se ejecuta antes del paint para evitar flashes visuales.
   */
  useLayoutEffect(() => {
    // Recupera el modo de portada guardado, como hacía originalmente… pero SOLO
    // en dispositivos con puntero. En táctil se fuerza "poster": allí no existen
    // las zonas para alternar, así que si heredara un "preview" guardado desde
    // escritorio la portada se quedaría en backdrop sin forma de volver.
    //
    // Se consulta `matchMedia` directamente y no el estado `supportsHover`
    // porque ese arranca en false y se resuelve en un efecto posterior: aquí
    // haría creer que todo es táctil y nunca se restauraría la preferencia.
    // matchMedia es síncrono, así que en el montaje ya da el valor correcto.
    const canHover =
      typeof window !== "undefined" &&
      window.matchMedia?.("(hover: hover)")?.matches === true;

    let savedMode = "poster";
    if (canHover) {
      try {
        savedMode =
          window.localStorage.getItem(globalViewModeStorageKey) || "poster";
      } catch {
        // localStorage no disponible
      }
    }

    setPosterViewMode(savedMode);
    setPosterLayoutMode(savedMode);
    setPosterModeHydrated(true);
  }, []);

  useRestorableLayoutEffect(backSnapshot, "artworkReset", () => {
    setPosterResolved(false);
    setPosterLowLoaded(false);
    setPosterHighLoaded(false);
    setPosterImgError(false);
    setArtworkInitialized(false);
    posterSettledRef.current = false;

    const initialPoster = readArtworkPreference(posterStorageKey);
    const initialMobilePoster = readArtworkPreference(mobilePosterStorageKey);
    const initialLogo = readArtworkPreference(logoStorageKey);
    const initialPreviewBackdrop = readArtworkPreference(
      previewBackdropStorageKey,
    );
    const initialCardBackdrop = readArtworkPreference(cardBackdropStorageKey);
    const initialBackdrop = readArtworkPreference(backgroundStorageKey);

    // ¿Toca renunciar a los overrides en esta visita? `isMobileViewport` es
    // estado y todavía vale `false` aquí (se resuelve en un efecto posterior),
    // así que el viewport se consulta directamente a `matchMedia` -- mismo
    // breakpoint que ese estado.
    const skipOverrides = shouldSkipRemoteArtwork({
      mobileViewport:
        typeof window !== "undefined" &&
        window.matchMedia("(max-width: 640px)").matches,
    });
    setArtworkOverridesSkipped(skipOverrides);
    setArtworkGalleryReached(false);

    // Instantánea persistida de overrides: la MISMA que cachea AuthContext,
    // pero leída de localStorage aquí y de forma síncrona. Es lo que permite
    // abrir la puerta (`remoteArtworkChecked`) en el primer efecto de layout,
    // antes de cualquier pintado, en vez de esperar dos re-renders a que
    // AuthContext se hidrate (su efecto es de un ancestro: corre DESPUÉS de
    // este) o, si no hay caché de auth, a que responda la red. En móvil esa
    // espera era justo el retraso con el que arrancaba la descarga del póster.
    //
    // `null` = no hay instantánea (primerísima visita del dispositivo): se
    // mantiene el comportamiento anterior de esperar a la comprobación remota.
    // `{}` = hay instantánea y este título no tiene selección propia, lo que
    // confirma el caso negativo con la misma certeza que el servidor.
    // Se lee también en móvil + red externa: es localStorage, no cuesta red.
    const persistedOverride = readPersistedArtworkOverride({
      type: endpointType,
      id,
    });

    // La selección se aplica en el MISMO efecto que abre la puerta: si se
    // abriera antes de aplicarla, se pintaría la imagen por defecto y el
    // override llegaría después -- el parpadeo que este estado evita.
    const initialFor = (kind, storageKey, localValue) => {
      if (!persistedOverride) return localValue;
      const filePath = persistedOverride[kind] || null;
      // La instantánea manda sobre la copia por título: si el usuario reseteó
      // la portada en otro dispositivo, esta clave local queda obsoleta.
      writeArtworkPreference(storageKey, filePath);
      return filePath;
    };

    setBaseBackdropPath(initialBackdrop);
    setBasePosterPath(initialPoster);
    setSelectedPosterPath(initialFor("poster", posterStorageKey, initialPoster));
    setSelectedMobilePosterPath(
      initialFor("mobilePoster", mobilePosterStorageKey, initialMobilePoster),
    );
    setSelectedPreviewBackdropPath(
      initialFor("backdrop", previewBackdropStorageKey, initialPreviewBackdrop),
    );
    setSelectedCardBackdropPath(
      initialFor("cardBackdrop", cardBackdropStorageKey, initialCardBackdrop),
    );
    setSelectedBackgroundPath(
      initialFor("background", backgroundStorageKey, initialBackdrop),
    );
    setSelectedLogoPath(initialFor("logo", logoStorageKey, initialLogo));
    // Nuevo título: solo se vuelve a cerrar la puerta cuando NO hay
    // instantánea que confirme sus overrides. La revalidación remota de más
    // abajo sigue corriendo y sigue siendo la fuente de verdad.
    // En móvil + red externa la puerta se abre de inmediato con la selección
    // local: la consulta remota no se espera (se hace al llegar a la galería).
    setRemoteArtworkChecked(skipOverrides || Boolean(persistedOverride));
    // No activar posterResolved hasta que initArtwork termine

    // La galería se siembra YA con las imágenes del SSR, no solo con la portada
    // principal. Es lo que decide qué portada pide el navegador primero en
    // móvil: `mobileNeutralPosterPath` elige el mejor arte SIN IDIOMA de esta
    // lista, y con la lista vacía caía en la portada principal (localizada).
    // Como `initArtwork` es un efecto normal —corre DESPUÉS de pintar—, la
    // galería llegaba tarde: se pedía la principal, y al llegar la lista se
    // sustituía por el arte neutro. Dos portadas descargadas por visita, y la
    // buena empezando la última. `data.images` ya está en props desde el primer
    // render, así que no hay nada que esperar: `initArtwork` sigue haciendo su
    // fusión después (idempotente) y añadiendo lo que venga de la API.
    const ssrPosters = data?.images?.posters || [];
    const ssrBackdrops = data?.images?.backdrops || [];
    setImagesState({
      posters: mergeUniqueImages(
        data.poster_path ? [{ file_path: data.poster_path, from: "main" }] : [],
        ssrPosters,
      ),
      backdrops: mergeUniqueImages(
        data.backdrop_path
          ? [{ file_path: data.backdrop_path, from: "main" }]
          : [],
        ssrBackdrops,
      ),
    });
    setImagesLoading(false);
    setImagesError("");
    setActiveImagesTab("posters");

    // No resetear posterViewMode/posterLayoutMode - respetar la preferencia global
    // Ya se inicializan desde localStorage en el useState inicial

    setActiveTab("details");
    setActiveSection(null);

    // No activar artworkInitialized aqui - esperar a que initArtwork termine
  }, [
    id,
    endpointType,
    data?.poster_path,
    data?.backdrop_path,
    data?.profile_path,
    data?.images?.posters,
    data?.images?.backdrops,
    posterStorageKey,
    mobilePosterStorageKey,
    logoStorageKey,
    backgroundStorageKey,
    previewBackdropStorageKey,
    cardBackdropStorageKey,
  ]);

  // La caché global de preferencias guarda una instantánea COMPLETA de los
  // overrides del usuario, incluidos los títulos que no tienen ninguno. Eso
  // permite distinguir «no hay selección personalizada» de «todavía no lo
  // sabemos» y montar las imágenes de TMDb antes de consultar de nuevo el NAS.
  //
  // La revalidación remota de abajo se mantiene intacta: si otro dispositivo
  // cambió una selección, la respuesta más reciente sigue siendo la fuente de
  // verdad y actualiza esta vista.
  // En móvil + red externa también se aplica: son las preferencias que ya trae
  // la sesión, sin ninguna consulta extra al NAS.
  const cachedArtworkOverride = useMemo(() => {
    return resolveCachedArtworkOverride({
      preferences,
      cached: preferencesCached,
      authenticated,
      type: endpointType,
      id,
    });
  }, [
    authenticated,
    preferencesCached,
    preferences,
    endpointType,
    id,
  ]);

  useLayoutEffect(() => {
    if (cachedArtworkOverride == null) return;

    const restore = (kind, storageKey, setter) => {
      const filePath = cachedArtworkOverride?.[kind] || null;
      writeArtworkPreference(storageKey, filePath);
      setter(filePath);
    };

    restore("poster", posterStorageKey, setSelectedPosterPath);
    restore("mobilePoster", mobilePosterStorageKey, setSelectedMobilePosterPath);
    restore("logo", logoStorageKey, setSelectedLogoPath);
    restore(
      "backdrop",
      previewBackdropStorageKey,
      setSelectedPreviewBackdropPath,
    );
    restore("cardBackdrop", cardBackdropStorageKey, setSelectedCardBackdropPath);
    restore("background", backgroundStorageKey, setSelectedBackgroundPath);
    setRemoteArtworkChecked(true);
  }, [
    cachedArtworkOverride,
    posterStorageKey,
    mobilePosterStorageKey,
    logoStorageKey,
    previewBackdropStorageKey,
    cardBackdropStorageKey,
    backgroundStorageKey,
  ]);

  // La preferencia remota pertenece al usuario autenticado y es la fuente de
  // verdad entre dispositivos. La caché local solo pinta de inmediato mientras
  // llega la respuesta. Un restablecimiento remoto elimina también esa caché.
  //
  // Se lanza YA al montar, sin esperar a `authHydrated`: la API ya autentica
  // por cookies (`credentials: "include"`), así que esperar el propio ciclo de
  // hidratación de auth del cliente (su propia llamada a /api/auth/me) solo
  // encadenaba dos idas y vueltas en serie en vez de una -- justo el tiempo
  // que se quiere evitar que se note como una tarjeta vacía. Sin sesión, la
  // API devuelve simplemente "sin overrides" igual de rápido.
  //
  // Además marca `remoteArtworkChecked` cuando se resuelve esta comprobación
  // (éxito o fallo -- `finally` evita que las imágenes por defecto se queden
  // ocultas para siempre si la petición falla).
  useEffect(() => {
    // Móvil + red externa: ESTA es la petición que se ahorra. No se lanza hasta
    // que la galería de portadas se acerca a pantalla; si no se llega a ella,
    // la visita entera no consulta el NAS.
    if (artworkOverridesSkipped && !artworkGalleryReached) return;

    let cancelled = false;
    const revisionAtStart = artworkPreferenceRevisionRef.current;

    const restoreRemoteArtwork = async () => {
      try {
        const overrides = await fetchArtworkOverride({ type: endpointType, id });
        if (
          cancelled ||
          overrides == null ||
          artworkPreferenceRevisionRef.current !== revisionAtStart
        ) {
          return;
        }

        const restore = (kind, storageKey, setter) => {
          const filePath = overrides?.[kind] || null;
          writeArtworkPreference(storageKey, filePath);
          setter(filePath);
        };

        restore("poster", posterStorageKey, setSelectedPosterPath);
        restore("mobilePoster", mobilePosterStorageKey, setSelectedMobilePosterPath);
        restore("logo", logoStorageKey, setSelectedLogoPath);
        restore(
          "backdrop",
          previewBackdropStorageKey,
          setSelectedPreviewBackdropPath,
        );
        restore("cardBackdrop", cardBackdropStorageKey, setSelectedCardBackdropPath);
        restore("background", backgroundStorageKey, setSelectedBackgroundPath);
        cacheArtworkOverrides?.({
          type: endpointType,
          id,
          changes: [
            { kind: "poster", filePath: overrides?.poster || null },
            {
              kind: "mobilePoster",
              filePath: overrides?.mobilePoster || null,
            },
            { kind: "logo", filePath: overrides?.logo || null },
            { kind: "backdrop", filePath: overrides?.backdrop || null },
            { kind: "cardBackdrop", filePath: overrides?.cardBackdrop || null },
            { kind: "background", filePath: overrides?.background || null },
          ],
        });
      } finally {
        if (!cancelled) setRemoteArtworkChecked(true);
      }
    };

    void restoreRemoteArtwork();
    return () => {
      cancelled = true;
    };
  }, [
    artworkOverridesSkipped,
    artworkGalleryReached,
    id,
    endpointType,
    posterStorageKey,
    mobilePosterStorageKey,
    logoStorageKey,
    previewBackdropStorageKey,
    cardBackdropStorageKey,
    backgroundStorageKey,
    account?.id,
    cacheArtworkOverrides,
  ]);

  /**
   * Inicializacion asincrona del artwork.
   * Para series TV: carga imagenes extra de todas las temporadas y selecciona las mejores.
   * Para peliculas sin imagenes SSR: carga imagenes desde la API de TMDb.
   * Resuelve las imágenes seleccionadas sin bloquear el primer render del
   * póster. La imagen visible se solicita directamente desde el markup: esperar
   * aquí una precarga añadía una cadena de red innecesaria en móvil.
   */
  useRestorableEffect(backSnapshot, "artwork", () => {
    let cancelled = false;

    const initArtwork = async () => {
      setArtworkInitialized(false);

      let poster = data.poster_path || data.profile_path || null;
      let backdrop = data.backdrop_path || null;
      const originalLanguage = data?.original_language;

      // La ficha ya trae una portada principal. Pintarla de inmediato evita que
      // el usuario espere la consulta secundaria de `/images` antes incluso de
      // que el navegador pueda iniciar la descarga. Cuando llegue una selección
      // mejor, la lógica existente la sustituye con su transición habitual.
      if (poster) {
        setBasePosterPath((current) => current || asTmdbPath(poster));
      }

      if (data?.images) {
        const bestPoster = pickLadderPoster(data.images.posters, { originalLanguage });
        if (bestPoster?.file_path) poster = bestPoster.file_path;

        setImagesState((prev) => ({
          posters: mergeUniqueImages(prev.posters, data.images.posters || []),
          backdrops: mergeUniqueImages(
            prev.backdrops,
            data.images.backdrops || [],
          ),
        }));
      }

      if (endpointType === "tv" && TMDB_API_KEY) {
        // Si el servidor ya proporcionó las imágenes (via append_to_response=images),
        // usarlas directamente con los selectores TV-optimizados y omitir el fetch adicional.
        const hasServerImages =
          (data?.images?.posters?.length ?? 0) > 0 ||
          (data?.images?.backdrops?.length ?? 0) > 0;

        const tvPosters = hasServerImages ? data.images.posters || [] : null;
        const tvBackdrops = hasServerImages
          ? data.images.backdrops || []
          : null;

        if (!hasServerImages) {
          try {
            setImagesLoading(true);
            setImagesError("");

            const fetched = await getImages(endpointType, id, tmdbImageLanguages(originalLanguage));

            if (!cancelled) {
              const bestPoster = pickLadderPoster(fetched.posters, { originalLanguage });
              const bestBackdropForBackground = pickBestBackdropTVNeutralFirst(
                fetched.backdrops,
              );
              const bestPosterPath = asTmdbPath(bestPoster);
              const bestBackdropPath = asTmdbPath(bestBackdropForBackground);

              if (!cancelled) {
                if (bestPosterPath) poster = bestPosterPath;
                if (bestBackdropPath) backdrop = bestBackdropPath;

                setImagesState((prev) => ({
                  posters: mergeUniqueImages(prev.posters, fetched.posters),
                  backdrops: mergeUniqueImages(
                    prev.backdrops,
                    fetched.backdrops,
                  ),
                }));
              }
            }
          } catch (e) {
            if (!cancelled) console.error("Error cargando imagenes TV:", e);
          } finally {
            if (!cancelled) setImagesLoading(false);
          }
        } else {
          // Imágenes del servidor: aplicar selectores TV-optimizados sin fetch adicional
          const bestPoster = pickLadderPoster(tvPosters, { originalLanguage });
          const bestBackdropForBackground =
            pickBestBackdropTVNeutralFirst(tvBackdrops);
          const bestPosterPath = asTmdbPath(bestPoster);
          const bestBackdropPath = asTmdbPath(bestBackdropForBackground);

          if (!cancelled) {
            if (bestPosterPath) poster = bestPosterPath;
            if (bestBackdropPath) backdrop = bestBackdropPath;
            // Las imágenes ya fueron mergeadas en el bloque data?.images de arriba
          }
        }
      }

      if (endpointType === "movie" && !data?.images && TMDB_API_KEY) {
        try {
          setImagesLoading(true);
          setImagesError("");

          const json = await getImages(endpointType, id, tmdbImageLanguages(originalLanguage));
          const posters = json.posters || [];
          const backdrops = json.backdrops || [];

          const bestPoster = pickLadderPoster(posters, { originalLanguage });
          if (bestPoster?.file_path) {
            poster = bestPoster.file_path;
          }

          if (!cancelled) {
            setImagesState((prev) => ({
              posters: mergeUniqueImages(prev.posters, posters),
              backdrops: mergeUniqueImages(prev.backdrops, backdrops),
            }));
          }
        } catch (err) {
          if (!cancelled) setImagesError(err.message);
        } finally {
          if (!cancelled) setImagesLoading(false);
        }
      }

      if (!cancelled) {
        const hasSavedPoster = Boolean(
          readArtworkPreference(posterStorageKey),
        );

        // Respetar selecciones manuales, pero permitir sustituir el poster base
        // localizado por el poster ingles calculado -- SALVO que la portada
        // visible ya haya terminado de cargar y estabilizarse (fetch de
        // `/images` más lento que el fundido de entrada, típico en títulos sin
        // `images` en el SSR, es decir sin caché de servidor todavía). En ese
        // caso sustituirla ahora se vería como un parpadeo, así que se
        // mantiene la que el usuario ya está viendo.
        autoArtworkRef.current = {
          key: `${endpointType}:${id}`,
          poster: asTmdbPath(poster) || null,
          backdrop: asTmdbPath(backdrop) || null,
        };
        setAutoPosterPath(asTmdbPath(poster) || null);
        if (poster) {
          setBasePosterPath((prev) => {
            if (hasSavedPoster) return prev || asTmdbPath(poster);
            if (posterSettledRef.current && prev) return prev;
            return asTmdbPath(poster);
          });
        }
        if (backdrop) {
          setBaseBackdropPath((prev) => prev || asTmdbPath(backdrop));
        }

        setPosterResolved(true);
        setArtworkInitialized(true);
      }
    };

    initArtwork();
    return () => {
      cancelled = true;
    };
  }, [
    id,
    endpointType,
    data?.images,
    data?.poster_path,
    data?.backdrop_path,
    data?.profile_path,
  ], artworkInitialized && !imagesLoading);

  // ---------------------------------------------------------------------------
  // RUTAS DE IMAGEN PARA VISUALIZACION
  // Cadena de prioridad: seleccion del usuario > calculada > datos de TMDb
  // ---------------------------------------------------------------------------

  // Poster a mostrar: seleccion manual > calculado > portada principal de la
  // ficha. La portada principal se pinta de inmediato (una selección mejor se
  // funde sobre ella cuando termina de resolverse el artwork) SALVO que aún no
  // se sepa si hay un override remoto (`remoteArtworkChecked`): mostrarla
  // antes se vería como el parpadeo "por defecto -> seleccionada" en sesiones
  // nuevas sin caché local.
  const basePosterDisplayPath =
    asTmdbPath(selectedPosterPath) ||
    communityPosterPath ||
    (remoteArtworkChecked
      ? asTmdbPath(basePosterPath) ||
        (artworkInitialized
          ? asTmdbPath(data?.poster_path) || asTmdbPath(data?.profile_path)
          : null)
      : null) ||
    null;

  // Backdrop de la portada en modo preview. La selección de la pestaña «Vista
  // previa» de «Portadas y fondos» es SOLO para DetailModal: no entra aquí, o
  // elegirla cambiaba también la portada de la ficha.
  const previewBackdropPath = asTmdbPath(posterBackdropFallback) || null;

  // Imagen principal del poster: en modo preview muestra backdrop, si no el poster
  const displayPosterPath =
    posterViewMode === "preview" ? previewBackdropPath : basePosterDisplayPath;

  // La portada visible se descubre desde sus propios <img>. Precargar aquí w342
  // y w780 duplicaba tráfico en móvil y competía con su versión original; además
  // esas peticiones no coincidían con las URLs que realmente se muestran allí.
  // La vista previa no es accesible en táctil, así que sí puede calentarse en
  // segundo plano para que el cambio de escritorio siga siendo instantáneo.
  useEffect(() => {
    if (!isMobileViewport && previewBackdropPath) {
      void preloadTmdb(previewBackdropPath, "w780");
      void preloadTmdb(previewBackdropPath, "w1280");
    }
  }, [isMobileViewport, previewBackdropPath]);

  // Comprueba si una ruta pertenece a la lista de backdrops (no posters)
  const isBackdropPath = useCallback(
    (path) => {
      if (!path) return false;
      const backdrops = imagesState?.backdrops || [];
      return backdrops.some((b) => b?.file_path === path);
    },
    [imagesState?.backdrops],
  );

  // Detecta si la portada actual se muestra como backdrop (horizontal).
  // Usa posterLayoutMode (no posterViewMode) para redimensionar la tarjeta
  // antes de cambiar la imagen, evitando saltos de layout.
  const isBackdropPoster = useMemo(
    () => posterLayoutMode === "preview" || isBackdropPath(displayPosterPath),
    [posterLayoutMode, displayPosterPath, isBackdropPath],
  );

  // En móvil, el modo póster utiliza la portada neutra (sin título impreso),
  // igual que DetailModal. Se calcula aquí para compartir una única estrategia
  // de calidad entre el hero de fondo y la tarjeta visible.
  const mobilePosterPath =
    isMobileViewport && !isBackdropPoster ? mobileNeutralPosterPath : null;

  // ¿La portada que se muestra en móvil trae el título IMPRESO?
  //
  // `mobileNeutralPosterPath` no siempre acaba siendo textless: cuando no existe
  // ningún póster sin idioma, `pickMobileNeutralPoster` cae a uno CON
  // idioma (`pool0 = neutral.length ? neutral : list`). En ese caso la portada ya
  // lleva el título, y superponerle el logo lo duplica.
  //
  // Se busca el póster elegido entre los originales para leer su `iso_639_1`.
  // Solo se considera "con título impreso" cuando ese dato existe y no está
  // vacío: si no encontramos el póster o no trae metadatos de idioma, NO se
  // asume nada y se mantiene el logo, que es el comportamiento actual. Ocultarlo
  // por defecto ante la duda dejaría títulos sin identificar.
  const mobilePosterHasBurnedTitle = useMemo(() => {
    if (!mobileNeutralPosterPath) return false;
    const chosen = (imagesState?.posters || []).find(
      (p) => p?.file_path === mobileNeutralPosterPath,
    );
    const lang = chosen?.iso_639_1;
    return typeof lang === "string" && lang.trim() !== "";
  }, [mobileNeutralPosterPath, imagesState?.posters]);

  // MÓVIL: el logo de la portada se pide en cuanto se conoce, no al montarse
  // su capa (eso espera a la portada y a los botones, y el logo llegaba tarde
  // a su propia entrada). Misma URL que la primera de ProgressiveHeroLogo.
  if (mobilePosterPath && !mobilePosterHasBurnedTitle && displayHeroLogoPath) {
    preload(`https://image.tmdb.org/t/p/w500${displayHeroLogoPath}`, {
      as: "image",
    });
  }

  // Selecciona la imagen de fondo del hero segun el viewport:
  // - Desktop: usa el backdrop horizontal
  // - Movil: usa un poster neutro (sin texto) para mejor visualizacion vertical
  const heroBackgroundPath = (() => {
    if (!useBackdrop) return null;

    // MIENTRAS SE INICIALIZA EL ARTWORK, fondo PROVISIONAL en escritorio.
    //
    // Antes esto devolvía `null` durante toda la inicialización para no pintar
    // una imagen que luego fuese reemplazada. El efecto colateral era peor que
    // el parpadeo que evitaba: sin nada detrás, el `backdrop-filter` de los
    // paneles (Scoreboard, InfoTabs, menú de secciones) no tiene nada que
    // refractar y se ven como CAJAS PLANAS Y VACÍAS; el cristal líquido solo
    // "aparecía" al final, cuando por fin llegaba la imagen.
    //
    // `data.backdrop_path` viene con los datos del servidor, así que está
    // disponible en el primer render: pintarlo ya da al cristal algo que
    // difuminar desde el principio, y cuando la selección definitiva resuelve
    // se sustituye con el mismo fundido que ya usa cualquier cambio de imagen.
    // En MÓVIL no se hace: allí el héroe es el póster de portada y cambiarlo a
    // media carga sí se nota como un salto.
    if (!artworkInitialized) {
      if (isMobileViewport) return null;
      // El provisional es LA MISMA imagen a la que llegará la selección
      // definitiva: misma función y mismo criterio, solo que sobre la galería
      // que ya trae el SSR (`data.images.backdrops`), disponible en el primer
      // render. Así no hay dos imágenes seguidas.
      //
      // SIN GALERÍA NO SE PINTA NADA (`allowMainFallback: false`). Antes se caía
      // a `data.backdrop_path`, que es la portada principal de TMDb —localizada
      // casi siempre y rara vez la mejor textless—: se veía esa y, al resolver
      // la galería, se sustituía por otra. Es el parpadeo que se quiere quitar,
      // y el criterio del modal para ese mismo caso es esperar. El precio es que
      // en títulos sin imágenes en el SSR el cristal tarda un instante en tener
      // algo que refractar; el beneficio es no enseñar nunca la imagen que no es.
      return pickHeroBackdropPath({
        backdropPath: data?.backdrop_path,
        backdrops: data?.images?.backdrops,
        allowMainFallback: false,
        // Si ya se conoce una selección del usuario, manda ella (la
        // instantánea de overrides la resuelve en el primer efecto de layout).
        // Llegando con Anterior/Siguiente, después va el fondo que eligió el
        // precalentamiento con la galería COMPLETA: la del SSR llega filtrada
        // y elegía otra imagen, que se sustituía de golpe ~80ms más tarde.
        preferredPaths: [selectedBackgroundPath, communityBackgroundPath, sequenceWarmBackdrop],
      });
    }

    // Desktop: el backdrop seleccionado y, si en ese instante aún no hay uno,
    // el de los datos del servidor. Sin este respaldo quedaba un hueco justo al
    // terminar la inicialización —la selección definitiva todavía sin resolver—
    // en el que el fondo desaparecía y los paneles volvían a verse planos.
    // Llegando con Anterior/Siguiente, antes que la portada principal va el
    // fondo precalentado: es el que ya se fundió al pulsar.
    const desktop = displayBackdropPath || sequenceWarmBackdrop || data?.backdrop_path || null;

    // Movil series: usar solo poster con idioma null. Si no existe, no caer
    // al poster base porque puede venir localizado.
    const mobile =
      endpointType === "tv"
        ? mobileNeutralPosterPath
        : // MÓVIL: el héroe full-bleed ES el póster de portada; el fondo de la
          // transición debe ser ESE MISMO póster (no un backdrop distinto) para
          // que se perciba UNA sola imagen. Prioriza el póster neutro. Los
          // valores "por defecto" (basePosterPath/data.poster_path/profile_path)
          // se ocultan hasta saber si hay override remoto, para no parpadear;
          // `selectedBackgroundPath` es seguro en cuanto se conoce.
          mobileNeutralPosterPath ||
          (remoteArtworkChecked ? basePosterPath : null) ||
          (remoteArtworkChecked ? data.poster_path : null) ||
          selectedBackgroundPath ||
          (remoteArtworkChecked ? data.profile_path : null) ||
          // El fondo de escritorio es HORIZONTAL: solo como último recurso
          // (título sin póster), y también tras la misma puerta. Antes, en el
          // hueco entre `artworkInitialized` y `remoteArtworkChecked` la
          // portada móvil montaba ese backdrop (oculta, pero descargando su
          // w500) y luego lo cambiaba por el póster: una descarga tirada en
          // cada visita y la portada buena empezando más tarde.
          (remoteArtworkChecked ? desktop : null) ||
          null;

    return isMobileViewport ? mobile : desktop;
  })();

  const mobilePosterOriginalRequestReady = useDeferredOriginalUpgrade({
    path: mobilePosterPath || displayPosterPath,
    previewLoaded: posterLowLoaded,
    enabled: isMobileViewport && posterViewMode !== "preview",
  });

  // El fondo móvil comparte primero la URL w500 de la portada LCP. Solo cambia
  // a original cuando esa descarga diferida ya terminó en la capa HIGH; así el
  // CSS reutiliza la caché y nunca inicia por su cuenta una petición pesada.
  const desktopBackgroundSize = useDesktopBackgroundSize(heroBackgroundPath, !isMobileViewport);
  const heroBackgroundSize = isMobileViewport
    ? (mobilePosterOriginalRequestReady && posterHighLoaded ? "original" : "w500")
    : desktopBackgroundSize;
  const [backdropFade, clearBackdropFade] = useBackdropCrossfade(
    useBackdrop && !isMobileViewport ? heroBackgroundPath : null,
    heroBackgroundPath ? `https://image.tmdb.org/t/p/${heroBackgroundSize}${heroBackgroundPath}` : null,
  );

  // =====================================================================
  // ESTADOS DE CUENTA (TMDb)
  // Carga el estado de favorito, watchlist y puntuacion del usuario.
  // =====================================================================
  useEffect(() => {
    let cancel = false;

    const load = async () => {
      if (!authHydrated) {
        setAccountStatesLoading(true);
        return;
      }

      if (authenticated) {
        setAccountStatesLoading(false);
        return;
      }

      // Sin sesion activa no hay datos de cuenta que cargar
      if (!session || !account?.id) {
        setAccountStatesLoading(false);
        return;
      }

      setAccountStatesLoading(true);

      try {
        const st = await getMediaAccountStates(type, id, session);
        if (cancel) return;

        setFavorite(!!st.favorite);
        setWatchlist(!!st.watchlist);

        const ratedValue =
          st?.rated && typeof st.rated.value === "number"
            ? st.rated.value
            : null;
        setUserRating(ratedValue);
      } catch {
        // Si falla, al menos dejamos de "cargar" para no bloquear la UI
      } finally {
        if (!cancel) setAccountStatesLoading(false);
      }
    };

    load();
    return () => {
      cancel = true;
    };
  }, [type, id, session, account?.id, authHydrated, authenticated]);

  // Alterna el estado de favorito con actualizacion optimista (cambio inmediato + rollback si falla)
  const toggleFavorite = async () => {
    if (requireLogin() || favLoading) return;
    const wasInWatchlist = watchlist;
    try {
      setFavLoading(true);
      const next = !favorite;
      setFavorite(next);
      // Un favorito sale de Pendientes (el backend lo quita a la vez).
      if (next) setWatchlist(false);
      const result = await markAsFavorite({
        accountId: account.id,
        sessionId: session,
        type,
        mediaId: id,
        favorite: next,
        title,
        posterPath: basePosterDisplayPath || data?.poster_path || null,
      });
      setTrakt((prev) => {
        if (!prev?.connected) return prev;
        return {
          ...prev,
          favorite: result?.trakt?.synced ? next : !!prev.favorite,
        };
      });
    } catch {
      setFavorite((v) => !v);
      setWatchlist(wasInWatchlist);
    } finally {
      setFavLoading(false);
    }
  };

  // Alterna el estado de watchlist con actualizacion optimista
  const toggleWatchlist = async () => {
    if (requireLogin() || wlLoading) return;
    try {
      setWlLoading(true);
      const next = !watchlist;
      setWatchlist(next);
      const result = await markInWatchlist({
        accountId: account.id,
        sessionId: session,
        type,
        mediaId: id,
        watchlist: next,
        title,
        posterPath: basePosterDisplayPath || data?.poster_path || null,
      });
      setTrakt((prev) => {
        if (!prev?.connected) return prev;
        return {
          ...prev,
          inWatchlist: result?.trakt?.synced ? next : !!prev.inWatchlist,
        };
      });
    } catch {
      setWatchlist((v) => !v);
    } finally {
      setWlLoading(false);
    }
  };

  /**
   * Envia una puntuacion a TMDb y opcionalmente sincroniza con Trakt.
   * @param {number} value - Valor de la puntuacion (1-10)
   * @param {Object} options
   * @param {boolean} options.skipSync - true para no sincronizar con Trakt (evita bucles)
   */
  const sendTmdbRating = async (value, { skipSync = false } = {}) => {
    if (requireLogin() || ratingLoading || !TMDB_API_KEY) return;
    try {
      setRatingLoading(true);
      setRatingError("");
      setUserRating(value);

      const url = `https://api.themoviedb.org/3/${endpointType}/${id}/rating?api_key=${TMDB_API_KEY}&session_id=${session}`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json;charset=utf-8" },
        body: JSON.stringify({ value }),
      });
      if (!res.ok) throw new Error("Error al guardar puntuación en TMDb");

      // Alta optimista en Puntuaciones del Perfil: la nota recién puesta aparece
      // al instante junto al resto (el refresco reescribe con los datos reales).
      cacheAddRating({
        type,
        mediaId: id,
        title,
        posterPath: basePosterDisplayPath || data?.poster_path || null,
        rating: value,
      });

      // Sincronizacion opcional hacia Trakt conservando el mismo valor que TMDb.
      if (!skipSync && syncTrakt && trakt.connected) {
        await setTraktRatingSafe(value);
      }
    } catch (err) {
      setRatingError(err?.message || "Error");
    } finally {
      setRatingLoading(false);
    }
  };

  // Elimina la puntuacion del usuario en TMDb y opcionalmente sincroniza con Trakt
  const clearTmdbRating = async ({ skipSync = false } = {}) => {
    if (requireLogin() || ratingLoading || userRating == null || !TMDB_API_KEY)
      return;
    try {
      setRatingLoading(true);
      setRatingError("");
      setUserRating(null);

      const url = `https://api.themoviedb.org/3/${endpointType}/${id}/rating?api_key=${TMDB_API_KEY}&session_id=${session}`;
      const res = await fetch(url, {
        method: "DELETE",
        headers: { "Content-Type": "application/json;charset=utf-8" },
      });
      if (!res.ok) throw new Error("Error al borrar puntuación en TMDb");

      // Baja optimista: la nota desaparece al instante de Puntuaciones del Perfil.
      cacheRemoveRating({ type, mediaId: id });

      if (!skipSync && syncTrakt && trakt.connected) {
        await setTraktRatingSafe(null);
      }
    } catch (err) {
      setRatingError(err?.message || "Error");
    } finally {
      setRatingLoading(false);
    }
  };

  // Envia una puntuacion a Trakt y opcionalmente sincroniza con TMDb
  const sendTraktRating = async (value) => {
    if (!trakt.connected) {
      window.location.href = `/login?next=/details/${type}/${id}`;
      return;
    }
    try {
      await setTraktRatingSafe(value);
    } catch (err) {
      if (err?.code === "TRAKT_REAUTH_REQUIRED" || err?.status === 401) {
        window.location.href = `/login?next=/details/${type}/${id}`;
        return false;
      }
      throw err;
    }

    // Sincronizacion opcional hacia TMDb (skipSync evita bucle infinito)
    if (syncTrakt && session && TMDB_API_KEY) {
      if (value == null) await clearTmdbRating({ skipSync: true });
      else await sendTmdbRating(value, { skipSync: true });
    }
  };

  // Elimina la puntuacion en Trakt
  const clearTraktRating = async () => {
    await sendTraktRating(null);
  };

  // Tipo de contenido para la API de Trakt ("show" para series, "movie" para peliculas)
  const traktType = endpointType === "tv" ? "show" : "movie";

  const hasInitialTraktStatus = useMemo(
    () => hasResolvedTraktBootstrap(initialTraktStatus),
    [initialTraktStatus],
  );

  const initialWatchedBySeason = useMemo(() => {
    if (endpointType !== "tv") return {};
    return initialShowWatched?.watchedBySeason || {};
  }, [endpointType, initialShowWatched]);

  const hasInitialShowWatched = useMemo(
    () =>
      endpointType === "tv" && hasResolvedTraktBootstrap(initialShowWatched),
    [endpointType, initialShowWatched],
  );
  const hasInitialActionState = useMemo(
    () =>
      hasInitialTraktStatus ||
      (endpointType === "tv" && hasInitialShowWatched),
    [endpointType, hasInitialShowWatched, hasInitialTraktStatus],
  );
  const [actionStateReady, setActionStateReady] =
    useState(() => restoredValue(backSnapshot, "actionStateReady", hasInitialActionState));
  const [hasCachedTraktStatus, setHasCachedTraktStatus] = useState(() => restoredValue(backSnapshot, "hasCachedTraktStatus", false));
  const [hasCachedShowWatched, setHasCachedShowWatched] = useState(() => restoredValue(backSnapshot, "hasCachedShowWatched", false));

  const initialAnyEpisodeWatched = useMemo(
    () =>
      Object.values(initialWatchedBySeason).some(
        (episodes) => Array.isArray(episodes) && episodes.length > 0,
      ),
    [initialWatchedBySeason],
  );

  const initialTraktConnected = useMemo(() => {
    const fromStatus =
      typeof initialTraktStatus?.connected === "boolean"
        ? initialTraktStatus.connected
        : false;
    const fromShowWatched =
      endpointType === "tv" &&
      typeof initialShowWatched?.connected === "boolean"
        ? initialShowWatched.connected
        : false;
    return fromStatus || fromShowWatched;
  }, [endpointType, initialTraktStatus, initialShowWatched]);

  const initialTraktFound = useMemo(() => {
    const fromStatus =
      typeof initialTraktStatus?.found === "boolean"
        ? initialTraktStatus.found
        : false;
    const fromShowWatched =
      endpointType === "tv" && typeof initialShowWatched?.found === "boolean"
        ? initialShowWatched.found
        : false;
    return fromStatus || fromShowWatched;
  }, [endpointType, initialTraktStatus, initialShowWatched]);

  const initialTraktId = useMemo(
    () => initialTraktStatus?.traktId ?? initialShowWatched?.traktId ?? null,
    [initialTraktStatus, initialShowWatched],
  );

  const buildInitialTraktState = useCallback(() => {
    const normalizedInitialStatus = buildTraktStateFromHistory({
      watched: !!initialTraktStatus?.watched,
      plays: Number(initialTraktStatus?.plays || 0),
      lastWatchedAt: initialTraktStatus?.lastWatchedAt || null,
      history: Array.isArray(initialTraktStatus?.history)
        ? initialTraktStatus.history
        : [],
    });

    return {
      loading:
        !hasInitialTraktStatus &&
        !(endpointType === "tv" && hasInitialShowWatched),
      connected: initialTraktConnected,
      found: initialTraktFound,
      traktId: initialTraktId,
      traktUrl: initialTraktStatus?.traktUrl || null,
      watched:
        endpointType === "tv" && hasInitialShowWatched
          ? initialAnyEpisodeWatched
          : !!normalizedInitialStatus.watched,
      plays: Number(normalizedInitialStatus.plays || 0),
      lastWatchedAt: normalizedInitialStatus.lastWatchedAt || null,
      rating:
        typeof initialTraktStatus?.rating === "number"
          ? initialTraktStatus.rating
          : null,
      favorite: !!initialTraktStatus?.favorite,
      inWatchlist: !!initialTraktStatus?.inWatchlist,
      progress: initialTraktStatus?.progress || null,
      history: normalizedInitialStatus.history,
      error: initialTraktStatus?.error || "",
    };
  }, [
    endpointType,
    hasInitialShowWatched,
    hasInitialTraktStatus,
    initialAnyEpisodeWatched,
    initialTraktConnected,
    initialTraktFound,
    initialTraktId,
    initialTraktStatus,
  ]);

  // =====================================================================
  // INTEGRACION CON TRAKT
  // Estado completo de la conexion con Trakt: visto, historial, rating,
  // watchlist, progreso de episodios, comentarios, listas y estadisticas.
  // =====================================================================

  // Estado principal de Trakt para este contenido
  const [trakt, setTrakt] = useState(() => restoredValue(backSnapshot, "trakt", buildInitialTraktState));
  const [traktUsername, setTraktUsername] = useState(() => restoredValue(backSnapshot, "traktUsername", null));

  // Ver la nota de `hasBackendSessionRef`: disponibilidad por SESIÓN, no por el
  // resultado de la consulta de estado de este título. Va aquí, después del
  // estado `trakt`, porque lo lee.
  const actionsConnected =
    authHydrated && (!!session || trakt?.connected || hasBackendSession);

  useEffect(() => {
    if (!trakt.connected) {
      setTraktUsername(null);
      return;
    }
    let ignore = false;
    fetch("/api/trakt/profile?userOnly=1")
      .then((res) => res.json())
      .then((data) => {
        if (!ignore && data?.user?.username) {
          setTraktUsername(data.user.username);
        }
      })
      .catch((err) => console.error("Error fetching Trakt username:", err));

    return () => {
      ignore = true;
    };
  }, [trakt.connected]);

  const scoreboardLookupTraktId = trakt?.traktId ?? initialTraktId ?? null;
  const traktBackgroundSyncAtRef = useRef(0);
  const traktResolvedIdRef = useRef(initialTraktId ?? null);
  const traktStatusRequestIdRef = useRef(0);
  // Reintento del estado del título. Un fallo transitorio dejaba los botones
  // cargando o desmarcados hasta que el usuario pulsaba uno; con esto el estado
  // acaba llegando siempre, sin intervención: un intento por petición fallida,
  // con espera creciente (ver `statusRetryDelay`), y se cancela si llega otra
  // petición más reciente. La comparten `reloadTraktStatus` (series) y
  // `loadTraktMovieWatched` (películas).
  //
  // Antes eran solo tres intentos en ~8s y SOLO en `reloadTraktStatus`: las
  // películas no reintentaban nunca, y en series una racha de 429/503 (rate
  // limit del backend al pasar por varios títulos seguidos) agotaba los tres
  // dentro de la misma ventana. En ambos casos `actionStateReady` no llegaba a
  // ponerse en true y los botones se quedaban en "cargando" para siempre.
  const traktStatusRetryRef = useRef({ id: 0, intentos: 0, timer: null });
  // Referencia a la última versión de `reloadTraktStatus`, para poder
  // reintentar desde dentro de ella sin crear una dependencia circular.
  const reloadTraktStatusRef = useRef(null);
  const loadTraktMovieWatchedRef = useRef(null);
  const movieWatchedRequestIdRef = useRef(0);

  useEffect(() => {
    traktResolvedIdRef.current = trakt?.traktId ?? initialTraktId ?? null;
  }, [trakt?.traktId, initialTraktId]);

  const [traktBusy, setTraktBusy] = useState(""); // Accion en curso: 'watched' | 'watchlist' | 'history' | ''
  const [traktWatchedOpen, setTraktWatchedOpen] = useState(false); // Modal de historial de visionados abierto
  const [traktEpisodesOpen, setTraktEpisodesOpen] = useState(false); // Modal de episodios vistos abierto
  // Cada apertura del modal de episodios lo monta de cero (estado interno
  // limpio), pero el cierre conserva la instancia para que pueda animar su
  // salida de vuelta al botón (useActionModalMotion). Antes la `key` cambiaba
  // también al cerrar y el modal desaparecía de golpe.
  const [traktEpisodesSession, setTraktEpisodesSession] = useState(0);
  const [traktEpisodesWasOpen, setTraktEpisodesWasOpen] = useState(false);
  if (traktEpisodesOpen !== traktEpisodesWasOpen) {
    setTraktEpisodesWasOpen(traktEpisodesOpen);
    if (traktEpisodesOpen) setTraktEpisodesSession((n) => n + 1);
  }
  const traktEpisodesWasOpenRef = useRef(false);

  // Máquina de "episodios vistos" (series) COMPARTIDA con la ficha rápida del
  // dashboard (DetailModal). Una sola fuente de verdad. DetailsClient conserva
  // sus efectos periféricos (hidratación desde servidor, persistencia en
  // localStorage, sync en foco, badge de progreso) apuntando al estado del hook.
  const episodesMachine = useTraktEpisodesWatched({
    mediaType: endpointType,
    tmdbId: id,
    title,
    connected: trakt?.connected,
    seasons: data?.seasons,
    traktResolvedIdRef,
    episodesModalOpen: traktEpisodesOpen,
    initialWatchedBySeason,
    initialWatchedLoaded: hasInitialShowWatched,
    onStatusShouldRefresh: () => reloadTraktStatus({ background: true }),
    onWatchedAnyChange: (has) =>
      setTrakt((prev) =>
        prev?.watched === has ? prev : { ...prev, watched: has },
      ),
  });
  const {
    watchedBySeason,
    watchedBySeasonLoaded,
    episodeBusyKey,
    showPlays,
    rewatchStartAt,
    rewatchWatchedBySeason,
    rewatchRuns,
    activeEpisodesView,
    loadTraktShowWatched,
    loadTraktShowPlays,
    applyWatchedBySeasonState,
    toggleEpisodeWatched,
    toggleEpisodeRewatch,
    onToggleShowWatched,
    onAddShowPlay,
    changeEpisodesView,
    createRewatchRun,
    deleteRewatchRun,
    getWatchedEpisodeCountForSeason,
    tvProgress,
    tvProgressBadge,
    reconcileAfterClose,
    hasAnyWatchedEpisode: hasAnyWatchedEpisodeInMap,
    setWatchedBySeason,
    setWatchedBySeasonLoaded,
    setEpisodeBusyKey,
    watchedBySeasonRef,
    watchedBySeasonLoadedRef,
  } = episodesMachine;

  // Sincroniza trakt.watched con el estado real de episodios vistos.
  // Si hay al menos un episodio visto, trakt.watched debe ser true.
  useEffect(() => {
    if (endpointType !== "tv") return;
    if (!trakt?.connected) return;
    if (!watchedBySeasonLoaded) return;

    // Comprobar si hay algun episodio visto en cualquier temporada
    const hasAnyWatchedEpisode = hasAnyWatchedEpisodeInMap(watchedBySeason);

    // Actualizar el estado de trakt.watched si no coincide con la realidad
    if (hasAnyWatchedEpisode !== trakt.watched) {
      setTrakt((prev) => ({
        ...prev,
        watched: hasAnyWatchedEpisode,
      }));
    }
  }, [
    endpointType,
    trakt?.connected,
    trakt.watched,
    watchedBySeasonLoaded,
    watchedBySeason,
    hasAnyWatchedEpisodeInMap,
  ]);

  // Cierra el modal de episodios al instante y reconcilia el % visto en segundo plano.
  const closeTraktEpisodesModal = useCallback(() => {
    setTraktEpisodesOpen(false);
    reconcileAfterClose();
  }, [reconcileAfterClose]);

  // -- Scoreboard de la comunidad (puntuaciones agregadas de multiples fuentes) --
  // Si hay datos prefetched desde page.jsx, usarlos como estado inicial
  const parseScoreboardData = (r) => {
    if (!r?.found) return null;
    const st = r?.stats || {};
    return {
      loading: false,
      error: "",
      found: true,
      traktUrl: r?.traktUrl || null,
      rating:
        typeof r?.community?.rating === "number" ? r.community.rating : null,
      votes: typeof r?.community?.votes === "number" ? r.community.votes : null,
      stats: {
        watchers: typeof st?.watchers === "number" ? st.watchers : null,
        plays: typeof st?.plays === "number" ? st.plays : null,
        collectors: typeof st?.collectors === "number" ? st.collectors : null,
        comments: typeof st?.comments === "number" ? st.comments : null,
        lists: typeof st?.lists === "number" ? st.lists : null,
        favorited: typeof st?.favorited === "number" ? st.favorited : null,
      },
      external: {
        rtAudience: r?.external?.rtAudience ?? null,
        justwatchRank: r?.external?.justwatchRank ?? null,
        justwatchDelta: r?.external?.justwatchDelta ?? null,
        justwatchCountry: r?.external?.justwatchCountry ?? "ES",
      },
    };
  };

  const defaultScoreboard = {
    loading: false,
    error: "",
    found: false,
    traktUrl: null,
    rating: null,
    votes: null,
    stats: {
      watchers: null,
      plays: null,
      collectors: null,
      comments: null,
      lists: null,
      favorited: null,
    },
    external: {
      rtAudience: null,
      justwatchRank: null,
      justwatchDelta: null,
      justwatchCountry: "ES",
    },
  };

  const hasNumericScoreboardStats = (stats) =>
    Object.values(stats || {}).some((v) => typeof v === "number");

  const hasScoreboardCommunityData = (scoreboard) =>
    typeof scoreboard?.rating === "number" ||
    typeof scoreboard?.votes === "number";

  const hasScoreboardExternalData = (external) =>
    Object.values(external || {}).some((v) => typeof v === "number");

  const hasUsefulScoreboardData = (scoreboard) =>
    hasNumericScoreboardStats(scoreboard?.stats) ||
    hasScoreboardCommunityData(scoreboard) ||
    hasScoreboardExternalData(scoreboard?.external);

  const mergeScoreboardState = (current, incoming) => {
    if (!incoming) return current || defaultScoreboard;
    if (!current) return incoming;

    const currentHasStats = hasNumericScoreboardStats(current?.stats);
    const incomingHasStats = hasNumericScoreboardStats(incoming?.stats);
    const currentHasCommunity = hasScoreboardCommunityData(current);
    const incomingHasCommunity = hasScoreboardCommunityData(incoming);
    const currentHasExternal = hasScoreboardExternalData(current?.external);
    const incomingHasExternal = hasScoreboardExternalData(incoming?.external);
    const shouldPreserveUsefulData =
      hasUsefulScoreboardData(current) && !hasUsefulScoreboardData(incoming);

    return {
      ...current,
      ...incoming,
      found: incoming?.found || shouldPreserveUsefulData,
      traktUrl: incoming?.traktUrl || current?.traktUrl || null,
      rating: incomingHasCommunity
        ? incoming.rating
        : currentHasCommunity
          ? current.rating
          : incoming.rating,
      votes: incomingHasCommunity
        ? incoming.votes
        : currentHasCommunity
          ? current.votes
          : incoming.votes,
      stats: incomingHasStats
        ? { ...(current?.stats || {}), ...(incoming?.stats || {}) }
        : current.stats,
      external: incomingHasExternal
        ? { ...(current?.external || {}), ...(incoming?.external || {}) }
        : currentHasExternal
          ? current.external
          : incoming.external,
      error: shouldPreserveUsefulData ? "" : incoming?.error || "",
    };
  };

  const initialParsedScoreboard = useMemo(
    () => parseScoreboardData(initialScoreboard),
    [initialScoreboard],
  );
  const initialScoreboardState = useMemo(() => {
    if (!initialParsedScoreboard?.found) {
      return { ...defaultScoreboard, loading: true };
    }
    return {
      ...initialParsedScoreboard,
      loading: !hasNumericScoreboardStats(initialParsedScoreboard?.stats),
      error: "",
    };
  }, [initialParsedScoreboard]);

  const [tScoreboard, setTScoreboard] = useState(() => restoredValue(backSnapshot, "tScoreboard", () => initialScoreboardState));
  const [traktDeferredReady, setTraktDeferredReady] = useState(() => restoredValue(backSnapshot, "traktDeferredReady", 
    () =>
      !!initialParsedScoreboard?.found &&
      hasNumericScoreboardStats(initialParsedScoreboard?.stats),
  ));

  // =====================================================================
  // TRAKT COMMUNITY: Sentimientos / Comentarios / Temporadas / Listas
  // Datos publicos de la comunidad de Trakt (no requiere autenticacion).
  // =====================================================================

  // -- Analisis de sentimiento: pros y contras extraidos de comentarios --
  // Semilla desde `initialSentiment` (SSR) para pintar al instante; el efecto
  // de carga sigue ejecutandose para refrescar/completar en 2º plano.
  const initialSentimentState = useMemo(() => {
    if (!initialSentiment) {
      return { loading: false, error: "", pros: [], cons: [], sourceCount: 0 };
    }
    return {
      loading: false,
      error: "",
      pros: formatTraktSentimentList(initialSentiment.good, 4),
      cons: formatTraktSentimentList(initialSentiment.bad, 4),
      sourceCount: Number(initialSentiment.comment_count || 0) || 0,
    };
  }, [initialSentiment]);
  const [tSentiment, setTSentiment] = useState(() => restoredValue(backSnapshot, "tSentiment", () => initialSentimentState));

  // -- Comentarios de la comunidad con paginación y pestañas --
  // Pestaña ("popular" | "recent") y orden por likes (ver lib/details/commentFilters).
  // Lo restaurado puede ser de los filtros antiguos (Top 30 días / histórico).
  const [tCommentsTab, setTCommentsTab] = useState(
    () => normalizeCommentFilters(restoredValue(backSnapshot, "tCommentsTab", DEFAULT_COMMENT_TAB)).tab,
  );
  const [tCommentsByLikes, setTCommentsByLikes] = useState(
    () => normalizeCommentFilters(
      restoredValue(backSnapshot, "tCommentsTab", DEFAULT_COMMENT_TAB),
      restoredValue(backSnapshot, "tCommentsByLikes", false),
    ).byLikes,
  );
  // Semilla desde `initialComments` (SSR: { items, pagination }).
  const initialCommentsState = useMemo(() => {
    if (!initialComments) {
      return {
        loading: false,
        error: "",
        items: [],
        page: 1,
        pageCount: 0,
        hasMore: false,
        total: 0,
      };
    }
    const items = Array.isArray(initialComments.items)
      ? initialComments.items
      : [];
    const pagination = initialComments.pagination || {};
    return {
      loading: false,
      error: "",
      items,
      page: 1,
      pageCount: Number(pagination.pageCount || 0),
      // Sin `page` en la paginación inicial es la primera.
      hasMore: Number(pagination.page || 1) < Number(pagination.pageCount || 0),
      total: Number(pagination.itemCount || 0),
    };
  }, [initialComments]);
  const [tComments, setTComments] = useState(() => restoredValue(backSnapshot, "tComments", () => initialCommentsState));
  const [commentProfileUsernames, setCommentProfileUsernames] = useState(() => restoredValue(backSnapshot, "commentProfileUsernames", 
    () => new Map(),
  ));
  const [ownedCommentIds, setOwnedCommentIds] = useState(() => new Set());
  const COMMENTS_PAGE_SIZE = 5;
  // CAMBIO DE FILTRO SIN PARPADEO. Antes se vaciaba la lista y se marcaba la
  // carga: el bloque encogía hasta su relleno y volvía a crecer al llegar la
  // respuesta. Ahora, si ese filtro ya está en la caché de la sesión
  // (commentsPageCache), se pinta en el mismo render; si no, se quedan los
  // comentarios de antes atenuados hasta que llegan los nuevos.
  const showCommentsForFilter = useCallback((tab, byLikes) => {
    const cached = readCommentsPage({ type: traktType, tmdbId: id, tab, byLikes, page: 1 });
    setTComments((previous) => (cached
      ? {
          ...previous,
          items: cached.items,
          page: 1,
          pageCount: cached.pageCount,
          hasMore: cached.pageCount > 1,
          total: cached.total,
          loading: false,
          error: "",
        }
      : { ...previous, page: 1, loading: true, error: "" }));
  }, [id, traktType]);
  const selectCommentsTab = useCallback((tab) => {
    if (tab === tCommentsTab) return;
    setTCommentsTab(tab);
    showCommentsForFilter(tab, tCommentsByLikes);
  }, [tCommentsTab, tCommentsByLikes, showCommentsForFilter]);
  const selectCommentsByLikes = useCallback((byLikes) => {
    if (!!byLikes === tCommentsByLikes) return;
    setTCommentsByLikes(!!byLikes);
    showCommentsForFilter(tCommentsTab, !!byLikes);
  }, [tCommentsTab, tCommentsByLikes, showCommentsForFilter]);
  const selectCommentsPage = useCallback((page) => {
    setTComments((previous) => {
      const nextPage = Math.min(
        Math.max(1, Number(page) || 1),
        Math.max(1, previous.pageCount || 1),
      );
      if (previous.loading || nextPage === previous.page) return previous;
      return { ...previous, page: nextPage, loading: true, error: "" };
    });
  }, []);
  // Vista lateral: lo ya cargado por la ficha (o precargado) sale de la caché.
  const loadCommentsSheetPage = useCallback(async (page, tab, byLikes = false) => {
    const filter = { type: traktType, tmdbId: id, tab, byLikes, page };
    const cached = cachedCommentsResponse(filter);
    if (cached) return cached;
    const response = await traktGetComments({
      type: traktType,
      tmdbId: id,
      tab,
      byLikes,
      page,
      limit: COMMENTS_PAGE_SIZE,
    });
    writeCommentsPage(filter, commentsPageFromResponse(response, page));
    return response;
  }, [COMMENTS_PAGE_SIZE, id, traktType]);
  // Reseñas propias del título pedidas aparte (?mine=1): el feed solo trae la
  // página visible de la pestaña activa y la reseña del usuario, con pocos me
  // gusta, casi nunca está en ella; sin esto el botón de reseña salía sin estado.
  // Lleva la clave del título para no heredar las de otra ficha.
  const viewerCommentsKey = `${traktType}:${id}`;
  const [viewerComments, setViewerComments] = useState(() =>
    restoredValue(backSnapshot, "viewerComments", { key: "", items: [] }),
  );
  const canLoadViewerComments = authenticated || hasBackendSession;
  useRestorableEffect(backSnapshot, "viewerComments", () => {
    if (!canLoadViewerComments || !id) return undefined;
    let cancelled = false;
    traktGetMyComments({ type: traktType, tmdbId: id })
      .then((items) => {
        if (!cancelled) setViewerComments({ key: viewerCommentsKey, items });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [canLoadViewerComments, id, traktType, viewerCommentsKey],
  // Si se salió con la consulta a medias, se repite al volver.
  !canLoadViewerComments || viewerComments.key === viewerCommentsKey);
  const myComments = useMemo(
    () =>
      mergeOwnedComments(
        viewerComments.key === viewerCommentsKey ? viewerComments.items : [],
        tComments.items,
        {
          appUsername: account?.username,
          traktUsername,
          ownedCommentIds,
        },
      ),
    [
      account?.username,
      ownedCommentIds,
      tComments.items,
      traktUsername,
      viewerComments,
      viewerCommentsKey,
    ],
  );

  // Los comentarios pueden venir de Trakt y sus handles no tienen por qué
  // pertenecer a The Show Verse. Resolvemos todos los autores visibles de una
  // vez para enlazar solo perfiles que existan realmente en nuestra BBDD.
  useRestorableEffect(backSnapshot, "commentUsernames", () => {
    const usernames = [
      ...new Set(
        (tComments.items || [])
          .map((comment) => String(comment?.user?.username || "").trim())
          .filter(Boolean),
      ),
    ];
    if (!usernames.length) {
      setCommentProfileUsernames(new Map());
      return undefined;
    }

    let cancelled = false;
    const controller = new AbortController();
    fetch(
      `/api/users/resolve-usernames?usernames=${encodeURIComponent(usernames.join(","))}`,
      { cache: "no-store", signal: controller.signal },
    )
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .then((payload) => {
        if (cancelled) return;
        const resolved = new Map(
          (Array.isArray(payload?.usernames) ? payload.usernames : []).map(
            (username) => [String(username).toLowerCase(), String(username)],
          ),
        );
        setCommentProfileUsernames(resolved);
      })
      .catch((error) => {
        if (!cancelled && error?.name !== "AbortError") {
          setCommentProfileUsernames(new Map());
        }
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [tComments.items]);

  const handleCommentSubmit = async ({ comment, spoiler }) => {
    const result = await traktAddComment({
      type: traktType,
      tmdbId: id,
      comment,
      spoiler,
    });

    const newCommentId = result?.id || Date.now();
    setOwnedCommentIds((previous) => {
      const next = new Set(previous);
      next.add(String(newCommentId));
      return next;
    });

    // Si tiene éxito, actualizamos localmente el feed
    setTComments((prev) => {
      const newCommentItem = {
        id: newCommentId,
        comment: result?.comment || comment,
        spoiler: result?.spoiler ?? spoiler,
        likes: 0,
        created_at: result?.created_at || new Date().toISOString(),
        user: result?.user || {
          username: "Tú",
          name: "Tú",
          images: { avatar: { full: "" } }
        }
      };

      // Si ya la tenía con el mismo texto, el servidor devuelve esa: se sube
      // arriba sin contarla otra vez.
      const rest = prev.items.filter((entry) => String(entry?.id) !== String(newCommentId));
      return {
        ...prev,
        items: [newCommentItem, ...rest],
        total: (prev.total || 0) + (rest.length === prev.items.length ? 1 : 0),
      };
    });
  };

  const handleCommentUpdate = async ({ commentId, comment, spoiler }) => {
    const result = await traktUpdateComment({
      commentId,
      comment,
      spoiler,
      type: traktType,
      tmdbId: id,
    });

    // Actualizar localmente el comentario editado
    setTComments((prev) => {
      const nextItems = (prev.items || []).map((item) => {
        if (item.id === commentId) {
          return {
            ...item,
            comment: result?.comment || comment,
            spoiler: result?.spoiler ?? spoiler,
            created_at: result?.created_at || new Date().toISOString(),
          };
        }
        return item;
      });
      return {
        ...prev,
        items: nextItems,
      };
    });
    setViewerComments((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        String(item.id) === String(commentId)
          ? {
              ...item,
              comment: result?.comment || comment,
              spoiler: result?.spoiler ?? spoiler,
            }
          : item,
      ),
    }));
  };

  const handleCommentDelete = async ({ commentId }) => {
    await traktDeleteComment({ commentId, type: traktType, tmdbId: id });
    setViewerComments((prev) => ({
      ...prev,
      items: prev.items.filter((item) => String(item.id) !== String(commentId)),
    }));

    // Eliminar localmente del feed
    setTComments((prev) => {
      const nextItems = (prev.items || []).filter((item) => item.id !== commentId);
      return {
        ...prev,
        items: nextItems,
        total: Math.max(0, (prev.total || 0) - 1),
      };
    });
  };


  // -- Temporadas de Trakt (datos de temporadas para series TV) --
  const [tSeasons, setTSeasons] = useState(() => restoredValue(backSnapshot, "tSeasons", {
    loading: false,
    error: "",
    items: [],
  }));

  // -- Listas de Trakt con paginacion (popular/trending) --
  const [tListsTab, setTListsTab] = useState(() => restoredValue(backSnapshot, "tListsTab", "popular")); // "popular" | "trending"
  // Semilla desde `initialLists` (SSR: array de { list, user, previewPosters }).
  const initialListsState = useMemo(() => {
    const items = Array.isArray(initialLists) ? initialLists : [];
    return {
      loading: false,
      error: "",
      items,
      page: 1,
      hasMore: false,
      total: items.length,
    };
  }, [initialLists]);
  const [tLists, setTLists] = useState(() => restoredValue(backSnapshot, "tLists", () => initialListsState));
  const [expandedTitleLists, setExpandedTitleLists] = useState(false);
  // Portadas de las tarjetas con la escalera de idioma (lote de /api/tmdb/artwork).
  const titleListItems = useLadderListPreviews(tLists.items);
  const visibleTitleLists = expandedTitleLists ? titleListItems : titleListItems.slice(0, 6);
  const hiddenTitleListsCount = Math.max(0, titleListItems.length - 6);

  useRestorableEffect(backSnapshot, "scoreboardReset", () => {
    setTScoreboard(initialScoreboardState);

    const hasPrefetchedScoreboard =
      !!initialParsedScoreboard?.found &&
      hasNumericScoreboardStats(initialParsedScoreboard?.stats);

    setTraktDeferredReady(hasPrefetchedScoreboard);
  }, [id, initialParsedScoreboard, initialScoreboardState]);

  useEffect(() => {
    if (traktDeferredReady || tScoreboard.loading) return;

    const timer = window.setTimeout(() => {
      setTraktDeferredReady(true);
    }, 200);

    return () => window.clearTimeout(timer);
  }, [traktDeferredReady, tScoreboard.loading]);

  // Red de seguridad: si el efecto del scoreboard se reinicia a media carga
  // (porque scoreboardLookupTraktId cambia al cargar el estado de Trakt),
  // tScoreboard.loading puede quedar atascado en true indefinidamente.
  // Este efecto garantiza que traktDeferredReady se activa en ≤6s desde que
  // cambia el contenido, para que comentarios/listas/sentimiento siempre carguen.
  useEffect(() => {
    if (traktDeferredReady) return;
    const safetyTimer = window.setTimeout(() => {
      setTraktDeferredReady(true);
    }, 6000);
    return () => window.clearTimeout(safetyTimer);
  }, [id, traktType, traktDeferredReady, data, type, title]);

  // Resetear todos los datos de la comunidad de Trakt al cambiar de contenido.
  // Reseed desde los props `initial*` (en vez de a vacio) para que, si el
  // servidor ya trajo datos para el nuevo id, sigan pintados sin flash vacio.
  useRestorableEffect(backSnapshot, "communityReset", () => {
    setTSentiment(initialSentimentState);
    setTComments(initialCommentsState);
    setOwnedCommentIds(new Set());
    setTCommentsTab(DEFAULT_COMMENT_TAB);
    setTSeasons({ loading: false, error: "", items: [] });
    setTLists(initialListsState);
    setTListsTab("popular");
    setExpandedTitleLists(false);
  }, [
    id,
    traktType,
    initialSentimentState,
    initialCommentsState,
    initialListsState,
  ]);

  // Carga los comentarios segun la pestana activa (Populares / Recientes) y el
  // orden por likes.
  useRestorableEffect(backSnapshot, "comments", () => {
    if (!traktDeferredReady) return;

    let ignore = false;
    // Poll corto mientras el backend siembra contenido en la primera visita
    // (state === "seeding"): reintenta a los ~3s y ~8s, una sola vez, sin
    // bloquear con spinner. Se limpia al desmontar o si cambian id/tipo.
    let seedTimers = [];
    let scheduledPoll = false;

    const commentsCacheKey = `showverse:trakt:comments:${traktType}:${id}:${commentFiltersKey({ tab: tCommentsTab, byLikes: tCommentsByLikes })}`;

    const load = async () => {
      const isFirstPage = tComments.page === 1;

      // SWR: pintamos la caché al instante (sin spinner) y revalidamos en 2º
      // plano, así al volver a entrar los comentarios aparecen ya cargados.
      // Primero la de la sesión (cualquier página; ver commentsPageCache) y,
      // para la primera página, la de localStorage.
      const pageFilter = { type: traktType, tmdbId: id, tab: tCommentsTab, byLikes: tCommentsByLikes, page: tComments.page };
      const sessionPage = readCommentsPage(pageFilter);
      let hadCache = false;
      if (sessionPage) {
        hadCache = true;
        setTComments((p) => (p.items === sessionPage.items && !p.loading ? p : {
          ...p,
          loading: false,
          error: "",
          items: sessionPage.items,
          pageCount: sessionPage.pageCount,
          hasMore: sessionPage.page < sessionPage.pageCount,
          total: sessionPage.total,
        }));
      } else if (isFirstPage && typeof window !== "undefined") {
        try {
          const raw = window.localStorage.getItem(commentsCacheKey);
          const cached = raw ? JSON.parse(raw) : null;
          // Solo se pinta una caché CON contenido. Una caché vacía dejaba
          // `loading: false` con la lista a cero, es decir el mensaje de "no hay
          // comentarios" en pantalla mientras aún se estaba consultando. Si de
          // verdad no hay ninguno, lo dirá la respuesta.
          if (cached && Array.isArray(cached.items) && cached.items.length > 0) {
            hadCache = true;
            setTComments((p) => ({
              ...p,
              loading: false,
              error: "",
              items: cached.items,
              pageCount: Number(cached.pageCount || 0),
              hasMore: !!cached.hasMore,
              total: Number(cached.total || 0),
            }));
          }
        } catch {}
      }

      setTComments((p) => ({ ...p, loading: !hadCache, error: "" }));

      try {
        // Timeout generoso para comentarios adicionales de Trakt
        const r = await withTimeout(
          traktGetComments({
            type: traktType,
            tmdbId: id,
            tab: tCommentsTab,
            byLikes: tCommentsByLikes,
            page: tComments.page,
            limit: COMMENTS_PAGE_SIZE,
          }),
          20000,
        );

        if (ignore) return;

        const items = Array.isArray(r?.items) ? r.items : [];
        const total = Number(r?.pagination?.itemCount || 0);
        const pageCount = Number(r?.pagination?.pageCount || 0);
        const page = Number(r?.pagination?.page || tComments.page) || 1;

        setTComments((p) => ({
          ...p,
          loading: false,
          error: "",
          items,
          page,
          pageCount,
          hasMore: page < pageCount,
          total,
        }));
        writeCommentsPage(pageFilter, { items, page, pageCount, total });
        // Con la primera ya en pantalla, la primera página de los otros filtros
        // en segundo plano: el primer cambio también será instantáneo.
        if (r?.state !== "seeding") {
          prefetchOtherCommentFilters({
            type: traktType,
            tmdbId: id,
            current: { tab: tCommentsTab, byLikes: tCommentsByLikes },
            load: (filter) => traktGetComments({ type: traktType, tmdbId: id, ...filter, page: 1, limit: COMMENTS_PAGE_SIZE }),
          });
        }

        // Persistimos solo la primera página (lo que se ve al entrar).
        if (isFirstPage && typeof window !== "undefined") {
          try {
            window.localStorage.setItem(
              commentsCacheKey,
              JSON.stringify({
                items,
                pageCount,
                hasMore: page < pageCount,
                total,
                t: Date.now(),
              }),
            );
          } catch {}
        }

        // Primera visita: el backend aun esta sembrando datos desde Trakt.
        // Reintentamos un par de veces sin mostrar spinner bloqueante.
        if (r?.state === "seeding" && !scheduledPoll) {
          scheduledPoll = true;
          seedTimers.push(
            window.setTimeout(() => {
              if (!ignore) load();
            }, 3000),
            window.setTimeout(() => {
              if (!ignore) load();
            }, 8000),
          );
        }
      } catch (e) {
        if (!ignore)
          setTComments((p) => ({
            ...p,
            loading: false,
            // Si ya mostramos caché, no rompemos la vista con el error.
            error: hadCache ? "" : e?.message || "Error",
          }));
      }
    };

    load();
    return () => {
      ignore = true;
      seedTimers.forEach((t) => window.clearTimeout(t));
    };
  }, [
    id,
    traktType,
    tCommentsTab,
    tCommentsByLikes,
    tComments.page,
    traktDeferredReady,
    COMMENTS_PAGE_SIZE,
  ], !tComments.loading);

  // Carga independiente del análisis de sentimiento para que no dependa
  // de la pestaña activa de comentarios.
  useRestorableEffect(backSnapshot, "sentiment", () => {
    if (!traktDeferredReady) return;

    let ignore = false;
    // Poll corto mientras el backend siembra contenido en la primera visita
    // (state === "seeding"): reintenta a los ~3s y ~8s, una sola vez, sin
    // bloquear con spinner. Se limpia al desmontar o si cambian id/tipo.
    let seedTimers = [];
    let scheduledPoll = false;

    const loadSentiment = async () => {
      // Preservamos pros/cons ya pintados (semilla SSR o carga previa)
      // mientras revalidamos, en vez de vaciar la seccion.
      setTSentiment((p) => ({ ...p, loading: true, error: "" }));

      try {
        const r = await withTimeout(
          traktGetSentiments({
            type: traktType,
            tmdbId: id,
          }),
          20000,
        );

        if (ignore) return;

        const pros = formatTraktSentimentList(r?.good, 4);
        const cons = formatTraktSentimentList(r?.bad, 4);

        setTSentiment({
          loading: false,
          error: "",
          pros,
          cons,
          sourceCount: Number(r?.comment_count || 0) || 0,
        });

        // Primera visita: el backend aun esta sembrando datos desde Trakt.
        // Reintentamos un par de veces sin mostrar spinner bloqueante.
        if (r?.state === "seeding" && !scheduledPoll) {
          scheduledPoll = true;
          seedTimers.push(
            window.setTimeout(() => {
              if (!ignore) loadSentiment();
            }, 3000),
            window.setTimeout(() => {
              if (!ignore) loadSentiment();
            }, 8000),
          );
        }
      } catch (e) {
        if (ignore) return;
        setTSentiment((p) => ({
          ...p,
          loading: false,
          error: e?.message || "Error",
        }));
      }
    };

    loadSentiment();

    return () => {
      ignore = true;
      seedTimers.forEach((t) => window.clearTimeout(t));
    };
  }, [id, traktType, traktDeferredReady], !tSentiment.loading);

  // Carga las temporadas de la serie desde Trakt (con datos extendidos)
  useRestorableEffect(backSnapshot, "seasons", () => {
    if (!traktDeferredReady) return;

    let ignore = false;
    const load = async () => {
      if (type !== "tv") return;
      setTSeasons((p) => ({ ...p, loading: true, error: "" }));
      try {
        // Timeout generoso para temporadas de Trakt
        const r = await withTimeout(
          traktGetShowSeasons({ tmdbId: id, extended: "full" }),
          20000,
        );
        if (ignore) return;
        setTSeasons({
          loading: false,
          error: "",
          items: Array.isArray(r?.items) ? r.items : [],
        });
      } catch (e) {
        if (!ignore) {
          // Si es timeout, no mostrar error al usuario
          const isTimeout = e?.message === "Timeout";
          setTSeasons({
            loading: false,
            error: isTimeout ? "" : e?.message || "Error",
            items: [],
          });
        }
      }
    };
    load();
    return () => {
      ignore = true;
    };
  }, [id, type, traktDeferredReady], !tSeasons.loading);

  // Carga las listas de Trakt que contienen este contenido (popular o trending)
  // ⏱️ OPTIMIZACIÓN: Cargar DESPUÉS de scoreboard y stats (menor prioridad)
  useRestorableEffect(backSnapshot, "lists", () => {
    if (!traktDeferredReady) return;

    let ignore = false;
    let timeoutId = null;
    // Poll corto mientras el backend siembra contenido en la primera visita
    // (state === "seeding"): reintenta a los ~3s y ~8s, una sola vez, sin
    // bloquear con spinner. Se limpia al desmontar o si cambian id/tipo.
    let seedTimers = [];
    let scheduledPoll = false;

    const listsCacheKey = `showverse:trakt:lists:${traktType}:${id}:${tListsTab}`;
    // SWR: pintamos la caché al instante (sin spinner); el fetch revalida en 2º
    // plano, así al volver a entrar las listas aparecen ya cargadas.
    let hadCache = false;
    if (tLists.page === 1 && typeof window !== "undefined") {
      try {
        const raw = window.localStorage.getItem(listsCacheKey);
        const cached = raw ? JSON.parse(raw) : null;
        if (cached && Array.isArray(cached.items)) {
          hadCache = true;
          setTLists((p) => ({
            ...p,
            loading: false,
            error: "",
            items: cached.items,
            hasMore: !!cached.hasMore,
            total: Number(cached.total || 0),
          }));
        }
      } catch {}
    }

    const load = async () => {
      setTLists((p) => ({ ...p, loading: !hadCache, error: "" }));
      const retryDelays = [0, 1400];

      for (let attempt = 0; attempt < retryDelays.length; attempt++) {
        if (attempt > 0) {
          await new Promise((resolve) =>
            window.setTimeout(resolve, retryDelays[attempt]),
          );
          if (ignore) return;
        }

        try {
          // Cargar 10 listas con todos sus detalles
          const r = await withTimeout(
            traktGetLists({
              type: traktType,
              tmdbId: id,
              tab: tListsTab,
              page: tLists.page,
              limit: TITLE_LISTS_PAGE_SIZE,
              countOnly: false, // Siempre cargar listas completas con previews
            }),
            20000,
          );
          if (ignore) return;

          const hasItemsArray = Array.isArray(r?.items);
          const items = hasItemsArray ? r.items : [];
          const total = Number(r?.pagination?.itemCount || 0);
          const hasMore = !!(
            r?.pagination?.pageCount &&
            r?.pagination?.page < r?.pagination?.pageCount
          );
          const isTransient = !!r?.transient;

          if (
            !hasItemsArray &&
            isTransient &&
            attempt < retryDelays.length - 1
          ) {
            continue;
          }

          setTLists((p) => ({
            ...p,
            loading: false,
            error: "",
            items: p.page > 1 ? [...(p.items || []), ...items] : items,
            hasMore,
            total,
          }));
          // Persistimos solo la primera página (lo que se ve al entrar).
          if (tLists.page === 1 && typeof window !== "undefined") {
            try {
              window.localStorage.setItem(
                listsCacheKey,
                JSON.stringify({ items, hasMore, total, t: Date.now() }),
              );
            } catch {}
          }

          // Primera visita: el backend aun esta sembrando datos desde Trakt.
          // Reintentamos un par de veces sin mostrar spinner bloqueante.
          if (r?.state === "seeding" && !scheduledPoll) {
            scheduledPoll = true;
            seedTimers.push(
              window.setTimeout(() => {
                if (!ignore) load();
              }, 3000),
              window.setTimeout(() => {
                if (!ignore) load();
              }, 8000),
            );
          }
          return;
        } catch (e) {
          if (ignore) return;

          const isTimeout = e?.message === "Timeout";
          const isTransient =
            isTimeout ||
            /aborted|abort|fetch|network|server error/i.test(e?.message || "");

          if (isTransient && attempt < retryDelays.length - 1) {
            continue;
          }

          setTLists((p) => ({
            ...p,
            loading: false,
            error: hadCache ? "" : isTransient ? "" : e?.message || "Error",
          }));
          return;
        }
      }

      if (!ignore) {
        setTLists((p) => ({
          ...p,
          loading: false,
          error: "",
        }));
      }
    };

    // ⏱️ Pequeño delay para dejar que scoreboard y stats se asienten primero.
    // Reducido: la caché SWR ya pinta las listas al instante; este delay solo
    // afecta a la revalidación/primer acceso sin caché.
    timeoutId = setTimeout(() => {
      load();
    }, 400);

    return () => {
      ignore = true;
      if (timeoutId) clearTimeout(timeoutId);
      seedTimers.forEach((t) => window.clearTimeout(t));
    };
  // Incluir el límite en las dependencias invalida instantáneas de navegación
  // atrás creadas cuando solo se cargaban 6 listas y fuerza su revalidación.
  }, [id, traktType, tListsTab, tLists.page, traktDeferredReady, TITLE_LISTS_PAGE_SIZE], !tLists.loading);

  // Resetear paginacion de listas al cambiar de pestana
  useRestorableEffect(backSnapshot, "listsTabReset", () => {
    setTLists((p) => ({ ...p, items: [], page: 1, hasMore: false, total: 0 }));
    setExpandedTitleLists(false);
  }, [tListsTab]);

  // -- Sincronizacion TMDb <-> Trakt --
  // Preferencia del usuario: si esta activa, los ratings se sincronizan entre ambas plataformas
  const [syncTrakt, setSyncTrakt] = useState(false);

  // Cargar preferencia de sincronizacion desde localStorage
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const v = window.localStorage.getItem("showverse:trakt:sync") === "1";
      setSyncTrakt(v);
    } catch {}
  }, []);

  // Guardar preferencia de sincronizacion en localStorage
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(
        "showverse:trakt:sync",
        syncTrakt ? "1" : "0",
      );
    } catch {}
  }, [syncTrakt]);

  // Recarga el estado de Trakt (visto, rating, historial, watchlist) para el contenido actual
  const reloadTraktStatus = useCallback(
    async ({ background = false, force = false } = {}) => {
      const requestId = traktStatusRequestIdRef.current + 1;
      traktStatusRequestIdRef.current = requestId;

      if (!background) {
        setTrakt((p) => ({ ...p, loading: true, error: "" }));
      }

      try {
        const json = await withTimeout(
          traktGetItemStatus({
            type: traktType,
            tmdbId: id,
            traktId: traktResolvedIdRef.current ?? undefined,
            force,
          }),
          endpointType === "movie" ? 9000 : 25000,
        );
        const normalizedJson = buildTraktStateFromHistory(json || {});

        if (json?.source === "backend") {
          setFavorite(!!json.favorite);
          setWatchlist(!!json.watchlist || !!json.inWatchlist);
          if (json.rating !== undefined) {
            setUserRating(json.rating);
          }
          setHasBackendSession(true);
        }

        let nextState = null;
        setTrakt((prev) => {
          if (requestId !== traktStatusRequestIdRef.current) {
            nextState = prev;
            return prev;
          }

          const preserveTvWatched =
            endpointType === "tv" && watchedBySeasonLoadedRef.current;
          // Si force=true, no preservar estado anterior para obtener datos frescos
          const preservePreviousState =
            !force &&
            (shouldPreservePreviousTraktStatus(normalizedJson, prev) ||
              isPossiblyStaleEmptyMovieTraktStatus(
                normalizedJson,
                prev,
                endpointType,
              ));

          if (preservePreviousState) {
            nextState = {
              ...prev,
              loading: false,
              connected: true,
              traktId: normalizedJson.traktId ?? prev.traktId ?? null,
              traktUrl: normalizedJson.traktUrl || prev.traktUrl || null,
              error: "",
            };
            return nextState;
          }

          nextState = {
            ...prev,
            loading: false,
            connected: !!normalizedJson.connected,
            found: !!normalizedJson.found,
            traktId: normalizedJson.traktId ?? null,
            traktUrl: normalizedJson.traktUrl || prev.traktUrl || null,
            watched: preserveTvWatched
              ? // Derivamos de los episodios YA cargados (ref), no de prev.watched:
                // con la carga en paralelo, item/status puede resolver antes de que
                // el efecto de sync actualice prev.watched, lo que revelaría el
                // botón como "no visto" un instante. Esto lo evita.
                Object.values(watchedBySeasonRef.current || {}).some(
                  (eps) => Array.isArray(eps) && eps.length > 0,
                )
              : !!normalizedJson.watched,
            plays: Number(normalizedJson.plays || 0),
            lastWatchedAt: normalizedJson.lastWatchedAt || null,
            rating:
              typeof normalizedJson.rating === "number"
                ? normalizedJson.rating
                : null,
            favorite: !!normalizedJson.favorite,
            inWatchlist: !!normalizedJson.inWatchlist,
            progress: normalizedJson.progress || null,
            history: normalizedJson.history,
            error: "",
          };
          return nextState;
        });
        if (requestId === traktStatusRequestIdRef.current) {
          setActionStateReady(true);
          // Respuesta buena: se cierra la serie de reintentos.
          const retry = traktStatusRetryRef.current;
          if (retry.timer) window.clearTimeout(retry.timer);
          retry.timer = null;
          retry.intentos = 0;
        }
        return nextState;
      } catch (e) {
        const isTimeout = e?.message === "Timeout";
        const isRateLimit = /rate limit|temporalmente no disponible/i.test(
          e?.message || "",
        );
        // Un 401/403 aquí NO prueba que la cuenta esté desconectada: basta con
        // que el access token del backend acabara de caducar con el refresco en
        // vuelo. Tratarlo como desconexión ponía `connected: false` y los
        // botones de visionado, puntuación, favorito, pendiente y añadir a
        // lista perdían su estado (y el de reseña desaparecía) al entrar en la
        // ficha; volvía al pulsar cualquier botón, porque eso fuerza otra
        // consulta. La desconexión real la marca /api/trakt/auth/status, que es
        // la fuente autoritativa.
        const isAuthRejection =
          typeof e?.status === "number" && (e.status === 401 || e.status === 403);
        const isTransient =
          e?.code === "TRAKT_TRANSIENT" ||
          isTimeout ||
          isRateLimit ||
          isAuthRejection ||
          // HTTP 5xx from Vercel (gateway timeout, cold-start failures, etc.)
          (typeof e?.status === "number" && e.status >= 500) ||
          /aborted|fetch|network|server error|HTTP 5/i.test(e?.message || "");

        // REINTENTO: el estado de los botones no puede quedarse sin cargar por
        // un fallo pasajero. Se reintenta una vez por petición fallida, y solo
        // si esta sigue siendo la más reciente.
        if (!isTransient && requestId === traktStatusRequestIdRef.current) {
          // No se arregla reintentando: botones con el estado que haya en vez
          // de dejarlos cargando para siempre.
          setActionStateReady(true);
        }
        if (isTransient && requestId === traktStatusRequestIdRef.current) {
          const retry = traktStatusRetryRef.current;
          // Cada petición fallida continúa la serie de intentos del título; no
          // se reinicia el contador, para que una racha de fallos no encadene
          // reintentos sin fin.
          if (retry.id !== requestId) {
            retry.id = requestId;
            retry.intentos = (retry.intentos || 0) + 1;
          }
          if (retry.timer) window.clearTimeout(retry.timer);
          retry.timer = window.setTimeout(() => {
            retry.timer = null;
            if (requestId !== traktStatusRequestIdRef.current) return;
            reloadTraktStatusRef.current?.({ background: true, force: true });
          }, statusRetryDelay(retry.intentos));
        }

        let nextState = null;
        setTrakt((p) => {
          if (requestId !== traktStatusRequestIdRef.current) {
            nextState = p;
            return p;
          }

          nextState = {
            ...p,
            loading: false,
            // Un rechazo de autorización llega hasta aquí SOLO si la cuenta
            // está conectada de verdad: `traktGetItemStatus` consulta antes
            // /api/trakt/auth/status (la fuente autoritativa) y, si no lo
            // estuviera, devuelve `{connected:false}` sin lanzar. Así que aquí
            // se puede afirmar la conexión en vez de heredar el `false` inicial
            // del montaje, que era lo que hacía desaparecer el botón de reseña
            // (`showComments={trakt.connected}`) al entrar en la ficha.
            connected: isAuthRejection ? true : isTransient ? p.connected : false,
            error: background
              ? p.error
              : isTransient
                ? ""
                : isRateLimit
                  ? "Trakt: límite de peticiones alcanzado"
                  : e?.message || "Error recargando Trakt",
          };
          return nextState;
        });
        return nextState;
      }
    },
    // NOTA: usamos watchedBySeasonLoadedRef.current (no el state) a propósito.
    // Incluir watchedBySeasonLoaded aquí cambiaba la identidad de la función al
    // cargar los episodios, lo que re-ejecutaba el efecto de carga inicial y
    // disparaba un segundo reload no-background → `loading` volvía a true →
    // parpadeo en el primer acceso. Por eso NO va en las dependencias.
    [traktType, id, endpointType],
  );

  useEffect(() => {
    reloadTraktStatusRef.current = reloadTraktStatus;
  }, [reloadTraktStatus]);

  // Al cambiar de título (o al salir) se cancela cualquier reintento pendiente:
  // resolvería sobre una ficha que ya no está en pantalla.
  useEffect(() => {
    const retry = traktStatusRetryRef.current;
    return () => {
      if (retry.timer) {
        window.clearTimeout(retry.timer);
        retry.timer = null;
      }
      retry.id = 0;
      retry.intentos = 0;
    };
  }, [traktType, id]);

  const loadTraktMovieWatched = useCallback(
    async ({ background = false, force = false } = {}) => {
      if (endpointType !== "movie") {
        return reloadTraktStatus({ background, force });
      }

      const requestId = movieWatchedRequestIdRef.current + 1;
      movieWatchedRequestIdRef.current = requestId;

      if (!background) {
        setTrakt((prev) => ({ ...prev, loading: true, error: "" }));
      }

      try {
        const payload = await withTimeout(
          traktGetItemStatus({
            type: traktType,
            tmdbId: Number(id),
            traktId: traktResolvedIdRef.current ?? undefined,
            force,
          }),
          8000,
        );
        const normalizedPayload = buildTraktStateFromHistory(payload || {});

        if (payload?.source === "backend") {
          setFavorite(!!payload.favorite);
          setWatchlist(!!payload.watchlist || !!payload.inWatchlist);
          if (payload.rating !== undefined) {
            setUserRating(payload.rating);
          }
          setHasBackendSession(true);
        }

        let nextState = null;
        setTrakt((prev) => {
          if (requestId !== movieWatchedRequestIdRef.current) {
            nextState = prev;
            return prev;
          }

          const preservePreviousState =
            !force &&
            (shouldPreservePreviousTraktStatus(normalizedPayload, prev) ||
              isPossiblyStaleEmptyMovieTraktStatus(
                normalizedPayload,
                prev,
                endpointType,
              ));

          if (preservePreviousState) {
            nextState = {
              ...prev,
              loading: false,
              connected: true,
              traktId: normalizedPayload.traktId ?? prev.traktId ?? null,
              traktUrl: normalizedPayload.traktUrl || prev.traktUrl || null,
              error: "",
            };
            return nextState;
          }

          nextState = {
            ...prev,
            loading: false,
            connected: normalizedPayload?.connected !== false,
            found: !!normalizedPayload?.found,
            traktId: normalizedPayload?.traktId ?? prev.traktId ?? null,
            traktUrl: normalizedPayload?.traktUrl || prev.traktUrl || null,
            watched: !!normalizedPayload?.watched,
            plays: Number(normalizedPayload?.plays || 0),
            lastWatchedAt: normalizedPayload?.lastWatchedAt || null,
            rating:
              typeof normalizedPayload?.rating === "number"
                ? normalizedPayload.rating
                : prev.rating,
            favorite: !!normalizedPayload?.favorite,
            inWatchlist: !!normalizedPayload?.inWatchlist,
            history: Array.isArray(normalizedPayload?.history)
              ? normalizedPayload.history
              : [],
            error: "",
          };
          return nextState;
        });

        if (requestId === movieWatchedRequestIdRef.current) {
          setActionStateReady(true);
          const retry = traktStatusRetryRef.current;
          if (retry.timer) window.clearTimeout(retry.timer);
          retry.timer = null;
          retry.intentos = 0;
        }
        return nextState;
      } catch (e) {
        const isTimeout = e?.message === "Timeout";
        const isRateLimit = /rate limit|temporalmente no disponible/i.test(
          e?.message || "",
        );
        // Ver la nota de `isAuthRejection` en `reloadTraktStatus`.
        const isAuthRejection =
          typeof e?.status === "number" && (e.status === 401 || e.status === 403);
        const isTransient =
          e?.code === "TRAKT_TRANSIENT" ||
          isTimeout ||
          isRateLimit ||
          isAuthRejection ||
          (typeof e?.status === "number" && e.status >= 500) ||
          /aborted|fetch|network|server error|HTTP 5/i.test(e?.message || "");

        // Un error que no se arregla reintentando: se muestran los botones con
        // el estado que haya en vez de dejarlos cargando para siempre.
        if (!isTransient && requestId === movieWatchedRequestIdRef.current) {
          setActionStateReady(true);
        }

        // Mismo reintento que `reloadTraktStatus` (ver `traktStatusRetryRef`).
        // Faltaba aquí, que es por donde cargan SIEMPRE las películas.
        if (isTransient && requestId === movieWatchedRequestIdRef.current) {
          const retry = traktStatusRetryRef.current;
          const retryKey = `movie:${requestId}`;
          if (retry.id !== retryKey) {
            retry.id = retryKey;
            retry.intentos = (retry.intentos || 0) + 1;
          }
          if (retry.timer) window.clearTimeout(retry.timer);
          retry.timer = window.setTimeout(() => {
            retry.timer = null;
            if (requestId !== movieWatchedRequestIdRef.current) return;
            loadTraktMovieWatchedRef.current?.({ background: true, force: true });
          }, statusRetryDelay(retry.intentos));
        }

        let nextState = null;
        setTrakt((prev) => {
          if (requestId !== movieWatchedRequestIdRef.current) {
            nextState = prev;
            return prev;
          }

          nextState = {
            ...prev,
            loading: false,
            // Igual que en `reloadTraktStatus`: un fallo transitorio no prueba
            // desconexión, y en un montaje nuevo `prev.connected` es false.
            connected: isAuthRejection
              ? true
              : isTransient
                ? prev.connected || hasBackendSessionRef.current
                : false,
            error: background
              ? prev.error
              : isTransient
                ? ""
                : isRateLimit
                  ? "Trakt: límite de peticiones alcanzado"
                  : e?.message || "Error recargando Trakt",
          };
          return nextState;
        });
        return nextState;
      }
    },
    [endpointType, id, reloadTraktStatus, traktType],
  );

  useEffect(() => {
    loadTraktMovieWatchedRef.current = loadTraktMovieWatched;
  }, [loadTraktMovieWatched]);

  const confirmMovieTraktStatus = useCallback(
    async ({
      expectedWatched = null,
      minHistoryEntries = null,
      expectedHistoryEntries = null,
      force = false,
      background = false,
    } = {}) => {
      if (endpointType !== "movie") {
        return reloadTraktStatus({ force });
      }

      const retryDelays = [0, 800, 1800, 3200];
      let latest = null;

      for (let attempt = 0; attempt < retryDelays.length; attempt++) {
        if (retryDelays[attempt] > 0) {
          await new Promise((resolve) =>
            window.setTimeout(resolve, retryDelays[attempt]),
          );
        }

        latest = await loadTraktMovieWatched({
          background: background || attempt > 0,
          force: force && attempt === 0,
        });
        const latestHistory = normalizeTraktHistoryEntries(latest?.history);
        const latestWatched =
          !!latest?.watched ||
          latestHistory.length > 0 ||
          Number(latest?.plays || 0) > 0;
        const hasExpectedHistory =
          expectedHistoryEntries != null
            ? latestHistory.length === expectedHistoryEntries
            : minHistoryEntries == null
              ? true
              : latestHistory.length >= minHistoryEntries;
        const isMeaningfulMovieSnapshot =
          !!latest?.watched ||
          latestHistory.length > 0 ||
          Number(latest?.plays || 0) > 0 ||
          !!latest?.lastWatchedAt ||
          latest?.found === false ||
          latest?.connected === false;

        if (expectedWatched == null) {
          if (hasExpectedHistory && isMeaningfulMovieSnapshot) return latest;
          continue;
        }

        if (expectedWatched === latestWatched && hasExpectedHistory) {
          return latest;
        }
      }

      return latest;
    },
    [endpointType, loadTraktMovieWatched, reloadTraktStatus],
  );

  const confirmMovieTraktStatusInBackground = useCallback(
    (options = {}) => {
      void confirmMovieTraktStatus({ ...options, background: true }).catch(
        (error) => {
          console.warn(
            "[DetailsClient] background Trakt status confirmation failed:",
            error?.message || error,
          );
        },
      );
    },
    [confirmMovieTraktStatus],
  );

  useEffect(() => {
    let ignore = false;

    const refreshOnClose = async () => {
      if (traktEpisodesOpen) {
        traktEpisodesWasOpenRef.current = true;
        return;
      }
      if (!traktEpisodesWasOpenRef.current) return;
      traktEpisodesWasOpenRef.current = false;
      if (type !== "tv") return;
      if (!trakt?.connected) return;

      try {
        await loadTraktShowWatched();
        if (ignore) return;
        await reloadTraktStatus({ background: true });
      } catch {
        // Preservamos el estado actual si el refresco falla.
      }
    };

    refreshOnClose();
    return () => {
      ignore = true;
    };
  }, [
    traktEpisodesOpen,
    type,
    trakt?.connected,
    loadTraktShowWatched,
    reloadTraktStatus,
  ]);

  // Carga el scoreboard de Trakt (rating de la comunidad y estadisticas de uso)
  // La nota/votos se cargan primero; las stats llegan despues sin bloquear el badge.
  useRestorableEffect(backSnapshot, "scoreboard", () => {
    let ignore = false;

    const hasNumericStats = hasNumericScoreboardStats;
    const cacheKey = `tsb_${traktType}_${id}`;

    const persistScoreboardCache = (payload) => {
      if (!payload?.found || !hasUsefulScoreboardData(payload)) return;
      try {
        localStorage.setItem(
          cacheKey,
          JSON.stringify({
            ...payload,
            loading: false,
            error: "",
          }),
        );
      } catch {}
    };

    const load = async () => {
      const prefetched = parseScoreboardData(initialScoreboard);
      let workingScoreboard = prefetched?.found ? prefetched : null;

      if (workingScoreboard) {
        setTScoreboard((prev) => mergeScoreboardState(prev, workingScoreboard));
      }

      // Si ya tenemos datos completos del prefetch, guardar en cache y salir.
      if (
        workingScoreboard?.found &&
        hasNumericStats(workingScoreboard.stats)
      ) {
        setTraktDeferredReady(true);
        persistScoreboardCache(workingScoreboard);
        return;
      }

      // Restaurar cache local aunque solo traiga rating/votos.
      try {
        const cached = localStorage.getItem(cacheKey);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (parsed?.found && hasUsefulScoreboardData(parsed)) {
            const hydrated = {
              ...parsed,
              loading: true,
              error: "",
            };
            workingScoreboard = mergeScoreboardState(
              workingScoreboard || defaultScoreboard,
              hydrated,
            );
            setTScoreboard((prev) => mergeScoreboardState(prev, hydrated));
          } else {
            setTScoreboard((p) => ({ ...p, loading: true, error: "" }));
          }
        } else if (!workingScoreboard) {
          setTScoreboard((p) => ({ ...p, loading: true, error: "" }));
        }
      } catch {
        if (!workingScoreboard) {
          setTScoreboard((p) => ({ ...p, loading: true, error: "" }));
        }
      }

      // 1) Cargar primero la parte rápida: rating + votos.
      const hasCommunityAlready = hasScoreboardCommunityData(workingScoreboard);
      if (!hasCommunityAlready) {
        try {
          const quick = await withTimeout(
            traktGetScoreboard({
              type: traktType,
              tmdbId: id,
              traktId: scoreboardLookupTraktId || undefined,
              includeStats: false,
            }),
            5000,
          );
          if (ignore) return;

          const quickResult = parseScoreboardData(quick) || defaultScoreboard;
          const hydratedQuick = {
            ...quickResult,
            loading: true,
            error: "",
          };

          workingScoreboard = mergeScoreboardState(
            workingScoreboard || defaultScoreboard,
            hydratedQuick,
          );
          setTScoreboard((prev) => mergeScoreboardState(prev, hydratedQuick));
          persistScoreboardCache(workingScoreboard);
        } catch {}
      }

      // 2) Si ya tenemos stats numéricas, no hace falta pedirlas otra vez.
      if (hasNumericStats(workingScoreboard?.stats)) {
        setTraktDeferredReady(true);
        persistScoreboardCache(workingScoreboard);
        setTScoreboard((prev) => ({
          ...mergeScoreboardState(prev, workingScoreboard),
          loading: false,
          error: "",
        }));
        return;
      }

      // 3) Cargar stats después, con un reintento corto para cold starts en Vercel.
      const statDelays = [0, 1200];
      for (let attempt = 0; attempt < statDelays.length; attempt++) {
        if (ignore) return;
        if (attempt > 0) {
          await new Promise((r) => setTimeout(r, statDelays[attempt]));
          if (ignore) return;
        }
        try {
          const statsR = await withTimeout(
            traktGetStats({
              type: traktType,
              tmdbId: id,
              traktId: scoreboardLookupTraktId || undefined,
            }),
            9000,
          );
          if (ignore) return;

          if (statsR?.found && statsR?.stats) {
            const withStats = {
              ...(workingScoreboard || defaultScoreboard),
              found: true,
              stats: statsR.stats,
              loading: false,
              error: "",
            };
            workingScoreboard = withStats;
            setTScoreboard((prev) => mergeScoreboardState(prev, withStats));
            if (hasNumericStats(withStats.stats)) {
              setTraktDeferredReady(true);
              persistScoreboardCache(withStats);
              return;
            }
          }
        } catch {}
      }

      // Si las stats no llegan, al menos dejamos rating/votos sin bloquear el resto.
      if (!ignore) {
        // Desbloquear datos de comunidad (comentarios, listas, sentimiento)
        // aunque las stats no hayan llegado — no deben depender de ellas.
        setTraktDeferredReady(true);
        setTScoreboard((prev) => ({
          ...mergeScoreboardState(
            prev,
            workingScoreboard || { ...defaultScoreboard, found: false },
          ),
          loading: false,
          error: "",
        }));
      }
    };

    load();
    return () => {
      ignore = true;
    };
  }, [id, traktType, scoreboardLookupTraktId, initialScoreboard], !tScoreboard.loading);

  // Resetear estados de Trakt al cambiar de contenido e hidratar caché local
  useLayoutEffect(() => {
    const nextTrakt = buildInitialTraktState();
    let nextWatchedBySeason = initialWatchedBySeason;
    let nextWatchedBySeasonLoaded = hasInitialShowWatched;
    let hydratedStatus = false;
    let hydratedShowWatched = false;

    if (typeof window !== "undefined") {
      if (!hasInitialTraktStatus) {
        try {
          const cachedStatusRaw = window.localStorage.getItem(
            traktStatusStorageKey,
          );
          const cachedStatus = cachedStatusRaw
            ? JSON.parse(cachedStatusRaw)
            : null;

          if (cachedStatus && typeof cachedStatus.connected === "boolean") {
            const normalizedCachedStatus = buildTraktStateFromHistory({
              watched: !!cachedStatus.watched,
              plays: Number(cachedStatus.plays || 0),
              lastWatchedAt: cachedStatus.lastWatchedAt || null,
              history: Array.isArray(cachedStatus.history)
                ? cachedStatus.history
                : [],
            });
            nextTrakt.loading = false;
            nextTrakt.connected = !!cachedStatus.connected;
            nextTrakt.found = !!cachedStatus.found;
            nextTrakt.traktId = cachedStatus.traktId ?? null;
            nextTrakt.traktUrl = cachedStatus.traktUrl || null;
            nextTrakt.watched = !!normalizedCachedStatus.watched;
            nextTrakt.plays = Number(normalizedCachedStatus.plays || 0);
            nextTrakt.lastWatchedAt =
              normalizedCachedStatus.lastWatchedAt || null;
            nextTrakt.rating =
              typeof cachedStatus.rating === "number"
                ? cachedStatus.rating
                : null;
            nextTrakt.favorite = !!cachedStatus.favorite;
            nextTrakt.inWatchlist = !!cachedStatus.inWatchlist;
            nextTrakt.progress = cachedStatus.progress || null;
            nextTrakt.history = normalizedCachedStatus.history;
            nextTrakt.error = "";
            hydratedStatus = true;
          }
        } catch {}
      }

      if (endpointType === "tv" && !hasInitialShowWatched) {
        try {
          const cachedWatchedRaw = window.localStorage.getItem(
            traktShowWatchedStorageKey,
          );
          const cachedWatched = cachedWatchedRaw
            ? JSON.parse(cachedWatchedRaw)
            : null;
          const watchedBySeasonCached = cachedWatched?.watchedBySeason;

          if (
            watchedBySeasonCached &&
            typeof watchedBySeasonCached === "object" &&
            !Array.isArray(watchedBySeasonCached)
          ) {
            const cachedConnected =
              typeof cachedWatched?.connected === "boolean"
                ? cachedWatched.connected
                : true;
            const cachedFound =
              typeof cachedWatched?.found === "boolean"
                ? cachedWatched.found
                : true;

            nextWatchedBySeason = watchedBySeasonCached;
            nextWatchedBySeasonLoaded = true;
            hydratedShowWatched = true;
            nextTrakt.loading = false;
            nextTrakt.connected = cachedConnected;
            nextTrakt.found = cachedFound;
            nextTrakt.traktId = cachedWatched?.traktId ?? nextTrakt.traktId;

            const hasAnyWatchedEpisode = Object.values(
              watchedBySeasonCached,
            ).some(
              (episodes) => Array.isArray(episodes) && episodes.length > 0,
            );

            nextTrakt.watched = hasAnyWatchedEpisode;
          }
        } catch {}
      }
    }

    setTrakt(nextTrakt);
    setFavorite(!!nextTrakt.favorite);
    setWatchlist(!!nextTrakt.inWatchlist);
    setUserRating(
      typeof nextTrakt.rating === "number" ? nextTrakt.rating : null,
    );
    setTraktWatchedOpen(false);
    setTraktEpisodesOpen(false);
    setEpisodeBusyKey("");
    setTraktBusy("");
    setActionStateReady(
      hasInitialActionState || hydratedStatus || hydratedShowWatched,
    );

    setWatchedBySeason(nextWatchedBySeason);
    // Mantenemos loaded=true al hidratar desde caché (antes se forzaba a false).
    // Forzarlo a false desactivaba `preserveTvWatched`, así que el
    // reloadTraktStatus({ force:true }) inicial sobrescribía `trakt.watched` con
    // el valor "crudo" del item/status (false en series) y, justo después, la
    // carga de episodios lo volvía a marcar → el parpadeo
    // "marcado → desmarcado → marcado". Con loaded=true el % se muestra al
    // instante y el estado visto se PRESERVA durante la recarga; la
    // revalidación de episodios sigue corriendo en 2º plano (efecto aparte).
    setWatchedBySeasonLoaded(nextWatchedBySeasonLoaded);
    // Sincronizamos los refs YA (no esperamos al efecto de sync) para que el
    // reloadTraktStatus inicial vea watchedBySeasonLoadedRef=true y preserve el
    // estado visto aunque su respuesta llegue muy rápido.
    watchedBySeasonRef.current = nextWatchedBySeason;
    watchedBySeasonLoadedRef.current = nextWatchedBySeasonLoaded;
    setHasCachedTraktStatus(hydratedStatus);
    setHasCachedShowWatched(hydratedShowWatched);
  }, [
    id,
    endpointType,
    buildInitialTraktState,
    hasInitialActionState,
    initialWatchedBySeason,
    hasInitialShowWatched,
    hasInitialTraktStatus,
    traktStatusStorageKey,
    traktShowWatchedStorageKey,
  ]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    try {
      if (trakt?.connected) {
        window.localStorage.setItem(
          traktStatusStorageKey,
          JSON.stringify({
            connected: !!trakt.connected,
            found: !!trakt.found,
            traktId: trakt.traktId ?? null,
            traktUrl: trakt.traktUrl || null,
            updatedAt: Date.now(),
            watched: !!trakt.watched,
            plays: Number(trakt.plays || 0),
            lastWatchedAt: trakt.lastWatchedAt || null,
            rating: typeof trakt.rating === "number" ? trakt.rating : null,
            favorite: !!trakt.favorite,
            inWatchlist: !!trakt.inWatchlist,
            progress: trakt.progress || null,
            history: Array.isArray(trakt.history) ? trakt.history : [],
          }),
        );
      } else if (trakt?.loading === false) {
        window.localStorage.removeItem(traktStatusStorageKey);
      }
    } catch {}
  }, [trakt, traktStatusStorageKey]);

  useEffect(() => {
    if (typeof window === "undefined" || endpointType !== "tv") return;

    try {
      if (watchedBySeasonLoaded && trakt?.connected) {
        window.localStorage.setItem(
          traktShowWatchedStorageKey,
          JSON.stringify({
            connected: !!trakt.connected,
            found: !!trakt.found,
            traktId: trakt.traktId ?? null,
            updatedAt: Date.now(),
            watchedBySeason:
              watchedBySeason && typeof watchedBySeason === "object"
                ? watchedBySeason
                : {},
          }),
        );
      } else if (watchedBySeasonLoaded && !trakt?.connected) {
        window.localStorage.removeItem(traktShowWatchedStorageKey);
      }
    } catch {}
  }, [
    endpointType,
    watchedBySeason,
    watchedBySeasonLoaded,
    trakt?.connected,
    traktShowWatchedStorageKey,
  ]);

  // Recargar estado de Trakt al abrir el modal de historial con datos frescos
  useEffect(() => {
    if (!traktWatchedOpen) return;
    if (endpointType === "movie") {
      void loadTraktMovieWatched({ force: true });
      return;
    }
    void reloadTraktStatus({ force: true });
  }, [
    traktWatchedOpen,
    endpointType,
    loadTraktMovieWatched,
    reloadTraktStatus,
  ]);

  // Carga inicial del estado de Trakt para el contenido actual
  // (visto, rating, historial, watchlist, progreso)
  useEffect(() => {
    traktBackgroundSyncAtRef.current = Date.now();
    const hasUsableInitialState =
      hasInitialTraktStatus ||
      hasCachedTraktStatus ||
      (endpointType === "tv" && (hasInitialShowWatched || hasCachedShowWatched));

    if (endpointType === "movie") {
      void loadTraktMovieWatched({
        background: hasUsableInitialState,
        force: true,
      });
      return;
    }

    // force:true para obtener siempre datos frescos de Trakt en la carga inicial
    void reloadTraktStatus({ background: hasUsableInitialState, force: true });
  }, [
    loadTraktMovieWatched,
    reloadTraktStatus,
    endpointType,
    hasInitialTraktStatus,
    hasCachedTraktStatus,
    hasInitialShowWatched,
    hasCachedShowWatched,
  ]);

  useEffect(() => {
    let cancelled = false;
    const timers = [];
    let ignoreFirstPageShow = true;
    const syncNotBefore =
      Date.now() +
      (hasInitialTraktStatus ||
      hasCachedTraktStatus ||
      (endpointType === "tv" && (hasInitialShowWatched || hasCachedShowWatched))
        ? 2500
        : 0);

    const syncTraktState = async ({ force = false } = {}) => {
      const now = Date.now();
      if (!force && now < syncNotBefore) return;
      if (!force && now - traktBackgroundSyncAtRef.current < 2500) return;
      traktBackgroundSyncAtRef.current = now;

      if (endpointType === "movie") {
        return loadTraktMovieWatched({ background: true, force });
      }

      const latest = await reloadTraktStatus({ background: true, force });
      if (cancelled || !latest?.connected || type !== "tv") return;
      await loadTraktShowWatched();
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        // Forzar recarga cuando el usuario vuelve a la pestaña
        void syncTraktState({ force: true });
      }
    };
    const handlePageShow = () => {
      if (ignoreFirstPageShow) {
        ignoreFirstPageShow = false;
        return;
      }
      // Forzar recarga cuando el usuario navega de vuelta
      void syncTraktState({ force: true });
    };

    const handleFocus = () => {
      // Forzar recarga cuando el usuario enfoca la ventana
      void syncTraktState({ force: true });
    };

    window.addEventListener("focus", handleFocus);
    window.addEventListener("pageshow", handlePageShow);
    document.addEventListener("visibilitychange", handleVisibility);

    // Si el primer intento llegó antes de que Trakt refrescara la sesión,
    // reintentamos una o dos veces sin exigir recarga manual.
    if (
      endpointType === "tv" &&
      (trakt.loading ||
        (!trakt.connected && !trakt.error) ||
        (trakt.connected && !watchedBySeasonLoaded))
    ) {
      [900, 2200].forEach((delay) => {
        const timer = window.setTimeout(() => {
          void syncTraktState({ force: true });
        }, delay);
        timers.push(timer);
      });
    }

    return () => {
      cancelled = true;
      timers.forEach((timer) => window.clearTimeout(timer));
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("pageshow", handlePageShow);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [
    loadTraktMovieWatched,
    reloadTraktStatus,
    loadTraktShowWatched,
    type,
    endpointType,
    trakt.loading,
    trakt.connected,
    trakt.error,
    watchedBySeasonLoaded,
    hasInitialTraktStatus,
    hasCachedTraktStatus,
    hasInitialShowWatched,
    hasCachedShowWatched,
  ]);

  const canOpenMovieTraktModalInstantly = useMemo(() => {
    if (endpointType !== "movie") return false;
    if (!trakt?.connected) return false;
    return (
      hasInitialTraktStatus ||
      hasCachedTraktStatus ||
      hasMeaningfulTraktSnapshot(trakt)
    );
  }, [endpointType, trakt, hasInitialTraktStatus, hasCachedTraktStatus]);

  const handleOpenTraktWatched = useCallback(async () => {
    if (traktBusy) return;
    const canOpenWhileLoading =
      endpointType === "movie" && canOpenMovieTraktModalInstantly;
    if (trakt.loading && !canOpenWhileLoading) return;

    let connected = !!trakt.connected;
    if (!connected) {
      const latest =
        endpointType === "movie"
          ? await loadTraktMovieWatched({ force: true })
          : await reloadTraktStatus({ force: true });
      connected = !!latest?.connected;
    }

    if (!connected) {
      window.location.assign(
        `/login?next=/details/${type}/${id}`,
      );
      return;
    }

    if (endpointType === "movie") {
      setTraktWatchedOpen(true);
      // Forzar recarga completa para obtener datos frescos, evitando preservación de estado antiguo
      void confirmMovieTraktStatus({ force: true });
      return;
    }

    if (endpointType === "tv") {
      if (!watchedBySeasonLoadedRef.current) {
        await loadTraktShowWatched();
      }
      setTraktEpisodesOpen(true);
    } else {
      setTraktWatchedOpen(true);
    }
  }, [
    trakt.loading,
    traktBusy,
    trakt.connected,
    loadTraktMovieWatched,
    reloadTraktStatus,
    confirmMovieTraktStatus,
    canOpenMovieTraktModalInstantly,
    loadTraktShowWatched,
    type,
    id,
    endpointType,
  ]);

  // Alterna el estado de "visto" del contenido completo en Trakt
  const toggleTraktWatched = async () => {
    if (!trakt.connected || traktBusy) return;
    setTraktBusy("watched");
    try {
      const next = !trakt.watched;
      await traktSetWatched({
        type: traktType,
        tmdbId: id,
        watched: next,
        title,
        posterPath: basePosterDisplayPath || data?.poster_path || null,
      });
      invalidateTraktGetCache({
        tmdbId: id,
        traktId: traktResolvedIdRef.current ?? undefined,
      });
      setTrakt((prev) => {
        const optimisticHistory = next
          ? normalizeTraktHistoryEntries([
              {
                id: `temp-${Date.now()}`,
                watched_at: new Date().toISOString(),
              },
              ...(Array.isArray(prev.history) ? prev.history : []),
            ])
          : [];

        return buildTraktStateFromHistory({
          ...prev,
          watched: next,
          lastWatchedAt: next ? new Date().toISOString() : null,
          plays: next ? optimisticHistory.length : 0,
          history: optimisticHistory,
        });
      });
      setTraktBusy("");
      confirmMovieTraktStatusInBackground({
        expectedWatched: next,
        expectedHistoryEntries: next ? 1 : 0,
      });
    } finally {
      setTraktBusy("");
    }
  };

  const pickMutationHistoryId = (payload, fallback = null) => {
    if (payload?.historyId != null) return payload.historyId;
    if (payload?.id != null) return payload.id;
    if (Array.isArray(payload?.ids) && payload.ids[0] != null) {
      return payload.ids[0];
    }
    if (Array.isArray(payload?.result?.ids) && payload.result.ids[0] != null) {
      return payload.result.ids[0];
    }
    return fallback;
  };

  // Agrega un nuevo visionado (play) con fecha especifica al historial de Trakt
  const handleTraktAddPlay = async (yyyyMmDd) => {
    if (!trakt.connected || traktBusy) return;
    setTraktBusy("history");
    try {
      const optimisticIso = `${yyyyMmDd}T12:00:00.000Z`;
      const prevHistoryLength = normalizeTraktHistoryEntries(
        trakt.history,
      ).length;
      const result = await traktAddWatchPlay({
        type: traktType,
        tmdbId: id,
        watchedAt: yyyyMmDd,
        title,
        posterPath: basePosterDisplayPath || data?.poster_path || null,
      });
      const optimisticId = pickMutationHistoryId(result, `temp-${Date.now()}`);
      invalidateTraktGetCache({
        tmdbId: id,
        traktId: traktResolvedIdRef.current ?? undefined,
      });
      setTrakt((prev) =>
        buildTraktStateFromHistory({
          ...prev,
          watched: true,
          plays: prevHistoryLength + 1,
          lastWatchedAt: optimisticIso,
          history: [
            {
              id: optimisticId,
              watched_at: optimisticIso,
            },
            ...(Array.isArray(prev.history) ? prev.history : []),
          ],
        }),
      );
      setTraktBusy("");
      confirmMovieTraktStatusInBackground({
        expectedWatched: true,
        expectedHistoryEntries: prevHistoryLength + 1,
      });
    } finally {
      setTraktBusy("");
    }
  };

  // La entrada de "Continuar viendo" se gestionó desde el modal de historial:
  // fuera el indicador de progreso y, si se dio por vista, el visionado nuevo
  // entra en el historial igual que al añadirlo a mano.
  const handleMovieProgressChange = (event) => {
    setInProgressPct(null);
    if (event?.type !== "completed") return;
    const watchedAtIso = event.historyItem?.watchedAt || new Date().toISOString();
    const prevHistoryLength = normalizeTraktHistoryEntries(trakt.history).length;
    invalidateTraktGetCache({
      tmdbId: id,
      traktId: traktResolvedIdRef.current ?? undefined,
    });
    setTrakt((prev) =>
      buildTraktStateFromHistory({
        ...prev,
        watched: true,
        plays: prevHistoryLength + 1,
        lastWatchedAt: watchedAtIso,
        history: [
          { id: event.historyItem?.id ?? `temp-${Date.now()}`, watched_at: watchedAtIso },
          ...(Array.isArray(prev.history) ? prev.history : []),
        ],
      }),
    );
    confirmMovieTraktStatusInBackground({
      expectedWatched: true,
      expectedHistoryEntries: prevHistoryLength + 1,
    });
  };

  // Actualiza la fecha de un visionado existente en el historial de Trakt
  const handleTraktUpdatePlay = async (historyId, yyyyMmDd) => {
    if (!trakt.connected || traktBusy) return;
    setTraktBusy("history");
    try {
      const optimisticIso = `${yyyyMmDd}T12:00:00.000Z`;
      const prevHistoryLength = normalizeTraktHistoryEntries(
        trakt.history,
      ).length;
      const result = await traktUpdateWatchPlay({
        type: traktType,
        tmdbId: id,
        historyId,
        watchedAt: yyyyMmDd,
        title,
        posterPath: basePosterDisplayPath || data?.poster_path || null,
      });
      const nextHistoryId = pickMutationHistoryId(result, historyId);
      invalidateTraktGetCache({
        tmdbId: id,
        traktId: traktResolvedIdRef.current ?? undefined,
      });
      setTrakt((prev) =>
        buildTraktStateFromHistory({
          ...prev,
          plays: prevHistoryLength,
          history: normalizeTraktHistoryEntries(prev.history).map((entry) =>
            String(entry.id) === String(historyId)
              ? {
                  ...entry,
                  id: nextHistoryId,
                  watched_at: optimisticIso,
                  watchedAt: optimisticIso,
                }
              : entry,
          ),
        }),
      );
      setTraktBusy("");
      confirmMovieTraktStatusInBackground({
        expectedWatched: true,
        expectedHistoryEntries: Math.max(1, prevHistoryLength),
      });
    } finally {
      setTraktBusy("");
    }
  };

  // Elimina un visionado del historial de Trakt por su historyId
  const handleTraktRemovePlay = async (historyId) => {
    if (!trakt.connected || traktBusy) return;
    setTraktBusy("history");
    try {
      const prevHistoryLength = normalizeTraktHistoryEntries(
        trakt.history,
      ).length;
      const expectedHistoryLength = Math.max(0, prevHistoryLength - 1);
      await traktRemoveWatchPlay({ historyId });
      invalidateTraktGetCache({
        tmdbId: id,
        traktId: traktResolvedIdRef.current ?? undefined,
      });
      setTrakt((prev) =>
        buildTraktStateFromHistory({
          ...prev,
          plays: expectedHistoryLength,
          history: normalizeTraktHistoryEntries(prev.history).filter(
            (entry) => String(entry.id) !== String(historyId),
          ),
        }),
      );
      setTraktBusy("");
      confirmMovieTraktStatusInBackground({
        expectedWatched: expectedHistoryLength > 0,
        expectedHistoryEntries: expectedHistoryLength,
      });
    } finally {
      setTraktBusy("");
    }
  };

  // Establece o elimina la puntuacion del usuario en Trakt de forma segura
  const setTraktRatingSafe = async (valueOrNull) => {
    if (!trakt.connected || traktBusy) return;
    setTraktBusy("rating");
    try {
      await traktSetRating({
        type: traktType, // 'movie' | 'show'
        ids: {
          tmdb: Number(id),
          ...(trakt.traktId != null ? { trakt: Number(trakt.traktId) } : {}),
        },
        tmdbId: Number(id),
        traktId: trakt.traktId != null ? Number(trakt.traktId) : undefined,
        rating: valueOrNull, // puede ser number o null
      });
      setTrakt((p) => ({
        ...p,
        rating: valueOrNull == null ? null : Number(valueOrNull),
      }));
    } finally {
      setTraktBusy("");
    }
  };

  // =====================================================================
  // COLECCION DE PELICULAS
  // Si la pelicula pertenece a una coleccion (ej. saga), carga sus datos.
  // =====================================================================

  const collectionId =
    typeof data?.belongs_to_collection?.id === "number"
      ? data.belongs_to_collection.id
      : null;

  const [collectionData, setCollectionData] = useState(() => restoredValue(backSnapshot, "collectionData", null));
  const [collectionLoading, setCollectionLoading] = useState(() => restoredValue(backSnapshot, "collectionLoading", false));
  // Pósters de la saga con la escalera de idioma (como Recomendaciones).
  const ladderCollectionItems = useEnglishPosterItems(collectionData?.items, true, {
    holdOriginalPosters: true,
  });
  const collectionViewerItems = useMemo(
    () =>
      (Array.isArray(collectionData?.items) ? collectionData.items : []).map(
        (item) => ({ tmdbId: item?.id, mediaType: "movie" }),
      ),
    [collectionData?.items],
  );
  const collectionViewerStates = useViewerTitleStates(
    collectionViewerItems,
    authenticated || hasBackendSession,
    restoredValue(backSnapshot, "collectionViewerStates", null),
  );

  // Carga los datos de la coleccion si la pelicula pertenece a una
  useRestorableEffect(backSnapshot, "collection", () => {
    if (!collectionId) {
      setCollectionData(null);
      setCollectionLoading(false);
      return;
    }

    let alive = true;
    (async () => {
      try {
        setCollectionLoading(true);
        const res = await fetch(`/api/tmdb/collection?id=${collectionId}`, {
          cache: "no-store",
        });
        const j = await res.json().catch(() => ({}));
        if (!alive) return;
        setCollectionData(res.ok && j?.collection ? j : null);
      } catch {
        if (alive) setCollectionData(null);
      } finally {
        if (alive) setCollectionLoading(false);
      }
    })();

    return () => {
      alive = false;
    };
  }, [collectionId], !collectionLoading);

  // =====================================================================
  // DATOS EXTRA: IMDb, Rotten Tomatoes, Metacritic y premios
  // OMDb aporta ratings externos (IMDb, RT, MC) con cache en localStorage.
  // OMDb aporta tambien el resumen textual de premios que se muestra en la ficha.
  // TMDb aporta premios detallados para la seccion independiente de carrusel.
  // =====================================================================

  const [extras, setExtras] = useState(() => restoredValue(backSnapshot, "extras", {
    imdbRating: null,
    imdbVotes: null,
    awards: null,
    awardsDetails: null,
    rtScore: null,
    mcScore: null,
  }));
  const ratingLinks = useRatingLinks({ type: endpointType, tmdbId: id });
  const ratingScores = useRatingScores({ type: endpointType, tmdbId: id });
  const [externalScoresLoading, setExternalScoresLoading] = useState(() => restoredValue(backSnapshot, "externalScoresLoading", true));
  // Se recupera el getter (antes descartado). Arranca en `true`: los premios se
  // piden SIEMPRE al montar, así que desde el primer frame el menú puede
  // reservar el hueco de "Premios" en estado de carga, en vez de que aparezca
  // tarde (cuando termina el scraping) y desplace las demás secciones.
  const [awardsLoading, setAwardsLoading] = useState(() => restoredValue(backSnapshot, "awardsLoading", true));
  // ID de IMDb resuelto (puede venir directo de TMDb o cargarse via getExternalIds)
  const [resolvedImdbId, setResolvedImdbId] = useState(() => restoredValue(backSnapshot, "resolvedImdbId", null));

  // Carga datos de OMDb: rating IMDb, votos, RT y Metacritic.
  // Usa cache en localStorage para evitar peticiones repetidas.
  useRestorableEffect(backSnapshot, "externalScores", () => {
    let abort = false;

    const resolveImdbId = async () => {
      const direct = data?.imdb_id || data?.external_ids?.imdb_id || null;
      if (direct) return direct;

      try {
        const ext = await getExternalIds(endpointType, id);
        return ext?.imdb_id || null;
      } catch {
        return null;
      }
    };

    const run = async () => {
      try {
        setExternalScoresLoading(true);
        // Reset suave al cambiar de contenido
        setExtras((prev) => ({
          ...prev,
          imdbRating: null,
          imdbVotes: null,
          awards: null,
          rtScore: null,
          mcScore: null,
        }));

        // Resetear el imdbId resuelto para este contenido
        setResolvedImdbId(null);

        const imdbId = await resolveImdbId();

        // Si el effect se cancelo (cambio de contenido), salir
        if (abort) return;

        // Guardar el imdbId resuelto para usarlo en enlaces y badges
        setResolvedImdbId(imdbId || null);

        // Sin imdbId no se puede consultar OMDb
        if (!imdbId) return;

        // Intentar cargar datos desde cache de localStorage
        const cached = readOmdbCache(imdbId);
        const hasCachedScores =
          cached?.imdbRating != null ||
          cached?.imdbVotes != null ||
          cached?.rtScore != null ||
          cached?.mcScore != null;
        const hasCachedAwards = !!cached?.awardsFetched;

        if (hasCachedScores || hasCachedAwards) {
          setExtras((prev) => ({
            ...prev,
            imdbRating: cached?.imdbRating ?? null,
            imdbVotes: cached?.imdbVotes ?? null,
            awards: normalizeOmdbAwards(cached?.awards),
            rtScore: cached?.rtScore ?? null,
            mcScore: cached?.mcScore ?? null,
          }));
        }

        // Si el cache esta fresco y completo, no hacer peticion de red
        if (
          cached?.fresh &&
          cached?.imdbRating != null &&
          cached?.imdbVotes != null &&
          cached?.awardsFetched
        )
          return;

        // IMDb carga independiente y con timeout corto: no debe esperar a OMDb/premios.
        const imdbPromise = (async () => {
          const imdbDataset = await fetchImdbRatingByImdb(imdbId, {
            timeoutMs: cached?.imdbRating != null ? 1200 : 5000,
          });
          if (abort || !imdbDataset) return;

          const imdbRating =
            typeof imdbDataset?.rating === "number" ? imdbDataset.rating : null;
          const votes =
            typeof imdbDataset?.votes === "number" ? imdbDataset.votes : null;

          if (!Number.isFinite(imdbRating)) return;

          // Dataset de IMDb frente a lo que ya se muestre (caché u OMDb): la
          // lectura más reciente, no la que llegue la última.
          setExtras((prev) => ({
            ...prev,
            ...pickFresherImdbScore(
              { imdbRating, imdbVotes: Number.isFinite(votes) ? votes : null },
              { imdbRating: prev.imdbRating, imdbVotes: prev.imdbVotes },
            ),
          }));

          writeOmdbCache(imdbId, {
            imdbRating,
            imdbVotes: Number.isFinite(votes) ? votes : null,
          });
        })();

        const omdbPromise = (async () => {
          const omdb = await fetchOmdbByImdb(imdbId);
          if (abort || !omdb) return;

          const { rtScore, mcScore } = extractOmdbExtraScores(omdb);
          const {
            imdbRating: omdbImdbRating,
            imdbVotes: omdbImdbVotes,
          } = extractOmdbImdbScore(omdb);
          const awards = normalizeOmdbAwards(omdb?.Awards);

          setExtras((prev) => ({
            ...prev,
            ...pickFresherImdbScore(
              { imdbRating: prev.imdbRating, imdbVotes: prev.imdbVotes },
              { imdbRating: omdbImdbRating, imdbVotes: omdbImdbVotes },
            ),
            awards,
            rtScore,
            mcScore,
          }));

          writeOmdbCache(imdbId, {
            awards,
            awardsFetched: true,
            rtScore,
            mcScore,
            imdbRating: omdbImdbRating,
            imdbVotes: omdbImdbVotes,
          });
        })();

        await Promise.allSettled([imdbPromise, omdbPromise]);
      } catch {
        if (!abort) {
          setExtras((prev) => ({
            ...prev,
            imdbRating: null,
            imdbVotes: null,
            awards: null,
            rtScore: null,
            mcScore: null,
          }));

          // Resetear el resolvedImdbId si hay error
          setResolvedImdbId(null);
        }
      } finally {
        if (!abort) setExternalScoresLoading(false);
      }
    };

    run();
    return () => {
      abort = true;
    };
  }, [type, id, data?.imdb_id, data?.external_ids?.imdb_id, endpointType], !externalScoresLoading);

  // Carga premios detallados desde TMDb para la seccion independiente.
  useRestorableEffect(backSnapshot, "awards", () => {
    let abort = false;

    setAwardsLoading(true);
    setExtras((prev) => ({
      ...prev,
      awardsDetails: null,
    }));

    const run = async () => {
      try {
        const awardsData = await fetchTmdbAwards(endpointType, id);
        if (abort) return;

        setExtras((prev) => ({
          ...prev,
          awardsDetails: awardsData || null,
        }));
      } finally {
        if (!abort) setAwardsLoading(false);
      }
    };

    run();

    return () => {
      abort = true;
    };
  }, [endpointType, id], !awardsLoading);

  const handleUnifiedRate = async (value) => {
    if (!authenticated && !hasBackendSession && !session) {
      window.location.href = `/login?next=${encodeURIComponent(
        window.location.pathname + window.location.search,
      )}`;
      return false;
    }

    try {
      setRatingLoading(true);
      setRatingError("");
      const res = await fetch("/api/trakt/item/rating", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          type,
          tmdbId: id,
          rating: value,
          title,
          posterPath: basePosterDisplayPath || data?.poster_path || null,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 401) {
          window.location.href = `/login?next=${encodeURIComponent(
            window.location.pathname + window.location.search,
          )}`;
          return false;
        }
        throw new Error(json?.error || "Error al guardar puntuación");
      }
      const savedRating =
        json.rating == null ? null : Number(json.rating);
      if (savedRating == null) {
        cacheRemoveRating({ type, mediaId: id });
      } else {
        const resolvedPosterPath =
          json?.source === "backend" && json?.item
            ? json.item.posterPath || null
            : basePosterDisplayPath || data?.poster_path || null;
        cacheAddRating({
          type,
          mediaId: id,
          title,
          posterPath: resolvedPosterPath,
          rating: savedRating,
        });
      }
      setUserRating(savedRating);
      setTrakt((prev) => ({
        ...prev,
        rating: savedRating,
      }));
      return true;
    } catch (err) {
      setRatingError(err?.message || "Error al guardar puntuación");
      return false;
    } finally {
      setRatingLoading(false);
    }
  };

  // Puntuacion unificada del usuario: prioriza TMDb (con decimal) sobre Trakt (redondeado)
  const unifiedUserRating =
    userRating ?? (trakt.connected && trakt.rating ? trakt.rating : null);

  // ====== RATINGS DE EPISODIOS (solo TV) ======
  const [ratings, setRatings] = useState(() => restoredValue(backSnapshot, "ratings", null)); // Ratings por episodio
  const [ratingsError, setRatingsError] = useState(() => restoredValue(backSnapshot, "ratingsError", null));
  const [ratingsLoading, setRatingsLoading] = useState(() => restoredValue(backSnapshot, "ratingsLoading", false));
  const [seasonImdbRatings, setSeasonImdbRatings] = useState(() => restoredValue(backSnapshot, "seasonImdbRatings", {}));

  // Carga los ratings de episodios desde SeriesGraph para series TV.
  useRestorableEffect(backSnapshot, "episodeRatings", () => {
    let ignore = false;
    async function load() {
      if (type !== "tv") {
        if (!ignore) {
          setRatings(null);
          setRatingsError(null);
          setRatingsLoading(false);
        }
        return;
      }

      if (!ignore) setRatingsError(null);

      setRatingsLoading(true);
      try {
        const res = await fetch(
          `/api/seriesgraph/episode-ratings?tmdbId=${encodeURIComponent(id)}`,
          { cache: "no-store" },
        );
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error);
        if (!ignore) {
          setRatings(json);
        }
      } catch (e) {
        if (!ignore) setRatingsError(e.message);
      } finally {
        if (!ignore) setRatingsLoading(false);
      }
    }
    load();
    return () => {
      ignore = true;
    };
  }, [id, type], !ratingsLoading);

  const visibleSeasons = useMemo(() => {
    const regularSeasons = (items) =>
      (Array.isArray(items) ? items : []).filter((season) => {
        const seasonNumber = getSeasonNumber(season);
        return seasonNumber != null && seasonNumber > 0;
      });
    // TMDb ya llega con la ficha: no esperar al scoreboard ni a Trakt para
    // pintar las temporadas. Mantener su estructura al recibir otros datos.
    const tmdbSeasons = regularSeasons(data?.seasons);
    return tmdbSeasons.length ? tmdbSeasons : regularSeasons(tSeasons?.items);
  }, [data?.seasons, tSeasons?.items]);

  const visibleSeasonNumbers = useMemo(
    () =>
      visibleSeasons
        .map((season) => getSeasonNumber(season))
        .filter((seasonNumber) => seasonNumber != null && seasonNumber > 0),
    [visibleSeasons],
  );

  const visibleSeasonNumbersKey = useMemo(
    () => visibleSeasonNumbers.join(","),
    [visibleSeasonNumbers],
  );

  const seriesGraphSeasonRatings = useMemo(() => {
    // Reparte la media de SeriesGraph por temporada de TMDb. Cubre tanto una
    // temporada absoluta (One Piece) como varias agrupaciones incompatibles
    // entre sí (Gintama: 8 temporadas en SeriesGraph y 11 en TMDb).
    const averages = getSeriesGraphSeasonAverages({
      ratings,
      tmdbSeasons: Array.isArray(data?.seasons) ? data.seasons : [],
    });
    const map = new Map();
    averages.forEach((aggregate, seasonNumber) => {
      if (aggregate?.rating != null) map.set(seasonNumber, aggregate.rating);
    });
    return map;
  }, [ratings, data?.seasons]);

  // SeriesGraph e IMDb pueden agrupar un anime de forma distinta a TMDb
  // (Gintama: 8 temporadas frente a 11). En ese caso un número de temporada
  // idéntico no representa el mismo conjunto de episodios.
  const seriesGraphStructuresMismatch = useMemo(() => {
    const sgSeasons = Array.isArray(ratings?.seasons) ? ratings.seasons : [];
    const airedTmdbSeasons = (
      Array.isArray(data?.seasons) ? data.seasons : []
    ).filter(
      (s) =>
        Number(s?.season_number) > 0 && Number(s?.episode_count) > 0,
    );
    if (!sgSeasons.length || !airedTmdbSeasons.length) return false;
    return !seasonStructuresAlign(sgSeasons, airedTmdbSeasons);
  }, [ratings, data?.seasons]);

  useRestorableEffect(backSnapshot, "seasonImdbRatings", () => {
    if (
      type !== "tv" ||
      !resolvedImdbId ||
      !visibleSeasonNumbers.length ||
      seriesGraphStructuresMismatch
    ) {
      setSeasonImdbRatings({});
      return;
    }

    let ignore = false;
    const controller = new AbortController();
    const cacheKey = `showverse:tv:${id}:season-imdb-ratings:${resolvedImdbId}`;
    const requested = new Set(visibleSeasonNumbers);

    const readCache = () => {
      if (typeof window === "undefined") return {};
      try {
        const raw = window.sessionStorage.getItem(cacheKey);
        if (!raw) return {};
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === "object" ? parsed : {};
      } catch {
        return {};
      }
    };

    const writeCache = (value) => {
      if (typeof window === "undefined") return;
      try {
        window.sessionStorage.setItem(cacheKey, JSON.stringify(value || {}));
      } catch {}
    };

    const run = async () => {
      const cached = readCache();
      const cachedForVisible = Object.fromEntries(
        Object.entries(cached).filter(([seasonNumber]) =>
          requested.has(Number(seasonNumber)),
        ),
      );

      if (!ignore) setSeasonImdbRatings(cachedForVisible);

      const missing = visibleSeasonNumbers.filter(
        (seasonNumber) =>
          !Object.prototype.hasOwnProperty.call(cached, String(seasonNumber)),
      );
      if (!missing.length) return;

      const next = { ...cached };
      let cursor = 0;
      const workerCount = Math.min(4, missing.length);

      await Promise.all(
        Array.from({ length: workerCount }, async () => {
          while (!ignore && cursor < missing.length) {
            const seasonNumber = missing[cursor++];
            try {
              const params = new URLSearchParams({
                showId: String(id),
                imdbId: resolvedImdbId,
                season: String(seasonNumber),
              });
              const res = await fetch(`/api/ratings/season?${params}`, {
                signal: controller.signal,
                cache: "no-store",
              });
              const data = await res.json().catch(() => ({}));
              const rating = res.ok ? toRatingNumber(data?.rating) : null;
              next[seasonNumber] = rating;
            } catch (error) {
              if (error?.name === "AbortError") return;
              next[seasonNumber] = null;
            }
          }
        }),
      );

      if (ignore) return;
      writeCache(next);
      setSeasonImdbRatings(
        Object.fromEntries(
          Object.entries(next).filter(([seasonNumber]) =>
            requested.has(Number(seasonNumber)),
          ),
        ),
      );
    };

    run();

    return () => {
      ignore = true;
      controller.abort();
    };
  }, [
    type,
    id,
    resolvedImdbId,
    visibleSeasonNumbersKey,
    visibleSeasonNumbers,
    seriesGraphStructuresMismatch,
  ]);

  // =====================================================================
  // HANDLERS DE SELECCION DE ARTWORK
  // Permiten al usuario elegir poster, preview backdrop y fondo.
  // Cada seleccion se persiste en localStorage y se guarda en la API.
  // =====================================================================


  // Selecciona un poster especifico y lo persiste. Es también la portada de
  // las tarjetas de páginas y dashboards (`useOwnCardPoster`).
  const handleSelectPoster = (filePath) => {
    // En móvil llega desde «Tarjetas»: no toca la ficha, que pinta otra capa.
    if (!isMobileViewport) {
      setPosterViewMode("poster");
      setPosterLayoutMode("poster");
    }
    setSelectedPosterPath(filePath);
    persistArtworkPreference(posterStorageKey, filePath);
    cacheArtworkOverrides?.({
      type: endpointType,
      id,
      changes: [{ kind: "poster", filePath }],
    });
    saveArtworkOverride({ type: endpointType, id, kind: "poster", filePath });
  };

  // La portada de móvil es independiente de la de escritorio: siempre procede
  // de la pestaña de pósters neutros y alimenta directamente el hero vertical.
  const handleSelectMobilePoster = (filePath) => {
    setSelectedMobilePosterPath(filePath);
    persistArtworkPreference(mobilePosterStorageKey, filePath);
    cacheArtworkOverrides?.({
      type: endpointType,
      id,
      changes: [{ kind: "mobilePoster", filePath }],
    });
    saveArtworkOverride({
      type: endpointType,
      id,
      kind: "mobilePoster",
      filePath,
    });
  };

  const handleSelectLogo = (filePath) => {
    setSelectedLogoPath(filePath);
    persistArtworkPreference(logoStorageKey, filePath);
    cacheArtworkOverrides?.({
      type: endpointType,
      id,
      changes: [{ kind: "logo", filePath }],
    });
    saveArtworkOverride({ type: endpointType, id, kind: "logo", filePath });
  };

  // Selecciona un backdrop para el modo preview y lo persiste
  const handleSelectPreviewBackdrop = (filePath) => {
    setSelectedPreviewBackdropPath(filePath);
    persistArtworkPreference(previewBackdropStorageKey, filePath);
    cacheArtworkOverrides?.({
      type: endpointType,
      id,
      changes: [{ kind: "backdrop", filePath }],
    });
    saveArtworkOverride({ type: endpointType, id, kind: "backdrop", filePath });
  };

  // Backdrop CON idioma (pestaña «Backdrop»): la portada en modo backdrop y
  // las tarjetas backdrop de páginas y dashboards (`useOwnArtwork`).
  const handleSelectCardBackdrop = (filePath) => {
    setSelectedCardBackdropPath(filePath);
    persistArtworkPreference(cardBackdropStorageKey, filePath);
    cacheArtworkOverrides?.({
      type: endpointType,
      id,
      changes: [{ kind: "cardBackdrop", filePath }],
    });
    saveArtworkOverride({ type: endpointType, id, kind: "cardBackdrop", filePath });
  };

  // Selecciona una imagen de fondo con transicion crossfade suave
  const handleSelectBackground = (filePath) => {
    // El fundido lo hace useBackdropCrossfade al cambiar la ruta del fondo.
    setSelectedBackgroundPath(filePath);
    persistArtworkPreference(backgroundStorageKey, filePath);
    cacheArtworkOverrides?.({
      type: endpointType,
      id,
      changes: [{ kind: "background", filePath }],
    });
    saveArtworkOverride({
      type: endpointType,
      id,
      kind: "background",
      filePath,
    });
  };

  // Resetea todas las selecciones de artwork a los valores por defecto
  const handleResetArtwork = () => {
    setSelectedPosterPath(null);
    setSelectedMobilePosterPath(null);
    setSelectedPreviewBackdropPath(null);
    setSelectedCardBackdropPath(null);
    setSelectedBackgroundPath(null);
    setSelectedLogoPath(null);
    setPosterViewMode("poster");
    setPosterLayoutMode("poster");
    persistArtworkPreference(posterStorageKey, null);
    persistArtworkPreference(mobilePosterStorageKey, null);
    persistArtworkPreference(previewBackdropStorageKey, null);
    persistArtworkPreference(cardBackdropStorageKey, null);
    persistArtworkPreference(backgroundStorageKey, null);
    persistArtworkPreference(logoStorageKey, null);
    const resetChanges = [
      { kind: "poster", filePath: null },
      { kind: "backdrop", filePath: null },
      { kind: "cardBackdrop", filePath: null },
      { kind: "background", filePath: null },
      { kind: "mobilePoster", filePath: null },
      { kind: "logo", filePath: null },
    ];
    cacheArtworkOverrides?.({
      type: endpointType,
      id,
      changes: resetChanges,
    });
    const ownVotes = ownArtworkVotesRef.current.votes;
    // Al entrar con la selección guardada en este dispositivo, la portada y el
    // fondo base nacen con ella (ver `artworkReset`): sin devolverlas a las
    // automáticas, restablecer seguía enseñando la propia hasta recargar.
    const auto =
      autoArtworkRef.current.key === `${endpointType}:${id}`
        ? autoArtworkRef.current
        : {};
    const notOwn = (kind, path) =>
      path && !ownVotes[kind]?.has(path) ? path : null;
    setBasePosterPath(
      (prev) =>
        auto.poster ||
        notOwn("poster", prev) ||
        asTmdbPath(data?.poster_path) ||
        null,
    );
    setBaseBackdropPath(
      (prev) =>
        auto.backdrop ||
        notOwn("background", prev) ||
        asTmdbPath(data?.backdrop_path) ||
        null,
    );
    // Sin esto, la más votada leída al entrar (con el voto propio de una
    // visita anterior) volvía a pintar la imagen que se acaba de restablecer.
    retractOwnArtworkVotes({
      type: endpointType,
      id,
      votes: ownVotes,
    });
    ownArtworkVotesRef.current = { key: `${endpointType}:${id}`, votes: {} };
    saveArtworkOverrides({
      type: endpointType,
      id,
      changes: resetChanges,
    }).then((saved) => {
      if (saved) forgetCommunityArtwork({ type: endpointType, id });
    });
  };

  /**
   * Alterna entre poster y preview sin bloquear la UI.
   * Precarga ambas variantes por adelantado y deja que el crossfade
   * y el cambio de aspect-ratio ocurran a la vez para que el gesto se sienta inmediato.
   */
  const handleCyclePoster = useCallback(() => {
    const posterPath =
      asTmdbPath(selectedPosterPath) ||
      communityPosterPath ||
      asTmdbPath(basePosterPath) ||
      asTmdbPath(data?.profile_path) ||
      null;

    // Igual que `previewBackdropPath`: la selección de «Vista previa» es solo
    // para DetailModal.
    const previewPath = asTmdbPath(posterBackdropFallback) || null;

    if (!posterPath || !previewPath) return;

    const currentMode = posterRequestedModeRef.current || posterViewMode;
    const nextMode = currentMode === "preview" ? "poster" : "preview";
    const targetPath = nextMode === "preview" ? previewPath : posterPath;
    const lowSize = nextMode === "preview" ? "w780" : "w342";
    const highSize = nextMode === "preview" ? "w1280" : "w780";

    posterRequestedModeRef.current = nextMode;

    void preloadTmdb(targetPath, lowSize);
    void preloadTmdb(targetPath, highSize);

    // Caja y capas cambian en el MISMO render, dentro del propio clic. Antes
    // se marcaba la transición como «ocupada» (un render), el modo se aplicaba
    // en el siguiente fotograma (otro) y la marca se quitaba 180 ms después
    // (un tercero, a mitad del morph). Cada uno re-renderiza la ficha entera:
    // retrasaban el arranque del morph y le metían un tirón por el medio.
    setPosterLayoutMode(nextMode);
    setPosterViewMode(nextMode);
    setPosterModeToggledId(id);
  }, [
    selectedPosterPath,
    communityPosterPath,
    basePosterPath,
    data?.profile_path,
    posterBackdropFallback,
    posterViewMode,
    id,
  ]);

  // Persistir el modo de vista globalmente y sincronizar layoutMode
  useEffect(() => {
    if (typeof window === "undefined" || !posterModeHydrated) return;
    try {
      window.localStorage.setItem(globalViewModeStorageKey, posterViewMode);
      // Sincronizar layoutMode cuando posterViewMode cambie: asegura que ambos
      // estados estén alineados después de navegaciones. Solo si difieren: al
      // alternar ya cambian juntos, y un `set` con el mismo valor desde un
      // efecto vuelve a ejecutar la ficha entera para comprobarlo.
      if (posterLayoutMode !== posterViewMode) {
        setPosterLayoutMode(posterViewMode);
      }
    } catch {}
    // `posterLayoutMode` se lee solo para no reescribir el mismo valor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    posterViewMode,
    globalViewModeStorageKey,
    posterModeHydrated,
  ]);

  // -- Navegacion por scroll horizontal de la galeria de imagenes --
  const updateImagesNav = () => {
    const el = imagesScrollRef.current;
    if (!el) return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    const hasOverflow = scrollWidth > clientWidth + 1;
    setCanPrevImages(hasOverflow && scrollLeft > 0);
    setCanNextImages(hasOverflow && scrollLeft + clientWidth < scrollWidth - 1);
  };
  const handleImagesScroll = () => updateImagesNav();
  const handlePrevImagesClick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    imagesScrollRef.current?.scrollBy({ left: -400, behavior: "smooth" });
  };
  const handleNextImagesClick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    imagesScrollRef.current?.scrollBy({ left: 400, behavior: "smooth" });
  };
  useEffect(() => {
    updateImagesNav();
    window.addEventListener("resize", updateImagesNav);
    return () => window.removeEventListener("resize", updateImagesNav);
  }, [imagesState, activeImagesTab]);

  const showPrevImages = isHoveredImages && canPrevImages;
  const showNextImages = isHoveredImages && canNextImages;

  // =====================================================================
  // ENLACES EXTERNOS
  // URLs a sitios externos: JustWatch, Letterboxd,
  // SeriesGraph, sitio oficial. Se resuelven via API para obtener
  // URLs directas (no de busqueda) cuando es posible.
  // =====================================================================

  const [externalLinksOpen, setExternalLinksOpen] = useState(false); // Modal de enlaces externos abierto
  const [platformsOpen, setPlatformsOpen] = useState(false); // Modal de plataformas disponible en móvil
  const [followingOpen, setFollowingOpen] = useState(false); // Modal de actividad de amigos en móvil

  const isMovie = endpointType === "movie";

  // URL de SeriesGraph (solo para series TV)
  const seriesGraphUrl =
    type === "tv" && data?.id && (data.name || data.original_name)
      ? `https://seriesgraph.com/show/${data.id}-${slugifyForSeriesGraph(
          data.original_name || data.name,
        )}`
      : null;

  const [traktHomepage, setTraktHomepage] = useState(() => restoredValue(backSnapshot, "traktHomepage", null));

  const tmdbOfficialSiteUrl = useMemo(
    () => normalizeUrl(data?.homepage),
    [data?.homepage],
  );
  const [officialSiteUrl, setOfficialSiteUrl] = useState(() => restoredValue(backSnapshot, "officialSiteUrl", tmdbOfficialSiteUrl));

  // reset al cambiar de item (deja el de TMDb como fallback)
  useRestorableEffect(backSnapshot, "officialSiteReset", () => {
    setOfficialSiteUrl(tmdbOfficialSiteUrl);
  }, [tmdbOfficialSiteUrl, id]);

  const canLoadOfficialSite = endpointType !== "tv" || traktDeferredReady;

  // pedir official site a Trakt (si existe, pisa el de TMDb)
  useRestorableEffect(backSnapshot, "officialSite", () => {
    if (!id) return;
    if (!canLoadOfficialSite) return;

    const ac = new AbortController();

    (async () => {
      try {
        const r = await fetch(
          `/api/trakt/official-site?type=${endpointType}&tmdbId=${encodeURIComponent(id)}`,
          {
            signal: ac.signal,
            cache: "no-store",
          },
        );
        const j = await r.json().catch(() => ({}));
        if (!r.ok) return;
        const u = normalizeUrl(j?.url);
        if (u) setOfficialSiteUrl(u);
      } catch {
        // ignore
      }
    })();

    return () => ac.abort();
  }, [id, endpointType, canLoadOfficialSite]);

  const letterboxdUrl =
    isMovie && title
      ? resolvedImdbId
        ? `https://letterboxd.com/imdb/${encodeURIComponent(resolvedImdbId)}/`
        : `https://letterboxd.com/search/${encodeURIComponent(title)}/`
      : null;

  // ====== External links (resolved) ======
  const [extLinks, setExtLinks] = useState(() => restoredValue(backSnapshot, "extLinks", {
    justwatch: null,
    letterboxd: null,
    loadingJW: false,
    loadingLB: false,
    errorJW: "",
    errorLB: "",
  }));

  async function fetchResolvedLink(url, { signal } = {}) {
    const r = await fetch(url, { signal, cache: "no-store" });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j?.error || `Request failed: ${r.status}`);
    return j?.url || null;
  }

  const jwCacheKey = useMemo(
    () => `showverse:jw:${endpointType}:${id}:${(yearIso || "").trim()}`,
    [endpointType, id, yearIso],
  );

  // 1) Hidratar desde cache para que el icono salga instantaneo en visitas posteriores
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const cached = window.localStorage.getItem(jwCacheKey);
      if (cached) {
        setExtLinks((p) => ({ ...p, justwatch: cached || null }));
      }
    } catch {}
  }, [jwCacheKey]);

  useEffect(() => {
    // Si no hay title, reseteamos estado y cache
    if (!title) {
      setExtLinks((p) => ({
        ...p,
        justwatch: null,
        loadingJW: false,
        errorJW: "",
      }));
      try {
        if (typeof window !== "undefined")
          window.localStorage.removeItem(jwCacheKey);
      } catch {}
      return;
    }

    const ac = new AbortController();

    const run = async () => {
      // Importante: marcamos loading pero NO ponemos justwatch:null (asi no "parpadea")
      setExtLinks((p) => ({ ...p, loadingJW: true, errorJW: "" }));

      try {
        const country = "es";

        const watchnow =
          watchLink &&
          typeof watchLink === "string" &&
          !watchLink.includes("themoviedb.org")
            ? watchLink
            : null;

        const qs = new URLSearchParams();
        qs.set("country", country);
        if (yearIso) qs.set("year", yearIso);

        if (watchnow) qs.set("watchnow", watchnow);
        else qs.set("title", title);

        const resolved = await fetchResolvedLink(
          `/api/links/justwatch?${qs.toString()}`,
          {
            signal: ac.signal,
          },
        );

        if (ac.signal.aborted) return;

        setExtLinks((p) => ({
          ...p,
          justwatch: resolved || null,
          loadingJW: false,
          errorJW: "",
        }));

        // Cache: para que en siguientes visitas salga instantaneo
        try {
          if (typeof window !== "undefined") {
            if (resolved) window.localStorage.setItem(jwCacheKey, resolved);
            else window.localStorage.removeItem(jwCacheKey);
          }
        } catch {}
      } catch (e) {
        if (ac.signal.aborted) return;
        setExtLinks((p) => ({
          ...p,
          loadingJW: false,
          errorJW: e?.message || "Error",
        }));

        // (opcional) si falla, no machacamos cache automáticamente
        // si quieres limpiar cache al fallar:
        // try { if (typeof window !== 'undefined') window.localStorage.removeItem(jwCacheKey) } catch {}
      }
    };

    run();
    return () => ac.abort();
  }, [title, watchLink, yearIso, jwCacheKey]);

  useEffect(() => {
    if (!title && !resolvedImdbId) {
      setExtLinks((p) => ({
        ...p,
        letterboxd: null,
        loadingLB: false,
        errorLB: "",
      }));
      return;
    }

    const ac = new AbortController();

    const run = async () => {
      setExtLinks((p) => ({ ...p, loadingLB: true, errorLB: "" }));

      try {
        const qs = new URLSearchParams();
        if (resolvedImdbId) qs.set("imdb", resolvedImdbId);
        else if (title) qs.set("title", title);

        const resolved = await fetchResolvedLink(
          `/api/links/letterboxd?${qs.toString()}`,
          {
            signal: ac.signal,
          },
        );

        setExtLinks((p) => ({
          ...p,
          letterboxd: resolved || null,
          loadingLB: false,
        }));
      } catch (e) {
        if (ac.signal.aborted) return;
        setExtLinks((p) => ({
          ...p,
          loadingLB: false,
          errorLB: e?.message || "Error",
        }));
      }
    };

    run();
    return () => ac.abort();
  }, [title, resolvedImdbId]);

  const jwHref = justwatchUrl || extLinks.justwatch || null;

  // Ids de TMDb para Instagram y Wikipedia (Facebook y X no se usan).
  const titleExternalIds = useMemo(
    () => pickExternalIds(data?.external_ids),
    [data?.external_ids],
  );
  // Wikipedia se resuelve DENTRO del modal de enlaces y del marcador: así su
  // respuesta no vuelve a pintar la ficha entera a mitad de la entrada.
  const wikipediaQuery = useMemo(
    () => ({
      wikidataId: titleExternalIds.wikidataId,
      imdbId: resolvedImdbId || titleExternalIds.imdbId,
      type,
      tmdbId: id,
    }),
    [titleExternalIds, resolvedImdbId, type, id],
  );

  const externalLinks = useMemo(() => {
    const items = [];

    if (officialSiteUrl)
      items.push({
        id: "web",
        label: "Web oficial",
        icon: "/logo-Web.png",
        href: officialSiteUrl,
      });
    if (jwHref)
      items.push({
        id: "jw",
        label: "JustWatch",
        icon: "/logo-JustWatch.png",
        href: jwHref,
      });

    // Letterboxd SOLO movies
    if (isMovie && letterboxdUrl)
      items.push({
        id: "lb",
        label: "Letterboxd",
        icon: "/logo-Letterboxd.png",
        href: letterboxdUrl,
      });

    if (type === "tv" && seriesGraphUrl)
      items.push({
        id: "sg",
        label: "SeriesGraph",
        icon: "/logoseriesgraph.png",
        href: seriesGraphUrl,
      });

    items.push({
      id: "fa",
      label: "FilmAffinity",
      icon: "/logoFilmaffinity.png",
      href: filmAffinitySearchUrl,
    });

    // Instagram oficial (junto a la web). Las fuentes de puntuación (IMDb,
    // TMDb, Trakt, RT, Metacritic, Letterboxd) se ajustan a lo que enseña el
    // marcador más abajo (`detailsExternalLinks`). Wikipedia la añaden quienes
    // pintan los enlaces (ver `wikipediaQuery`).
    return withTitleExternalLinks(items, {
      instagramId: titleExternalIds.instagramId,
    });
  }, [
    officialSiteUrl,
    jwHref,
    isMovie,
    letterboxdUrl,
    type,
    seriesGraphUrl,
    filmAffinitySearchUrl,
    titleExternalIds,
  ]);

  // ====== Datos meta / características (reorganizadas) ======
  const directorsOrCreators =
    type === "movie"
      ? data.credits?.crew?.filter((c) => c.job === "Director") || []
      : data.created_by || [];

  const directorNames =
    type === "movie" && directorsOrCreators.length
      ? directorsOrCreators.map((d) => d.name).join(", ")
      : null;

  const createdByNames =
    type === "tv" && directorsOrCreators.length
      ? directorsOrCreators.map((d) => d.name).join(", ")
      : null;

  const production =
    data.production_companies
      ?.slice(0, 3)
      .map((c) => c.name)
      .join(", ") || null;

  const hasProduction = !!production;
  const hasAwards = !!extras?.awards;
  const headerAwardsValue = hasAwards
    ? formatDashboardAwards(extras.awards)
    : null;
  const awardItems = useMemo(
    () => sortAwardItemsForDisplay(flattenAwardItems(extras?.awardsDetails)),
    [extras?.awardsDetails],
  );

  const countries = (() => {
    const pc = Array.isArray(data.production_countries)
      ? data.production_countries
      : [];
    if (pc.length)
      return (
        pc
          .map((c) => c.iso_3166_1)
          .filter(Boolean)
          .join(", ") || null
      );
    const oc = Array.isArray(data.origin_country) ? data.origin_country : [];
    return oc.length ? oc.join(", ") : null;
  })();

  const languages =
    data.spoken_languages
      ?.map((l) => l.english_name || l.name)
      .filter(Boolean)
      .join(", ") ||
    (Array.isArray(data.languages) ? data.languages.join(", ") : null);

  const network =
    type === "tv"
      ? data.networks?.[0]?.name || data.networks?.[0]?.original_name || null
      : null;

  const releaseDateLabel = type === "movie" ? "Estreno" : "Primera emisión";

  const releaseDateValue =
    type === "movie"
      ? formatDateEs(data.release_date)
      : formatDateEs(data.first_air_date);

  const lastAirDateValue =
    type === "tv" ? formatDateEs(data.last_air_date) : null;

  const runtimeValue =
    type === "movie" ? formatRuntimeMinutes(data.runtime) : null;

  const episodeRuntimeValue = type === "tv" ? formatEpisodeRuntime(data) : null;
  const episodeRuntimeFormatValue =
    type === "tv" ? formatEpisodeRuntimePerEpisode(data) : null;
  const seasonEpisodeValue =
    type === "tv" && data.number_of_seasons
      ? `${data.number_of_seasons} Temp.${
          data.number_of_episodes ? ` · ${data.number_of_episodes} Eps.` : ""
        }`
      : null;
  const displayRuntimeValue =
    type === "tv" ? seasonEpisodeValue : runtimeValue || episodeRuntimeValue;

  const budgetValue =
    type === "movie" && data.budget > 0
      ? `$${(data.budget / 1_000_000).toFixed(1)}M`
      : null;

  const revenueValue =
    type === "movie" && data.revenue > 0
      ? `$${(data.revenue / 1_000_000).toFixed(1)}M`
      : null;

  // Director (movie) - fallback si data no trae credits
  const [movieDirector, setMovieDirector] = useState(() => restoredValue(backSnapshot, "movieDirector", () =>
    formatCreditNames(getMovieDirectorsFromCrew(data?.credits?.crew)),
  ));
  const [movieDirectorsCrew, setMovieDirectorsCrew] = useState(() => restoredValue(backSnapshot, "movieDirectorsCrew", () =>
    getMovieDirectorsFromCrew(data?.credits?.crew),
  ));
  const [movieDirectorLoading, setMovieDirectorLoading] = useState(() => restoredValue(backSnapshot, "movieDirectorLoading", false));

  useRestorableEffect(backSnapshot, "movieDirector", () => {
    const isMovie = type === "movie";
    if (!isMovie || !id) {
      setMovieDirectorsCrew([]);
      setMovieDirector(null);
      setMovieDirectorLoading(false);
      return;
    }

    // 1) CASO A: Si ya vienen credits en "data" (Server Side)
    const crew = data?.credits?.crew;
    if (Array.isArray(crew) && crew.length) {
      const dirsCrew = getMovieDirectorsFromCrew(crew);

      setMovieDirectorsCrew(dirsCrew);
      // FIX: Actualizamos tambien el string del nombre aqui
      setMovieDirector(formatCreditNames(dirsCrew));
      setMovieDirectorLoading(false);
      return;
    }

    // 2) CASO B: Si no vienen, pide credits a la API (Client Side Fallback)
    const ac = new AbortController();
    let alive = true;
    setMovieDirectorLoading(true);

    (async () => {
      try {
        const res = await fetch(`/api/tmdb/movies/${id}/credits`, {
          signal: ac.signal,
          cache: "no-store",
        });
        const json = await res.json().catch(() => ({}));
        if (!alive) return;
        if (!res.ok) {
          setMovieDirectorsCrew([]);
          setMovieDirector(null);
          setMovieDirectorLoading(false);
          return;
        }

        const dirsCrew = getMovieDirectorsFromCrew(json?.crew);

        setMovieDirectorsCrew(dirsCrew);
        // FIX: Actualizamos tambien el string del nombre tras el fetch
        setMovieDirector(formatCreditNames(dirsCrew));
      } catch (e) {
        if (alive && e?.name !== "AbortError") {
          setMovieDirectorsCrew([]);
          setMovieDirector(null);
        }
      } finally {
        if (alive) setMovieDirectorLoading(false);
      }
    })();

    return () => {
      alive = false;
      ac.abort();
    };
  }, [type, id, data?.credits?.crew], !movieDirectorLoading);

  const [tvCreators, setTvCreators] = useState(() => restoredValue(backSnapshot, "tvCreators", () =>
    Array.isArray(data?.created_by) ? data.created_by : [],
  ));
  const [tvCreatorsLoading, setTvCreatorsLoading] = useState(() => restoredValue(backSnapshot, "tvCreatorsLoading", false));

  useRestorableEffect(backSnapshot, "tvCreators", () => {
    const isTv = type === "tv";
    if (!isTv || !id) {
      setTvCreators([]);
      setTvCreatorsLoading(false);
      return;
    }

    // 1) Si ya viene created_by en "data", úsalo
    const creators = data?.created_by;
    if (Array.isArray(creators) && creators.length) {
      setTvCreators(creators);
      setTvCreatorsLoading(false);
      return;
    }

    // 2) Si no viene, pide details a tu API route (ajusta la ruta si difiere)
    const ac = new AbortController();
    let alive = true;
    setTvCreatorsLoading(true);

    (async () => {
      try {
        const res = await fetch(`/api/tmdb/tv/${id}`, {
          signal: ac.signal,
          cache: "no-store",
        });
        const json = await res.json().catch(() => ({}));
        if (!alive) return;
        if (!res.ok) {
          setTvCreators([]);
          setTvCreatorsLoading(false);
          return;
        }

        setTvCreators(Array.isArray(json?.created_by) ? json.created_by : []);
      } catch (e) {
        if (alive && e?.name !== "AbortError") setTvCreators([]);
      } finally {
        if (alive) setTvCreatorsLoading(false);
      }
    })();

    return () => {
      alive = false;
      ac.abort();
    };
  }, [type, id, data?.created_by], !tvCreatorsLoading);

  // Menu global (nuevo)

  const [activeSection, setActiveSection] = useState(() => restoredValue(backSnapshot, "activeSection", () => null));

  // Cuando cambie type, fijar una seccion inicial valida
  useRestorableEffect(backSnapshot, "activeSectionReset", () => {
    setActiveSection(null);
  }, [type, id]);

  // Dentro del componente:
  const postersCount = imagesState?.posters?.length || 0;
  const backdropsCount = imagesState?.backdrops?.length || 0;
  const videosCount = videos?.length || 0;
  const mediaCount = sumCount(postersCount, backdropsCount, videosCount);

  // Otros counts
  const listsCount = Array.isArray(tLists?.items) ? tLists.items.length : 0;
  const castCount = Array.isArray(castData) ? castData.length : 0;
  const recsCount = Array.isArray(recommendations) ? recommendations.length : 0;

  const [isSwitchingSection, startSectionTransition] = useTransition();

  const handleSectionChange = useCallback((nextId) => {
    startSectionTransition(() => {
      setActiveSection((cur) => (cur === nextId ? null : nextId));
    });
  }, []);

  const traktDecimal = useMemo(() => {
    if (tScoreboard.rating == null) return null;
    const v = Number(tScoreboard.rating); // Trakt ya viene 0..10
    if (!Number.isFinite(v) || v <= 0) return null;
    return v.toFixed(1); // punto
  }, [tScoreboard.rating]);

  // =====================================================
  // CAST: mantener orden TMDb + evitar cast incompleto
  // =====================================================
  // PELÍCULAS: el reparto de `/credits` ya viene en los datos del servidor
  // (`credits` va en el append de la ruta). Se usa desde el primer render: antes
  // se volvía a pedir a TMDb y la sección se ocultaba mientras tanto, así que el
  // Reparto Principal aparecía después que el resto de la ficha (y en la
  // transición Anterior/Siguiente entraba tarde). SERIES: el reparto agregado de
  // todas las temporadas no viene en el servidor y sí hay que pedirlo; la
  // sección arranca en carga para no enseñar el de la temporada actual y
  // sustituirlo después.
  const ssrMovieCast =
    endpointType === "movie" && Array.isArray(data?.credits?.cast) && data.credits.cast.length
      ? data.credits.cast
      : null;
  const [tmdbCast, setTmdbCast] = useState(() => restoredValue(backSnapshot, "tmdbCast", () =>
    ssrMovieCast ? normalizeCastFromTmdb(ssrMovieCast, { isAggregate: false }) : [],
  ));
  const [tmdbCastLoading, setTmdbCastLoading] = useState(() => restoredValue(backSnapshot, "tmdbCastLoading", () =>
    endpointType === "tv" && Boolean(TMDB_API_KEY && id),
  ));
  const [tmdbCastError, setTmdbCastError] = useState(() => restoredValue(backSnapshot, "tmdbCastError", ""));

  useRestorableEffect(backSnapshot, "tmdbCast", () => {
    let ignore = false;
    const ac = new AbortController();

    const fetchJson = async (url) => {
      const r = await fetch(url, { signal: ac.signal, cache: "no-store" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j?.status_message || `TMDb ${r.status}`);
      return j;
    };

    const run = async () => {
      // fallback: si no hay apiKey, nos quedamos con castData
      if (
        !TMDB_API_KEY ||
        !id ||
        (endpointType !== "tv" && endpointType !== "movie")
      ) {
        setTmdbCast([]);
        setTmdbCastError("");
        setTmdbCastLoading(false);
        return;
      }

      if (ssrMovieCast) {
        setTmdbCast(normalizeCastFromTmdb(ssrMovieCast, { isAggregate: false }));
        setTmdbCastError("");
        setTmdbCastLoading(false);
        return;
      }

      setTmdbCastLoading(true);
      setTmdbCastError("");

      try {
        if (endpointType === "tv") {
          // 1) aggregate_credits (lo más parecido a lo que ves en TMDb web)
          const aggUrl = `https://api.themoviedb.org/3/tv/${id}/aggregate_credits?api_key=${TMDB_API_KEY}`;
          const agg = await fetchJson(aggUrl);
          const aggCast = normalizeCastFromTmdb(agg?.cast, {
            isAggregate: true,
          });

          // 2) fallback a credits si aggregate viene raro/vacío
          if (!aggCast.length) {
            const url = `https://api.themoviedb.org/3/tv/${id}/credits?api_key=${TMDB_API_KEY}`;
            const j = await fetchJson(url);
            const c = normalizeCastFromTmdb(j?.cast, { isAggregate: false });
            if (!ignore) setTmdbCast(c);
          } else {
            if (!ignore) setTmdbCast(aggCast);
          }
        } else {
          // movie credits
          const url = `https://api.themoviedb.org/3/movie/${id}/credits?api_key=${TMDB_API_KEY}`;
          const j = await fetchJson(url);
          const c = normalizeCastFromTmdb(j?.cast, { isAggregate: false });
          if (!ignore) setTmdbCast(c);
        }
      } catch (e) {
        if (!ignore) {
          setTmdbCast([]);
          setTmdbCastError(e?.message || "Error cargando reparto en TMDb");
        }
      } finally {
        if (!ignore) setTmdbCastLoading(false);
      }
    };

    run();
    return () => {
      ignore = true;
      ac.abort();
    };
  }, [id, endpointType], !tmdbCastLoading);

  // Reparto Principal: SOLO los intérpretes, en el orden de TMDb. El director o
  // los creadores ya salen en la vista lateral de la sección (pestaña
  // «Equipo»), así que no se repiten delante de los actores.
  const castDataForUI = useMemo(() => {
    const base =
      Array.isArray(tmdbCast) && tmdbCast.length
        ? tmdbCast
        : Array.isArray(castData)
          ? castData
          : [];

    return buildCastDataForUI({ baseCast: base, creativeCredits: [] });
  }, [tmdbCast, castData]);

  // Reparto de la vista lateral: solo los intérpretes. El director o los
  // creadores van en su pestaña «Equipo» (ver details/sectionSheet).
  const sheetCastForUI = useMemo(() => {
    const base =
      Array.isArray(tmdbCast) && tmdbCast.length
        ? tmdbCast
        : Array.isArray(castData)
          ? castData
          : [];
    return base.filter((person) => person?.id && person?.name);
  }, [tmdbCast, castData]);

  // Portadas y fondos de la vista lateral: las mismas pestañas que la galería
  // de la ficha (en móvil, Portada y Logo) con la imagen elegida marcada.
  const sheetPosterActive = (selectedPosterPath || communityPosterPath || basePosterPath || data?.profile_path) ?? null;
  const sheetMobilePosterActive = selectedMobilePosterPath || mobileNeutralPosterPath || null;
  const sheetBackgroundActive = displayBackdropPath || data?.backdrop_path || null;
  // Las que da el criterio automático en cada pestaña, sin elecciones ni
  // votos: los mismos selectores que la ficha (indicador «Por defecto»).
  const sheetArtworkDefaults = useMemo(() => {
    const posters = imagesState?.posters || [];
    const backdrops = imagesState?.backdrops || [];
    const poster =
      autoPosterPath || asTmdbPath(data?.poster_path) || asTmdbPath(data?.profile_path) || null;
    return {
      poster,
      cardPoster: poster,
      mobilePoster:
        pickMobileNeutralPoster(posters.filter((item) => item?.file_path && item.from !== "main"))?.file_path ||
        poster,
      cardBackdrop:
        pickLadderBackdrop([...backdrops, ...(data?.images?.backdrops || [])], {
          originalLanguage: data?.original_language,
        })?.file_path || null,
      background: pickHeroBackdropPath({ backdropPath: data?.backdrop_path, backdrops, preferredPaths: [] }) || null,
      logo: heroLogoPath || null,
    };
  }, [
    imagesState?.posters,
    imagesState?.backdrops,
    autoPosterPath,
    data?.poster_path,
    data?.profile_path,
    data?.images?.backdrops,
    data?.original_language,
    data?.backdrop_path,
    heroLogoPath,
  ]);
  const sheetArtworkTabs = useMemo(
    () =>
      buildArtworkSheetTabs({
        mobile: isMobileViewport,
        posters: imagesState?.posters,
        backdrops: imagesState?.backdrops,
        logos: titleLogos,
        active: {
          poster: sheetPosterActive,
          mobilePoster: sheetMobilePosterActive,
          // «Tarjetas» y «Backdrop» (móvil) marcan la que usan las tarjetas:
          // la elegida, la más votada o la automática, como en escritorio.
          cardPoster: sheetPosterActive,
          cardBackdrop: posterBackdropFallback || null,
          background: sheetBackgroundActive,
          logo: displayHeroLogoPath,
        },
        defaults: sheetArtworkDefaults,
      }),
    [
      isMobileViewport,
      imagesState?.posters,
      imagesState?.backdrops,
      titleLogos,
      sheetPosterActive,
      sheetMobilePosterActive,
      posterBackdropFallback,
      sheetBackgroundActive,
      displayHeroLogoPath,
      sheetArtworkDefaults,
    ],
  );

  const creativeCreditsLoading =
    (type === "movie" && movieDirectorLoading) ||
    (type === "tv" && tvCreatorsLoading);

  const castSectionLoading = creativeCreditsLoading || tmdbCastLoading;

  // Actividad de las cuentas que sigues con este título, en su modal. Solo con
  // sesión; sin nadie que mostrar, ni botón Actividad ni avatares.
  const canAccessFollowingActivity = authenticated || hasBackendSession;
  // `activityTile`: si los bloques (y la fila de píldoras del teléfono) llevan
  // Actividad. Sin copia de la última visita no se sabe hasta que contesta la
  // petición; mientras, se conservan los del título anterior y
  // `<TilesLayoutFlip>` anima el cambio.
  const { data: followingActivity, activityTile: showActivityTile } = useFollowingActivityState(type, id, {
    enabled: canAccessFollowingActivity,
    // Hasta saber la sesión vale la copia de la última visita (ver el hook).
    pending: !authHydrated,
  });
  const showFollowingActivity = hasFollowingActivity(followingActivity);
  // Bloque conservado del título anterior mientras llega la actividad de este:
  // no hay nada que abrir todavía.
  const openFollowingActivity = () => {
    if (showFollowingActivity) setFollowingOpen(true);
  };

  const sectionItems = useMemo(() => {
    const items = [];

    // TV: Temporadas
    if (type === "tv") {
      items.push({
        id: "seasons",
        label: "Temporadas",
        icon: Layers,
        count: visibleSeasons.length || undefined,
      });
      // La valoración de episodios no tiene sección: la abre el botón de
      // acción de la ficha (EpisodeRatingsModal).
    }

    // Reparto
    items.push({
      id: "cast",
      label: "Reparto",
      icon: Users,
      count: castDataForUI?.length ? castDataForUI.length : undefined,
      loading: castSectionLoading,
    });

    // Recomendaciones
    items.push({
      id: "recs",
      label: "Recomendaciones",
      icon: MonitorPlay,
      count: Array.isArray(recommendations)
        ? recommendations.length
        : undefined,
    });

    // Coleccion
    if (collectionId) {
      items.push({
        id: "collection",
        label: "Colección",
        icon: Layers,
        count: collectionData?.items?.length || undefined,
        loading: collectionLoading && !collectionData,
      });
    }

    // Premios. Aparece desde el primer frame, a la vez que las demás secciones:
    // mientras se cargan (scraping), se reserva el hueco en estado `loading`
    // (mismo patrón que Colección) en vez de aparecer tarde y desplazar el menú.
    // Al resolver: si hay premios se queda con su `count`; si no, se retira.
    if (awardsLoading || awardItems.length > 0) {
      items.push({
        id: "awards",
        label: "Premios",
        icon: Trophy,
        count: awardItems.length || undefined,
        loading: awardsLoading && awardItems.length === 0,
      });
    }

    // Media = Imagenes + Videos (unificado)
    const postersCount = imagesState?.posters?.length || 0;
    const backdropsCount = imagesState?.backdrops?.length || 0;
    const videosCount = Array.isArray(videos) ? videos.length : 0;
    const mediaCount = postersCount + backdropsCount + videosCount;

    items.push({
      id: "media",
      label: "Media",
      icon: ImageIcon,
      count: mediaCount || undefined,
    });

    // Sentimientos
    items.push({
      id: "sentiment",
      label: "Sentimientos",
      icon: Sparkles,
    });

    // Comentarios comunitarios, almacenados en nuestra BBDD.
    const commentsCount = Number(tComments?.total || 0) || 0;

    items.push({
      id: "comments",
      label: "Comentarios",
      icon: MessageSquareIcon,
      count: commentsCount || undefined,
    });

    // Listas
    items.push({
      id: "lists",
      label: "Listas",
      icon: ListVideo,
      count: Array.isArray(tLists?.items) ? tLists.items.length : undefined,
    });

    return items;
  }, [
    type,
    imagesState?.posters,
    imagesState?.backdrops,
    videos,
    tComments?.total,
    visibleSeasons.length,
    tLists?.items,
    castDataForUI,
    castSectionLoading,
    recommendations,
    collectionId,
    collectionData,
    collectionLoading,
    awardItems,
    awardsLoading,
  ]);

  // Menú global (scroll + sticky + spy). Los dos valores salen de
  // `useDetailsStickyTop`, que es donde viven para que esta ficha y la de actor
  // no puedan volver a separarse (aquí se usa `isMobileViewport`, que ya existe
  // para otras diez cosas, en vez de montar una segunda media query).
  // Más `--sv-safe-top`: con la barra de notificaciones visible en la app de
  // Android la barra superior acaba más abajo (ver `useSafeTopPx`).
  const safeTopPx = useSafeTopPx();
  const STICKY_TOP = (isMobileViewport
    ? DETAILS_STICKY_TOP_MOBILE
    : DETAILS_STICKY_TOP_DESKTOP) + safeTopPx;

  const menuStickyRef = useRef(null);
  const sectionElsRef = useRef({});
  const pendingSectionRef = useRef(null);
  const pendingSectionTimerRef = useRef(null);
  const pendingScrollEndCleanupRef = useRef(null);

  const [menuH, setMenuH] = useState(() => restoredValue(backSnapshot, "menuH", 0));

  // SECCIÓN ACTIVA del menú sticky, FUERA del estado de la ficha.
  //
  // La cambia el scroll-spy mientras el usuario arrastra. Como estado de este
  // componente, cada cambio re-renderizaba la ficha ENTERA (miles de nodos) en
  // mitad del gesto, y el desplazamiento iba a tirones al cruzar las pestañas y
  // el arranque de las secciones. En un almacén externo solo se actualiza el
  // menú (StickySectionMenu). La instantánea de "volver atrás" se anota aquí
  // mismo, porque ya no pasa por un render de la ficha.
  const activeSectionStore = useMemo(
    () => createValueStore(restoredValue(backSnapshot, "activeSectionId", null)),
    [backSnapshot],
  );
  // Vista lateral de una sección (details/sectionSheet), al pulsar su título.
  // Qué sección está abierta vive fuera del estado de la ficha: abrirla o
  // cerrarla no vuelve a pintar la ficha entera.
  const sectionSheetStore = useMemo(() => createValueStore(null), []);
  const sectionSheetOpener = useCallback(
    (sectionId) => () => openSectionSheet(sectionSheetStore, sectionId),
    [sectionSheetStore],
  );
  const setActiveSectionId = useCallback(
    (next) => {
      activeSectionStore.set(next);
      backSnapshot.live.activeSectionId = activeSectionStore.get();
    },
    [activeSectionStore, backSnapshot],
  );

  const priorityCastResolved = !castSectionLoading;
  const priorityRecommendationsResolved = priorityCastResolved;
  const priorityCollectionResolved =
    priorityRecommendationsResolved && (!collectionId || !collectionLoading);
  const canRenderRecommendations = priorityCastResolved;
  const canRenderCollection = priorityRecommendationsResolved && !!collectionId;
  const canRenderLowerPrioritySections = priorityCollectionResolved;

  const registerSection = useCallback(
    (sid) => (el) => {
      if (el) sectionElsRef.current[sid] = el;
    },
    [],
  );

  useEffect(() => {
    if (!menuStickyRef.current) return;
    const el = menuStickyRef.current;

    const update = () => setMenuH(el.getBoundingClientRect().height || 0);
    update();

    const ro = new ResizeObserver(() => update());
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Recupera los overrides a los que se había renunciado (móvil + red externa)
  // en cuanto "Portadas y fondos" se acerca a pantalla: allí hay que poder ver
  // qué imagen tienes elegida. Es la ÚNICA vía por la que esa visita llega a
  // consultar el NAS, y para entonces la portada lleva rato pintada, que era
  // todo el objetivo. El margen adelanta la consulta para que la galería no
  // aparezca sin la selección marcada.
  useEffect(() => {
    if (!artworkOverridesSkipped || artworkGalleryReached) return;
    const el = artworkControlsWrapRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;

    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) setArtworkGalleryReached(true);
      },
      { rootMargin: "600px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [
    artworkOverridesSkipped,
    artworkGalleryReached,
    // La sección de portadas se monta con las secciones diferidas: hasta
    // entonces la ref está vacía y no hay nada que observar.
    canRenderLowerPrioritySections,
  ]);

  const scrollToSection = useCallback(
    (sid) => {
      const el =
        sectionElsRef.current[sid] || document.getElementById(`section-${sid}`);
      if (!el) return;

      const offset = STICKY_TOP + (menuH || 0) + 10;
      const y = window.scrollY + el.getBoundingClientRect().top - offset;

      if (pendingScrollEndCleanupRef.current) {
        pendingScrollEndCleanupRef.current();
        pendingScrollEndCleanupRef.current = null;
      }
      if (pendingSectionTimerRef.current) {
        window.clearTimeout(pendingSectionTimerRef.current);
        pendingSectionTimerRef.current = null;
      }

      pendingSectionRef.current = sid;
      setActiveSectionId(sid);

      const releasePending = () => {
        if (pendingSectionRef.current === sid) {
          pendingSectionRef.current = null;
          setActiveSectionId((prev) => (prev === sid ? prev : sid));
        }
        if (pendingSectionTimerRef.current) {
          window.clearTimeout(pendingSectionTimerRef.current);
          pendingSectionTimerRef.current = null;
        }
        if (pendingScrollEndCleanupRef.current) {
          pendingScrollEndCleanupRef.current();
          pendingScrollEndCleanupRef.current = null;
        }
      };

      // Las secciones de ENCIMA pueden terminar de pintarse mientras la página
      // baja (rejillas, imágenes, bloques diferidos) y empujar el destino: con
      // un solo scrollTo el usuario se quedaba a cientos de píxeles de la
      // sección. Al acabar cada desplazamiento se vuelve a medir y, si se ha
      // movido, se corrige (como mucho dos veces; en el final de la página no
      // se puede subir más y no se insiste).
      const settle = (attempt) => {
        if (pendingScrollEndCleanupRef.current) {
          pendingScrollEndCleanupRef.current();
          pendingScrollEndCleanupRef.current = null;
        }
        if (pendingSectionTimerRef.current) {
          window.clearTimeout(pendingSectionTimerRef.current);
          pendingSectionTimerRef.current = null;
        }
        if (pendingSectionRef.current !== sid) return;
        const drift = el.getBoundingClientRect().top - offset;
        const atBottom =
          window.scrollY + window.innerHeight >=
          document.documentElement.scrollHeight - 2;
        if (attempt < 2 && Math.abs(drift) > 24 && !(drift > 0 && atBottom)) {
          arm(attempt + 1);
          window.scrollTo({
            top: Math.max(0, window.scrollY + drift),
            behavior: "smooth",
          });
          return;
        }
        releasePending();
      };

      const arm = (attempt) => {
        const onEnd = () => settle(attempt);
        // Si el usuario toma el control (rueda, toque, teclado), se acabó
        // corregir: no se pelea con su scroll.
        const onUser = () => releasePending();
        const userEvents = ["wheel", "touchstart", "keydown"];
        window.addEventListener("scrollend", onEnd, { once: true });
        userEvents.forEach((type) =>
          window.addEventListener(type, onUser, { once: true, passive: true }),
        );
        pendingScrollEndCleanupRef.current = () => {
          window.removeEventListener("scrollend", onEnd);
          userEvents.forEach((type) => window.removeEventListener(type, onUser));
        };
        pendingSectionTimerRef.current = window.setTimeout(onEnd, 1800);
      };

      arm(0);

      window.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
    },
    [menuH, STICKY_TOP, setActiveSectionId],
  );

  // Menú de secciones con una vista lateral abierta: una sección con vista
  // cambia de panel; otra cierra el panel y desplaza la página cuando ya no
  // está bloqueada.
  const onSectionMenuChange = useCallback(
    (sid) => {
      if (!sectionSheetStore.get()) {
        scrollToSection(sid);
        return;
      }
      if (hasSectionSheet(sid)) {
        openSectionSheet(sectionSheetStore, sid);
        return;
      }
      sectionSheetStore.set(null);
      requestAnimationFrame(() => scrollToSection(sid));
    },
    [sectionSheetStore, scrollToSection],
  );

  // Scroll-spy (qué sección está “activa”)
  useEffect(() => {
    if (typeof window === "undefined") return;
    let raf = 0;
    let geometryDirty = true;
    let positions = [];

    const getSectionElements = () =>
      (sectionItems || [])
        .map((x) => x?.id)
        .filter(Boolean)
        .map((sid) => ({
          id: sid,
          el:
            sectionElsRef.current[sid] ||
            document.getElementById(`section-${sid}`),
        }))
        .filter((item) => item.el);

    const updateActiveSection = () => {
      raf = 0;
      // Cache document coordinates, never measure every section per scroll
      // frame. ResizeObserver invalidates them when async content or the
      // expanding scoreboard changes layout.
      if (geometryDirty) {
        geometryDirty = false;
        const scrollY = window.scrollY;
        positions = getSectionElements().map(({ id, el }) => ({
          id, top: scrollY + el.getBoundingClientRect().top,
        }));
      }
      if (!positions.length) return;

      const offset = STICKY_TOP + (menuH || 0) + 10;
      const pendingId = pendingSectionRef.current;

      if (pendingId) {
        setActiveSectionId((prev) => (prev === pendingId ? prev : pendingId));
        return;
      }

      const probeY = window.scrollY + offset + 16;
      let next = positions[0].id;

      for (const { id, top } of positions) {
        if (top <= probeY) next = id;
        else break;
      }

      setActiveSectionId((prev) => (prev === next ? prev : next));
    };

    const requestUpdate = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(updateActiveSection);
    };

    const invalidateGeometry = () => {
      geometryDirty = true;
      requestUpdate();
    };
    const observer = new ResizeObserver(invalidateGeometry);
    const container = contentTopRef.current;
    if (container) observer.observe(container);
    const observeSections = () => {
      getSectionElements().forEach(({ el }) => observer.observe(el));
      invalidateGeometry();
    };
    const mutations = new MutationObserver(observeSections);
    if (container) mutations.observe(container, { childList: true, subtree: true });
    observeSections();
    window.addEventListener("scroll", requestUpdate, { passive: true });
    window.addEventListener("resize", invalidateGeometry);

    return () => {
      observer.disconnect();
      mutations.disconnect();
      if (raf) window.cancelAnimationFrame(raf);
      window.removeEventListener("scroll", requestUpdate);
      window.removeEventListener("resize", invalidateGeometry);
      if (pendingSectionTimerRef.current) {
        window.clearTimeout(pendingSectionTimerRef.current);
        pendingSectionTimerRef.current = null;
      }
      if (pendingScrollEndCleanupRef.current) {
        pendingScrollEndCleanupRef.current();
        pendingScrollEndCleanupRef.current = null;
      }
    };
  }, [sectionItems, menuH, STICKY_TOP, setActiveSectionId]);

  useEffect(() => {
    if (!Array.isArray(sectionItems) || sectionItems.length === 0) return;
    if (activeSection == null) return;
    if (!sectionItems.some((it) => it.id === activeSection)) {
      setActiveSection(null);
    }
  }, [sectionItems, activeSection]);

  // Estados de cuenta de las recomendaciones: respaldo para sesiones TMDb.
  const [recAccountStates, setRecAccountStates] = useState(() => restoredValue(backSnapshot, "recAccountStates", {}));
  const recAccountStatesRef = useRef({});
  const recAccountStateInFlightRef = useRef(new Set());
  const [recImdbRatings, setRecImdbRatings] = useState(() => restoredValue(backSnapshot, "recImdbRatings", {}));
  const recImdbRatingsRef = useRef({});
  const recImdbRatingInFlightRef = useRef(new Set());
  const recImdbRequestScopeRef = useRef(0);

  // Último valor de cada estado restaurable (ver `restoredValue` arriba).
  useSnapshotValues(backSnapshot, {
    recommendationViewerStates,
    collectionViewerStates,
    useBackdrop,
    favorite,
    watchlist,
    userRating,
    activeTab,
    selectedPosterPath,
    selectedMobilePosterPath,
    selectedPreviewBackdropPath,
    selectedCardBackdropPath,
    posterViewMode,
    posterLayoutMode,
    posterModeHydrated,
    selectedBackgroundPath,
    autoPosterPath,
    basePosterPath,
    baseBackdropPath,
    artworkInitialized,
    remoteArtworkChecked,
    artworkOverridesSkipped,
    artworkGalleryReached,
    posterResolved,
    posterLowLoaded,
    posterHighLoaded,
    inProgressPct,
    inProgressChecked,
    backdropResolved,
    backdropLowLoaded,
    backdropHighLoaded,
    imagesState,
    imagesLoading,
    activeImagesTab,
    streamingProviders,
    providersLoading,
    justwatchUrl,
    cinemaInfo,
    plexAvailable,
    plexUrl,
    plexLoading,
    detailsEntry,
    membershipMap,
    supportsHover,
    isMobileViewport,
    heroLogoPath,
    selectedLogoPath,
    titleLogos,
    heroLogoResolved,
    videos,
    videosLoading,
    videosResolved,
    videosError,
    soundtrackTracks,
    soundtrackResolved,
    soundtrackError,
    imagesResFilter,
    langES,
    langEN,
    artworkPreloadCount,
    artworkRowReady,
    actionStateReady,
    hasCachedTraktStatus,
    hasCachedShowWatched,
    trakt,
    traktUsername,
    tScoreboard,
    traktDeferredReady,
    tSentiment,
    tCommentsTab,
    tCommentsByLikes,
    tComments,
    viewerComments,
    commentProfileUsernames,
    tSeasons,
    tListsTab,
    tLists,
    collectionData,
    collectionLoading,
    extras,
    externalScoresLoading,
    awardsLoading,
    resolvedImdbId,
    ratings,
    ratingsError,
    ratingsLoading,
    seasonImdbRatings,
    traktHomepage,
    officialSiteUrl,
    extLinks,
    movieDirector,
    movieDirectorsCrew,
    movieDirectorLoading,
    tvCreators,
    tvCreatorsLoading,
    activeSection,
    tmdbCast,
    tmdbCastLoading,
    tmdbCastError,
    menuH,
    recAccountStates,
    recImdbRatings,
  });

  useEffect(() => {
    recAccountStatesRef.current = recAccountStates;
  }, [recAccountStates]);

  useEffect(() => {
    recImdbRatingsRef.current = recImdbRatings;
  }, [recImdbRatings]);

  useRestorableEffect(backSnapshot, "recStatesReset", () => {
    // reset al cambiar de item
    setRecAccountStates({});
    recAccountStatesRef.current = {};
    recAccountStateInFlightRef.current = new Set();
    setRecImdbRatings({});
    recImdbRatingsRef.current = {};
    recImdbRatingInFlightRef.current = new Set();
    recImdbRequestScopeRef.current += 1;
  }, [id, type]);

  const prefetchRecAccountState = useCallback(
    async (rec) => {
      if (!rec?.id) return;
      if (!session || !account?.id) return;
      if (session === "showverse") return;

      const mediaType =
        rec.media_type === "movie" || rec.media_type === "tv"
          ? rec.media_type
          : type === "tv"
            ? "tv"
            : "movie";
      const key = `${mediaType}:${rec.id}`;
      if (recAccountStatesRef.current[key]) return;
      if (recAccountStateInFlightRef.current.has(key)) return;

      recAccountStateInFlightRef.current.add(key);
      try {
        const st = await getMediaAccountStates(mediaType, rec.id, session);
        const next = {
          favorite: !!st?.favorite,
          watchlist: !!st?.watchlist,
          rating:
            st?.rated && typeof st.rated.value === "number"
              ? st.rated.value
              : null,
        };
        setRecAccountStates((prev) => ({ ...prev, [key]: next }));
      } catch {
        setRecAccountStates((prev) => ({
          ...prev,
          [key]: { favorite: false, watchlist: false, rating: null },
        }));
      } finally {
        recAccountStateInFlightRef.current.delete(key);
      }
    },
    [account?.id, session, type],
  );

  // IMDb no se incluye en el payload ligero de recomendaciones. Se resuelve
  // al interesarse por una tarjeta no favorita y se memoriza por ficha durante
  // la visita para no repetir ni el lookup externo ni la consulta de
  // puntuación al volver a pasar el cursor por la tarjeta.
  const prefetchRecImdbRating = useCallback(async (rec, mediaType) => {
    if (!rec?.id || (mediaType !== "movie" && mediaType !== "tv")) return;

    const key = `${mediaType}:${rec.id}`;
    if (Object.prototype.hasOwnProperty.call(recImdbRatingsRef.current, key)) return;
    const inFlight = recImdbRatingInFlightRef.current;
    if (inFlight.has(key)) return;

    const requestScope = recImdbRequestScopeRef.current;
    inFlight.add(key);
    try {
      const externalIds = rec?.imdb_id || rec?.imdbId
        ? null
        : await getExternalIds(mediaType, rec.id);
      const imdbId = rec?.imdb_id || rec?.imdbId || externalIds?.imdb_id || null;
      const payload = await fetchImdbRatingByImdb(imdbId, { timeoutMs: 5_000 });
      const rating = Number(payload?.rating);
      const nextRating = Number.isFinite(rating) && rating > 0 ? rating : null;
      if (requestScope !== recImdbRequestScopeRef.current) return;

      recImdbRatingsRef.current = {
        ...recImdbRatingsRef.current,
        [key]: nextRating,
      };
      setRecImdbRatings((current) => ({ ...current, [key]: nextRating }));
    } catch {
      if (requestScope !== recImdbRequestScopeRef.current) return;
      recImdbRatingsRef.current = {
        ...recImdbRatingsRef.current,
        [key]: null,
      };
      setRecImdbRatings((current) => ({ ...current, [key]: null }));
    } finally {
      inFlight.delete(key);
    }
  }, []);

  // En cuanto se conozca que una recomendación está en Pendientes se adelanta
  // su IMDb en segundo plano. Así el indicador aparece completo en el primer
  // hover; el mismo callback cubre los estados TMDb que se resuelven después
  // de pasar por primera vez por una tarjeta.
  useEffect(() => {
    for (const rec of (Array.isArray(recommendations) ? recommendations : []).slice(0, 15)) {
      if (!rec?.id) continue;
      const mediaType =
        rec.media_type === "movie" || rec.media_type === "tv"
          ? rec.media_type
          : type === "tv"
            ? "tv"
            : "movie";
      const key = `${mediaType}:${rec.id}`;
      const viewerState = recommendationViewerStates[
        titleStateKey({ tmdbId: rec.id, mediaType })
      ];
      const accountState = recAccountStates[key];
      const isFavorite = Boolean(viewerState?.favorite || accountState?.favorite);
      const isWatchlist = Boolean(viewerState?.watchlist || accountState?.watchlist);
      if (isWatchlist && !isFavorite) {
        void prefetchRecImdbRating(rec, mediaType);
      }
    }
  }, [recommendations, recAccountStates, recommendationViewerStates, prefetchRecImdbRating, type]);

  // Cargar providers desde JustWatch con caché en sessionStorage
  useEffect(() => {
    if (!title || !id) return;

    // v3: solo guarda respuestas frescas del servidor (ver streamingClient).
    // La v2 pudo guardar copias del service worker o fallos de JustWatch como
    // «sin plataformas»; cambiar la clave las descarta. Con cines la caché
    // dura menos: la cartelera cambia cada semana.
    const cacheKey = `streaming:v3:${endpointType}:${id}`;
    const CACHE_TTL = 24 * 60 * 60 * 1000; // 24 horas
    const CINEMA_CACHE_TTL = 6 * 60 * 60 * 1000; // 6 horas

    // Intentar cargar desde caché primero
    const loadFromCache = () => {
      try {
        const cached = sessionStorage.getItem(cacheKey);
        if (cached) {
          const { providers, justwatchUrl, cinema, timestamp } = JSON.parse(cached);
          const age = Date.now() - timestamp;

          if (age < (cinema ? CINEMA_CACHE_TTL : CACHE_TTL)) {
            setStreamingProviders(providers || []);
            setJustwatchUrl(justwatchUrl || null);
            setCinemaInfo(cinema || null);
            setProvidersLoading(false);
            return true;
          }
        }
      } catch (error) {
        console.error("Error loading providers from cache:", error);
      }
      return false;
    };

    // Si hay caché válido, usarlo y terminar
    if (loadFromCache()) return;

    let cancelled = false;

    // Si no hay caché, hacer la petición
    const fetchProviders = async () => {
      setProvidersLoading(true);
      try {
        const params = new URLSearchParams({
          title: title,
          type: endpointType,
        });

        if (yearIso) {
          params.append("year", yearIso);
        }

        if (data.imdb_id) {
          params.append("imdbId", data.imdb_id);
        }

        params.append("tmdbId", id);

        const { data: result, fresh } = await fetchStreamingAvailability(params);
        if (cancelled) return;

        if (result) {
          const providers = result.providers || [];
          const justwatchUrl = result.justwatchUrl || null;
          const cinema = result.cinema || null;

          setStreamingProviders(providers);
          setJustwatchUrl(justwatchUrl);
          setCinemaInfo(cinema);

          // Guardar en caché, solo si es la respuesta real del servidor: una
          // copia sin conexión se pinta pero no se guarda.
          if (fresh) {
            try {
              sessionStorage.setItem(
                cacheKey,
                JSON.stringify({
                  providers,
                  justwatchUrl,
                  cinema,
                  timestamp: Date.now(),
                }),
              );
            } catch (error) {
              console.error("Error saving providers to cache:", error);
            }
          }
        }
      } catch (error) {
        console.error("Error fetching streaming providers:", error);
      } finally {
        if (!cancelled) setProvidersLoading(false);
      }
    };

    fetchProviders();
    return () => {
      cancelled = true;
    };
  }, [title, id, endpointType, yearIso, data.imdb_id]);

  // ====== PLEX: Cargar disponibilidad desde servidor local ======
  useEffect(() => {
    if (!title || !id) return;

    // Cambiar clave de caché para forzar recarga con nuevas URLs corregidas
    const cacheKey = `plex-v13:${endpointType}:${id}`;
    const CACHE_TTL = 7 * 24 * 60 * 60 * 1000; // 7 días (1 semana)

    // Intentar cargar desde caché primero
    const loadFromCache = () => {
      try {
        const cached = sessionStorage.getItem(cacheKey);
        if (cached) {
          const { available, plexUrl, timestamp } = JSON.parse(cached);
          const age = Date.now() - timestamp;

          if (age < CACHE_TTL) {
            setPlexAvailable(available || false);
            setPlexUrl(plexUrl || null);
            setPlexLoading(false);
            return true;
          }
        }
      } catch (error) {
        console.error("Error loading Plex from cache:", error);
      }
      return false;
    };

    // Si hay caché válido, usarlo y terminar
    if (loadFromCache()) return;

    // Si no hay caché, hacer la petición
    const fetchPlex = async () => {
      setPlexLoading(true);
      try {
        const params = new URLSearchParams({
          title: title,
          type: endpointType,
          tmdbId: String(id), // <- NUEVO (para slug en Android)
        });

        if (yearIso) params.append("year", yearIso);
        if (data.imdb_id) params.append("imdbId", data.imdb_id);

        const response = await fetch(`/api/plex?${params.toString()}`);

        if (response.ok) {
          const result = await response.json();
          const available = result.available || false;

          const plexWebUrl = result.plexUrl || null;
          const plexMobileUrl = result.plexMobileUrl || null; // preplay legacy
          const plexMobileAltUrl = result.plexMobileAltUrl || null; // preplay alt
          const plexMobileRawUrl = result.plexMobileRawUrl || null; // preplay raw key
          const plexPlayUrl = result.plexPlayUrl || null; // play
          const plexPlayLegacyUrl = result.plexPlayLegacyUrl || null; // play + metadataType
          const plexPlayRawUrl = result.plexPlayRawUrl || null; // play raw key
          const plexAndroidIntentUrl = result.plexAndroidIntentUrl || null; // intent preplay
          const plexAndroidIntentPlayUrl =
            result.plexAndroidIntentPlayUrl || null; // intent play
          const plexUniversalUrl = result.plexUniversalUrl || null; // watch.plex.tv Universal Link
          const plexSlugUrl = result.plexSlugUrl || null; // plex://movie|show/{slug} — ficha detalles
          const plexAndroidSlugIntentUrl =
            result.plexAndroidSlugIntentUrl || null; // intent slug Android

          setPlexAvailable(available);

          setPlexUrl({
            web: plexWebUrl,
            mobile: plexMobileUrl,
            mobileAlt: plexMobileAltUrl,
            mobileRaw: plexMobileRawUrl,
            play: plexPlayUrl,
            playLegacy: plexPlayLegacyUrl,
            playRaw: plexPlayRawUrl,
            androidIntent: plexAndroidIntentUrl,
            androidIntentPlay: plexAndroidIntentPlayUrl,
            universal: plexUniversalUrl,
            slug: plexSlugUrl,
            androidSlugIntent: plexAndroidSlugIntentUrl,
          });

          sessionStorage.setItem(
            cacheKey,
            JSON.stringify({
              available,
              plexUrl: {
                web: plexWebUrl,
                mobile: plexMobileUrl,
                mobileAlt: plexMobileAltUrl,
                mobileRaw: plexMobileRawUrl,
                play: plexPlayUrl,
                playLegacy: plexPlayLegacyUrl,
                playRaw: plexPlayRawUrl,
                androidIntent: plexAndroidIntentUrl,
                androidIntentPlay: plexAndroidIntentPlayUrl,
                universal: plexUniversalUrl,
                slug: plexSlugUrl,
                androidSlugIntent: plexAndroidSlugIntentUrl,
              },
              timestamp: Date.now(),
            }),
          );
        }
      } catch (error) {
        console.error("Error fetching Plex availability:", error);
      } finally {
        setPlexLoading(false);
      }
    };

    fetchPlex();
  }, [title, id, endpointType, yearIso, data.imdb_id]);

  // ====== COMBINAR PROVIDERS: JustWatch + Plex ======
  const limitedProviders = useMemo(() => {
    const providers = Array.isArray(streamingProviders)
      ? [...streamingProviders]
      : [];

    // Si Plex está disponible, agregarlo al final
    if (plexAvailable && plexUrl) {
      providers.push({
        provider_id: "plex",
        provider_name: "Plex",
        logo_path: "/logo-Plex.png",
        url: plexUrl, // Objeto con {web, mobile}
        isPlex: true,
      });
    }

    return dedupeStreamingProviders(providers).slice(0, 6);
  }, [streamingProviders, plexAvailable, plexUrl]);

  const platformItems = useMemo(
    () =>
      limitedProviders
        .map((provider) =>
          createPlatformItem(provider, {
            endpointType,
            justwatchUrl,
            title,
          }),
        )
        .filter((provider) => provider.icon),
    [limitedProviders, endpointType, justwatchUrl, title],
  );

  // Cines: el estado (en cartelera / preventa) se calcula aquí con la fecha de
  // hoy, no en el servidor, para que la caché no lo deje desfasado.
  const cinemaStatus = useMemo(
    () => (type === "movie" ? resolveCinemaStatus(cinemaInfo) : null),
    [type, cinemaInfo],
  );

  // Fila de escritorio y modal móvil: primero las cadenas de cine y después
  // el streaming.
  const platformModalItems = useMemo(
    () => [...createCinemaPlatformItems(cinemaStatus), ...platformItems],
    [cinemaStatus, platformItems],
  );

  // Plataforma principal del overlay de la portada, según orden de prioridad
  // (Netflix, Prime, Crunchyroll, HBO Max, Disney+, Movistar+).
  const primaryStreamingProvider = useMemo(
    () => pickPrimaryProvider(streamingProviders),
    [streamingProviders],
  );

  // Refs para gestion de carga de poster (los estados estan definidos al inicio)
  const prevDisplayPosterRef = useRef(null);
  const posterLoadTokenRef = useRef(0);
  const posterRequestedModeRef = useRef("poster");

  useEffect(() => {
    posterRequestedModeRef.current = posterViewMode;
  }, [posterViewMode]);

  // Sincronizar token de carga de poster durante el render para evitar desfases
  const prevRenderPosterPathRef = useRef(displayPosterPath);
  if (prevRenderPosterPathRef.current !== displayPosterPath) {
    prevRenderPosterPathRef.current = displayPosterPath;
    posterLoadTokenRef.current += 1;
  }

  // Activar posterResolved y backdropResolved cuando sus respectivos paths estén disponibles
  useEffect(() => {
    if (displayPosterPath && !posterResolved) {
      setPosterResolved(true);
    }
    if (previewBackdropPath && !backdropResolved) {
      setBackdropResolved(true);
    }
  }, [displayPosterPath, posterResolved, previewBackdropPath, backdropResolved]);

  // Fallback automatico: si backdrop falla, cambiar a poster
  useEffect(() => {
    if (
      posterImgError &&
      posterViewMode === "preview" &&
      basePosterDisplayPath
    ) {
      console.warn("Backdrop failed to load, falling back to poster");
      setPosterViewMode("poster");
      setPosterLayoutMode("poster");
      // Resetear error para que el poster pueda cargar
      setPosterImgError(false);
      setPosterLowLoaded(false);
      setPosterHighLoaded(false);
      posterSettledRef.current = false;
    }
  }, [posterImgError, posterViewMode, basePosterDisplayPath]);

  // Fallback si no hay backdrop disponible en modo preview
  useEffect(() => {
    if (
      posterViewMode === "preview" &&
      artworkInitialized &&
      !previewBackdropPath &&
      basePosterDisplayPath
    ) {
      console.warn("No backdrop available, falling back to poster");
      setPosterViewMode("poster");
      setPosterLayoutMode("poster");
    }
  }, [
    posterViewMode,
    artworkInitialized,
    previewBackdropPath,
    basePosterDisplayPath,
  ]);

  // Timeout de seguridad: si despues de 3s no hay imagen en modo preview, cambiar a poster
  useEffect(() => {
    if (posterViewMode !== "preview" || posterResolved) return;

    const timeoutId = setTimeout(() => {
      if (!posterResolved && basePosterDisplayPath) {
        console.warn("Backdrop loading timeout, falling back to poster");
        setPosterViewMode("poster");
        setPosterLayoutMode("poster");
      }
    }, 3000); // 3 segundos de timeout

    return () => clearTimeout(timeoutId);
  }, [posterViewMode, posterResolved, basePosterDisplayPath]);

  useEffect(() => {
    const prev = prevDisplayPosterRef.current;
    prevDisplayPosterRef.current = displayPosterPath;

    // Manejar cambio de imagen (incluyendo de null a valor)
    if (prev !== displayPosterPath) {
      // Aquí se guardaba la imagen anterior (`prevPosterPath` y
      // `posterTransitioning`) para un fundido que ya no existe: la portada de
      // escritorio son las dos capas fijas de CoverCrossfade. Solo provocaba
      // dos renders más de la ficha por alternancia, uno justo al empezar el
      // morph (lo retrasaba) y otro 800 ms después.

      // Verificar si la nueva imagen ya esta precargada.
      //
      // Se prueban las URLs REALES que se van a pintar (`posterLowUrl` /
      // `posterHighUrl`). Antes esto construía la URL a mano con tamaños fijos
      // (w342/w780) sobre `displayPosterPath`, pero en móvil la portada usa
      // w500/original de `mobileNeutralPosterPath`: probaba una URL que no se
      // renderiza nunca, el test fallaba siempre y se caía al `else`, que hace
      // `setPosterLowLoaded(false)` y BORRA el `true` que ya había puesto el
      // `onLoad` → la imagen se veía un instante y desaparecía en negro.
      // Solo se escribe lo que cambia. Al alternar póster ↔ backdrop con las
      // imágenes ya cargadas, todo seguía igual, pero cada `set` con el mismo
      // valor hacía que React volviera a ejecutar la ficha entera para
      // comprobarlo: un render más, en el mismo clic, antes de empezar el morph.
      const setIfChanged = (current, set, next) => {
        if (current !== next) set(next);
      };

      if (displayPosterPath) {
        const checkIfLoaded = (url) => {
          if (!url) return false;
          const testImg = new Image();
          testImg.src = url;
          return testImg.complete && testImg.naturalWidth > 0;
        };

        if (posterViewMode === "preview") {
          const isLowPreloaded = checkIfLoaded(posterLowUrl);
          const isHighPreloaded = checkIfLoaded(posterHighUrl);

          if (isLowPreloaded) {
            setIfChanged(backdropLowLoaded, setBackdropLowLoaded, true);
            setIfChanged(backdropHighLoaded, setBackdropHighLoaded, isHighPreloaded);
            setIfChanged(backdropResolved, setBackdropResolved, true);
          } else {
            setIfChanged(backdropLowLoaded, setBackdropLowLoaded, false);
            setIfChanged(backdropHighLoaded, setBackdropHighLoaded, false);
          }
          setIfChanged(backdropImgError, setBackdropImgError, false);
        } else {
          const isLowPreloaded = checkIfLoaded(posterLowUrl);
          // Asignar una URL a `new Image()` no es una consulta de caché pura:
          // cuando falta, inicia la descarga. En móvil eso se saltaría el gate
          // load + idle de la original, así que solo se sondea HIGH donde sigue
          // siendo un recurso crítico (escritorio).
          const isMobileRequest =
            window.matchMedia?.("(max-width: 640px)")?.matches === true;
          const isHighPreloaded = isMobileRequest
            ? false
            : checkIfLoaded(posterHighUrl);

          if (isLowPreloaded) {
            setIfChanged(posterLowLoaded, setPosterLowLoaded, true);
            setIfChanged(posterHighLoaded, setPosterHighLoaded, isHighPreloaded);
            setIfChanged(posterResolved, setPosterResolved, true);
            posterSettledRef.current = isHighPreloaded;
          } else {
            setIfChanged(posterLowLoaded, setPosterLowLoaded, false);
            setIfChanged(posterHighLoaded, setPosterHighLoaded, false);
            posterSettledRef.current = false;
          }
          setIfChanged(posterImgError, setPosterImgError, false);
        }
      } else {
        // Si displayPosterPath es null, resetear estados
        if (posterViewMode === "preview") {
          setIfChanged(backdropLowLoaded, setBackdropLowLoaded, false);
          setIfChanged(backdropHighLoaded, setBackdropHighLoaded, false);
          setIfChanged(backdropResolved, setBackdropResolved, false);
        } else {
          setIfChanged(posterLowLoaded, setPosterLowLoaded, false);
          setIfChanged(posterHighLoaded, setPosterHighLoaded, false);
          setIfChanged(posterResolved, setPosterResolved, false);
          posterSettledRef.current = false;
        }
      }
    }
    // Los estados de carga se leen solo para no reescribir el mismo valor;
    // el efecto debe correr únicamente al cambiar la imagen o el modo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayPosterPath, posterViewMode]);

  // Resetear estados de carga del backdrop cuando cambia la vista o la imagen
  const prevDisplayBackdropRef = useRef(null);
  const backdropLoadTokenRef = useRef(0);

  // Sincronizar token de carga de backdrop durante el render
  const prevRenderBackdropPathRef = useRef(previewBackdropPath);
  if (prevRenderBackdropPathRef.current !== previewBackdropPath) {
    prevRenderBackdropPathRef.current = previewBackdropPath;
    backdropLoadTokenRef.current += 1;
  }

  const backdropLoadToken = backdropLoadTokenRef.current;

  useEffect(() => {
    const prev = prevDisplayBackdropRef.current;
    prevDisplayBackdropRef.current = previewBackdropPath;

    if (prev === previewBackdropPath) return;

    if (previewBackdropPath) {
      // Asignar `src` a un `new Image()` no solo «comprueba»: DESCARGA la
      // imagen. En móvil la vista previa no existe (no es accesible en
      // táctil) y estas dos (w780 + w1280, ~250 KB) se bajaban al abrir cada
      // ficha compitiendo con la portada por el ancho de banda: con 4 Mbps la
      // portada tardaba el doble. En escritorio ya las precarga el efecto de
      // `preloadTmdb`, así que ahí la comprobación no añade tráfico.
      const phone = window.matchMedia?.("(max-width: 640px)")?.matches === true;
      const checkIfLoaded = (size) => {
        if (phone) return false;
        const testImg = new Image();
        testImg.src = `https://image.tmdb.org/t/p/${size}${previewBackdropPath}`;
        return testImg.complete && testImg.naturalWidth > 0;
      };

      const isLowPreloaded = checkIfLoaded("w780");
      const isHighPreloaded = checkIfLoaded("w1280");

      setBackdropLowLoaded(isLowPreloaded);
      setBackdropHighLoaded(isHighPreloaded);
      setBackdropResolved(true);
      setBackdropImgError(false);
      return;
    }

    setBackdropLowLoaded(false);
    setBackdropHighLoaded(false);
    setBackdropImgError(false);
    setBackdropResolved(false);
  }, [previewBackdropPath]);

  // URLs basadas en el modo de vista
  const posterLowUrl =
    posterViewMode === "preview" && previewBackdropPath
      ? `https://image.tmdb.org/t/p/w780${previewBackdropPath}`
      : mobilePosterPath
        ? `https://image.tmdb.org/t/p/w500${mobilePosterPath}`
        : displayPosterPath
          ? `https://image.tmdb.org/t/p/w342${displayPosterPath}`
          : null;

  // La URL final siempre apunta al archivo original de TMDb. En móvil no se
  // monta durante la carga crítica: `mobilePosterOriginalRequestReady` la
  // habilita después de load + idle y únicamente en una conexión adecuada.
  const posterHighPath = mobilePosterPath || displayPosterPath;
  const posterHighUrl =
    posterViewMode === "preview" && previewBackdropPath
      ? `https://image.tmdb.org/t/p/w1280${previewBackdropPath}`
      : posterHighPath
        ? buildOriginalImageUrl(posterHighPath)
        : null;
  const deferPosterOriginal = isMobileViewport && posterViewMode !== "preview";
  const shouldRenderPosterHigh =
    !deferPosterOriginal || mobilePosterOriginalRequestReady;
  const posterLoadToken = posterLoadTokenRef.current;

  // Estados unificados: usar backdrop states si estamos en preview, sino poster states
  const currentLowLoaded =
    posterViewMode === "preview" ? backdropLowLoaded : posterLowLoaded;
  const currentHighLoaded =
    posterViewMode === "preview" ? backdropHighLoaded : posterHighLoaded;
  const currentImgError =
    posterViewMode === "preview" ? backdropImgError : posterImgError;
  const currentResolved =
    posterViewMode === "preview" ? backdropResolved : posterResolved;
  const currentImagePath =
    posterViewMode === "preview" ? posterLowUrl : displayPosterPath;
  const currentLoadToken =
    posterViewMode === "preview" ? backdropLoadToken : posterLoadToken;
  const currentLoadTokenRef =
    posterViewMode === "preview" ? backdropLoadTokenRef : posterLoadTokenRef;

  // ---- MÓVIL: cabecera inmersiva compartida (details/MobileDetailsHero) ----
  // La misma de listas, colecciones y temporadas: el póster ENTERO (2:3 a todo
  // el ancho, 150vw) fijo y pegado arriba, sin recortar los lados; los botones
  // justo debajo; y el marcador centrado entre ellos y el navbar inferior,
  // completo si cabe o compacto (la barra de stats se revela con el scroll).
  // La portada está lista cuando lo está su versión ligera (o falló).
  const mobileHeroCoverReady =
    detailsEntryReady && (currentLowLoaded || currentImgError);
  const {
    rootRef: heroRootRef,
    coverSpacerRef: heroCoverSpacerRef,
    actionRowRef: heroActionRowRef,
    scoreboardRef: heroScoreboardRef,
    secondaryTriggerRef: heroSecondaryTriggerRef,
    isPhone: heroIsPhone,
    scoreboardMode: heroScoreboardMode,
    revealProps: heroRevealProps,
    statsRevealProps: heroStatsRevealProps,
    rootStyle: heroRootStyle,
  } = useMobileDetailsHero(true, {
    lock: mobileHeroCoverReady,
    // Logo, botones y marcador compacto a la misma distancia del navbar
    // inferior en cualquier móvil; la portada ocupa el resto (se recorta por
    // los lados en los altos). Mismo margen entre las tres piezas. En los
    // bajos la imagen no se recorta por arriba: sigue 2:3 por detrás del logo
    // y los botones (el hueco en flujo sí se acorta).
    fitCover: true,
    fitGap: MOBILE_HERO_FIT_GAP_PX,
    fitCoverPosterRatio: 1.5,
    // Si con las puntuaciones la portada quedaría muy tapada (pantallas
    // bajas), de entrada solo logo y botones; el marcador sale con el scroll.
    fitCoverScoreboardOptional: true,
  });
  const mobileScoreboardMode = heroIsPhone ? heroScoreboardMode : "full";
  // El marcador espera al scroll con la barra «Viendo» o cuando no cabe sin
  // tapar demasiado la portada ('hidden').
  const mobileScoreboardWaitsForScroll =
    mobileActionsWaitForScroll || mobileScoreboardMode === "hidden";
  // La fila de acciones la miden la cabecera y el alto de fila de esta ficha.
  const setMobileActionRowNode = useCallback(
    (node) => {
      mobileActionRowRef.current = node;
      heroActionRowRef.current = node;
    },
    [heroActionRowRef],
  );

  // Aquí vivía `shouldRevealCurrentPosterImmediately`, que en la primera entrada
  // mostraba el póster ya visible para no romper la animación de entrada del
  // hero. Esa animación está desactivada (`initial={false}` en el poster card),
  // así que lo único que quedaba de la bandera era el efecto secundario: la
  // opacidad nunca cambiaba, la transición de 500ms no se disparaba y el póster
  // aparecía de golpe. Retirada: ya no la usa nadie.

  // Avisa al drawer padre (si estamos embebidos -- no-op si no, ver
  // `sendEmbeddedDetailsAction`) de que el póster del hero YA está pintado.
  // Es la señal que usa `MobileDetailsPreviewOverlay` para retirar su propia
  // portada -- sembrada al instante con datos que el DetailModal de escritorio
  // ya tenía -- y descubrir esta ficha real. Sin esto, el padre no tiene forma
  // de saber cuándo el `<iframe>` terminó de hidratarse y pintar su portada: el
  // evento nativo `load` del iframe llega ANTES (la imagen del póster no tiene
  // `src` hasta que React hidrata y resuelve `remoteArtworkChecked`), así que
  // usarlo habría reproducido el mismo parpadeo/negro que se quiere evitar.
  useEffect(() => {
    if (currentLowLoaded) sendEmbeddedDetailsAction("hero-ready");
  }, [currentLowLoaded]);


  // Icono NO IMAGE solo cuando el artwork ya se ha inicializado por completo y se
  // ha resuelto que NO hay imagen (o falló). Requerir `artworkInitialized` en
  // TODOS los modos evita que el icono parpadee durante el proceso de carga
  // (antes podía mostrarse un instante antes de que apareciera el póster).
  // También se exige `remoteArtworkChecked`: mientras no se sepa si hay un
  // override remoto guardado, `currentImagePath` es `null` a propósito (evita
  // el parpadeo "por defecto -> seleccionada"), pero eso NO significa que no
  // haya imagen -- sin esto, ese hueco intencional se mostraba como el icono
  // de "sin imagen", pareciendo un título roto en vez de "cargando".
  const showNoPoster =
    artworkInitialized &&
    currentResolved &&
    remoteArtworkChecked &&
    (!currentImagePath || currentImgError);

  // Mientras se espera a `remoteArtworkChecked` (y no hay ya algo que
  // mostrar), el marco del póster (fondo oscuro,
  // sombra, borde) se oculta también: sin esto, aunque ya no aparezca el
  // icono de "sin imagen" (ver `showNoPoster`), quedaba un recuadro vacío con
  // marco visible -- la misma sensación de "tarjeta vacía" que se quiere
  // evitar. En cuanto se sabe si hay imagen o no, el marco vuelve.
  const posterChromeReady =
    remoteArtworkChecked || Boolean(posterLowUrl);

  // ====== Poster 3D Tilt / Shine ======
  const posterWrapRef = useRef(null);
  const posterCardRef = useRef(null);
  const posterShineRef = useRef(null);
  const posterRafRef = useRef(0);
  const prefersReducedMotion = useReducedMotion();
  const [poster3dEnabled, setPoster3dEnabled] = useState(false);
  const posterTiltRef = useRef(null); // El recuadro completo que se inclina
  const posterAnimRafRef = useRef(0); // Un solo rAF
  const posterTargetRef = useRef({ rx: 0, ry: 0, s: 1 });
  const posterStateRef = useRef({ rx: 0, ry: 0, s: 1 });
  const posterLastInputRef = useRef(0);

  const POSTER_MAX = 12; // grados
  const POSTER_SCALE = 1.06; // escala al hover
  const POSTER_OVERSCAN = 1.02; // Minimo para no perder nitidez
  // Capas de portada de ESCRITORIO (ver el render): mismo overscan que la
  // cadena de imágenes, para que la inclinación 3D no enseñe bordes.
  const desktopCoverLayers = posterModeHydrated && !isMobileViewport;
  const desktopCoverImgStyle = useMemo(
    () => ({ transform: `scale(${POSTER_OVERSCAN})` }),
    [],
  );
  const IDLE_DELAY = 220; // ms sin interacción => idle

  // LOW y HIGH comparten encuadre durante el fundido; el movimiento lo lleva
  // el marco para no superponer dos zooms al llegar la imagen original.
  const posterLowEntranceScale = POSTER_OVERSCAN;
  const posterHighEntranceScale = POSTER_OVERSCAN;

  // Overscan
  const posterImgOverscan = poster3dEnabled ? 1.12 : 1;

  useEffect(() => {
    if (prefersReducedMotion) {
      setPoster3dEnabled(false);
      return;
    }

    if (typeof window === "undefined") return;

    // `(hover: hover) and (pointer: fine)` por sí solo detecta "hay ratón", no
    // "es un dispositivo de escritorio": en el drawer lateral embebido
    // (`/embed/details/...` dentro de un `<iframe>`) el viewport es estrecho
    // como el de un móvil, pero el navegador SIGUE teniendo ratón, así que el
    // media query daba `true` y el póster/logo quedaban inclinándose y
    // flotando solos -- un efecto que en un móvil táctil real nunca ocurre
    // (ahí `hover: hover` no matchea). Con `isMobileViewport` se replica el
    // mismo criterio que ya usa `pointerCardHoverEnabled` para el resto de
    // tarjetas: el hero se queda fijo y estático siempre que el viewport sea
    // de tipo móvil, tenga ratón o no.
    const media = window.matchMedia("(hover: hover) and (pointer: fine)");
    const update = () => setPoster3dEnabled(media.matches && !isMobileViewport);

    update();
    media.addEventListener?.("change", update);
    return () => media.removeEventListener?.("change", update);
  }, [prefersReducedMotion, isMobileViewport]);

  const setPosterTargetFromPointer = useCallback(
    (clientX, clientY) => {
      if (!poster3dEnabled) return;

      const wrapper = posterWrapRef.current;
      if (!wrapper) return;

      const rect = wrapper.getBoundingClientRect();
      if (!rect.width || !rect.height) return;

      const x = clientX - rect.left;
      const y = clientY - rect.top;

      const cx = rect.width / 2;
      const cy = rect.height / 2;

      const rx = ((y - cy) / cy) * -POSTER_MAX;
      const ry = ((x - cx) / cx) * POSTER_MAX;

      posterTargetRef.current = { rx, ry, s: POSTER_SCALE };
      posterLastInputRef.current =
        typeof performance !== "undefined" ? performance.now() : Date.now();
    },
    [poster3dEnabled],
  );

  const resetPosterTarget = useCallback(() => {
    posterTargetRef.current = { rx: 0, ry: 0, s: 1 };
    posterLastInputRef.current =
      typeof performance !== "undefined" ? performance.now() : Date.now();
  }, []);

  // Animacion 3D continua: idle automático cuando no hay interacción
  useEffect(() => {
    if (!poster3dEnabled) {
      posterStateRef.current = { rx: 0, ry: 0, s: 1 };
      if (posterTiltRef.current) posterTiltRef.current.style.transform = "none";
      return;
    }

    const el = posterTiltRef.current;
    if (!el) return;

    let mounted = true;
    let startedAt = null;
    let previousTime = null;

    const loop = (t) => {
      if (!mounted) return;

      const now =
        t ??
        (typeof performance !== "undefined" ? performance.now() : Date.now());
      // ÚNICA animación: flotación 3D continua. No se inclina siguiendo al
      // puntero (eso dejaba la portada "clavada" en un ángulo fijo al parar el
      // ratón). Los clics los recibe la capa FIJA (fuera del marco).
      startedAt ??= now;
      const seconds = (now - startedAt) / 1000;
      const delta = previousTime === null ? 0 : Math.min(now - previousTime, 50);
      previousTime = now;
      // Ease into the float without an arbitrary initial angle or a sudden zoom.
      const progress = Math.min(seconds / 0.8, 1);
      const strength = progress * progress * (3 - 2 * progress);
      const target = {
        rx: Math.sin(seconds * 1.05) * 5.5 * strength,
        ry: Math.sin(seconds * 0.9) * 8.5 * strength,
        s: 1 + (1.03 - 1 + Math.sin(seconds * 1.6) * 0.01) * strength,
      };
      const cur = posterStateRef.current;
      const easing = 1 - Math.exp(-delta / 110);
      cur.rx += (target.rx - cur.rx) * easing;
      cur.ry += (target.ry - cur.ry) * easing;
      cur.s += (target.s - cur.s) * easing;

      el.style.transform =
        `translateZ(0px) rotateX(${cur.rx.toFixed(3)}deg) rotateY(${cur.ry.toFixed(3)}deg) ` +
        `scale3d(${cur.s.toFixed(4)}, ${cur.s.toFixed(4)}, ${cur.s.toFixed(4)})`;

      posterAnimRafRef.current = requestAnimationFrame(loop);
    };

    posterAnimRafRef.current = requestAnimationFrame(loop);

    return () => {
      mounted = false;
      if (posterAnimRafRef.current)
        cancelAnimationFrame(posterAnimRafRef.current);
      posterAnimRafRef.current = 0;
    };
  }, [poster3dEnabled, displayPosterPath]);

  const isDataLoading =
    (!!session && accountStatesLoading) ||
    (trakt.loading && (trakt.connected || hasBackendSession));
  const actionStateLoading =
    !authHydrated || !actionStateReady || accountStatesLoading;
  const watchedActionLoading =
    actionStateLoading ||
    (endpointType === "movie"
      ? trakt.loading && !canOpenMovieTraktModalInstantly
      : trakt.loading) ||
    (endpointType === "tv" && !!trakt.connected && !watchedBySeasonLoaded);
  const watchedActionValue = actionStateLoading ? false : !!trakt.watched;
  const watchedActionPlays =
    actionStateLoading || endpointType === "tv" ? 0 : trakt.plays;
  const watchedActionBadge =
    !actionStateLoading && endpointType === "tv" ? tvProgressBadge : null;
  const ratingActionValue = actionStateLoading ? null : unifiedUserRating;
  const favoriteActionValue = actionStateLoading ? false : favorite;
  const watchlistActionValue = actionStateLoading ? false : watchlist;
  const favoriteActionLoading = actionStateLoading || favLoading;
  const watchlistActionLoading = actionStateLoading || wlLoading;

  // Puntuaciones del marcador. Se definen aquí, y no en línea, porque la imagen
  // compartible (abajo) enseña EXACTAMENTE las mismas.
  const scoreboardTmdb = {
    value:
      typeof data?.vote_average === "number" && data.vote_average > 0
        ? data.vote_average.toFixed(1)
        : null,
    sub: data?.vote_count ? formatCountShort(data.vote_count) : undefined,
    href: buildTmdbHref({ href: tmdbDetailUrl, type, tmdbId: id }),
  };
  // Trakt mantiene enlace canónico/búsqueda; el badge se oculta mientras la
  // nota está pendiente y muestra "-" solo al resolverse sin puntuación.
  // Se unifica con el antiguo `traktPublic` (que iba sin enlace).
  const scoreboardTrakt = {
    value: traktDecimal ?? (tScoreboard.loading ? undefined : null),
    sub: tScoreboard.votes ? formatCountShort(tScoreboard.votes) : undefined,
    href: buildTraktHref({
      href: tScoreboard?.traktUrl || trakt?.traktUrl,
      title,
    }),
    pending: tScoreboard.loading && traktDecimal == null,
  };
  // IMDb SIEMPRE visible con enlace (directo por id, o búsqueda por título si
  // aún no se resolvió el id de IMDb).
  const scoreboardImdb = {
    value:
      extras.imdbRating != null
        ? Number(extras.imdbRating).toFixed(1)
        : externalScoresLoading
          ? undefined
          : null,
    sub:
      extras.imdbRating != null ? formatCountShort(extras.imdbVotes) : undefined,
    href: buildImdbHref({ imdbId: resolvedImdbId, title }),
    pending: externalScoresLoading && extras.imdbRating == null,
  };
  // RT y Metacritic: nota del PÚBLICO (Popcornmeter / User Score) leída de
  // su ficha, en escala 10 con sus votos. Sin ella, el Popcornmeter que trae
  // Trakt (sin recuento). Mientras se leen esas fichas, las elegidas para el
  // marcador de teléfono (`phoneScores`) reservan su hueco (`pending`): si no,
  // llegaban tarde y recolocaban las demás.
  const scoreboardRt =
    audienceScoreBadge(ratingScores.rt, ratingLinks.rt) ??
    (tScoreboard?.external?.rtAudience != null
      ? {
          value: (Math.round(tScoreboard.external.rtAudience) / 10).toFixed(1),
          href: ratingLinks.rt,
        }
      : phoneScores.includes("rt") && !ratingScores.settled.rt
        ? { pending: true }
        : null);
  const scoreboardMc =
    audienceScoreBadge(ratingScores.mc, ratingLinks.mc) ??
    (phoneScores.includes("mc") && !ratingScores.settled.mc ? { pending: true } : null);
  // Letterboxd: media de sus miembros sobre 10 (solo películas).
  const scoreboardLb =
    letterboxdScoreBadge(ratingScores.lb, ratingScores.lb?.url || ratingLinks.lb) ??
    (endpointType === "movie" && phoneScores.includes("lb") && !ratingScores.settled.lb
      ? { pending: true }
      : null);

  // Enlaces (modal y menú «…» del marcador): sin las fuentes que ya enseña el
  // marcador, que enlazan desde su insignia, y con las que no enseña. El
  // marcador de teléfono rige por debajo de `sm`.
  const phoneScoreboardViewport = useMediaQuery("(max-width: 639px)");
  const scoreboardVisibleSources = visibleScoreSources({
    phone: phoneScoreboardViewport,
    phoneScores,
    // Con portada backdrop la barra ancha solo enseña TMDb, Trakt e IMDb.
    optional: !isBackdropPoster,
    available: {
      tmdb: scoreboardTmdb,
      trakt: scoreboardTrakt,
      imdb: scoreboardImdb,
      rt: scoreboardRt,
      mc: scoreboardMc,
      lb: scoreboardLb,
    },
  });
  const scoreboardVisibleKey = [...scoreboardVisibleSources].sort().join(",");
  const ratingSourceLinks = {
    tmdb: scoreboardTmdb.href,
    trakt: scoreboardTrakt.href,
    imdb: scoreboardImdb.href,
    rt: ratingLinks.rt,
    mc: ratingLinks.mc,
    lb: isMovie ? ratingScores.lb?.url || ratingLinks.lb || letterboxdUrl : null,
  };
  const ratingSourceLinksKey = JSON.stringify(ratingSourceLinks);
  const detailsExternalLinks = useMemo(
    () =>
      linksWithoutVisibleScores(externalLinks, {
        visible: new Set(scoreboardVisibleKey.split(",")),
        scoreLinks: JSON.parse(ratingSourceLinksKey),
      }),
    [externalLinks, scoreboardVisibleKey, ratingSourceLinksKey],
  );
  const scoreboardExternalLinks = useMemo(
    () =>
      detailsExternalLinks.map((link) => ({
        key: link.id,
        icon: link.icon,
        title: link.label,
        href: link.href,
      })),
    [detailsExternalLinks],
  );

  // IMAGEN COMPARTIBLE: la "captura" de la ficha móvil con los estados que se
  // ven ahora mismo. Misma portada textless y mismo logo que el hero móvil (sin
  // logo si la portada ya trae el título impreso), aunque se comparta desde
  // escritorio, donde el hero usa el backdrop.
  const shareCardPosterPath =
    mobileNeutralPosterPath ||
    (isBackdropPoster ? null : asTmdbPath(displayPosterPath)) ||
    asTmdbPath(data?.poster_path) ||
    null;
  const shareCardHasBurnedTitle = mobileNeutralPosterPath
    ? mobilePosterHasBurnedTitle
    : !!shareCardPosterPath;
  const shareCard = useMemo(
    () =>
      buildShareCardPayload({
        type,
        title,
        posterPath: shareCardPosterPath,
        logoPath: shareCardHasBurnedTitle ? null : displayHeroLogoPath,
        showTitle: !shareCardHasBurnedTitle,
        trailerAvailable: !!preferredVideo,
        soundtrackAvailable: !!soundtrackSearchQuery,
        trakt: {
          watched: watchedActionValue,
          plays: watchedActionPlays,
          badge: watchedActionBadge,
          loading: watchedActionLoading,
        },
        rating: ratingActionValue,
        favorite: favoriteActionValue,
        watchlist: watchlistActionValue,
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
      type,
      title,
      shareCardPosterPath,
      shareCardHasBurnedTitle,
      displayHeroLogoPath,
      preferredVideo,
      soundtrackSearchQuery,
      watchedActionValue,
      watchedActionPlays,
      watchedActionBadge,
      watchedActionLoading,
      ratingActionValue,
      favoriteActionValue,
      watchlistActionValue,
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

  // VÍDEO COMPARTIBLE: lo que la imagen no cabe (visionados, la reseña propia y
  // los detalles). Son los datos crudos: la hoja de compartir arma el payload con
  // buildShareStoryPayload (la reseña va siempre, salvo con spoilers).
  const shareStoryPeople = (
    type === "movie" ? movieDirectorsCrew : data?.created_by || []
  )
    .map((person) => person?.name)
    .filter(Boolean);
  const shareStoryPeopleKey = shareStoryPeople.join("|");
  const shareStoryReview = myComments[0] || null;
  const shareStory = useMemo(
    () => ({
      type,
      // Con el id, la hoja de compartir pide al abrirse lo que la ficha no
      // tiene cargado (progreso de «Continuar viendo», notas de episodios).
      tmdbId: id,
      // Series: episodios vistos con su nota de IMDb (SeriesGraph).
      watchedBySeason: type === "tv" ? watchedBySeason : null,
      episodeImdbRatings: type === "tv" ? ratings : null,
      watched: watchedActionValue,
      plays: watchedActionPlays,
      history: trakt.history,
      lastWatchedAt: trakt.lastWatchedAt,
      tvProgress: actionStateLoading ? null : tvProgress,
      review: shareStoryReview
        ? {
            comment: shareStoryReview.comment,
            spoiler: !!shareStoryReview.spoiler,
            created_at: shareStoryReview.created_at,
          }
        : null,
      details: {
        year:
          Number(String(data?.release_date || data?.first_air_date || "").slice(0, 4)) ||
          null,
        runtime: type === "movie" ? data?.runtime || null : null,
        seasons: type === "tv" ? data?.number_of_seasons || null : null,
        episodes: type === "tv" ? data?.number_of_episodes || null : null,
        genres: data?.genres || [],
        peopleLabel: type === "movie" ? "Director" : "Creadores",
        people: shareStoryPeople,
        overview: data?.overview || null,
        // Lo mismo que enseñan las tarjetas «Detalles» y «Producción», con el
        // formato de la ficha; lo que falta no llega a pintarse.
        facts: {
          originalTitle:
            type === "movie" ? data?.original_title : data?.original_name,
          release: releaseDateValue,
          end: lastAirDateValue,
          format: type === "tv" ? seasonEpisodeValue : null,
          duration:
            type === "tv" ? episodeRuntimeFormatValue : displayRuntimeValue,
          status: data?.status ? getStatusLabel(data.status) : null,
          network,
          budget: budgetValue,
          revenue: revenueValue,
          awards: headerAwardsValue,
          production,
        },
        endLabel: data?.status === "Ended" ? "Finalización" : "Última emisión",
      },
    }),
    // `shareStoryPeople` se recrea en cada render: se depende de su contenido.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      type,
      id,
      watchedBySeason,
      ratings,
      watchedActionValue,
      watchedActionPlays,
      trakt.history,
      trakt.lastWatchedAt,
      actionStateLoading,
      tvProgress,
      shareStoryReview,
      data?.release_date,
      data?.first_air_date,
      data?.runtime,
      data?.number_of_seasons,
      data?.number_of_episodes,
      data?.genres,
      data?.overview,
      data?.original_title,
      data?.original_name,
      data?.status,
      releaseDateValue,
      lastAirDateValue,
      seasonEpisodeValue,
      episodeRuntimeFormatValue,
      displayRuntimeValue,
      network,
      budgetValue,
      revenueValue,
      headerAwardsValue,
      production,
      shareStoryPeopleKey,
    ],
  );

  // Tarjetas de temporada: las comparten la sección y su vista lateral.
  const seasonCardItems =
    type === "tv"
      ? visibleSeasons.map((s) => {
          const sn = getSeasonNumber(s);
          const imdbRating = toRatingNumber(seasonImdbRatings?.[sn]);
          const seriesGraphRating = seriesGraphSeasonRatings.get(sn) ?? null;
          // Datos de TMDb de la temporada: póster, nombre, año, nota y total
          // de episodios (para el progreso).
          const tmdbSeason = (data?.seasons || []).find(
            (x) => Number(x?.season_number) === sn,
          );
          const totalEp = Number(tmdbSeason?.episode_count || 0) || null;
          return {
            key: sn,
            showId: id,
            seasonNumber: sn,
            seasonId: tmdbSeason?.id ?? null,
            name: tmdbSeason?.name || null,
            posterPath: tmdbSeason?.poster_path || null,
            fallbackPosterPath: data?.poster_path || null,
            airDate: tmdbSeason?.air_date || null,
            tmdbRating: tmdbSeason?.vote_average ?? null,
            imdbRating: seriesGraphStructuresMismatch
              ? seriesGraphRating
              : (imdbRating ?? seriesGraphRating),
            totalEpisodes: totalEp,
            watchedEpisodes: getWatchedEpisodeCountForSeason(
              watchedBySeason,
              sn,
              totalEp || 0,
            ),
            imdbUrl: resolvedImdbId
              ? `https://www.imdb.com/title/${resolvedImdbId}/episodes/?season=${sn}`
              : null,
            onClick: () => router.push(`/details/tv/${id}/season/${sn}`),
            onPrefetch: () => prefetchSeasonDetails(sn),
            hoverLift: true,
          };
        })
      : [];

  const specialSeason =
    type === "tv"
      ? (Array.isArray(data?.seasons) ? data.seasons : []).find(
          (season) => getSeasonNumber(season) === 0,
        ) ||
        (Array.isArray(tSeasons?.items) ? tSeasons.items : []).find(
          (season) => getSeasonNumber(season) === 0,
        )
      : null;
  const specialSeasonCardItems = specialSeason
    ? [
        {
          key: 0,
          showId: id,
          seasonNumber: 0,
          seasonId: specialSeason?.id ?? null,
          name: "Especiales",
          posterPath: specialSeason?.poster_path || null,
          fallbackPosterPath: data?.poster_path || null,
          airDate: specialSeason?.air_date || null,
          tmdbRating: specialSeason?.vote_average ?? null,
          imdbRating: seriesGraphStructuresMismatch
            ? (seriesGraphSeasonRatings.get(0) ?? null)
            : (toRatingNumber(seasonImdbRatings?.[0]) ??
              seriesGraphSeasonRatings.get(0) ??
              null),
          totalEpisodes: Number(specialSeason?.episode_count || 0) || null,
          watchedEpisodes: getWatchedEpisodeCountForSeason(
            watchedBySeason,
            0,
            Number(specialSeason?.episode_count || 0) || 0,
          ),
          imdbUrl: resolvedImdbId
            ? `https://www.imdb.com/title/${resolvedImdbId}/episodes/?season=0`
            : null,
          onClick: () => router.push(`/details/tv/${id}/season/0`),
          onPrefetch: () => prefetchSeasonDetails(0),
          hoverLift: true,
        },
      ]
    : [];
  const seasonSheetCardItems = [...seasonCardItems, ...specialSeasonCardItems];

  // Todo lo que muestran las vistas laterales de las secciones.
  const sectionSheetData = {
    type,
    tmdbId: id,
    cast: sheetCastForUI,
    creators: type === "tv" ? tvCreators : [],
    recommendations: ladderRecommendations,
    collection: {
      id: collectionId,
      name: collectionData?.collection?.name || collectionData?.name || null,
      items: collectionData?.items ? ladderCollectionItems : collectionData?.items,
    },
    awards: awardItems,
    images: {
      tabs: sheetArtworkTabs,
      voteTarget: { type: endpointType, id },
      onSelect: (kind, filePath) => {
        if (kind === "logo") handleSelectLogo(filePath);
        else if (kind === "mobilePoster") handleSelectMobilePoster(filePath);
        else if (kind === "poster") handleSelectPoster(filePath);
        else if (kind === "cardBackdrop") handleSelectCardBackdrop(filePath);
        else if (kind === "preview") handleSelectPreviewBackdrop(filePath);
        else handleSelectBackground(filePath);
      },
      onReset: () => {
        captureArtworkFlip();
        handleResetArtwork();
      },
    },
    videos,
    onPlayVideo: openVideo,
    soundtrack: soundtrackHidden ? EMPTY_SOUNDTRACK_TRACKS : soundtrackTracks,
    onPlayTrack: openSoundtrack,
    sentiment: tSentiment,
    seasons: seasonSheetCardItems,
    comments: {
      state: tComments,
      tab: tCommentsTab,
      onTabChange: selectCommentsTab,
      byLikes: tCommentsByLikes,
      onLikesChange: selectCommentsByLikes,
      onPageChange: selectCommentsPage,
      onLoadPage: loadCommentsSheetPage,
      profileUsernames: commentProfileUsernames,
      mediaType: endpointType,
      tmdbId: id,
      canLike: authenticated,
    },
    lists: {
      state: { ...tLists, items: titleListItems },
      onLoadMore: () => setTLists((p) => ({ ...p, page: (p.page || 1) + 1 })),
    },
  };

  const detailsModalLayer = (
    <>
      {/* Vista lateral de la sección cuyo título se pulsó */}
      <DetailsSectionSheets store={sectionSheetStore} data={sectionSheetData} />

      {/* Modal de reproducción de vídeos y tráilers */}
      <VideoModal
        open={videoModalOpen}
        onClose={closeVideo}
        video={activeVideo}
        videos={videos}
        onVideoChange={setActiveVideo}
      />

      <SoundtrackModal
        open={soundtrackModalOpen}
        onClose={() => setSoundtrackModalOpen(false)}
        title={title}
        tracks={soundtrackTracks}
        loading={soundtrackLoading}
        error={soundtrackError}
        initialTrackId={activeSoundtrackId}
        searchUrl={soundtrackSpotifySearchUrl}
        // Fila de iconos bajo el volumen: reproducción automática y 👍 / 👎 /
        // revertir / ocultar el soundtrack de este título.
        autoplay={soundtrackAmbient.autoplay}
        onAutoplayChange={handleSoundtrackAutoplayChange}
        feedbackStatus={soundtrackFeedback.status}
        rejectionCount={soundtrackFeedback.rejections.length}
        onFeedback={handleSoundtrackFeedback}
        pendingAction={soundtrackPendingAction}
      />

      {type === "tv" && (
        <EpisodeRatingsModal
          open={episodeRatingsModalOpen}
          onClose={() => setEpisodeRatingsModalOpen(false)}
          showId={Number(id)}
          title={title}
          initialRatings={ratings}
          initialTmdbSeasons={data?.seasons || []}
        />
      )}

      <TraktCommentModal
        open={commentModalOpen}
        onClose={() => setCommentModalOpen(false)}
        onSubmit={handleCommentSubmit}
        onUpdate={handleCommentUpdate}
        onDelete={handleCommentDelete}
        title={title}
        myComments={myComments}
      />

      {/* Modal de enlaces externos - Muestra todos los enlaces a páginas externas */}
      {/* Solo visible en móvil, en desktop se muestran inline */}
      <ExternalLinksModal
        open={externalLinksOpen}
        onClose={() => setExternalLinksOpen(false)}
        links={detailsExternalLinks}
        wikipedia={wikipediaQuery}
      />

      <ExternalLinksModal
        open={platformsOpen}
        onClose={() => setPlatformsOpen(false)}
        links={platformModalItems}
        mode="platforms"
      />

      {/* Actividad de tus amigos, con el diseño del de plataformas. La abren
          el botón Actividad (teléfono) y sus avatares junto a las
          estadísticas (escritorio). */}
      <FollowingActivityModal
        open={followingOpen}
        onClose={() => setFollowingOpen(false)}
        data={followingActivity}
        mediaType={type}
      />

      {/* Modal de control de visto en Trakt - Para marcar películas como vistas */}
      <TraktWatchedModal
        open={traktWatchedOpen}
        onClose={() => {
          setTraktWatchedOpen(false);
          setTraktBusy("");
        }}
        title={title}
        connected={trakt.connected}
        found={trakt.found}
        traktUrl={trakt.traktUrl}
        watched={trakt.watched}
        plays={trakt.plays}
        lastWatchedAt={trakt.lastWatchedAt}
        history={trakt.history}
        busyKey={traktBusy}
        onToggleWatched={toggleTraktWatched}
        onAddPlay={handleTraktAddPlay}
        onUpdatePlay={handleTraktUpdatePlay}
        onRemovePlay={handleTraktRemovePlay}
        progressTarget={endpointType === "movie" && id ? { tmdbId: Number(id), mediaType: "movie" } : null}
        onProgressChange={handleMovieProgressChange}
      />

      {/* Modal de episodios de Trakt - Para marcar episodios de series como vistos */}
      {/* Incluye gestión de runs de rewatch y visualización por temporadas */}
      <TraktEpisodesWatchedModal
        key={`${id}-episodes-${traktEpisodesSession}`}
        open={traktEpisodesOpen}
        onClose={closeTraktEpisodesModal}
        mediaType={type}
        tmdbId={Number(id)}
        title={title}
        connected={!!trakt?.connected}
        seasons={Array.isArray(data?.seasons) ? data.seasons : []}
        watchedBySeason={watchedBySeason}
        busyKey={episodeBusyKey}
        episodeBusyKey={episodeBusyKey}
        onToggleEpisodeWatched={toggleEpisodeWatched}
        // serie completa + plays
        onToggleShowWatched={onToggleShowWatched}
        showPlays={showPlays}
        showReleaseDate={data?.first_air_date || data?.release_date || null}
        onAddShowPlay={onAddShowPlay}
        // rewatch runs + vista activa
        rewatchRuns={rewatchRuns}
        activeView={activeEpisodesView}
        activeEpisodesView={activeEpisodesView}
        onChangeView={changeEpisodesView}
        onChangeEpisodesView={changeEpisodesView}
        onCreateRewatchRun={createRewatchRun}
        onDeleteRewatchRun={deleteRewatchRun}
        rewatchStartAt={rewatchStartAt}
        watchedBySeasonRewatch={rewatchWatchedBySeason}
        rewatchWatchedBySeason={rewatchWatchedBySeason}
        onToggleEpisodeRewatch={toggleEpisodeRewatch}
        onRefreshPlays={episodesMachine.refreshShowPlays}
      />

      {/* Modal de añadir a lista - Permite agregar el contenido a listas personalizadas del usuario */}
      {/* Incluye funcionalidad para crear nuevas listas directamente desde el modal */}
      <AddToListModal
        open={listModalOpen}
        onClose={closeListsModal}
        lists={userLists}
        loading={listsLoading}
        error={listsError}
        query={listQuery}
        setQuery={setListQuery}
        membershipMap={membershipMap}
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
    </>
  );

  return (
    <div
      data-details-root
      data-details-href={`/details/${endpointType}/${id}`}
      data-details-sequence-ready={detailsEntryReady && (currentLowLoaded || currentImgError || (currentResolved && !currentImagePath))}
      // Reparto resuelto (con o sin actores): la transición Anterior/Siguiente
      // lo espera un instante para que entre junto al hero y no aparezca tarde.
      data-details-cast-ready={!castSectionLoading}
      data-details-entry={detailsEntryReady ? "ready" : "loading"}
      {...(peekHandoffEntry
        ? { [PEEK_HANDOFF_READY_ATTR]: String(mobileHeroCoverReady && inProgressChecked) }
        : null)}
      // Vuelta atrás con la instantánea recuperada: sin entradas CSS (ver
      // globals.css) ni de Framer (DetailsStaticMotionProvider).
      data-details-restored={detailsRestored ? "" : undefined}
      aria-busy={!detailsEntryReady}
      ref={heroRootRef}
      style={heroRootStyle}
      className="relative min-h-screen bg-[#101010] text-gray-100 font-sans selection:bg-yellow-500/30"
    >
      <DetailsStaticMotionProvider value={detailsRestored || sequenceTransitionActive}>
      {/* Equivale a la superficie de `loading.jsx`, pero también cubre una
          recarga directa, donde el servidor puede entregar DetailsClient antes
          de que el navegador haya hidratado sus animaciones. */}
      <div
        aria-hidden="true"
        data-details-entry-veil=""
        className={`fixed inset-0 z-20 bg-[#101010] ${tapShellEntry ? "" : "transition-opacity duration-200 motion-reduce:transition-none"} ${
          detailsEntryReady
            ? "pointer-events-none opacity-0"
            : "pointer-events-auto opacity-100"
        }`}
      />
      {/* --- BACKGROUND & OVERLAY --- */}
      <div data-details-transition-part="background" className="fixed inset-0 z-0 overflow-hidden bg-[#0a0a0a] pointer-events-none">
        {useBackdrop && heroBackgroundPath ? (
          <>
            {/* Capa base: siempre cubre (evita marcos laterales).

                MÓVIL: oculta hasta que carga el póster de portada. Antes pintaba
                con opacity:1 desde el primer frame sin esperar a nada, mientras
                que la portada espera a su `onLoad` y encima hace 500ms de
                fundido: el fondo ganaba siempre la carrera y se veía la MISMA
                imagen atenuada antes que la portada. Además, al desvanecerse la
                portada por encima, este fondo asomaba a través y causaba el
                parpadeo. Oculto, detrás queda el `bg-[#0a0a0a]` del contenedor,
                que es exactamente el mismo color que la caja del póster: fondo
                uniforme, sin rectángulo ni destello.

                La condición va por CSS (`max-sm:`) y NO por `isMobileViewport`:
                ese estado arranca en false y provocaría el destello que estamos
                eliminando. Escritorio (>=sm) no se toca: siempre visible.
                Se elimina también `opacity: isTransitioning ? 1 : 1`, que era un
                ternario muerto (siempre 1). */}
            <div
              data-details-background-preview
              className="hero-bg-base sv-hero-scroll-in absolute inset-0 bg-cover bg-center sm:[background-image:var(--sv-hero-bg)] max-sm:[background-image:var(--sv-hero-bg-mobile,none)] max-sm:[opacity:var(--sv-hero-scroll,0)] sm:opacity-100 sm:transition-opacity sm:duration-500"
              style={{
                // La imagen va por variables y media query, no en
                // `background-image` directo. El HTML de la ficha es ISR, el
                // mismo para móvil y escritorio, y el servidor lo pinta como
                // escritorio (`readMobileViewportOnServer`): con la imagen en
                // línea, un móvil que abría la ficha directamente descargaba el
                // backdrop horizontal provisional, que ahí nunca se ve (la capa
                // es transparente, no `display: none`). En móvil solo se aplica
                // la ruta cuando ya se sabe que es móvil (`isMobileViewport`),
                // y entonces es el póster de la cabecera.
                "--sv-hero-bg": `url(https://image.tmdb.org/t/p/${heroBackgroundSize}${heroBackgroundPath})`,
                ...(isMobileViewport
                  ? { "--sv-hero-bg-mobile": `url(https://image.tmdb.org/t/p/${heroBackgroundSize}${heroBackgroundPath})` }
                  : null),
                // MÓVIL: desenfoque + un punto de escala.
                //
                // En móvil este fondo es el MISMO póster (atenuado y con otro
                // encuadre) contra el que funde el difuminado inferior de la
                // portada. Al hacer tope, el navegador estira el contenido del
                // flujo pero NO los elementos `fixed`: las dos copias se
                // desalinean y, en la zona de mezcla, el desajuste se lee como una
                // línea. Solo se nota en imágenes claras, donde contrasta.
                //
                // La desincronía no se puede evitar sin quitar el `fixed`. Pero un
                // fondo desenfocado no tiene detalle que pueda fantasmear: aunque
                // se desplace, no hay bordes que delaten el desajuste. Sigue
                // siendo el póster y sigue siendo `fixed`.
                //
                // El `scale` compensa el halo transparente que `blur()` deja en
                // los bordes del elemento.
                //
                // Va por CSS (`.hero-bg-base`, media query) y NO por
                // `isMobileViewport`: ese estado arranca en false y se resuelve
                // tras montar, así que el fondo entraría nítido y se
                // desenfocaría después — el mismo patrón que causó los bordes
                // marcados que estamos persiguiendo.
                willChange: "opacity",
              }}
            />

            {/* Capa detalle: zoom OUT (scale < 1). Mismo gateo que la capa base:
                si esta se mostrara antes, el problema seguiría igual. */}
            <div
              className={`absolute inset-0 bg-cover transition-opacity duration-500 opacity-100 max-sm:hidden ${
                currentLowLoaded ? "" : "max-sm:opacity-0"
              }`}
              style={{
                backgroundImage: `url(https://image.tmdb.org/t/p/${heroBackgroundSize}${heroBackgroundPath})`,
                backgroundPosition: "center top",
                transform: "scale(1)",
                transformOrigin: "center top",
                willChange: "opacity",
              }}
            />

            {/* Fondo anterior fundiéndose sobre el nuevo (solo escritorio).
                Espera a que el nuevo esté decodificado: hasta entonces tapa
                del todo y no se ve un fondo a medio cargar. */}
            {backdropFade && (
              <div
                key={backdropFade.key}
                aria-hidden="true"
                className="absolute inset-0 bg-cover max-sm:hidden motion-reduce:hidden"
                style={{
                  backgroundImage: `url(${backdropFade.url})`,
                  backgroundPosition: "center top",
                  animation: backdropFade.started
                    ? `sv-backdrop-fade-out ${BACKDROP_CROSSFADE_MS}ms cubic-bezier(.4,0,.2,1) forwards`
                    : "none",
                }}
                onAnimationEnd={clearBackdropFade}
              />
            )}

            {/* MÓVIL: PÓSTER NÍTIDO como capa FIJA, la portada de listas,
                colecciones y temporadas (details/MobileHeroCover): el póster
                ENTERO a todo el ancho (2:3, `--mobile-cover-h`), pegado arriba
                y sin recortar los lados, con su borde inferior prolongado y
                difuminado y un velo bajo los botones. Es la MISMA imagen que
                el fondo desenfocado (capa base), con el que se releva al hacer
                scroll. La ligera es la URL w500 que ya pide la caja de
                portada; la original solo entra cuando ya está descargada
                (`posterHighLoaded`), así que no hay peticiones de más. */}
            {/* Solo con viewport móvil ya conocido. La portada se oculta en
                escritorio con `sm:hidden`, pero un <img> oculto se descarga
                igual (y React le añade un `preload` en el HTML): el servidor
                pinta la ficha como escritorio, así que el móvil que la abría
                directamente bajaba el backdrop provisional en w500, y el
                escritorio, una copia w500 del fondo que nunca enseña. */}
            {isMobileViewport && (
            <MobileHeroCover
              lowSrc={`https://image.tmdb.org/t/p/w500${heroBackgroundPath}`}
              src={
                heroBackgroundSize === "original"
                  ? `https://image.tmdb.org/t/p/original${heroBackgroundPath}`
                  : null
              }
              ready={mobileHeroCoverReady}
              animate={!detailsRestored && !sequenceTransitionActive}
              collage={null}
              // Pie del póster de la ficha (reflejo difuminado debajo y
              // oscurecido medido bajo el logo y los botones), el mismo que
              // el hero destacado del dashboard en móvil.
              {...DETAILS_MOBILE_COVER_PROPS}
            />
            )}
          </>
        ) : (
          <div className="absolute inset-0 bg-[#0a0a0a]" />
        )}

        {/* Sombreados de legibilidad del fondo. En MÓVIL se desvanecen con el scroll
            (`--sv-hero-scroll`): en p=0 el póster está nítido SIN oscurecer (entrada
            intacta); al hacer scroll aparecen para dar legibilidad sobre el fondo.
            Escritorio (>=sm): siempre visibles. */}
        <div className="sv-hero-scroll-shade absolute inset-0 pointer-events-none sm:opacity-100 max-sm:[opacity:calc(var(--sv-hero-scroll,0)*0.6)]">
          {/* Sombreado superior + laterales (sin "marcos") */}
          <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-transparent to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-r from-[#101010]/60 via-transparent to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-l from-[#101010]/60 via-transparent to-transparent" />
          {/* Overlays originales */}
          <div className="absolute inset-0 bg-gradient-to-t from-[#101010] via-[#101010]/60 to-black/20" />
          <div className="absolute inset-0 bg-gradient-to-r from-[#101010] via-transparent to-transparent opacity-30" />
        </div>
      </div>

      {/* --- CONTENIDO PRINCIPAL --- */}
      <div
        ref={contentTopRef}
        tabIndex={-1}
        // El margen superior se ajusta SOLO en `sm:`/`lg:` (vista normal). En
        // móvil el `pt-6` no se toca: el hero compensa los 3rem del navbar
        // superior compacto y conserva el póster full-bleed bajo el cristal.
        className="relative z-10 px-4 pt-6 pb-8 sm:pt-12 lg:pt-14 lg:pb-12 max-w-7xl mx-auto focus:outline-none"
      >
        {/* =================================================================
            HEADER HERO SECTION (Diseño Final Solicitado)
           ================================================================= */}
        <motion.div
          initial={false}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
          className="-mt-[calc(4.5rem+var(--sv-cover-raise,0px))] sm:mt-0 flex flex-col lg:flex-row gap-5 lg:gap-12 mb-6 sm:mb-12 items-start"
        >
          {/* --- COLUMNA IZQUIERDA: POSTER + PROVIDERS + ENLACES (cuando es backdrop) --- */}
          <div
            data-details-transition-part="artwork"
            className={`flex-shrink-0 flex flex-col gap-5 lg:gap-7 relative z-10 w-[calc(100%+2rem)] -mx-4 max-w-none sm:w-full sm:mx-auto lg:mx-0 ${
              isBackdropPoster
                ? "sm:max-w-full lg:max-w-[600px]"
                : "sm:max-w-[320px] lg:max-w-[320px]"
            }`}
            style={{
              transition: "max-width 500ms cubic-bezier(0.25, 1, 0.5, 1)",
            }}
          >
            {/* Poster Card. SIN animación de entrada (`initial={false}`): el
                `scale`/`opacity` de entrada, en móvil full-bleed, encogía y hacía
                semitransparente la tarjeta dejando ver el póster de FONDO (atenuado
                + viñetas) durante la carga = "bordes marcados". Ahora aparece
                sólida y a tamaño completo desde el primer frame. */}
            <motion.div
              initial={false}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{
                duration: 0.64,
                delay: 0.08,
                ease: [0.16, 1, 0.3, 1],
              }}
              className="relative"
            >
              {/* MÓVIL: continuación ESPEJADA del póster bajo el navbar (4rem).
                  El póster arranca justo bajo el navbar (borde con borde, sin
                  pasar por debajo ni ocultar imagen). El problema era que encima
                  quedaba el fondo fijo (mismo póster pero atenuado y con otro
                  encuadre) bajo el cristal del navbar: nunca casaba con la fila
                  superior del póster y se veía la línea horizontal.

                  Aquí se refleja el póster sobre su propio borde superior con la
                  MISMA geometría (mismo ancho, misma altura de caja, mismo
                  object-cover y mismo overscan), así que la fila inferior del
                  espejo ES la fila superior del póster: continuidad exacta, sin
                  línea posible, sea cual sea el póster.

                  Cómo: el div interior se ancla con `top-full` (su borde superior
                  = borde inferior de la franja = borde superior del póster) y se
                  voltea sobre ese mismo borde con `origin-top scale-y-[-1]`, de
                  modo que sube reflejado y la franja lo recorta a 4rem.
                  Va con LOW (no HIGH): queda tras el blur del navbar, así que la
                  resolución es irrelevante y el color —lo único que importa para
                  que no haya línea— es idéntico. Escritorio: oculto. */}
              {/* Gateado por CSS (`sm:hidden`), NO por `isMobileViewport`: ese
                  estado arranca en false y pasa a true tras montar, así que la
                  franja llegaría tarde y la línea asomaría durante ese frame,
                  que es exactamente lo que estamos eliminando. */}
              {posterLowUrl && !currentImgError && (
                <div
                  className={`hidden absolute bottom-full inset-x-0 h-16 overflow-hidden pointer-events-none z-0 transition-opacity duration-500 ease-out ${
                    currentLowLoaded ? "opacity-100" : "opacity-0"
                  }`}
                >
                  <div className="absolute inset-x-0 top-full h-[calc(100svh_-_13.5rem_-_var(--sv-safe-bottom,0px))] origin-top scale-y-[-1]">
                    <OptimizedImage
                      src={posterLowUrl}
                      alt=""
                      aria-hidden="true"
                      unoptimized
                      loading="eager"
                      decoding="async"
                      className="absolute inset-0 w-full h-full object-cover"
                      style={{
                        transform: `translateZ(0) scale(${POSTER_OVERSCAN})`,
                      }}
                    />
                  </div>
                </div>
              )}

              {/* Wrapper: solo perspectiva + captura puntero. Ya NO cicla al
                  pulsar en toda la portada: el cambio póster/backdrop se hace
                  solo en las zonas laterales (flechas), y el botón play del
                  overlay abre la plataforma. `group/still` habilita el overlay
                  -- vía `:hover` real de CSS, no una media query -- así que
                  solo se declara si `pointerCardHoverEnabled` (desktop de
                  verdad): en el drawer embebido el ratón SÍ puede posarse
                  sobre la portada y disparar ese `:hover`, y ahí el overlay
                  "Ver en <plataforma>" tampoco debe aparecer, igual que en un
                  móvil táctil real. */}
              <div
                ref={posterWrapRef}
                onPointerMove={(e) =>
                  setPosterTargetFromPointer(e.clientX, e.clientY)
                }
                onPointerLeave={() => {
                  resetPosterTarget();
                  setIsPosterHovered(false);
                }}
                // Solo ratón en escritorio, el único sitio donde se pintan las
                // flechas que dependen de este estado. En móvil el dedo que
                // empieza a deslizar sobre la portada disparaba enter/leave y
                // cada uno volvía a renderizar la ficha entera justo cuando se
                // abre la barra de stats del marcador: la animación iba a saltos.
                onPointerEnter={(e) => {
                  if (pointerCardHoverEnabled && e.pointerType === "mouse") {
                    setIsPosterHovered(true);
                  }
                }}
                onPointerDown={(e) => {
                  // mejora tactil (evita pérdidas de tracking)
                  e.currentTarget.setPointerCapture?.(e.pointerId);
                  setPosterTargetFromPointer(e.clientX, e.clientY);
                }}
                className={`relative ${pointerCardHoverEnabled ? "group/still" : ""}`}
                style={{
                  touchAction: "pan-y",
                }}
              >
                {/* Contexto 3D acotado SOLO al marco: así la capa interactiva
                    (hermana, fuera del preserve-3d) no entra en el orden 3D y no
                    queda tapada por la imagen inclinada, y sus elementos son
                    clicables y estables. */}
                <div
                  className="relative"
                  style={{
                    perspective: poster3dEnabled ? 1100 : undefined,
                    transformStyle: "preserve-3d",
                  }}
                >
                {/* Este es el recuadro completo que se inclina */}
                <div
                  ref={posterTiltRef}
                  className={`relative rounded-none sm:rounded-card overflow-visible sm:overflow-hidden bg-transparent will-change-transform poster-tilt-corner-mask ${
                    posterChromeReady
                      ? "sm:shadow-2xl sm:shadow-black/80 sm:bg-black/40"
                      : ""
                  }`}
                  style={{
                    transformStyle: "preserve-3d",
                    backfaceVisibility: "hidden",
                    WebkitBackfaceVisibility: "hidden",
                    outline: "1px solid transparent",
                    isolation: "isolate",
                    // Máscara radial (suavizado de esquinas) SOLO en escritorio, vía
                    // clase CSS `sm:` para que sea consistente desde el primer frame
                    // (antes dependía de isMobileViewport y "marcaba" los bordes al
                    // cargar, cuando pasaba de false→true). NO transition en transform.
                  }}
                >
                  {/* Borde premium suavizado en la capa superior para evitar entrecortados */}
                  {posterChromeReady && (
                    <div className="pointer-events-none absolute inset-0 rounded-card ring-1 ring-white/15 z-30 hidden sm:block" />
                  )}

                  {/* MÓVIL: el hueco de la portada FIJA (MobileHeroCover, en
                      el fondo): el póster entero a todo el ancho (2:3,
                      `--mobile-cover-h`), como en listas, colecciones y
                      temporadas. Aquí solo queda el logo, al pie del póster;
                      su sombra debe poder salir por abajo. `overflow:hidden`
                      o `contain:paint` la cortaban en seco y dibujaban una
                      línea sobre el fondo (especialmente con logos anchos).
                      El recorte del marco se conserva solo en escritorio;
                      los botones van justo debajo y el marcador, centrado
                      entre ellos y el navbar inferior. La cabecera compartida
                      mide dónde cae (`coverSpacerRef`). Con barra de
                      "Continuar viendo", esta empuja la fila de acciones hacia
                      abajo sin tocar la portada ni el logo. ESCRITORIO:
                      aspecto 2:3 / 16:9. */}
                  <div
                    ref={heroCoverSpacerRef}
                    className={`relative w-full h-[var(--details-mobile-poster-height)] overflow-visible [contain:layout] sm:overflow-hidden sm:[contain:layout_paint] bg-transparent will-change-auto sm:h-0 poster-aspect-box ${
                      posterChromeReady ? "sm:bg-neutral-950" : ""
                    }`}
                    style={{
                      // MÓVIL: el hueco de la portada fija (el póster entero,
                      // 150vw); los botones van justo debajo. En pantallas
                      // bajas el hueco es más corto que la imagen
                      // (`--mobile-cover-flow-h`): el logo queda sobre ella.
                      "--details-mobile-poster-height": "var(--mobile-cover-flow-h, var(--mobile-cover-h, 150vw))",
                      // ESCRITORIO: la forma de la caja sigue al modo de portada
                      // (2:3 póster ↔ 16:9 backdrop) y el cambio se anima desde
                      // `.poster-aspect-box`. Antes esto era `sm:aspect-[2/3]`
                      // FIJO —lo dejé así al rehacer la caja para el póster
                      // full-bleed de móvil—, así que al alternar a backdrop la
                      // caja seguía vertical y recortaba la imagen.
                      // En móvil la media query no aplica: manda `h-[...]`.
                      "--poster-pb": isBackdropPoster ? "56.25%" : "150%",
                    }}
                  >
                    {/* Aquí había una capa de carga `bg-neutral-950` enmascarada,
                        para tapar el póster de FONDO mientras cargaba la portada.
                        Ya no hace falta y además era la causante del parpadeo:
                        desaparecía de golpe al cargar la imagen, pero la portada
                        tarda 500ms en opacar, así que en ese hueco el fondo
                        asomaba a través de la portada semitransparente.

                        Ahora el fondo va oculto en móvil hasta que carga la
                        portada, y detrás queda el `bg-[#0a0a0a]` del contenedor
                        del fondo fijo, que es EXACTAMENTE el mismo color que
                        `neutral-950`. El resultado visual durante la carga es
                        idéntico, pero sin capa que quitar y, por tanto, sin
                        parpadeo. */}

                    {/* Aquí iba la «imagen anterior» que se quedaba encima
                        hasta que cargaba la nueva al alternar póster/backdrop
                        (solo escritorio). Ya no hace falta: en escritorio la
                        portada son las dos capas fijas de más abajo, que se
                        funden entre sí (ver CoverCrossfade). */}

                    {posterLowUrl && !currentImgError && (
                      // Las imágenes de dentro NO llevan `translateZ(0)`, solo
                      // `scale()`. Con él se promovían a su PROPIA capa de
                      // composición, separada de esta —que es la que tiene la
                      // máscara—. Al hacer tope, el compositor estira el contenido
                      // y no garantiza que capa-máscara y capa-hija se estiren
                      // igual: si la imagen se desplazaba unos píxeles respecto a
                      // su máscara, asomaba su borde crudo por abajo (una línea
                      // blanca en pósters claros). Sin ese `translateZ(0)`,
                      // `scale()` es un transform 2D que NO promueve, así que la
                      // imagen rasteriza dentro de esta capa y la máscara siempre
                      // la cubre. No se pierde GPU: el wrapper ya es transform-gpu.
                      // ESCRITORIO: `sm:invisible`. La cadena sigue montada y
                      // cargando (sus estados gobiernan fallbacks, logo, fondo…)
                      // con las MISMAS URL que las capas de escritorio de abajo,
                      // así que no hay descargas de más; solo no se pinta.
                      <div className="absolute inset-0 transform-gpu will-change-[opacity,transform] z-10 poster-mobile-fade max-sm:opacity-0 sm:invisible">
                        {/* LOW */}
                        <OptimizedImage
                          src={posterLowUrl}
                          alt={title}
                          priority
                          unoptimized
                          sizes={
                            isBackdropPoster
                              ? "(max-width: 1024px) 100vw, 600px"
                              : "(max-width: 1024px) 280px, 320px"
                          }
                          loading="eager"
                          decoding="async"
                          fetchPriority="high"
                          // RED DE SEGURIDAD PARA IMÁGENES EN CACHÉ.
                          // Si la imagen ya está en caché, el navegador puede
                          // completar la carga ANTES de que React enganche
                          // `onLoad`, así que ese evento no llega nunca. Como
                          // `currentLowLoaded` gobierna la opacidad de la portada,
                          // la del fondo Y el montaje de la imagen HIGH, quedarse
                          // en false deja la pantalla en NEGRO de forma permanente
                          // — justo al reentrar en un título ya visitado.
                          // `complete` + `naturalWidth` detectan ese caso. El ref
                          // se ejecuta en la fase de commit, así que aquí sí se
                          // puede actualizar estado.
                          // Solo si falta: este ref es una función nueva en
                          // cada render, así que React lo vuelve a llamar en
                          // cada commit. Con la imagen ya cargada, poner otra
                          // vez `true` desde el commit forzaba un segundo render
                          // síncrono de la ficha entera (al alternar póster ↔
                          // backdrop retrasaba el arranque del morph).
                          ref={(el) => {
                            if (!el || !el.complete || !el.naturalWidth) return;
                            if (
                              currentLoadTokenRef.current !== currentLoadToken
                            )
                              return;
                            if (posterViewMode === "preview") {
                              if (!backdropLowLoaded) setBackdropLowLoaded(true);
                              if (!backdropResolved) setBackdropResolved(true);
                            } else {
                              if (!posterLowLoaded) setPosterLowLoaded(true);
                              if (!posterResolved) setPosterResolved(true);
                            }
                          }}
                          onLoad={() => {
                            if (
                              currentLoadTokenRef.current !== currentLoadToken
                            )
                              return;
                            // Usar el setState correcto segun el modo. Solo si
                            // falta: al alternar póster ↔ backdrop la imagen
                            // nueva sale de caché y su `load` llegaba con todo
                            // ya a `true`, con otro render de la ficha entera.
                            if (posterViewMode === "preview") {
                              if (!backdropLowLoaded) setBackdropLowLoaded(true);
                              if (!backdropResolved) setBackdropResolved(true);
                            } else {
                              if (!posterLowLoaded) setPosterLowLoaded(true);
                              if (!posterResolved) setPosterResolved(true);
                            }
                          }}
                          onError={() => {
                            if (
                              currentLoadTokenRef.current !== currentLoadToken
                            )
                              return;
                            // Usar el setState correcto segun el modo
                            if (posterViewMode === "preview") {
                              setBackdropImgError(true);
                              setBackdropResolved(true);
                            } else {
                              setPosterImgError(true);
                              setPosterResolved(true);
                            }
                          }}
                          // Entra SIEMPRE con el fundido inicial, pero permanece
                          // opaca debajo de HIGH cuando esta carga. Desvanecer
                          // LOW a la vez que HIGH aparecía dejaba ambas capas
                          // semitransparentes durante el cruce y el fondo negro
                          // asomaba como un microparpadeo. HIGH termina cubriendo
                          // LOW por completo sin necesidad de apagarla.
                          // SIN `transform-gpu`/`will-change:transform`: eso la
                          // promovía a su PROPIA capa, separada de la del wrapper
                          // (la que tiene la máscara). Al hacer tope/overscroll
                          // (tocar arriba), el compositor estira cada capa por su
                          // cuenta y la imagen se desplazaba unos px respecto a su
                          // máscara → asomaba el borde crudo por abajo (línea en
                          // pósters claros). Sin promoción, rasteriza DENTRO de la
                          // capa del wrapper y la máscara la cubre siempre. La GPU
                          // la sigue aportando el wrapper (`transform-gpu`).
                          className={`absolute inset-0 w-full h-full object-cover transition-[opacity,transform] duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none
${currentLowLoaded ? "opacity-100" : "opacity-0"}`}
                          style={{
                            transform: `scale(${posterLowEntranceScale})`,
                          }}
                        />

                        {/* HIGH: escritorio conserva la carga inmediata. En
                            móvil se monta tras load + idle y con prioridad baja;
                            LOW ya ha resuelto el LCP y permanece visible durante
                            toda la descarga y decodificación de la original. */}
                        {posterHighUrl && shouldRenderPosterHigh && (
                          <OptimizedImage
                            src={posterHighUrl}
                            alt={title}
                            priority={!deferPosterOriginal}
                            unoptimized
                            sizes={
                              isBackdropPoster
                                ? "(max-width: 1024px) 100vw, 600px"
                                : "(max-width: 1024px) 280px, 320px"
                            }
                            loading={deferPosterOriginal ? "lazy" : "eager"}
                            decoding="async"
                            fetchPriority={deferPosterOriginal ? "low" : "high"}
                            // Solo si falta (ver el ref de LOW).
                            ref={(el) => {
                              if (!el || !el.complete || !el.naturalWidth)
                                return;
                              if (
                                currentLoadTokenRef.current !== currentLoadToken
                              )
                                return;
                              if (posterViewMode === "preview") {
                                if (!backdropHighLoaded) setBackdropHighLoaded(true);
                              } else {
                                if (!posterHighLoaded) setPosterHighLoaded(true);
                                posterSettledRef.current = true;
                              }
                            }}
                            onLoad={() => {
                              if (
                                currentLoadTokenRef.current !== currentLoadToken
                              )
                                return;
                              // Usar el setState correcto segun el modo (solo si
                              // falta, ver el `onLoad` de LOW).
                              if (posterViewMode === "preview") {
                                if (!backdropHighLoaded) setBackdropHighLoaded(true);
                              } else {
                                if (!posterHighLoaded) setPosterHighLoaded(true);
                                posterSettledRef.current = true;
                              }
                            }}
                            onError={() => {}}
                            // Igual que la LOW: sin promoción a capa propia para
                            // que rasterice DENTRO de la capa enmascarada del
                            // wrapper y no asome el borde crudo al hacer overscroll.
                            className={`absolute inset-0 w-full h-full object-cover transition-[opacity,transform] duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none
${currentHighLoaded ? "opacity-100" : "opacity-0"}`}
                            style={{
                              transform: `scale(${posterHighEntranceScale})`,
                            }}
                          />
                        )}
                      </div>
                    )}

                    {/* ESCRITORIO: póster y backdrop como DOS CAPAS FIJAS que
                        se funden al alternar, igual que en las páginas de listas
                        y colecciones (CoverCrossfade). Antes había una sola
                        imagen que cambiaba de `src`: la nueva entraba con su
                        propio fundido de 700 ms + escalado (y pasando por baja
                        y alta calidad) y la anterior salía con otro de 450 ms,
                        a destiempo del morph de 500 ms de la caja. Ahora las
                        dos están montadas y cargadas, y el cambio es solo
                        opacidad con la misma duración y curva que el morph.
                        Mismas URL que la cadena de arriba. No se montan en
                        móvil ni antes de saber el viewport: un <img> oculto
                        también se descarga. */}
                    {desktopCoverLayers && (
                      <div className="pointer-events-none absolute inset-0 z-10 hidden sm:block">
                        {basePosterDisplayPath ? (
                          <CoverLayer active={posterViewMode !== "preview"}>
                            <ProgressiveCover
                              lowSrc={`https://image.tmdb.org/t/p/w342${basePosterDisplayPath}`}
                              src={buildOriginalImageUrl(basePosterDisplayPath)}
                              alt={title}
                              imgStyle={desktopCoverImgStyle}
                            />
                          </CoverLayer>
                        ) : null}
                        {previewBackdropPath ? (
                          <CoverLayer active={posterViewMode === "preview"}>
                            <ProgressiveCover
                              lowSrc={`https://image.tmdb.org/t/p/w780${previewBackdropPath}`}
                              src={`https://image.tmdb.org/t/p/w1280${previewBackdropPath}`}
                              alt={title}
                              imgStyle={desktopCoverImgStyle}
                            />
                          </CoverLayer>
                        ) : null}
                      </div>
                    )}

                    {showNoPoster && (
                      <div className="absolute inset-0 flex items-center justify-center">
                        <ImageOff className="w-10 h-10 text-neutral-700" />
                      </div>
                    )}

                    {/* MÓVIL (solo cuando la portada es textless): logo del título
                        sobre la portada (o título de texto si no hay logo), igual
                        que DetailModal.

                        Antes esto colgaba solo de `mobilePosterPath`, con la nota
                        de que así "nunca se superponía a una portada CON texto".
                        No era cierto: `mobilePosterPath` sale de
                        `mobileNeutralPosterPath`, que cae a un póster CON idioma
                        cuando no existe ninguno textless. En esos títulos la
                        portada ya trae el título impreso y el logo lo duplicaba.
                        `mobilePosterHasBurnedTitle` comprueba el idioma real del
                        póster elegido y cubre ese caso. */}
                    {/* `inProgressChecked`: el logo entra A LA VEZ que los
                        botones, como en las series. En las películas los
                        botones esperan a /api/progress (barra «Viendo») y el
                        logo salía antes, por su cuenta. */}
                    {currentLowLoaded &&
                      inProgressChecked &&
                      mobilePosterPath &&
                      !mobilePosterHasBurnedTitle &&
                      (displayHeroLogoPath || heroLogoResolved) && (
                      // SIN `filter: blur` animado: un desenfoque no lo
                      // resuelve el compositor y había que recalcular el
                      // gaussiano del logo en cada fotograma de la carga.
                      //
                      // Sin la sombra de 10rem que tuvo el logo: era una
                      // FRANJA flotante (negro al 45% en su punto medio,
                      // transparente arriba Y abajo) que sobre pósters claros
                      // se leía como una mancha oscura suspendida. La máscara
                      // ya deja el fondo casi a alfa 0 donde va el logo, y
                      // logo y título llevan su propio drop-shadow. (Sin citar
                      // las clases: el escáner de Tailwind no distingue
                      // comentarios y volvería a emitir ese CSS.)
                      <MobileHeroLogoReveal
                        path={displayHeroLogoPath}
                        title={title}
                        showTitle={heroLogoResolved}
                        animate={!prefersReducedMotion && !detailsRestored && !peekHandoffEntry}
                      />
                    )}

                    {/* Overlay VISUAL DENTRO del marco: se inclina con la imagen
                        (integrado). Sin eventos: los clics los recibe la capa
                        FIJA de abajo (hermana del contexto 3D), que no se mueve
                        con la inclinación y por tanto sí registra el clic. */}
                    <div className="pointer-events-none absolute inset-0 z-[15]">
                      {/* Con la barra de "Viendo" en el pie del póster, el
                          chip "Visto" del hover caería justo detrás de ella:
                          se oculta mientras hay progreso en curso. */}
                      <StreamingHoverOverlay
                        provider={primaryStreamingProvider}
                        watched={trakt.watched && inProgressPct == null}
                        mode="button"
                        part="visual"
                      />

                      {/* Visual de las flechas (degradado + chevron) DENTRO del
                          marco: se inclina/flota con la imagen = integrado. El
                          clic lo recibe la zona transparente de la capa fija.
                          Solo escritorio de verdad (`pointerCardHoverEnabled`,
                          no `supportsHover` a secas): en el drawer embebido el
                          viewport es de tipo móvil aunque haya ratón, y ahí
                          tampoco deben aparecer -- igual que el resto del hero. */}
                      <AnimatePresence>
                        {pointerCardHoverEnabled &&
                          isPosterHovered &&
                          posterViewMode === "poster" && (
                            <motion.div
                              key="arrow-visual-right"
                              initial={{ opacity: 0 }}
                              animate={{ opacity: 1 }}
                              exit={{ opacity: 0 }}
                              transition={{ duration: 0.2, ease: "easeInOut" }}
                              className="pointer-events-none absolute inset-y-0 right-0 z-20 flex w-1/3 items-center justify-end bg-gradient-to-l from-black/70 to-transparent pr-4"
                            >
                              <ChevronRight className="h-8 w-8 text-white drop-shadow-lg" />
                            </motion.div>
                          )}
                      </AnimatePresence>
                      <AnimatePresence>
                        {pointerCardHoverEnabled &&
                          isPosterHovered &&
                          posterViewMode === "preview" && (
                            <motion.div
                              key="arrow-visual-left"
                              initial={{ opacity: 0 }}
                              animate={{ opacity: 1 }}
                              exit={{ opacity: 0 }}
                              transition={{ duration: 0.2, ease: "easeInOut" }}
                              className="pointer-events-none absolute inset-y-0 left-0 z-20 flex w-1/3 items-center justify-start bg-gradient-to-r from-black/70 to-transparent pl-4"
                            >
                              <ChevronLeft className="h-8 w-8 text-white drop-shadow-lg" />
                            </motion.div>
                          )}
                      </AnimatePresence>
                    </div>

                    {/* Barra de progreso de "Continuar viendo": SIEMPRE visible
                        (no depende del hover), integrada en el poster. % + barra
                        verde para los titulos que se estan reproduciendo. */}
                    {inProgressPct != null && (
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 hidden sm:block">
                        <div className="bg-gradient-to-t from-black/90 via-black/55 to-transparent px-3 pb-2.5 pt-9 sm:px-4 sm:pb-3">
                          <div className="mb-1.5 flex items-end justify-between gap-2">
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-black shadow-[0_2px_10px_rgba(16,185,129,0.55)]">
                              <Play className="h-2.5 w-2.5 fill-current" /> Viendo
                            </span>
                            <span className="text-lg font-black leading-none text-white drop-shadow-[0_2px_4px_rgba(0,0,0,1)] sm:text-xl">
                              {inProgressPct}
                              <span className="ml-0.5 text-xs font-bold text-emerald-300">%</span>
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-white/25 backdrop-blur-sm">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-emerald-500 shadow-[0_0_12px_rgba(16,185,129,0.9)]"
                              style={{ width: `${inProgressPct}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
                </div>

                {/* Capa CLICABLE FIJA (hermana del contexto 3D, fuera del
                    preserve-3d): no se inclina ni se mueve, así el clic del botón
                    play (centrado = eje de giro) siempre se registra. */}
                <div className="pointer-events-none absolute inset-0 z-40">
                  <StreamingHoverOverlay
                    provider={primaryStreamingProvider}
                    mode="button"
                    part="hit"
                  />

                  {/* Zonas laterales CLICABLES para alternar póster↔backdrop
                      (transparentes): la parte visible (degradado + chevron) va
                      dentro del marco, integrada; aquí solo está el área de clic,
                      fija, para que siempre registre.

                      SOLO ESCRITORIO: van tras `pointerCardHoverEnabled`
                      (`supportsHover` + viewport que no sea de tipo móvil,
                      para que el drawer embebido -- ratón sobre un viewport
                      angosto -- se comporte como táctil real), así que en
                      táctil ni se montan y la portada se queda siempre en modo
                      póster. La variante que existía para móvil (pulsar en
                      cualquier parte del póster para alternar) NO se restaura
                      a propósito. */}
                  {pointerCardHoverEnabled &&
                    isPosterHovered &&
                    posterViewMode === "poster" && (
                      <div
                        role="button"
                        tabIndex={0}
                        aria-label="Ver imagen de fondo"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCyclePoster();
                        }}
                        className="pointer-events-auto absolute inset-y-0 right-0 z-20 w-1/3 cursor-pointer"
                      />
                    )}

                  {pointerCardHoverEnabled &&
                    isPosterHovered &&
                    posterViewMode === "preview" && (
                      <div
                        role="button"
                        tabIndex={0}
                        aria-label="Ver póster"
                        title="Ver póster"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCyclePoster();
                        }}
                        className="pointer-events-auto absolute inset-y-0 left-0 z-20 w-1/3 cursor-pointer"
                      />
                    )}
                </div>
              </div>
            </motion.div>

            {/* MÓVIL: el indicador conserva el mismo estado y estilo que la
                versión integrada en el póster de escritorio, pero vive debajo
                de la tarjeta, ocupando el lugar donde arrancaría la fila de
                acciones. El póster/logo NO se redimensionan por su presencia
                (ver `--details-mobile-poster-height` más arriba): al insertarse
                aquí, empuja la fila de acciones hacia abajo en flujo normal,
                hasta quedar detrás del navbar inferior flotante, que la cubre.
                Sin márgenes propios: con el `gap-5` de la columna y su
                `-top-2` queda a MOBILE_HERO_FIT_GAP_PX (20px) del logo y de
                los botones, el mismo hueco que hay entre botones, marcador y
                navbar. La portada (`fitCover`) cede el alto que ocupa. */}
            {/* ENTRADA: la misma que los botones y con su misma condición,
                así que a la vez (ver `.sv-mobile-progress-reveal`): la subida
                de la fila aquí y el rebote del primer botón en el hijo. Hasta
                que ellos se muestran
                —portada pintada y progreso comprobado— queda invisible PERO
                en el flujo, para que la portada (`fitCover`) no cambie de
                alto al aparecer. */}
            {inProgressPct != null && (
              <div
                className={`pointer-events-none relative -top-2 w-full px-4 sm:hidden ${
                  detailsEntryReady && currentLowLoaded && inProgressChecked
                    ? "sv-mobile-progress-reveal"
                    : "invisible"
                }`}
              >
                {/* MISMO ANCHO QUE EL NAVBAR INFERIOR: su misma fórmula
                    (`min(100vw - 3rem, 21.5rem)`, centrada), para que la barra
                    y el navbar queden alineados en cualquier móvil. */}
                <div className="mx-auto w-[min(calc(100vw_-_3rem),21.5rem)]">
                  <div className="mb-1.5 flex items-end justify-between gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-black shadow-[0_2px_10px_rgba(16,185,129,0.55)]">
                      <Play className="h-2.5 w-2.5 fill-current" /> Viendo
                    </span>
                    <span className="text-lg font-black leading-none text-white drop-shadow-[0_2px_4px_rgba(0,0,0,1)]">
                      {inProgressPct}
                      <span className="ml-0.5 text-xs font-bold text-emerald-300">%</span>
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-white/25 backdrop-blur-sm">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-emerald-500 shadow-[0_0_12px_rgba(16,185,129,0.9)]"
                      style={{ width: `${inProgressPct}%` }}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Reserva estable desde SSR: logos de 44px + 8px de padding.
                También sin plataformas, esta fila conserva su altura y el gap
                de la columna para que el menú no se desplace al cargar.
                En móvil las plataformas se consultan desde su botón de acción. */}
            <StaggerContainer
              className="hidden h-[3.25rem] w-full shrink-0 flex-row flex-nowrap items-center justify-center gap-3 px-1 py-1 sm:flex"
              staggerDelay={0.05}
            >
              {/* Los enlaces aparecen dentro del espacio ya reservado. */}
              <div className="flex flex-row flex-nowrap items-center gap-2">
                {/* Los cines van primero, con su logo como en el modal de
                    plataformas; caben seis logos en el ancho de la portada. */}
                {platformModalItems.slice(0, 6).map((provider, index) => (
                  <motion.a
                    key={provider.key ?? `${provider.title}-${index}`}
                    href={provider.href}
                    initial={
                      detailsRestored ? false : { opacity: 0, y: 10, scale: 0.96 }
                    }
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{
                      duration: 0.28,
                      delay: 0.03 + index * 0.04,
                      ease: [0.22, 1, 0.36, 1],
                    }}
                    target={provider.target}
                    rel={provider.rel}
                    aria-label={provider.title}
                    className="group/provider relative flex-shrink-0 cursor-pointer transform transition-transform hover:z-10 hover:scale-110 hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-yellow-400"
                  >
                    <StreamingProviderLogo
                      provider={provider}
                      onError={(e) => {
                        e.currentTarget.style.visibility = "hidden";
                      }}
                    />
                    <div className="pointer-events-none absolute top-full mt-2 left-1/2 z-[100] -translate-x-1/2 scale-95 whitespace-nowrap rounded-lg border border-white/10 bg-black/90 px-2.5 py-1 text-[10px] font-bold text-white opacity-0 shadow-xl transition-all duration-200 ease-out group-hover/provider:scale-100 group-hover/provider:opacity-100 group-hover/provider:delay-[2000ms]">
                      {provider.detail
                        ? `${provider.title} · ${provider.detail}`
                        : provider.subtitle || provider.title}
                    </div>
                  </motion.a>
                ))}
              </div>

            </StaggerContainer>
          </div>

          {/* --- COLUMNA DERECHA: INFO (sin tabs cuando es backdrop) --- */}
          <div
            ref={infoColumnRef}
            data-details-transition-part="info"
            className={`flex-1 flex flex-col min-w-0 w-full ${
              isBackdropPoster ? "" : ""
            }`}
          >
            <div
              ref={sharedGlassLayerRef}
              aria-hidden="true"
              className="sv-shared-glass-layer"
              style={{ backdropFilter: SHARED_GLASS_FULL_FILTER }}
            />
            <div
              ref={sharedChipGlassLayerRef}
              aria-hidden="true"
              className="sv-shared-glass-layer"
              style={{ backdropFilter: SHARED_CHIP_GLASS_BLUR }}
            />
            <FadeIn delay={0.06} className="hidden sm:order-none sm:mb-6 sm:flex sm:flex-col sm:items-center sm:gap-0 sm:px-1 sm:text-center md:items-start md:text-left">
              {/* En MÓVIL (&lt;640) el título va como LOGO sobre la portada (ver poster
                  card); el h1 de texto se muestra de sm: en adelante. */}
              <DetailsHeroTitle>
                {title}
              </DetailsHeroTitle>

              {headerAwardsValue && (
                <div className="order-2 mb-0 flex items-center justify-center gap-2 text-center text-xs font-bold text-emerald-300 drop-shadow-md sm:order-none sm:mb-3 sm:justify-start sm:text-left sm:text-sm">
                  <Award className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="line-clamp-1">{headerAwardsValue}</span>
                </div>
              )}

              <div className="order-1 w-full sm:order-none">
                <DetailsMetaGenresRow
                  yearIso={yearIso}
                  displayRuntimeValue={displayRuntimeValue}
                  status={data.status}
                  genres={data.genres}
                  hideGenresOnMobile
                />
              </div>
            </FadeIn>

            {/* =================================================================
                BARRA DE ACCIONES PRINCIPALES
               ================================================================= */}
            {/* Sección de botones de acción rápida: reproducir tráiler, marcar como visto,
                puntuar, agregar a favoritos, watchlist y listas, cambiar portada.
                En MÓVIL (&lt;640) van ANTES de premios/info (order-first), como en
                DetailModal; de sm: en adelante se mantiene el orden original. */}
            <div
              className={`order-1 sm:order-none sm:mx-0 sm:w-full ${
                inProgressPct != null
                  ? "mx-0 w-full"
                  : "-mx-1 w-[calc(100%+0.5rem)]"
              } ${
                // Debe coincidir EXACTAMENTE con la condición que añade
                // `sv-mobile-actions-reveal` más abajo. Si esta se hacía
                // visible solo con `inProgressChecked` (antes de que
                // `currentLowLoaded` also fuera true), los botones se
                // pintaban ya visibles y SIN animación (la clase de entrada
                // aún no estaba aplicada); al llegar `currentLowLoaded` un
                // instante después, esa clase se añadía de golpe y su
                // `animation` se disparaba desde cero sobre botones que YA
                // se veían -- efecto "aparecen sin imagen y un instante
                // después vuelven a aparecer con imagen".
                //
                // Con barra de progreso, esta fila usa el mismo revelado
                // instantáneo por scroll que el marcador y las pestañas.
                mobileActionsWaitForScroll ||
                (detailsEntryReady && currentLowLoaded && inProgressChecked)
                  ? ""
                  : "max-sm:invisible"
              }`}
            >
              {/* En MÓVIL este FadeIn no se mueve (los `!` ganan a su estilo
                  en línea): la subida de la fila va ligada a su revelado
                  (`sv-mobile-actions-rise`, abajo). Al montarse, en las
                  películas ya había terminado cuando la fila aparecía —espera a
                  /api/progress— y solo se veía la cascada; en las series se
                  veía subir en bloque. Además su `opacity` apagaba el cristal
                  de los botones mientras duraba. */}
              <FadeIn delay={0.12} className="mb-4 px-1 w-full sm:mb-6 max-sm:![transform:none] max-sm:!opacity-100">
                <div className="relative -top-2 sm:top-0">
                  <div
                    ref={setMobileActionRowNode}
                    className={
                      mobileActionsWaitForScroll
                        ? // CON BARRA DE PROGRESO: la fila no entra con la
                          // portada; espera al primer scroll y se revela en
                          // cuanto asoma sobre el navbar inferior, con la misma
                          // cascada que sin progreso (ver
                          // MOBILE_ACTIONS_REVEAL_ATTR).
                          MOBILE_ACTIONS_REVEAL_BASE
                        : detailsEntryReady && currentLowLoaded && inProgressChecked && !peekHandoffEntry
                          ? "sv-mobile-actions-reveal sv-mobile-actions-rise"
                          : ""
                    }
                    {...(mobileActionsWaitForScroll
                      ? {
                          [MOBILE_ACTIONS_REVEAL_ATTR]: "hidden",
                        }
                      : detailsEntryReady && currentLowLoaded && inProgressChecked
                        ? { [PEEK_HANDOFF_PART_ATTR]: "actions" }
                        : {})}
                    inert={
                      isMobileViewport &&
                      mobileActionsWaitForScroll
                    }
                  >
                  <DetailActionsRow
                // 4px entre círculos: el ancho recuperado se reparte entre
                // los botones para agrandarlos sin que lleguen a tocarse.
                mobileGapClass="gap-1"
                // Mismo tamaño y formato con portada vertical o backdrop: el
                // modo de imagen no cambia los botones.
                className={DETAIL_ACTION_DESKTOP_SIZE_CLASS}
                onTrailer={() => openVideo(preferredVideo)}
                trailerAvailable={!!preferredVideo}
                // Con el soundtrack sonando, el reproductor abre en la misma
                // pista.
                onSoundtrack={() => openSoundtrack(soundtrackAmbient.trackId)}
                soundtrackAvailable={!!soundtrackSearchQuery}
                soundtrackAmbient={soundtrackAmbient}
                onEpisodeRatings={
                  type === "tv"
                    ? () => setEpisodeRatingsModalOpen(true)
                    : undefined
                }
                episodeRatingsOpen={episodeRatingsModalOpen}
                trakt={{
                  connected: actionsConnected,
                  watched: watchedActionValue,
                  plays: watchedActionPlays,
                  badge: watchedActionBadge,
                  busy: !!traktBusy,
                  loading: watchedActionLoading,
                  onOpen: handleOpenTraktWatched,
                  // Película a medias en «Continuar viendo»: el botón de
                  // visionado pasa a «en curso» (reloj de arena ámbar que se
                  // llena hasta el %), igual que en la ficha del episodio.
                  continueWatchingPercent: inProgressPct,
                }}
                rate={{
                  rating: ratingActionValue,
                  max: 10,
                  loading: actionStateLoading || ratingLoading || !!traktBusy,
                  onRate: handleUnifiedRate,
                  // Media y reparto de notas de los usuarios de la app en el modal.
                  community: { type: endpointType, tmdbId: id },
                  connected:
                    authHydrated &&
                    (!!session || trakt.connected || hasBackendSession),
                  onConnect: () => {
                    window.location.href = `/login?next=${encodeURIComponent(
                      window.location.pathname + window.location.search,
                    )}`;
                  },
                }}
                favorite={favoriteActionValue}
                favoriteLoading={favoriteActionLoading}
                onToggleFavorite={toggleFavorite}
                watchlist={watchlistActionValue}
                watchlistLoading={watchlistActionLoading}
                onToggleWatchlist={toggleWatchlist}
                onAddToList={canUseLists ? openListsModal : irAlLogin}
                listBusy={listsPresenceLoading}
                listActive={listActive}
                // Listas y reseñas se muestran SIEMPRE, con o sin sesión: son
                // dos de las cosas que la app hace, y esconderlas deja la fila
                // de acciones coja y sin explicar por qué. Sin sesión, pulsar
                // lleva al login y se vuelve a esta misma ficha.
                showComments
                commentsActive={myComments.length > 0}
                onComments={
                  trakt.connected || hasBackendSession || !!session
                    ? () => setCommentModalOpen(true)
                    : irAlLogin
                }
                  />
                  </div>
                </div>
            </FadeIn>
          </div>

            {/* MÓVIL: los metadatos viven en pestañas tras el marcador, sin una
                segunda fila de plataformas/estado/premios fuera de la jerarquía
                informativa. */}
            <div className="order-3 mb-2 w-full sm:hidden">
              {/* Entra al cruzar el navbar, cuando se ve, en vez de animarse
                  oculta al montar la ficha. El hero descuenta el crecimiento
                  pendiente de las stats para no revelarla detrás del navbar.
                  Con 60ms de retardo: si se revela a la vez que la fila de
                  píldoras (un deslizamiento rápido), entra detrás de ella y no
                  en bloque con ella. */}
              <div
                className={`${MOBILE_REVEAL_BASE} ${detailsRestored || sequenceTransitionActive ? "" : `${MOBILE_SECONDARY_REVEAL_ANIMATION} max-sm:*:[animation-delay:60ms]`}`}
                {...heroRevealProps}
              >
              <DetailsInfoTabs
                key={`detailsTabMobile-${id}`}
                variant={isBackdropPoster ? "backdrop" : "normal"}
                layoutId="detailsTabMobile"
                mobileLayout
                enableMobileTabSwipe
                mediaType={type}
                originalTitle={
                  type === "movie" ? data.original_title : data.original_name
                }
                formatValue={
                  type === "movie"
                    ? displayRuntimeValue || "—"
                    : seasonEpisodeValue || "—"
                }
                durationValue={
                  type === "tv" ? episodeRuntimeFormatValue || "—" : null
                }
                releaseDateValue={releaseDateValue}
                lastAirDateValue={lastAirDateValue}
                status={data.status}
                budgetValue={budgetValue}
                revenueValue={revenueValue}
                director={movieDirector}
                creators={createdByNames}
                network={network}
                productionText={production}
                tagline={data.tagline}
                overview={data.overview}
                synopsisAlignLeft
                awardsValue={headerAwardsValue}
                showAwardsTab={false}
                genres={data.genres}
                platforms={platformItems}
                showPlatformsTab={false}
              />
              </div>
            </div>

            {/* =================================================================
                PANEL DE PUNTUACIONES Y ESTADÍSTICAS
               ================================================================= */}
            {/* Tarjeta compacta que muestra los ratings de diferentes plataformas
                (TMDb, Trakt, IMDb, Rotten Tomatoes, Metacritic) y estadísticas
                de visualización (watchers, plays, lists, favorited) */}
              {/* Panel de puntuaciones + barra de acciones (ratings, enlaces
                  externos y compartir) + estadísticas. Componente presentacional
                  compartido con DetailModal para que se vean IDÉNTICOS. */}
            <div
              // Teléfono: 12px hasta el menú de pestañas, los mismos que hay
              // entre el marcador y su fila de botones. En teléfono sin la
              // entrada `sv-details-entry`: el marcador entra con los botones
              // (abajo) y la cabecera lo mide, y un `transform` en un ancestro
              // a medio animar falseaba esa medida.
              className={`${detailsEntryReady ? "sv-details-entry" : ""} sv-details-entry--scoreboard max-sm:![animation:none] order-2 sm:order-none mb-3 ${isBackdropPoster ? "sm:mb-0" : "sm:mb-6"}`}
            >
              <div
                ref={heroScoreboardRef}
                // MÓVIL: el marcador de las listas, colecciones y temporadas.
                // Centrado entre los botones y el navbar inferior
                // (`--mobile-scoreboard-shift`, ver details/MobileDetailsHero):
                // completo si cabe y, si no, solo las puntuaciones, con la
                // barra de stats revelada al hacer scroll ('compact'). Entra
                // justo después de los botones, cuando la portada está lista.
                //
                // Con barra de progreso («Viendo») los botones esperan al
                // scroll y el marcador también: aparece al pasar el navbar
                // inferior, con la animación del panel (el cristal) al
                // revelarse.
                //
                // Sin márgenes propios salvo el del centrado: se mide su alto.
                className={`max-sm:mt-[var(--mobile-scoreboard-shift,0px)] ${
                  mobileScoreboardMode === "compact" ? MOBILE_STATS_REVEAL_BASE : ""
                } ${
                  mobileScoreboardWaitsForScroll
                    ? `${MOBILE_REVEAL_BASE} ${detailsRestored ? "" : MOBILE_SCOREBOARD_REVEAL_ANIMATION}`
                    : !(mobileHeroCoverReady && inProgressChecked)
                      ? "max-sm:invisible"
                      : detailsRestored || sequenceTransitionActive || peekHandoffEntry
                        ? ""
                        : `${MOBILE_SCOREBOARD_ENTRY_ANIMATION} max-sm:*:[animation-duration:280ms]`
                }`}
                {...(mobileScoreboardMode === "compact" ? heroStatsRevealProps : {})}
                {...(mobileScoreboardWaitsForScroll ? heroRevealProps : {})}
                {...(!mobileScoreboardWaitsForScroll && mobileHeroCoverReady && inProgressChecked
                  ? { [PEEK_HANDOFF_PART_ATTR]: "scoreboard" }
                  : null)}
              >
                {/* Ficha normal (portada vertical), escritorio: Enlaces y
                    Compartir salen del marcador y van a su derecha como dos
                    bloques propios con el alto del panel. El marcador se acorta
                    lo que ocupan. Con portada backdrop siguen dentro. */}
                <div className={isBackdropPoster ? "contents" : "sv-score-row sm:flex sm:items-stretch sm:gap-3"}>
                <DetailsScoreboardPanel
                className={isBackdropPoster ? "" : "sm:min-w-0 sm:flex-1"}
                // Móvil: solo puntuaciones y stats, centradas y a todo el ancho
                // como en la imagen compartible; las acciones van debajo.
                mobileScoresOnly
                compactStatsTrailing={isBackdropPoster}
                narrowStatLabels={!isBackdropPoster}
                shareIconOnly={isBackdropPoster}
                fitAllScores={isBackdropPoster}
                loading={tScoreboard.loading}
                tmdb={scoreboardTmdb}
                trakt={scoreboardTrakt}
                traktPublic={null}
                imdb={scoreboardImdb}
                rt={scoreboardRt}
                mc={scoreboardMc}
                lb={scoreboardLb}
                // Móvil: las puntuaciones que eligió el usuario en Ajustes.
                phoneScores={phoneScores}
                externalLinks={isBackdropPoster ? scoreboardExternalLinks : null}
                externalLinksWikipedia={wikipediaQuery}
                onMoreLinks={isBackdropPoster ? () => setExternalLinksOpen(true) : undefined}
                onMorePlatforms={() => setPlatformsOpen(true)}
                onActivity={
                  showFollowingActivity && isBackdropPoster
                    ? () => setFollowingOpen(true)
                    : undefined
                }
                externalLinksMenuOnly
                share={
                  isBackdropPoster
                    ? {
                        title,
                        text: `Echa un vistazo a ${title} en The Show Verse`,
                        card: shareCard,
                        story: shareStory,
                      }
                    : null
                }
                stats={tScoreboard?.stats}
                // La actividad de quienes sigues ya no va en la fila de stats:
                // con portada backdrop es un botón redondo junto a «…» y
                // Compartir (`onActivity`); con portada vertical, su propio
                // bloque junto a Enlaces y Compartir (más abajo).
                />
                {!isBackdropPoster && (
                  <TilesLayoutFlip layoutKey={showActivityTile ? 4 : 3} className={`sv-score-tiles hidden sm:flex sm:shrink-0 sm:flex-col ${showActivityTile ? "sm:gap-2" : "sm:gap-3"} xl:flex-row xl:gap-2`}>
                    {/* Actividad: solo si alguien a quien sigues ha tocado
                        el título; abre el mismo modal que los avatares. */}
                    {showActivityTile && (
                      <ScoreboardTile
                        icon={UsersRound}
                        label="Actividad"
                        onClick={openFollowingActivity}
                        aria-haspopup="dialog"
                        aria-label="Ver la actividad de quienes sigues"
                      />
                    )}
                    <ScoreboardTile
                      icon={Link2}
                      label="Enlaces"
                      onClick={() => setExternalLinksOpen(true)}
                      aria-haspopup="dialog"
                      aria-label="Abrir enlaces externos"
                    />
                    <ActionShareButton
                      variant="tile"
                      title={title}
                      text={`Echa un vistazo a ${title} en The Show Verse`}
                      card={shareCard}
                      story={shareStory}
                    />
                  </TilesLayoutFlip>
                )}
                </div>
              </div>
              <span
                ref={heroSecondaryTriggerRef}
                data-details-mobile-secondary-trigger
                aria-hidden="true"
                className="block h-px sm:hidden"
              />
              {/* Teléfono: Plataformas, Actividad (si tus amigos han tocado
                  el título), Enlaces y Compartir en una fila de iconos bajo
                  el marcador. Cada uno abre su modal. Se revela con el scroll
                  al pasar el navbar inferior, como en las temporadas: sube la
                  fila y sus píldoras entran en cascada, como los botones de la
                  portada (`.sv-mobile-pill-cascade` en globals.css). */}
              <div className={`mt-3 sm:hidden ${MOBILE_REVEAL_BASE} ${detailsRestored || sequenceTransitionActive ? "" : `${MOBILE_SECONDARY_REVEAL_ANIMATION} sv-mobile-pill-cascade`}`} {...heroRevealProps}>
                <TilesLayoutFlip layoutKey={showActivityTile ? 4 : 3} className="flex gap-3 [&>*]:flex-1">
                  <ScoreboardPill
                    iconOnly
                    icon={MonitorPlay}
                    label="Plataformas"
                    onClick={() => setPlatformsOpen(true)}
                    aria-haspopup="dialog"
                    aria-label="Abrir plataformas disponibles"
                  />
                  {showActivityTile ? (
                    <ScoreboardPill
                      iconOnly
                      icon={UsersRound}
                      label="Actividad"
                      onClick={openFollowingActivity}
                      aria-haspopup="dialog"
                      aria-label="Ver la actividad de tus amigos"
                    />
                  ) : null}
                  <ScoreboardPill
                    iconOnly
                    icon={Link2}
                    label="Enlaces"
                    onClick={() => setExternalLinksOpen(true)}
                    aria-haspopup="dialog"
                    aria-label="Abrir enlaces externos"
                  />
                  <ActionShareButton
                    variant="pill"
                    iconOnly
                    title={title}
                    text={`Echa un vistazo a ${title} en The Show Verse`}
                    card={shareCard}
                    story={shareStory}
                  />
                </TilesLayoutFlip>
              </div>
            </div>

            {/* =================================================================
                CONTENEDOR DE TABS Y CONTENIDO - Información detallada
               ================================================================= */}
            {/* Sistema de tabs para mostrar información adicional: Detalles, Producción y Sinopsis */}
            {/* Solo visible cuando NO estamos en modo backdrop (en ese modo se muestra más abajo) */}
            {!isBackdropPoster && (
              <div className={`${detailsEntryReady && !posterModeToggled ? "sv-details-entry" : ""} sv-details-entry--tabs hidden sm:order-none sm:block`}>
                <div>
                  {/* Sección de pestañas compartida con DetailModal (misma tarjetas).
                      variant="normal": Presupuesto/Recaudación/Canal con fallback "—"
                      y tagline con comillas tipográficas. */}
                  <DetailsInfoTabs
                    key={id}
                    variant="normal"
                    layoutId="detailsTabInline"
                    mediaType={type}
                    originalTitle={
                      type === "movie"
                        ? data.original_title
                        : data.original_name
                    }
                    formatValue={
                      type === "tv" ? episodeRuntimeFormatValue || "—" : "—"
                    }
                    releaseDateValue={releaseDateValue}
                    status={data.status}
                    lastAirDateValue={lastAirDateValue}
                    budgetValue={budgetValue}
                    revenueValue={revenueValue}
                    director={movieDirector}
                    creators={createdByNames}
                    network={network}
                    productionText={production}
                    tagline={data.tagline}
                    overview={data.overview}
                    synopsisAlignLeft
                    awards={extras.awards}
                    awardItems={awardItems}
                    showAwardsTab={false}
                    genres={data.genres}
                  />
                </div>
              </div>
            )}
          </div>
        </motion.div>

        {/* Tabs y contenido debajo de la tarjeta (solo cuando es backdrop) */}
        {/* Capa propia en Anterior/Siguiente («tabs»): fuera de «info», sin
            marca no salía con el resto y se quedaba a la vista. */}
        {isBackdropPoster && (
          <div data-details-transition-part="tabs" className={`${detailsEntryReady && !posterModeToggled ? "sv-details-entry" : ""} sv-details-entry--tabs mt-8 hidden w-full sm:block lg:mt-6`}>
            {/* Sección de pestañas compartida con DetailModal (mismas tarjetas).
                variant="backdrop": Presupuesto/Recaudación/Canal solo si hay valor
                y tagline con comillas rectas. */}
            <div>
              <DetailsInfoTabs
              key={id}
              variant="backdrop"
              layoutId="detailsTabBackdrop"
              mediaType={type}
              originalTitle={
                type === "movie" ? data.original_title : data.original_name
              }
              formatValue={
                type === "tv" ? episodeRuntimeFormatValue || "—" : "—"
              }
              releaseDateValue={releaseDateValue}
              status={data.status}
              lastAirDateValue={lastAirDateValue}
              budgetValue={budgetValue}
              revenueValue={revenueValue}
              director={movieDirector}
              creators={createdByNames}
              network={network}
              productionText={production}
              tagline={data.tagline}
              overview={data.overview}
              synopsisAlignLeft
              awards={extras.awards}
              awardItems={awardItems}
              showAwardsTab={false}
              genres={data.genres}
            />
          </div>
        </div>
      )}

        {/* =================================================================
            MENÚ DE NAVEGACIÓN STICKY Y SECCIONES DE CONTENIDO
           ================================================================= */}
        {/* Sistema de navegación por secciones con detección de scroll */}
        {/* Incluye: Media, Actores, Recomendaciones, Comentarios, etc. */}
        {/* Capa propia en la transición Anterior/Siguiente. Sin nombre quedaba
            en la capa de la página, que el navegador pinta DEBAJO del fondo
            (capa con nombre y opaca): el menú de secciones y el Reparto
            desaparecían durante la animación y aparecían de golpe al final. */}
        <div data-details-transition-part="content" className="mt-2 sm:mt-10">
          {/* Menú de navegación sticky que se queda fijo debajo del navbar al hacer scroll */}
          <div
            ref={menuStickyRef}
            className="sticky z-30 py-2"
            style={{
              top: STICKY_TOP,
              willChange: "transform",
              backfaceVisibility: "hidden",
            }}
          >
            <div
              className={`${MOBILE_REVEAL_BASE} ${detailsRestored || sequenceTransitionActive ? "" : MOBILE_SECONDARY_REVEAL_ANIMATION}`}
              {...heroRevealProps}
            >
              <StickySectionMenu
                store={activeSectionStore}
                items={sectionItems}
                onChange={onSectionMenuChange}
              />
            </div>
            {/* Anterior / siguiente de la lista de origen: flechas a los lados
                del menú, fuera de la columna. Van dentro de este contenedor
                sticky para acompañar al menú al hacer scroll. Fuera del flujo,
                no mueven nada; solo existen al venir de una página personal. */}
            <DetailsSequenceNav />
          </div>

          {/* =================================================================
              CONTENEDOR DE TODAS LAS SECCIONES
             ================================================================= */}
          {/* Todas las secciones se muestran en orden sin ocultarse */}
          {/* Cada sección se registra para el sistema de detección de scroll */}
          <div className="sv-trim-end mt-14 space-y-14">
            {belowHeroReady && (
            <>
            {/* =================================================================
            SECCIÓN: TEMPORADAS (solo para series)
           ================================================================= */}
            {/* Muestra las temporadas disponibles de la serie con información resumida */}
            {type === "tv" && (
              <section
                id="section-seasons"
                ref={registerSection("seasons")}
              >
                <AnimatedSection delay={0.04}>
                  {/* Vista de tarjetas (máx. dos filas + «Ver más») o de
                      pósters en fila: la elige y la guarda la propia sección. */}
                  <SeasonsSection
                    items={seasonCardItems}
                    loading={tSeasons.loading}
                    isMobile={isMobileViewport}
                    onOpenAll={sectionSheetOpener("seasons")}
                  />
                </AnimatedSection>
              </section>
            )}

            <section
              id="section-cast"
              ref={registerSection("cast")}
            >
              <AnimatedSection delay={0.04}>
                {/* === REPARTO PRINCIPAL (Cast) === */}
                {!castSectionLoading &&
                  castDataForUI &&
                  castDataForUI.length > 0 && (
                    <section className="mb-16 group/section">
                      <SectionTitle
                        title="Reparto Principal"
                        icon={Users}
                        onOpen={sectionSheetOpener("cast")}
                      />
                      <DetailsArrowCarousel
                        spaceBetween={12}
                        slidesPerView={3}
                        breakpoints={{
                          500: { slidesPerView: 3, spaceBetween: 14 },
                          768: { slidesPerView: 4, spaceBetween: 16 },
                          1024: { slidesPerView: 5, spaceBetween: 18 },
                          1280: { slidesPerView: 6, spaceBetween: 20 },
                        }}
                        className="pb-8 !overflow-visible"
                      >
                        {castDataForUI.slice(0, 20).map((actor, actorIndex) => (
                          <SwiperSlide key={actor.id}>
                            <Link
                              href={`/details/person/${actor.id}`}
                              className="block group relative bg-zinc-900 rounded-card overflow-hidden shadow-md lg:hover:shadow-yellow-900/20 transition-all duration-300"
                            >
                              <div className="aspect-[2/3] overflow-hidden relative">
                                {actor.profile_path ? (
                                  <OptimizedImage
                                    src={`https://image.tmdb.org/t/p/w342${actor.profile_path}`}
                                    alt={actor.name}
                                    {...detailsRowImageLoading(actorIndex)}
                                    className="w-full h-full object-cover transition-transform duration-500 ease-out sv-crisp-zoom [--sv-zoom:1.1] group-hover:scale-100 grayscale-[15%] group-hover:grayscale-0"
                                  />
                                ) : (
                                  <div className="w-full h-full bg-neutral-800 flex items-center justify-center text-neutral-500 transition-colors duration-500 group-hover:bg-neutral-700">
                                    <UsersIconComponent size={40} />
                                  </div>
                                )}

                                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/10 to-transparent opacity-80 transition-opacity duration-500 group-hover:opacity-100" />

                                <div className="absolute bottom-0 left-0 right-0 p-3 pb-4 transition-transform duration-500 ease-out translate-y-2 group-hover:translate-y-0">
                                  <p className="text-white font-extrabold text-xs sm:text-sm leading-tight line-clamp-1 drop-shadow-sm">
                                    {actor.name}
                                  </p>
                                  <p className="mt-0.5 text-zinc-300 group-hover:text-yellow-400 text-[10px] sm:text-xs font-semibold leading-tight line-clamp-1 transition-colors duration-300 drop-shadow-sm">
                                    {actor.character}
                                  </p>
                                </div>
                              </div>
                            </Link>
                          </SwiperSlide>
                        ))}
                      </DetailsArrowCarousel>
                    </section>
                  )}
              </AnimatedSection>
            </section>

            <section id="section-recs" ref={registerSection("recs")}>
              <AnimatedSection delay={0.04}>
                {/* === RECOMENDACIONES === */}
                {canRenderRecommendations &&
                  recommendations &&
                  recommendations.length > 0 && (
                    <section className="mb-16 group/section">
                      <SectionTitle
                        title="Recomendaciones"
                        onOpen={sectionSheetOpener("recs")}
                        icon={MonitorPlay}
                      />

                      <DetailsArrowCarousel
                        spaceBetween={12}
                        slidesPerView={3}
                        breakpoints={{
                          500: { slidesPerView: 3, spaceBetween: 14 },
                          768: { slidesPerView: 4, spaceBetween: 16 },
                          1024: { slidesPerView: 5, spaceBetween: 18 },
                          1280: { slidesPerView: 6, spaceBetween: 20 },
                        }}
                        className="pb-8 !overflow-visible"
                      >
                        {ladderRecommendations.slice(0, RECOMMENDATIONS_ROW_LIMIT).map((rec, recIndex) => {
                          const recTitle = rec.title || rec.name;
                          const recType =
                            rec.media_type === "movie" ||
                            rec.media_type === "tv"
                              ? rec.media_type
                              : type === "tv"
                                ? "tv"
                                : "movie";
                          const recAccountState =
                            recAccountStates[`${recType}:${rec.id}`] || null;
                          const recViewerState =
                            recommendationViewerStates[
                              titleStateKey({
                                tmdbId: rec.id,
                                mediaType: recType,
                              })
                            ] || null;
                          const recIsFavorite = Boolean(
                            recViewerState?.favorite || recAccountState?.favorite,
                          );
                          const recIsWatchlist = Boolean(
                            recViewerState?.watchlist || recAccountState?.watchlist,
                          );
                          const recRating =
                            recViewerState?.rating ?? recAccountState?.rating;
                          const recUserRating =
                            typeof recRating === "number" &&
                            Number.isFinite(recRating) &&
                            recRating > 0
                              ? recRating
                              : null;
                          const recImdbRating =
                            recImdbRatings[`${recType}:${rec.id}`] ?? null;
                          const prefetchRecommendationHoverData = () => {
                            void prefetchRecAccountState(rec);
                            if (!recIsFavorite) {
                              void prefetchRecImdbRating(rec, recType);
                            }
                          };

                          // En móvil, deshabilitar hover para mostrar solo las imágenes
                          const enableHover =
                            supportsHover && !isMobileViewport;
                          const recCardClass = enableHover
                            ? "block group relative bg-zinc-900 rounded-card overflow-hidden shadow-md lg:hover:shadow-yellow-900/20 transition-all duration-300"
                            : "block relative bg-zinc-900 rounded-card overflow-hidden shadow-md";
                          const recImageClass = enableHover
                            ? "w-full h-full object-cover transition-transform duration-500 ease-out sv-crisp-zoom [--sv-zoom:1.1] group-hover:scale-100"
                            : "w-full h-full object-cover";

                          return (
                            <SwiperSlide key={rec.id}>
                              <Link
                                href={`/details/${rec.media_type || type}/${rec.id}`}
                                className={recCardClass}
                                onMouseEnter={
                                  enableHover
                                    ? prefetchRecommendationHoverData
                                    : undefined
                                }
                                onFocus={
                                  enableHover
                                    ? prefetchRecommendationHoverData
                                    : undefined
                                }
                              >
                                <div className="aspect-[2/3] overflow-hidden relative">
                                  {/* Mientras llega el de la escalera de
                                      idioma, solo el fondo de la tarjeta. */}
                                  {rec._englishPosterPending ? null : (
                                    <CardPosterImage
                                      type={rec.media_type || type}
                                      id={rec.id}
                                      path={rec.poster_path}
                                      placeholder="/placeholder.png"
                                      alt={recTitle}
                                      {...detailsRowImageLoading(recIndex)}
                                      decoding="async"
                                      sizes={DETAILS_POSTER_ROW_SIZES}
                                      className={recImageClass}
                                    />
                                  )}
                                  {/* Solo con ratón: es cristal
                                      (backdrop-filter) y, aunque esté
                                      invisible, cada tarjeta sería una capa
                                      más que recomponer en cada fotograma del
                                      deslizamiento táctil (tablet). */}
                                  {enableHover && (
                                  <RecommendationHoverIndicator
                                    favorite={recIsFavorite}
                                    watchlist={recIsWatchlist}
                                    userRating={recUserRating}
                                    tmdbRating={rec.vote_average}
                                    imdbRating={recImdbRating}
                                  />
                                  )}
                                </div>
                              </Link>
                            </SwiperSlide>
                          );
                        })}
                      </DetailsArrowCarousel>
                    </section>
                  )}
              </AnimatedSection>
            </section>

            {canRenderCollection && (
              <section
                id="section-collection"
                ref={registerSection("collection")}
              >
                <AnimatedSection
                  delay={0.04}
                >
                  {/* --- COLECCIÓN --- */}
                  <section className="mb-10 group/section">
                    {/* El título abre la vista lateral con la colección
                        entera; desde ella se abre también su página. */}
                    <SectionTitle
                      title="Colección"
                      icon={Layers}
                      onOpen={sectionSheetOpener("collection")}
                    />

                    {collectionLoading ? (
                      <div className="mt-3 sm:mt-4 text-sm text-zinc-400">
                        Cargando colección…
                      </div>
                    ) : collectionData?.items?.length ? (
                      <DetailsArrowCarousel
                        spaceBetween={12}
                        slidesPerView={3}
                        breakpoints={{
                          500: { slidesPerView: 3, spaceBetween: 14 },
                          768: { slidesPerView: 4, spaceBetween: 16 },
                          1024: { slidesPerView: 5, spaceBetween: 18 },
                          1280: { slidesPerView: 6, spaceBetween: 20 },
                        }}
                        className="pb-8"
                      >
                        {ladderCollectionItems.map((m, colIndex) => {
                          const colAccountState =
                            recAccountStates[`movie:${m.id}`] || null;
                          const colViewerState =
                            collectionViewerStates[
                              titleStateKey({ tmdbId: m.id, mediaType: "movie" })
                            ] || null;
                          const colIsFavorite = Boolean(
                            colViewerState?.favorite || colAccountState?.favorite,
                          );
                          const colIsWatchlist = Boolean(
                            colViewerState?.watchlist || colAccountState?.watchlist,
                          );
                          const colRating =
                            colViewerState?.rating ?? colAccountState?.rating;
                          const colUserRating =
                            typeof colRating === "number" &&
                            Number.isFinite(colRating) &&
                            colRating > 0
                              ? colRating
                              : null;
                          const colImdbRating =
                            recImdbRatings[`movie:${m.id}`] ?? null;
                          const prefetchCollectionHoverData = () => {
                            void prefetchRecAccountState(m);
                            if (!colIsFavorite) {
                              void prefetchRecImdbRating(m, "movie");
                            }
                          };
                          const enableHover =
                            supportsHover && !isMobileViewport;
                          const colCardClass = enableHover
                            ? "block group relative bg-zinc-900 rounded-card overflow-hidden shadow-md lg:hover:shadow-yellow-900/20 transition-all duration-300"
                            : "block relative bg-zinc-900 rounded-card overflow-hidden shadow-md";
                          const colImageClass = enableHover
                            ? "w-full h-full object-cover transition-transform duration-500 ease-out sv-crisp-zoom [--sv-zoom:1.1] group-hover:scale-100"
                            : "w-full h-full object-cover";

                          return (
                            <SwiperSlide key={m.id}>
                              <Link
                                href={`/details/movie/${m.id}`}
                                className={colCardClass}
                                aria-label={m.title}
                                onMouseEnter={
                                  enableHover
                                    ? prefetchCollectionHoverData
                                    : undefined
                                }
                                onFocus={
                                  enableHover
                                    ? prefetchCollectionHoverData
                                    : undefined
                                }
                              >
                                <div className="aspect-[2/3] overflow-hidden relative">
                                  {m.poster_path ? (
                                    <CardPosterImage
                                      type="movie"
                                      id={m.id}
                                      path={m.poster_path}
                                      sizes={DETAILS_POSTER_ROW_SIZES}
                                      alt={m.title}
                                      className={colImageClass}
                                      {...detailsRowImageLoading(colIndex)}
                                      decoding="async"
                                    />
                                  ) : m._englishPosterPending ? null : (
                                    <div className="w-full h-full bg-neutral-700 flex items-center justify-center text-neutral-500">
                                      <ImageOff className="w-10 h-10 opacity-60" />
                                    </div>
                                  )}

                                  {enableHover && (
                                  <RecommendationHoverIndicator
                                    favorite={colIsFavorite}
                                    watchlist={colIsWatchlist}
                                    userRating={colUserRating}
                                    tmdbRating={m.vote_average}
                                    imdbRating={colImdbRating}
                                  />
                                  )}
                                </div>
                              </Link>
                            </SwiperSlide>
                          );
                        })}
                      </DetailsArrowCarousel>
                    ) : (
                      <div className="mt-3 sm:mt-4 text-sm text-zinc-400">
                        No hay datos de colección.
                      </div>
                    )}
                  </section>
                </AnimatedSection>
              </section>
            )}

            {/* SECCIÓN: PREMIOS. Va después de Reparto → Recomendaciones →
                Colección. Se había eliminado su render (el commit db0a685) pero
                se dejaron intactos los datos (awardItems), los helpers y el
                componente AwardCard, así que aquí solo se restaura el JSX.
                Gate: mismos flags progresivos que el resto (aparece cuando la
                Colección ya resolvió) + que existan premios que mostrar. */}
            {canRenderLowerPrioritySections && awardItems.length > 0 && (
              <section id="section-awards" ref={registerSection("awards")}>
                <AnimatedSection delay={0.04}>
                  <section className="mb-16 group/section">
                    <SectionTitle
                      title="Premios"
                      icon={Trophy}
                      onOpen={sectionSheetOpener("awards")}
                    />

                    <DetailsArrowCarousel
                      spaceBetween={12}
                      slidesPerView={3}
                      breakpoints={{
                        500: { slidesPerView: 3, spaceBetween: 14 },
                        768: { slidesPerView: 4, spaceBetween: 16 },
                        1024: { slidesPerView: 5, spaceBetween: 18 },
                        1280: { slidesPerView: 6, spaceBetween: 20 },
                      }}
                      className="pb-8 !overflow-visible"
                    >
                      {awardItems.map((award, index) => {
                        const previous = awardItems[index - 1] || null;
                        const startsNominations =
                          award?.result === "nominee" &&
                          previous?.result === "winner";

                        return (
                          <SwiperSlide key={award.id}>
                            <div
                              className={
                                startsNominations
                                  ? "relative before:absolute before:-left-2.5 before:top-3 before:bottom-3 before:w-px before:bg-white/10"
                                  : ""
                              }
                            >
                              <AwardCard
                                item={award}
                                enableHover={pointerCardHoverEnabled}
                              />
                            </div>
                          </SwiperSlide>
                        );
                      })}
                    </DetailsArrowCarousel>
                  </section>
                </AnimatedSection>
              </section>
            )}

            {canRenderLowerPrioritySections && (
              <>
                {/* =================================================================
                    SECCIÓN: MEDIA (Portadas y Fondos)
                   ================================================================= */}
                <section id="section-media" ref={registerSection("media")}>
                  <AnimatedSection
                    delay={0.04}
                  >
                    {/* Galería de imágenes: pósters, backdrops y fondos del contenido */}
                    {(type === "movie" || type === "tv") && (
                      <section
                        className="mb-16 group/section"
                        ref={artworkControlsWrapRef}
                      >
                        {/* ========== Header de la Sección de Media ========== */}
                        {/* Incluye título y controles (tabs y filtros) */}
                        <div className="flex items-start justify-between gap-3 w-full">
                          {/* Título de la sección - Alineado a la izquierda */}
                          <SectionTitle
                            title="Portadas y fondos"
                            onOpen={sectionSheetOpener("images")}
                            icon={ImageIcon}
                            className="!mb-5 sm:!mb-8 !w-auto flex-1 min-w-0 pr-4 sm:pr-6"
                          />

                          {/* ========== Controles de Filtrado ========== */}
                          {/* Desktop: Tabs + Filtros en línea | Móvil: Botón que abre modal */}
                          <div className="self-start shrink-0 flex items-center gap-2 sm:gap-3 h-10 md:h-11">
                            {/* VERSIÓN DESKTOP: Tabs y filtros visibles */}
                            <div
                              ref={artworkControlsBarRef}
                              className="relative hidden sm:flex items-center gap-3 flex-wrap justify-end h-10 md:h-11"
                            >
                              {/* Tabs de tipo de imagen: Portada, Backdrop (con idioma:
                                  portada en modo backdrop y tarjetas backdrop), Fondo y
                                  Logo. «Vista previa» (el backdrop de DetailModal) se
                                  edita desde el botón Editar del propio DetailModal. */}
                              <div
                                ref={setArtworkTabsNode}
                                data-flip-id="tabs"
                                className="relative flex isolate transform-gpu items-center rounded-2xl p-1 w-fit h-10 md:h-11 bg-black/20 bg-gradient-to-br from-white/10 via-white/5 to-black/40 backdrop-blur-[50px] shadow-[0_10px_30px_-10px_rgba(0,0,0,0.5)]"
                              >
                                {/* Pastilla de la pestaña activa: se desliza
                                    (`placeTabPill`), solo transform y ancho. */}
                                <span
                                  ref={artworkTabPillRef}
                                  aria-hidden="true"
                                  className="pointer-events-none absolute left-0 top-1 bottom-1 rounded-xl bg-white/10 shadow-md opacity-0 transition-[transform,width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                                />
                                {["posters", "cardBackdrops", "background", "logos"].map(
                                  (tab) => (
                                    <button
                                      key={tab}
                                      type="button"
                                      data-artwork-tab={tab}
                                      aria-pressed={activeImagesTab === tab}
                                      onClick={() => selectArtworkTab(tab)}
                                      className={`relative h-8 md:h-9 px-3 rounded-xl text-xs font-semibold transition-colors duration-300
              ${
                activeImagesTab === tab
                  ? "text-white"
                  : "text-zinc-400 hover:text-white hover:bg-white/5"
              }`}
                                      style={{
                                        WebkitTapHighlightColor: "transparent",
                                      }}
                                    >
                                      {tab === "posters"
                                        ? "Portada"
                                        : tab === "cardBackdrops"
                                          ? "Backdrop"
                                          : tab === "background"
                                            ? "Fondo"
                                            : "Logo"}
                                    </button>
                                  ),
                                )}
                              </div>

                              {/* Resolución (sin label superior) */}
                              <div ref={resMenuRef} data-flip-id="res" className="relative">
                                <button
                                  type="button"
                                  onClick={() => setResMenuOpen((v) => !v)}
                                  className="h-10 md:h-11 inline-flex isolate transform-gpu items-center justify-between gap-2 min-w-[150px]
            px-3 rounded-2xl transition-all duration-300
            bg-black/20 bg-gradient-to-br from-white/10 via-white/5 to-black/40 backdrop-blur-[50px] shadow-[0_10px_30px_-10px_rgba(0,0,0,0.5)]
            text-sm text-zinc-200 hover:bg-black/30"
                                  aria-label="Resolución"
                                  style={{
                                    WebkitTapHighlightColor: "transparent",
                                  }}
                                >
                                  <span className="inline-flex items-center gap-2">
                                    <span className="text-[10px] font-extrabold tracking-wider text-zinc-400/90">
                                      RES
                                    </span>
                                    <span className="font-semibold">
                                      {imagesResFilter === "all"
                                        ? "Todas"
                                        : imagesResFilter === "720p"
                                          ? "720p"
                                          : imagesResFilter === "1080p"
                                            ? "1080p"
                                            : imagesResFilter === "2k"
                                              ? "2K"
                                              : "4K"}
                                    </span>
                                  </span>
                                  <ChevronDown
                                    className={`w-4 h-4 transition-transform ${resMenuOpen ? "rotate-180" : ""}`}
                                  />
                                </button>

                                <AnimatePresence>
                                  {resMenuOpen && (
                                    <motion.div
                                      initial={{
                                        opacity: 0,
                                        y: 6,
                                        scale: 0.98,
                                      }}
                                      animate={{ opacity: 1, y: 0, scale: 1 }}
                                      exit={{ opacity: 0, y: 6, scale: 0.98 }}
                                      transition={{
                                        duration: 0.14,
                                        ease: "easeOut",
                                      }}
                                      className="absolute isolate left-0 top-full z-[9999] mt-2 w-full rounded-2xl
                bg-black/20 bg-gradient-to-br from-white/10 via-white/5 to-black/40 backdrop-blur-[50px] shadow-[0_30px_80px_-15px_rgba(0,0,0,0.9)] overflow-hidden"
                                    >
                                      <div className="py-1">
                                        {[
                                          { id: "all", label: "Todas" },
                                          { id: "720p", label: "720p" },
                                          { id: "1080p", label: "1080p" },
                                          { id: "2k", label: "2K" },
                                          { id: "4k", label: "4K" },
                                        ].map((opt) => {
                                          const active =
                                            imagesResFilter === opt.id;
                                          return (
                                            <button
                                              key={opt.id}
                                              type="button"
                                              onClick={() => {
                                                setImagesResFilter(opt.id);
                                                setResMenuOpen(false);
                                              }}
                                              className={`w-full px-3 py-2 text-left text-sm flex items-center justify-between
                        transition ${active ? "bg-white/10 text-white" : "text-zinc-300 hover:bg-white/5"}`}
                                            >
                                              <span className="font-semibold">
                                                {opt.label}
                                              </span>
                                              {active && (
                                                <Check className="w-4 h-4 text-emerald-300" />
                                              )}
                                            </button>
                                          );
                                        })}
                                      </div>
                                    </motion.div>
                                  )}
                                </AnimatePresence>
                              </div>

                              {/* Idioma (sin label) */}
                              {activeImagesTab !== "background" &&
                                activeImagesTab !== "backdrops" && (
                                <div
                                  data-flip-id="lang"
                                  className="flex isolate transform-gpu rounded-2xl p-1 h-10 md:h-11 items-center bg-black/20 bg-gradient-to-br from-white/10 via-white/5 to-black/40 backdrop-blur-[50px] shadow-[0_10px_30px_-10px_rgba(0,0,0,0.5)]"
                                  aria-label="Idioma"
                                >
                                  <button
                                    type="button"
                                    onClick={() => setLangES((v) => !v)}
                                    className={`h-8 md:h-9 px-3 rounded-xl text-xs font-semibold transition-all
                ${langES ? "bg-white/10 text-white shadow-md" : "text-zinc-400 hover:text-white hover:bg-white/10"}`}
                                    style={{
                                      WebkitTapHighlightColor: "transparent",
                                    }}
                                  >
                                    ES
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setLangEN((v) => !v)}
                                    className={`h-8 md:h-9 px-3 rounded-xl text-xs font-semibold transition-all
                ${langEN ? "bg-white/10 text-white shadow-md" : "text-zinc-400 hover:text-white hover:bg-white/10"}`}
                                    style={{
                                      WebkitTapHighlightColor: "transparent",
                                    }}
                                  >
                                    EN
                                  </button>
                                </div>
                              )}
                            </div>

                            {/* Restaurar: solo desde 640px. En el móvil la fila del
                                título queda sin botones; las pestañas, los filtros y
                                Restaurar están en la vista lateral que abre el título. */}
                            <button
                              type="button"
                              onClick={() => {
                                captureArtworkFlip();
                                handleResetArtwork();
                              }}
                              className="hidden sm:inline-flex isolate items-center justify-center w-10 h-10 md:w-11 md:h-11 rounded-2xl
        transition-all bg-black/20 bg-gradient-to-br from-white/10 via-white/5 to-black/40 backdrop-blur-[50px] shadow-[0_10px_30px_-10px_rgba(0,0,0,0.5)] transform-gpu
        text-red-400 hover:bg-red-500/20 hover:text-red-300 hover:shadow-[0_0_15px_rgba(239,68,68,0.3)]"
                              aria-label="Restaurar valores por defecto"
                              style={{ WebkitTapHighlightColor: "transparent" }}
                            >
                              <RotateCcw className="w-5 h-5" />
                            </button>
                          </div>
                        </div>


                        {!!imagesError && (
                          <div className="text-sm text-red-400 mb-3">
                            {imagesError}
                          </div>
                        )}

                        <ArtworkRowSwap
                          identity={artworkRowIdentity}
                          selection={artworkSelection}
                          tab={activeImagesTab}
                          imagesLoading={imagesLoading}
                          ready={artworkRowReady}
                          onReady={() => setArtworkRowReady(true)}
                          rowRef={artworkRowRef}
                          preloadImages={artworkRowPreloadImages}
                          render={(rowArtworkSelection, rowImagesTab, artworkRowStale, rowMountLimit) => {
                          const {
                            ordered,
                            isPoster,
                            isMobilePosterTab,
                            isLocalizedPosterTab,
                            isLogoTab,
                            isBackdropTab,
                            aspect,
                            size,
                            activePath,
                          } = rowArtworkSelection;

                          // 2 en móvil y 4 en escritorio para imágenes apaisadas
                          // (vista previa, fondo y logos).
                          const isBackdropLike = !isPoster;

                          const breakpoints = isPoster
                            ? {
                                500: { slidesPerView: 3, spaceBetween: 14 },
                                640: { slidesPerView: 4, spaceBetween: 14 },
                                768: { slidesPerView: 5, spaceBetween: 16 },
                                1024: { slidesPerView: 6, spaceBetween: 18 },
                                1280: { slidesPerView: 7, spaceBetween: 18 },
                              }
                            : {
                                0: { slidesPerView: 2, spaceBetween: 12 },
                                640: { slidesPerView: 3, spaceBetween: 14 },
                                768: { slidesPerView: 4, spaceBetween: 16 },
                                1024: { slidesPerView: 4, spaceBetween: 18 },
                                1280: { slidesPerView: 4, spaceBetween: 20 },
                              };

                          const loadingCardsCount = Math.max(
                            1,
                            Math.min(
                              ordered?.length || (isPoster ? 7 : 4),
                              isPoster ? 7 : 4,
                            ),
                          );

                          const loadingCarousel = (
                            <Swiper
                              key={`${rowImagesTab}-loading`}
                              spaceBetween={12}
                              slidesPerView={isBackdropLike ? 2 : 3}
                              breakpoints={breakpoints}
                              allowTouchMove={false}
                              className="pt-3 pb-8"
                            >
                              {Array.from({ length: loadingCardsCount }).map(
                                (_, index) => (
                                  <SwiperSlide
                                    key={`${rowImagesTab}-loading-${index}`}
                                    className="h-full pt-1 pb-3"
                                  >
                                    <div
                                      className={`w-full overflow-hidden rounded-card bg-zinc-900 shadow-md animate-pulse ${aspect}`}
                                      aria-hidden="true"
                                    />
                                  </SwiperSlide>
                                ),
                              )}
                            </Swiper>
                          );

                          if (
                            (!ordered || ordered.length === 0) &&
                            (imagesLoading || !artworkInitialized)
                          ) {
                            return (
                              <div className="relative overflow-x-hidden overflow-y-visible">
                                {loadingCarousel}
                              </div>
                            );
                          }

                          if (!ordered || ordered.length === 0) {
                            return (
                              <div className="text-sm text-zinc-400">
                                No hay imágenes disponibles con los filtros
                                actuales.
                              </div>
                            );
                          }

                          return (
                            <div
                              ref={artworkRowRef}
                              aria-busy={artworkRowStale || undefined}
                              className={`relative overflow-visible ${
                                artworkRowStale ? "pointer-events-none" : ""
                              }`}
                            >
                              {!artworkRowReady && loadingCarousel}

                              {artworkRowReady && (
                                <DetailsArrowCarousel
                                  key={rowImagesTab}
                                  onSwiper={(swiper) => {
                                    artworkSwiperRef.current = swiper;
                                  }}
                                  spaceBetween={12}
                                  slidesPerView={isBackdropLike ? 2 : 3}
                                  breakpoints={breakpoints}
                                  className="pt-3 pb-8"
                                  arrowClassName="top-3 bottom-8"
                                >
                                  {(rowMountLimit ? ordered.slice(0, rowMountLimit) : ordered).map((img, index) => {
                                    const filePath = img?.file_path;
                                    if (!filePath) return null;

                                    const isActive = activePath === filePath;
                                    const resText = imgResLabel(img);
                                    const isPriority =
                                      index < artworkPreloadCount;
                                    const imgAlt = isPoster
                                      ? `${isLocalizedPosterTab ? "Portada con idioma" : isMobilePosterTab ? "Portada sin idioma" : rowArtworkSelection.isCardPosterTab ? "Portada de tarjetas" : "Portada"} de ${title}`
                                      : isLogoTab
                                        ? `Logo de ${title}`
                                      : isBackdropTab
                                        ? `Vista previa de ${title}`
                                        : `Fondo de ${title}`;

                                    const {
                                      src: imgSrc,
                                      srcSet: imgSrcSet,
                                      sizes: imgSizes,
                                    } = artworkCardImage(rowArtworkSelection, filePath);

                                    return (
                                      <SwiperSlide
                                        key={filePath}
                                        data-artwork-path={filePath}
                                        className="h-full pt-1 pb-3"
                                      >
                                        <div
                                          role="button"
                                          tabIndex={0}
                                          onClick={() => {
                                            if (!isActive) captureArtworkFlip();
                                            if (isLogoTab) {
                                              handleSelectLogo(filePath);
                                            } else if (isMobilePosterTab) {
                                              handleSelectMobilePoster(filePath);
                                            } else if (rowImagesTab === "posters" || rowImagesTab === "cardPosters")
                                              handleSelectPoster(filePath);
                                            else if (rowImagesTab === "cardBackdrops")
                                              handleSelectCardBackdrop(filePath);
                                            else if (
                                              rowImagesTab === "backdrops"
                                            )
                                              handleSelectPreviewBackdrop(
                                                filePath,
                                              );
                                            else
                                              handleSelectBackground(filePath);
                                          }}
                                          onKeyDown={(e) => {
                                            if (
                                              e.key === "Enter" ||
                                              e.key === " "
                                            ) {
                                              e.preventDefault();
                                              if (!isActive) captureArtworkFlip();
                                              if (isLogoTab) {
                                                handleSelectLogo(filePath);
                                              } else if (isMobilePosterTab) {
                                                handleSelectMobilePoster(filePath);
                                              } else if (rowImagesTab === "posters" || rowImagesTab === "cardPosters")
                                                handleSelectPoster(filePath);
                                              else if (rowImagesTab === "cardBackdrops")
                                                handleSelectCardBackdrop(filePath);
                                              else if (
                                                rowImagesTab === "backdrops"
                                              )
                                                handleSelectPreviewBackdrop(
                                                  filePath,
                                                );
                                              else
                                                handleSelectBackground(
                                                  filePath,
                                                );
                                            }
                                          }}
                                          // Solo la tarjeta seleccionada dibuja su borde verde. Las
                                          // demás permanecen limpias, incluso al hacer hover.
                                          className={`group relative w-full rounded-card overflow-hidden bg-zinc-900 shadow-md cursor-pointer
                        transition-all duration-300 transform-gpu hover:-translate-y-1
                        after:pointer-events-none after:absolute after:inset-0 after:z-30 after:rounded-[inherit] after:content-[''] after:transition-shadow after:duration-300
                        ${
                          isActive
                            ? "shadow-[0_0_12px_rgba(16,185,129,0.35)] after:shadow-[inset_0_0_0_2px_rgba(52,211,153,1)] hover:shadow-[0_0_16px_rgba(16,185,129,0.45)]"
                            : "hover:shadow-yellow-900/20"
                        }`}
                                          aria-label="Seleccionar"
                                          style={{
                                            WebkitTapHighlightColor:
                                              "transparent",
                                          }}
                                        >
                                          <div
                                            className={`relative w-full overflow-hidden ${aspect} ${isLogoTab ? "bg-gradient-to-br from-white/10 via-black/50 to-black/70" : "bg-black/40"}`}
                                          >
                                            {/* Relleno de los logos en el
                                                envoltorio: `sv-crisp-zoom`
                                                ignora el `p-4` del padre. */}
                                            <div
                                              className={`absolute ${isLogoTab ? "inset-4" : "inset-0"}`}
                                            >
                                            <OptimizedImage
                                              src={imgSrc}
                                              srcSet={imgSrcSet}
                                              sizes={imgSizes}
                                              alt={imgAlt}
                                              loading={
                                                isPriority ? "eager" : "lazy"
                                              }
                                              fetchPriority={
                                                isPriority ? "high" : undefined
                                              }
                                              decoding="async"
                                              className={`w-full h-full ${isLogoTab ? "object-contain" : "object-cover"} transition-transform duration-500 ease-out
                            sv-crisp-zoom [--sv-zoom:1.08] group-hover:scale-100`}
                                            />
                                            </div>
                                            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none" />
                                          </div>

                                          {isActive && (
                                            <div className="absolute top-2 right-2 w-4 h-4 bg-emerald-400 rounded-full shadow-lg shadow-emerald-500/50 ring-2 ring-white/20" />
                                          )}

                                          {resText && (
                                            <div className="absolute bottom-2.5 left-2.5 opacity-0 group-hover:opacity-100 transition-all duration-300 translate-y-1 group-hover:translate-y-0 z-10 pointer-events-none">
                                              <span className="inline-flex items-center gap-1.5 text-[9px] sm:text-[10px] font-black uppercase tracking-widest text-zinc-300">
                                                <span className="w-1.5 h-1.5 rounded-full bg-zinc-400 shadow-[0_0_6px_rgba(255,255,255,0.4)]" />
                                                {resText}
                                              </span>
                                            </div>
                                          )}

                                        </div>
                                      </SwiperSlide>
                                    );
                                  })}
                                </DetailsArrowCarousel>
                              )}
                            </div>
                          );
                          }}
                        />
                      </section>
                    )}
                  </AnimatedSection>

                  <AnimatedSection
                    delay={0.04}
                  >
                    {/* =================================================================
                    SECCIÓN: TRÁILER Y VÍDEOS
                   ================================================================= */}
                    {/* Carrusel de vídeos (tráilers, teasers, clips, etc.) del contenido */}
                    {/* Solo se muestra si hay una API key de TMDb configurada */}
                    {TMDB_API_KEY && (
                      <section className="mt-6 group/section">
                        <SectionTitle
                          title="Tráiler y vídeos"
                          onOpen={sectionSheetOpener("videos")}
                          icon={MonitorPlay}
                        />

                        <div className="rounded-card p-0 mb-10">
                          {videosLoading && (
                            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
                              {Array.from({ length: 4 }).map((_, index) => (
                                <div
                                  key={index}
                                  className="relative isolate overflow-hidden rounded-card border border-transparent bg-black/20 bg-gradient-to-br from-white/10 via-transparent to-black/40 backdrop-blur-lg shadow-lg transform-gpu animate-pulse sm:border-white/5"
                                  aria-hidden="true"
                                >
                                  <div className="relative z-10 aspect-video bg-white/5">
                                    <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent" />
                                    <div className="absolute inset-0 flex items-center justify-center">
                                      <div className="w-14 h-14 rounded-full bg-yellow-400/10" />
                                    </div>
                                  </div>

                                  <div className="relative z-10 flex flex-col shrink-0 h-[120px] p-4 w-full">
                                    <div className="h-4 w-3/4 rounded bg-white/10" />
                                    <div className="mt-3 flex gap-2">
                                      <div className="h-5 w-16 rounded-full bg-white/10" />
                                      <div className="h-5 w-14 rounded-full bg-white/10" />
                                      <div className="h-5 w-10 rounded-full bg-white/10" />
                                    </div>
                                    <div className="mt-auto flex items-center gap-2">
                                      <div className="h-3 w-14 rounded bg-white/10" />
                                      <div className="h-3 w-1 rounded-full bg-white/10" />
                                      <div className="h-3 w-20 rounded bg-white/10" />
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}

                          {!!videosError && (
                            <div className="text-sm text-red-400">
                              {videosError}
                            </div>
                          )}

                          {videosResolved &&
                            !videosLoading &&
                            !videosError &&
                            videos.length === 0 && (
                              <div className="text-sm text-zinc-400">
                                No hay tráileres o vídeos disponibles en TMDb
                                para este título.
                              </div>
                            )}

                          {videos.length > 0 && (
                            <DetailsArrowCarousel
                              spaceBetween={12}
                              slidesPerView={2}
                              breakpoints={{
                                640: { slidesPerView: 2, spaceBetween: 16 },
                                768: { slidesPerView: 3, spaceBetween: 16 },
                                1024: { slidesPerView: 4, spaceBetween: 16 },
                                1280: { slidesPerView: 4, spaceBetween: 16 },
                              }}
                              className="pb-2"
                            >
                              {videos.slice(0, 20).map((v) => {
                                const thumb = videoThumbUrl(v);
                                const fallbackPath =
                                  displayBackdropPath || displayPosterPath;
                                const fallback = fallbackPath
                                  ? `https://image.tmdb.org/t/p/w780${fallbackPath}`
                                  : "/placeholder.png";

                                return (
                                  <SwiperSlide
                                    key={`${v.site}:${v.key}`}
                                    className="h-full"
                                  >
                                    <button
                                      type="button"
                                      onClick={() => openVideo(v)}
                                      aria-label={v.name || "Ver vídeo"}
                                      className="relative isolate w-full h-full text-left flex flex-col rounded-card overflow-hidden bg-black/20 bg-gradient-to-br from-white/10 via-transparent to-black/40 backdrop-blur-lg shadow-lg transform-gpu transition-all group"
                                    >
                                      <div className="relative z-10 aspect-video overflow-hidden">
                                        <OptimizedImage
                                          src={thumb || fallback}
                                          alt={v.name || "Video"}
                                          className="w-full h-full object-cover transition-transform duration-500 sv-crisp-zoom group-hover:scale-100 motion-reduce:transition-none"
                                        />
                                        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
                                        <div className="absolute inset-0 flex items-center justify-center">
                                          <div
                                            className="w-14 h-14 rounded-full bg-yellow-400/15 flex scale-100 items-center justify-center transition-transform group-hover:scale-105 backdrop-blur-md motion-reduce:transition-none"
                                          >
                                            <Play className="w-7 h-7 text-yellow-200 translate-x-[1px]" />
                                          </div>
                                        </div>
                                      </div>

                                      <div className="relative z-10 flex flex-col shrink-0 h-[120px] p-4 items-start w-full">
                                        {/* Titulo arriba (1 linea siempre) */}
                                        <div className="w-full min-h-[22px]">
                                          <div className="font-bold text-white leading-snug text-sm sm:text-[16px] line-clamp-1 truncate">
                                            {v.name || "Vídeo"}
                                          </div>
                                        </div>

                                        {/* Propiedades debajo, alineadas a la izquierda */}
                                        <div className="mt-2 flex items-center gap-3 w-full overflow-hidden">
                                          <div className="flex items-center gap-3 flex-nowrap overflow-x-auto no-scrollbar pb-1">
                                            {/* Label de Oficial */}
                                            {v.official && (
                                              <span className="shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 text-[9px] sm:text-[10px] font-black uppercase tracking-widest text-yellow-400">
                                                <span className="w-1.5 h-1.5 rounded-full bg-yellow-400 shadow-[0_0_6px_rgba(250,204,21,0.8)] animate-pulse" />
                                                OFFICIAL
                                              </span>
                                            )}

                                            {/* Label de Tipo (Trailer, Teaser, etc) */}
                                            {v.type && (
                                              <span
                                                className={`shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 text-[9px] sm:text-[10px] font-black uppercase tracking-widest ${v.type.toLowerCase() === "trailer" ? "text-red-300" : "text-sky-300"}`}
                                              >
                                                <span
                                                  className={`w-1.5 h-1.5 rounded-full ${v.type.toLowerCase() === "trailer" ? "bg-red-400 shadow-[0_0_6px_rgba(248,113,113,0.8)]" : "bg-sky-400 shadow-[0_0_6px_rgba(56,189,248,0.8)]"}`}
                                                />
                                                {v.type}
                                              </span>
                                            )}

                                            {/* Label de Idioma */}
                                            {v.iso_639_1 && (
                                              <span className="shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 text-[9px] sm:text-[10px] font-black uppercase tracking-widest text-zinc-300">
                                                <span className="w-1.5 h-1.5 rounded-full bg-zinc-400 shadow-[0_0_6px_rgba(255,255,255,0.4)]" />
                                                {v.iso_639_1}
                                              </span>
                                            )}
                                          </div>
                                        </div>

                                        {/* Fuente y fecha abajo, mismo margen izquierdo */}
                                        <div className="mt-2 pt-0 text-xs text-zinc-400 flex items-center gap-2">
                                          <span className="font-semibold text-zinc-200">
                                            {v.site || "—"}
                                          </span>
                                          {v.published_at && (
                                            <>
                                              <span className="text-zinc-600">
                                                ·
                                              </span>
                                              <span className="shrink-0">
                                                {new Date(
                                                  v.published_at,
                                                ).toLocaleDateString("es-ES")}
                                              </span>
                                            </>
                                          )}
                                        </div>
                                      </div>
                                    </button>
                                  </SwiperSlide>
                                );
                              })}
                            </DetailsArrowCarousel>
                          )}
                        </div>
                      </section>
                    )}
                  </AnimatedSection>

                  <AnimatedSection
                    delay={0.04}
                  >
                    {soundtrackSearchQuery &&
                      (soundtrackLoading ||
                        soundtrackResolved ||
                        soundtrackTracks.length > 0) && (
                        <section className="mt-2 mb-10 group/section">
                          <SectionTitle
                            title="Soundtrack y música"
                            onOpen={sectionSheetOpener("soundtrack")}
                            icon={Music2}
                          />

                          {soundtrackLoading && (
                            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
                              {Array.from({ length: 5 }).map((_, index) => (
                                <div
                                  key={index}
                                  className="relative isolate overflow-hidden rounded-card border border-transparent bg-black/20 bg-gradient-to-br from-white/10 via-transparent to-black/40 backdrop-blur-lg shadow-lg transform-gpu animate-pulse sm:border-white/5"
                                  aria-hidden="true"
                                >
                                  <div className="relative z-10 aspect-square bg-white/5">
                                    <div className="absolute inset-0 flex items-center justify-center">
                                      <div className="w-14 h-14 rounded-full bg-yellow-400/10" />
                                    </div>
                                  </div>
                                  <div className="relative z-10 flex flex-col shrink-0 h-[144px] p-4 w-full">
                                    <div className="h-4 w-3/4 rounded bg-white/10" />
                                    <div className="mt-2 h-3 w-1/2 rounded bg-white/10" />
                                    <div className="mt-3 h-3 w-1/3 rounded bg-white/10" />
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}

                          {!soundtrackLoading &&
                            soundtrackResolved &&
                            soundtrackTracks.length === 0 && (
                              // Sin borde en reposo, igual que las tarjetas de pista
                              // de al lado. Sin anillo de hover: no es interactivo.
                              <div className="relative isolate overflow-hidden rounded-card bg-black/20 bg-gradient-to-br from-white/10 via-transparent to-black/40 backdrop-blur-lg shadow-lg transform-gpu p-5 text-sm text-zinc-400">
                                <div className="relative z-10">
                                  {soundtrackError ||
                                    "No se encontraron canciones de Spotify para este título."}
                                  {soundtrackSpotifySearchUrl && (
                                    <a
                                      href={soundtrackSpotifySearchUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="ml-2 font-bold text-yellow-300 hover:text-yellow-200"
                                    >
                                      Buscar en Spotify
                                    </a>
                                  )}
                                </div>
                              </div>
                            )}

                          {soundtrackTracks.length > 0 && (
                            <DetailsArrowCarousel
                              spaceBetween={12}
                              slidesPerView={2}
                              breakpoints={{
                                640: { slidesPerView: 2, spaceBetween: 16 },
                                768: { slidesPerView: 3, spaceBetween: 16 },
                                1024: { slidesPerView: 4, spaceBetween: 16 },
                                1280: { slidesPerView: 5, spaceBetween: 16 },
                              }}
                              className="pb-2"
                            >
                              {soundtrackTracks.map((track) => {
                                const sourceBadge = getSoundtrackSourceBadge(
                                  track.source,
                                );

                                return (
                                  <SwiperSlide
                                    key={track.id}
                                    className="h-full"
                                  >
                                    <button
                                      type="button"
                                      onClick={() => openSoundtrack(track.id)}
                                      aria-label={
                                        track.trackName || "Reproducir música"
                                      }
                                      className="relative isolate w-full h-full text-left flex flex-col rounded-card overflow-hidden bg-black/20 bg-gradient-to-br from-white/10 via-transparent to-black/40 backdrop-blur-lg shadow-lg transform-gpu transition-all group"
                                    >
                                      <div className="relative z-10 aspect-square overflow-hidden bg-black/40">
                                        {/* Fondo desenfocado para rellenar los bordes de la portada cuadrada */}
                                        <OptimizedImage
                                          src={
                                            track.artworkUrl ||
                                            "/placeholder.png"
                                          }
                                          alt=""
                                          loading="lazy"
                                          decoding="async"
                                          fetchPriority="low"
                                          className="absolute inset-0 w-full h-full object-cover opacity-30 blur-xl transform-gpu scale-110"
                                          aria-hidden="true"
                                        />
                                        {/* Portada completa sin recortes */}
                                        <OptimizedImage
                                          src={
                                            track.artworkUrl ||
                                            "/placeholder.png"
                                          }
                                          alt=""
                                          loading="lazy"
                                          decoding="async"
                                          fetchPriority="low"
                                          className="absolute inset-0 w-full h-full object-contain transition-transform duration-500 sv-crisp-zoom group-hover:scale-100 drop-shadow-2xl motion-reduce:transition-none"
                                        />
                                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent pointer-events-none" />
                                        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                                          <div className="w-14 h-14 rounded-full bg-yellow-400/15 flex scale-100 items-center justify-center transition-transform group-hover:scale-105 backdrop-blur-md motion-reduce:transition-none">
                                            <Music2 className="w-7 h-7 text-yellow-200" />
                                          </div>
                                        </div>
                                      </div>

                                      <div className="relative z-10 flex flex-col shrink-0 h-[144px] p-4 items-start w-full overflow-hidden">
                                        <div className="w-full h-[40px] sm:h-[44px] mb-1">
                                          <div
                                            className="font-bold text-white leading-snug text-sm sm:text-[16px] line-clamp-2"
                                            title={track.trackName}
                                          >
                                            {track.trackName}
                                          </div>
                                        </div>

                                        <div className="w-full">
                                          <div
                                            className="truncate text-xs font-medium text-zinc-400"
                                            title={track.artistName}
                                          >
                                            {track.artistName}
                                          </div>
                                        </div>

                                        <div className="mt-2 flex items-center gap-3 w-full overflow-hidden pb-1">
                                          <span
                                            className={`shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 text-[9px] sm:text-[10px] font-black uppercase tracking-widest ${sourceBadge.textClass}`}
                                          >
                                            <span
                                              className={`w-1.5 h-1.5 rounded-full ${sourceBadge.dotClass}`}
                                            />
                                            {sourceBadge.label}
                                          </span>
                                        </div>

                                        <div className="mt-2 pt-0 text-xs text-zinc-400 flex items-center gap-2 w-full overflow-hidden">
                                          <span
                                            className="font-semibold text-zinc-200 truncate"
                                            title={
                                              track.collectionName ||
                                              "Soundtrack"
                                            }
                                          >
                                            {track.collectionName ||
                                              "Soundtrack"}
                                          </span>
                                        </div>
                                      </div>
                                    </button>
                                  </SwiperSlide>
                                );
                              })}
                            </DetailsArrowCarousel>
                          )}
                        </section>
                      )}
                  </AnimatedSection>
                </section>

                <section
                  id="section-sentiment"
                  ref={registerSection("sentiment")}
                >
                  <AnimatedSection delay={0.04}>
                    {/* ===================================================== */}
                    {/* Trakt: sentimientos - Solo mostrar si no hay error */}
                    {!tSentiment.error && (
                      <section className="mb-12 group/section">
                        <SectionTitle
                          title="Análisis de sentimientos"
                          onOpen={sectionSheetOpener("sentiment")}
                          icon={Sparkles}
                        />

                        {/* Panel de sección con el cristal COMPARTIDO
                            (`LIQUID_GLASS_BAR` + capas ópticas), el mismo que
                            AwardsPanel, DetailsInfoTabs y el marcador. Antes
                            llevaba una copia a mano del acabado que se había
                            quedado atrás: `backdrop-blur-lg` sin saturación ni
                            brillo, con lo que no dejaba pasar el color del fondo
                            y se leía como un panel gris. */}
                        <div
                          className={`mt-3 sm:mt-4 relative isolate overflow-hidden rounded-card transform-gpu ${LIQUID_GLASS_BAR}`}
                        >
                          <LiquidGlassOpticalLayers />
                          {/* Header del bloque */}
                          <div className="relative z-10 flex items-center justify-between border-b border-transparent bg-white/5 px-6 py-4">
                            <div className="flex items-center gap-4">
                              <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-xl border border-white/10 shadow-inner">
                                <OptimizedImage
                                  src="/logo-Trakt.png"
                                  alt="Trakt"
                                  className="h-full w-full object-cover"
                                />
                              </div>
                              <div>
                                <h3 className="text-base font-bold leading-tight text-white">
                                  Opiniones de la comunidad de Trakt
                                </h3>
                                <p className="text-xs font-medium text-zinc-400">
                                  Resumen oficial de sentimientos de Trakt sobre{" "}
                                  <span className="text-zinc-200">{title}</span>
                                </p>
                              </div>
                            </div>
                            {tSentiment.loading && (
                              <Loader2 className="h-5 w-5 animate-spin text-zinc-400" />
                            )}
                          </div>

                          <div className="relative z-10 p-6">
                            {/* Sin mostrar error, directamente el contenido */}
                            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                              {/* Columna Positiva */}
                              {/* Las dos columnas van con el cristal de TARJETA
                                  (sin sombra: en grupo las sombras se solapan y
                                  forman una banda oscura). El tinte de color se
                                  pinta encima, para no tener que tocar la receta. */}
                              {/* SIN cristal propio: el de la sección ya está debajo.
                                  Repetir el acabado por columna añadía un canto
                                  luminoso en cada una y el conjunto dejaba de
                                  leerse como UNA superficie de vidrio. Aquí solo
                                  queda el tinte de color. */}
                              <div
                                className="relative isolate overflow-hidden rounded-card p-5 bg-gradient-to-br from-emerald-500/15 via-emerald-500/[0.04] to-transparent"
                              >
                                <div className="relative z-10 mb-4 flex items-center gap-3">
                                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500 text-white shadow-lg shadow-emerald-500/20">
                                    <ThumbsUp className="h-4 w-4" />
                                  </div>
                                  <span className="font-bold tracking-wide text-emerald-100">
                                    Positivo
                                  </span>
                                </div>

                                {tSentiment.pros?.length ? (
                                  <ul className="relative z-10 space-y-3">
                                    {tSentiment.pros.map((s, i) => (
                                      <li
                                        key={i}
                                        className="flex items-start gap-3 text-sm leading-relaxed text-zinc-300"
                                      >
                                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.6)]" />
                                        <span>{s}</span>
                                      </li>
                                    ))}
                                  </ul>
                                ) : (
                                  <div className="relative z-10 text-sm italic text-zinc-500">
                                    No hay suficientes datos positivos.
                                  </div>
                                )}
                              </div>

                              {/* Columna Negativa */}
                              {/* SIN cristal propio: el de la sección ya está debajo.
                                  Repetir el acabado por columna añadía un canto
                                  luminoso en cada una y el conjunto dejaba de
                                  leerse como UNA superficie de vidrio. Aquí solo
                                  queda el tinte de color. */}
                              <div
                                className="relative isolate overflow-hidden rounded-card p-5 bg-gradient-to-br from-rose-500/15 via-rose-500/[0.04] to-transparent"
                              >
                                <div className="relative z-10 mb-4 flex items-center gap-3">
                                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-500 text-white shadow-lg shadow-rose-500/20">
                                    <ThumbsDown className="h-4 w-4" />
                                  </div>
                                  <span className="font-bold tracking-wide text-rose-100">
                                    Negativo
                                  </span>
                                </div>

                                {tSentiment.cons?.length ? (
                                  <ul className="relative z-10 space-y-3">
                                    {tSentiment.cons.map((s, i) => (
                                      <li
                                        key={i}
                                        className="flex items-start gap-3 text-sm leading-relaxed text-zinc-300"
                                      >
                                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.6)]" />
                                        <span>{s}</span>
                                      </li>
                                    ))}
                                  </ul>
                                ) : (
                                  <div className="relative z-10 text-sm italic text-zinc-500">
                                    No hay suficientes datos negativos.
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      </section>
                    )}
                  </AnimatedSection>
                </section>

                <section
                  id="section-comments"
                  ref={registerSection("comments")}
                >
                  <AnimatedSection delay={0.04}>
                    {/* ===================================================== */}
                    {/* Trakt: comentarios */}
                    <section className="mb-10 group/section">
                      <SectionTitle
                        title="Comentarios"
                        onOpen={sectionSheetOpener("comments")}
                        icon={MessageSquareIcon}
                      />

                      {/* Cristal ANFITRIÓN (ver liquidGlass.js): este panel lleva
                          una tarjeta por comentario encima, y dos capas translúcidas
                          apiladas suman sus aclarados. Sobre un backdrop claro el
                          bloque se iba a gris y el texto dejaba de leerse. Mismo
                          vidrio, un punto menos encendido. */}
                      <div
                        className={`relative isolate overflow-hidden rounded-card transform-gpu ${LIQUID_GLASS_HOST} ${LIQUID_GLASS_ELEVATION}`}
                      >
                        <LiquidGlassOpticalLayers />
                        {/* Filtros: Populares / Recientes y «Más likes». */}
                        <CommentFilterBar
                          tab={tCommentsTab}
                          byLikes={tCommentsByLikes}
                          onTabChange={selectCommentsTab}
                          onLikesChange={selectCommentsByLikes}
                          loading={tComments.loading}
                          controlsId="comments-list"
                        />

                        {/* Mientras llega otro filtro o página, los comentarios de
                            antes se quedan atenuados (sin vaciar la lista: el
                            bloque no encoge ni salta). Las tarjetas no llevan
                            cristal, así que la opacidad no apaga nada. */}
                        <div
                          id="comments-list"
                          aria-busy={tComments.loading}
                          className={`relative z-10 space-y-4 p-4 transition-opacity duration-200 sm:p-6 ${
                            tComments.loading && (tComments.items || []).length
                              ? "opacity-50"
                              : "opacity-100"
                          }`}
                        >

                          {!tComments.loading &&
                            (tComments.items || []).length === 0 && (
                              <div className="flex flex-col items-center justify-center py-10 text-zinc-500">
                                <MessageSquareIcon className="mb-2 h-8 w-8 opacity-20" />
                                <p className="text-sm">
                                  Sé el primero en comentar.
                                </p>
                              </div>
                            )}

                          {(tComments.items || []).map((c) => (
                            <TraktCommentCard
                              key={String(
                                c?.id || `${c?.user?.username}-${c?.created_at}`,
                              )}
                              comment={c}
                              profileUsernames={commentProfileUsernames}
                              mediaType={endpointType}
                              tmdbId={id}
                              canLike={authenticated}
                            />
                          ))}

                          {tComments.pageCount > 1 && (
                            <nav
                              className="flex flex-wrap items-center justify-between gap-3 pt-2"
                              aria-label="Paginación de comentarios"
                            >
                              <p
                                className="text-xs text-zinc-500"
                                aria-live="polite"
                              >
                                Página {tComments.page} de {tComments.pageCount}
                                {tComments.total > 0
                                  ? ` · ${tComments.total} comentarios`
                                  : ""}
                              </p>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    selectCommentsPage(tComments.page - 1)
                                  }
                                  disabled={tComments.loading || tComments.page <= 1}
                                  className="inline-flex items-center gap-1 rounded-lg bg-white/5 px-3 py-2 text-xs font-bold text-zinc-300 transition hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300/80 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-900"
                                >
                                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                                  Anterior
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    selectCommentsPage(tComments.page + 1)
                                  }
                                  disabled={
                                    tComments.loading ||
                                    tComments.page >= tComments.pageCount
                                  }
                                  className="inline-flex items-center gap-1 rounded-lg bg-white/5 px-3 py-2 text-xs font-bold text-zinc-300 transition hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300/80 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-900"
                                >
                                  Siguiente
                                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                                </button>
                              </div>
                            </nav>
                          )}
                        </div>
                      </div>
                    </section>
                  </AnimatedSection>
                </section>

                <section id="section-lists" ref={registerSection("lists")}>
                  <AnimatedSection delay={0.04}>
                    {/* ===================================================== */}
                    {/* Trakt: listas - Solo mostrar si no hay error */}
                    {!tLists.error && (
                      <section className="mb-12 group/section">
                        <SectionTitle
                          title="Listas"
                          icon={ListVideo}
                          onOpen={sectionSheetOpener("lists")}
                        />

                        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
                          {tLists.loading ? (
                            <div className="col-span-full py-20 flex flex-col items-center justify-center text-zinc-500 gap-3">
                              <Loader2 className="h-8 w-8 animate-spin text-indigo-500" />
                              <span className="text-sm font-medium animate-pulse">
                                Buscando listas y portadas...
                              </span>
                            </div>
                          ) : (
                            visibleTitleLists.map((row) => {
                              const list = row?.list || row || {};
                              const user = row?.user || list?.user || {};
                              const previews = row?.previewPosters || [];
                              const previewPending = Boolean(row?._previewPending);

                              const name = list?.name || "Lista";
                              const itemCount = Number(
                                list?.item_count || list?.items || 0,
                              );
                              const likes = Number(list?.likes || 0);
                              const username =
                                user?.username || user?.name || null;
                              const listId = list?.id || null;

                              // Ruta interna: el detalle de listas de la comunidad
                              // se sirve por el uuid interno desde nuestra BBDD.
                              const internalUrl = listId
                                ? `/lists/community/${encodeURIComponent(String(listId))}`
                                : null;

                              const avatar = user?.images?.avatar?.full || null;

                              const disabled = !internalUrl;

                              return (
                                <Link
                                  key={String(
                                    listId || `${username}-${name}` || name,
                                  )}
                                  href={internalUrl || "#"}
                                  aria-disabled={disabled}
                                  className={[
                                    // Cristal COMPARTIDO, el mismo que las tarjetas
                                    // de Temporadas: van en rejilla sobre el fondo
                                    // de la página, así que llevan el acabado
                                    // completo y sin sombra (varias sombras juntas
                                    // forman una banda oscura detrás del grupo).
                                    "group relative isolate flex flex-col overflow-hidden rounded-card transform-gpu transition-all duration-500",
                                    LIQUID_GLASS_CARD,
                                    "hover:brightness-110",
                                    disabled
                                      ? "pointer-events-none opacity-60"
                                      : "",
                                ].join(" ")}
                              >
                                  <LiquidGlassOpticalLayers />
                                  {/* 1. SECCIÓN VISUAL (PORTADAS APILADAS) */}
                                  <div className="relative z-10 h-52 w-full bg-gradient-to-b from-white/5 to-transparent p-6 overflow-visible">
                                    {previews.length > 0 ? (
                                      <div className="h-full w-full flex items-center justify-center overflow-visible">
                                        <PosterStack posters={previews} />
                                      </div>
                                    ) : previewPending ? null : (
                                      <div className="flex h-full items-center justify-center opacity-10">
                                        <ListVideo className="h-20 w-20" />
                                      </div>
                                    )}
                                  </div>

                                  {/* 2. CONTENIDO DE TEXTO */}
                                  {/* Sin desenfoque propio: iría sobre el de la
                                      tarjeta y apagaría el cristal. Solo un velo
                                      para que el texto tenga contraste. */}
                                  <div className="relative z-10 flex flex-1 flex-col justify-between bg-black/25 p-5">
                                    <div>
                                      <h4 className="line-clamp-1 text-lg font-bold text-white transition-colors group-hover:text-indigo-400">
                                        {name}
                                      </h4>

                                      {list?.description && (
                                        <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-zinc-400">
                                          {stripHtml(list.description)}
                                        </p>
                                      )}
                                    </div>

                                    {/* Footer */}
                                    {/* `@container`: en tarjetas estrechas las píldoras de
                                        items y me gusta dejan solo el avatar (nombre en `title`). */}
                                    <div className="@container mt-4 flex items-center justify-between gap-3 border-t border-white/5 pt-4">
                                      <div className="flex items-center gap-2 min-w-0" title={username || undefined}>
                                        <span className="flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white/10 text-[10px] font-black text-white ring-1 ring-white/20">
                                          <Avatar
                                            src={avatar}
                                            name={username || "user"}
                                          />
                                        </span>
                                        <span className="hidden text-xs font-medium text-zinc-300 group-hover:text-white truncate max-w-[120px] @[17.5rem]:inline">
                                          {username || "—"}
                                        </span>
                                      </div>

                                      <div className="flex shrink-0 items-center gap-2">
                                        <ListCountPills itemCount={itemCount} likes={likes} />
                                      </div>
                                    </div>
                                  </div>
                                </Link>
                              );
                            })
                          )}
                        </div>

                        {hiddenTitleListsCount > 0 && (
                          <div className="mt-8 flex justify-center">
                            <button
                              type="button"
                              onClick={() => setExpandedTitleLists((value) => !value)}
                              aria-expanded={expandedTitleLists}
                              className="inline-flex min-h-10 items-center gap-2 rounded-full bg-black/20 bg-gradient-to-br from-white/10 via-white/5 to-black/40 px-5 text-sm font-bold text-zinc-200 shadow-[0_10px_30px_-10px_rgba(0,0,0,0.5)] backdrop-blur-[50px] transition hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-400"
                            >
                              {expandedTitleLists ? (
                                <>
                                  Ver menos
                                  <ChevronUp className="h-4 w-4" aria-hidden="true" />
                                </>
                              ) : (
                                <>
                                  Ver {hiddenTitleListsCount} {hiddenTitleListsCount === 1 ? "lista más" : "listas más"}
                                  <ChevronDown className="h-4 w-4" aria-hidden="true" />
                                </>
                              )}
                            </button>
                          </div>
                        )}
                      </section>
                    )}
                  </AnimatedSection>
                </section>
              </>
            )}
            {/* Hueco de anuncio al final de la ficha (nada si el plan no los
                lleva o no hay red configurada: ver AdSlot). */}
            <AdSlot slot={process.env.NEXT_PUBLIC_ADSENSE_SLOT_DETAILS} className="mt-12" />
            </>
            )}
          </div>
        </div>
      </div>

      {/* =================================================================
          MODALES Y DIÁLOGOS
         ================================================================= */}
      {modalHostReady
        ? createPortal(detailsModalLayer, document.body)
        : detailsModalLayer}
      </DetailsStaticMotionProvider>
    </div>
  );
}

// =============================================================================
// Componente auxiliar: UsersIconComponent
// =============================================================================
/**
 * Componente de icono SVG personalizado para representar el reparto/usuarios
 *
 * Este icono se utiliza en la interfaz para mostrar secciones relacionadas
 * con el elenco y equipo del contenido.
 *
 * @param {Object} props - Propiedades del componente
 * @param {number} [props.size=24] - Tamaño del icono en píxeles
 * @param {string} [props.className] - Clases CSS adicionales para estilizar el icono
 * @returns {JSX.Element} Elemento SVG del icono de usuarios
 */
const UsersIconComponent = ({ size = 24, className }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
    <circle cx="9" cy="7" r="4" />
    <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
    <path d="M16 3.13a4 4 0 0 1 0 7.75" />
  </svg>
);
