// /src/components/details/EpisodeDetailsClient.jsx
"use client";

import { forwardRisingTap } from "@/lib/ui/risingTap";
import OptimizedImage from "@/components/ui/OptimizedImage";
import {
  useMemo,
  useEffect,
  useState,
  useCallback,
  useRef,
} from "react";
import Link from "next/link";
import { sendEmbeddedDetailsAction } from "@/lib/navigation/embeddedDetails";
import { useRouter } from "@/lib/offline/useOfflineRouter";
import { motion } from "framer-motion";
import { SwiperSlide } from "swiper/react";
import "swiper/swiper-bundle.css";
// Carrusel con flechas COMPARTIDO (mismo componente que usan DetailsClient y DetailModal).
import DetailsArrowCarousel from "@/components/details/DetailsArrowCarousel";

import {
  Calendar as CalendarIcon,
  Clock as ClockIcon,
  Star as StarIcon,
  Users as UsersIcon,
  MonitorPlay,
  Link2,
  Play as PlayIcon,
} from "lucide-react";
import { offlineMutationFetch } from "@/lib/offline/syncQueue";

import DetailsInfoTabs from "@/components/details/DetailsInfoTabs";
import { AnimatedSection } from "@/components/details/AnimatedSection";
import AnimatedPosterFrame from "@/components/details/AnimatedPosterFrame";
import EpisodeStillStack, {
  useEpisodeStillStackLoad,
} from "@/components/details/EpisodeStillStack";
import {
  MOBILE_ACTIONS_ENTRY_ANIMATION,
  MOBILE_REVEAL_BASE,
  MOBILE_STATS_REVEAL_BASE,
  MOBILE_SCOREBOARD_ENTRY_ANIMATION,
  MOBILE_SCOREBOARD_REVEAL_ANIMATION,
  MobileHeroCover,
  useMobileDetailsHero,
} from "@/components/details/MobileDetailsHero";
import { observeDetailsSections } from "@/lib/details/touchSections";
import useFitTextLines from "@/lib/hooks/useFitTextLines";
import { useIsHistoryNavigation } from "@/lib/hooks/useIsHistoryNavigation";
import StreamingHoverOverlay from "@/components/details/StreamingHoverOverlay";
import DetailsScoreboardPanel, {
  ScoreboardPill,
  ScoreboardPillRow,
} from "@/components/details/DetailsScoreboardPanel";
import { ActionShareButton, ScoreboardTile } from "@/components/details/DetailHeaderBits";
import { traktStateWithCompletedProgress } from "@/lib/details/traktHistoryMutations";
import { buildShareCardPayload } from "@/lib/details/shareCard";
import EpisodeCard from "@/components/details/EpisodeCard";
import ExternalLinksModal from "@/components/details/ExternalLinksModal";
import {
  buildTraktHref,
  buildImdbEpisodeHref,
} from "@/lib/details/ratingLinks";
import { pickPrimaryProvider } from "@/lib/streaming/platformWordmark";
import {
  createPlatformItem,
  dedupeStreamingProviders,
} from "@/lib/streaming/providers";
import usePlexProvider from "@/lib/streaming/usePlexProvider";
import { getLocalInProgress } from "@/lib/api/progressClient";
import {
  formatDateEs,
  formatCountShort,
} from "@/lib/details/formatters";
import { buildTvExternalLinks, tvWikipediaQuery } from "@/lib/details/tvExternalLinks";
import {
  fetchSeriesGraphRatingsCached,
  getSeriesGraphEpisodeRating,
} from "@/lib/details/seriesGraphRatings";
import TraktWatchedModal from "@/components/trakt/TraktWatchedModal";
import SubrouteDetailsActionRow from "@/components/details/SubrouteDetailsActionRow";
import { getAdjacentEpisodeHrefs } from "@/lib/details/subrouteNavigation";
import { useDetailsSubrouteSwipe } from "@/lib/navigation/detailsSubrouteSwipe";
import useWarmSubrouteNeighbors from "@/lib/navigation/useWarmSubrouteNeighbors";
import { usePathname } from "next/navigation";
import {
  invalidateTraktGetCache,
  traktGetItemStatus,
  traktGetShowWatched,
  traktSetEpisodeWatched,
  traktGetEpisodePlays,
  traktAddEpisodePlay,
  traktRemoveWatchPlay,
} from "@/lib/api/traktClient";
import { contentLocaleQuery, tr } from "@/lib/language/activeLanguage";
import { useLanguage } from "@/lib/language/LanguageProvider";

const episodeScoreboardCache = new Map();
const episodeScoreboardInflight = new Map();
const episodeStatsCache = new Map();
const episodeStatsInflight = new Map();
const episodeImdbCache = new Map();
const episodeImdbInflight = new Map();

function normalizeWatchedBySeason(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value;
}

function getWatchedSeasonEpisodes(watchedBySeason, seasonNumber) {
  if (!watchedBySeason || typeof watchedBySeason !== "object") return [];
  const value =
    watchedBySeason?.[Number(seasonNumber)] ??
    watchedBySeason?.[String(Number(seasonNumber))];
  return Array.isArray(value) ? value : [];
}

function scheduleAfterFirstPaint(task, delay = 0) {
  if (typeof window === "undefined") return () => {};

  let cancelled = false;
  let idleId = null;
  const timerId = window.setTimeout(() => {
    if (cancelled) return;

    if (typeof window.requestIdleCallback === "function") {
      idleId = window.requestIdleCallback(
        () => {
          if (!cancelled) task();
        },
        { timeout: 1200 },
      );
      return;
    }

    task();
  }, delay);

  return () => {
    cancelled = true;
    window.clearTimeout(timerId);
    if (idleId != null && typeof window.cancelIdleCallback === "function") {
      window.cancelIdleCallback(idleId);
    }
  };
}

async function fetchEpisodeScoreboardCached({
  showId,
  seasonNumber,
  episodeNumber,
  signal,
}) {
  const key = `${showId}:${seasonNumber}:${episodeNumber}`;
  if (episodeScoreboardCache.has(key)) {
    return episodeScoreboardCache.get(key);
  }
  if (episodeScoreboardInflight.has(key)) {
    return episodeScoreboardInflight.get(key);
  }

  const promise = fetch(
    `/api/scoreboard/public?type=episode&id=${encodeURIComponent(showId)}&season=${encodeURIComponent(seasonNumber)}&episode=${encodeURIComponent(episodeNumber)}`,
    {
      cache: "force-cache",
      signal,
    },
  )
    .then(async (res) => {
      const json = await res.json().catch(() => null);
      const value = res.ok && json?.found ? json : null;
      if (value) {
        episodeScoreboardCache.set(key, value);
      }
      return value;
    })
    .catch((error) => {
      if (error?.name === "AbortError") throw error;
      return null;
    })
    .finally(() => {
      episodeScoreboardInflight.delete(key);
    });

  episodeScoreboardInflight.set(key, promise);
  return promise;
}

async function fetchEpisodeStatsCached({
  showId,
  seasonNumber,
  episodeNumber,
  signal,
}) {
  const key = `${showId}:${seasonNumber}:${episodeNumber}`;
  if (episodeStatsCache.has(key)) {
    return episodeStatsCache.get(key);
  }
  if (episodeStatsInflight.has(key)) {
    return episodeStatsInflight.get(key);
  }

  const promise = fetch(
    `/api/trakt/stats?type=episode&tmdbId=${encodeURIComponent(showId)}&season=${encodeURIComponent(seasonNumber)}&episode=${encodeURIComponent(episodeNumber)}`,
    {
      cache: "force-cache",
      signal,
    },
  )
    .then(async (res) => {
      const json = await res.json().catch(() => null);
      const hasNumericStats = Object.values(json?.stats || {}).some(
        (value) => typeof value === "number",
      );
      const value = res.ok && json?.found && hasNumericStats ? json : null;
      if (value) {
        episodeStatsCache.set(key, value);
      }
      return value;
    })
    .catch((error) => {
      if (error?.name === "AbortError") throw error;
      return null;
    })
    .finally(() => {
      episodeStatsInflight.delete(key);
    });

  episodeStatsInflight.set(key, promise);
  return promise;
}

async function fetchEpisodeImdbCached({
  showId,
  seasonNumber,
  episodeNumber,
  imdbId,
  signal,
}) {
  const key = `${showId}:${imdbId}:${seasonNumber}:${episodeNumber}`;
  if (episodeImdbCache.has(key)) {
    return episodeImdbCache.get(key);
  }
  if (episodeImdbInflight.has(key)) {
    return episodeImdbInflight.get(key);
  }

  const qs = new URLSearchParams({
    season: String(seasonNumber),
    episode: String(episodeNumber),
    imdbId: String(imdbId),
  });

  const promise = fetch(`/api/tv/${showId}/episode-imdb?${qs}`, {
    cache: "force-cache",
    signal,
  })
    .then(async (res) => {
      const json = await res.json().catch(() => null);
      const value =
        res.ok &&
        (typeof json?.imdb?.rating === "number" ||
          typeof json?.imdb?.votes === "number")
          ? json.imdb
          : null;
      if (value) {
        episodeImdbCache.set(key, value);
      }
      return value;
    })
    .catch((error) => {
      if (error?.name === "AbortError") throw error;
      return null;
    })
    .finally(() => {
      episodeImdbInflight.delete(key);
    });

  episodeImdbInflight.set(key, promise);
  return promise;
}

function SectionTitle({ title, icon: Icon, className = "" }) {
  return (
    <div
      className={`flex items-center gap-3 sm:gap-4 mb-8 w-full ${className}`}
    >
      {Icon && (
        <div className="relative flex items-center justify-center w-11 h-11 sm:w-12 sm:h-12 rounded-[14px] bg-yellow-500/5 backdrop-blur-2xl shadow-[0_4px_24px_rgba(234,179,8,0.12)] shrink-0 overflow-hidden group-hover/section:bg-yellow-500/10 group-hover/section:shadow-[0_8px_32px_rgba(234,179,8,0.2)] transition-all duration-500">
          <div className="absolute inset-0 bg-gradient-to-br from-yellow-400/20 via-transparent to-transparent opacity-60" />
          <div className="absolute inset-0 shadow-[inset_0_1px_2px_rgba(255,255,255,0.15),inset_0_-1px_2px_rgba(0,0,0,0.2)] rounded-[14px] pointer-events-none" />
          <Icon className="relative z-10 w-5 h-5 sm:w-6 sm:h-6 text-yellow-500 group-hover/section:text-yellow-400 group-hover/section:scale-110 transition-all duration-500 drop-shadow-[0_2px_8px_rgba(234,179,8,0.4)]" />
        </div>
      )}
      <h2 className="text-2xl sm:text-[28px] font-black tracking-tight text-white drop-shadow-md shrink-0">
        {title}
      </h2>
      <div className="ml-2 sm:ml-4 flex-1 h-px bg-gradient-to-r from-white/20 via-white/5 to-transparent relative flex items-center">
        <div className="absolute left-0 w-2 h-2 rounded-full bg-yellow-500 shadow-[0_0_12px_rgba(234,179,8,1)] opacity-40 group-hover/section:opacity-100 group-hover/section:scale-150 transition-all duration-500" />
        <div className="absolute left-0 w-16 sm:w-24 h-[2px] bg-gradient-to-r from-yellow-500 to-transparent opacity-0 group-hover/section:opacity-100 transition-opacity duration-500" />
      </div>
    </div>
  );
}

export default function EpisodeDetailsClient({
  showId,
  seasonNumber,
  episodeNumber,
  show,
  episode,
  season,
  initialScoreboard,
  initialShowWatched,
  imdb,
  imdbId,
  imdbUrl,
  // Portada móvil: imágenes del episodio a apilar (resueltas en el servidor,
  // lib/details/episodeHeroStills).
  heroStillPaths = [],
  // Fondo de escritorio: una imagen distinta de la del hero si la hay
  // (pickEpisodeBackdrop, en el servidor).
  backdropPath = null,
}) {
  const { t } = useLanguage();
  const router = useRouter();
  const traktRequestIdRef = useRef(0);

  const showName = show?.name || t("Serie");
  const epName = episode?.name || t("Episodio {episodeNumber}", { episodeNumber });
  const shareText = t("Echa un vistazo a {epName} de {showName} en The Show Verse", { epName, showName });
  const traktShowWatchedStorageKey = `showverse:trakt:showWatched:${showId}`;
  const episodeExternalLinks = useMemo(
    () =>
      buildTvExternalLinks({
        showId,
        title: showName,
        originalTitle: show?.original_name,
        homepage: show?.homepage,
        externalIds: show?.external_ids,
      }),
    [showId, showName, show?.original_name, show?.homepage, show?.external_ids, t],
  );
  const showWikipediaQuery = useMemo(
    () => tvWikipediaQuery({ showId, externalIds: show?.external_ids }),
    [showId, show?.external_ids],
  );

  const stillPath = episode?.still_path || null;
  const adjacentEpisodeHrefs = useMemo(
    () =>
      getAdjacentEpisodeHrefs(
        showId,
        seasonNumber,
        episodeNumber,
        season?.episodes,
      ),
    [showId, seasonNumber, episodeNumber, season?.episodes],
  );
  const nextEpisodes = useMemo(
    () =>
      (Array.isArray(season?.episodes) ? season.episodes : [])
        .filter((item) => Number(item?.episode_number) > Number(episodeNumber))
        .sort((a, b) => Number(a?.episode_number) - Number(b?.episode_number))
        .slice(0, 3),
    [season?.episodes, episodeNumber],
  );
  // En móvil, deslizar lleva a el episodio anterior/siguiente: los mismos destinos que
  // las flechas de la fila de acciones (MobileUserPageSwipeNavigation).
  const pathname = usePathname();
  useDetailsSubrouteSwipe(pathname, adjacentEpisodeHrefs.previousHref, adjacentEpisodeHrefs.nextHref);
  useWarmSubrouteNeighbors(adjacentEpisodeHrefs.previousHref, adjacentEpisodeHrefs.nextHref);
  const showPosterPath = show?.poster_path || null;
  const airDate = episode?.air_date ? formatDateEs(episode.air_date) : null;
  const runtime = Number(episode?.runtime || 0) || null;
  const vote =
    typeof episode?.vote_average === "number" && episode.vote_average > 0
      ? episode.vote_average
      : null;
  const voteCount =
    typeof episode?.vote_count === "number" ? episode.vote_count : null;

  const [episodeCredits, setEpisodeCredits] = useState(
    () => episode?.credits || null,
  );
  const cast = Array.isArray(episodeCredits?.cast) ? episodeCredits.cast : [];
  const guestStars = Array.isArray(episodeCredits?.guest_stars)
    ? episodeCredits.guest_stars
    : [];
  const initialWatchedBySeason = useMemo(
    () => normalizeWatchedBySeason(initialShowWatched?.watchedBySeason),
    [initialShowWatched],
  );
  const hasInitialShowWatched = !!initialWatchedBySeason;

  const tmdbEpisodeUrl = `https://www.themoviedb.org/tv/${showId}/season/${seasonNumber}/episode/${episodeNumber}`;

  // ---- MÓVIL: cabecera inmersiva, la de las temporadas (details/MobileDetailsHero) ----
  // El episodio no tiene póster: la portada vertical son sus imágenes
  // horizontales apiladas (EpisodeStillStack), pegada arriba y a los lados.
  // Debajo, el título, los botones y el marcador como en las temporadas; con el
  // scroll la portada da paso a la primera imagen difuminada de fondo.
  const mobileStillPaths = heroStillPaths?.length
    ? heroStillPaths
    : stillPath
      ? [stillPath]
      : [];
  const isBackNav = useIsHistoryNavigation();
  const animateMobileEntry = !isBackNav;
  // La portada (y con ella título y botones) aparece cuando TODAS sus bandas
  // están listas, no solo la primera: ver EpisodeStillStack.
  const mobileStillStackLoad = useEpisodeStillStackLoad(mobileStillPaths);
  // El fondo de página reutiliza la composición completa de la portada, no
  // una sola imagen ampliada. Tiene su propio estado de carga porque se pinta
  // en una capa distinta a la portada fija.
  const pageBackgroundStackLoad = useEpisodeStillStackLoad(mobileStillPaths);
  const desktopBackgroundPath = backdropPath || stillPath;
  const desktopBackgroundStyle = desktopBackgroundPath
    ? { backgroundImage: `url(https://image.tmdb.org/t/p/original${desktopBackgroundPath})` }
    : null;
  const mobileCoverReady = mobileStillStackLoad.ready;
  useEffect(() => {
    if (mobileCoverReady) sendEmbeddedDetailsAction("hero-ready");
  }, [mobileCoverReady]);
  // Título del episodio en el teléfono: como mucho DOS líneas. Los nombres
  // largos bajan de tamaño (36 → 20 px) en vez de ocupar 3-4 líneas.
  const mobileTitleRef = useFitTextLines({
    lines: 2,
    min: 20,
    max: 36,
    deps: [epName, mobileCoverReady],
  });
  const {
    rootRef: heroRootRef,
    coverSpacerRef: heroCoverSpacerRef,
    actionRowRef: heroActionRowRef,
    scoreboardRef: heroScoreboardRef,
    secondaryTriggerRef: heroSecondaryTriggerRef,
    isPhone,
    scoreboardMode: heroScoreboardMode,
    revealProps: heroRevealProps,
    statsRevealProps: heroStatsRevealProps,
    rootStyle: heroRootStyle,
  } = useMobileDetailsHero(true, { lock: mobileCoverReady, fitCover: true,
    fitGap: 20,
    fitCoverMinRatio: 0,
    // Como las temporadas: botones siempre a la vista sobre el navbar; el
    // marcador, de entrada solo si cabe sin recortar mucho la portada.
    fitCoverPosterRatio: 1.5,
    fitCoverScoreboardOptional: true,
    fitCoverOverlap: false,
  });
  // Qué cabe bajo los botones sin recortar la portada (solo teléfono).
  const mobileScoreboardMode = isPhone ? heroScoreboardMode : "full";

  const [isMounted, setIsMounted] = useState(false);
  const [episodeStreamingProviders, setEpisodeStreamingProviders] = useState(
    [],
  );

  // Plataforma principal del overlay, según orden de prioridad (Netflix, Prime,
  // Crunchyroll, HBO Max, Disney+, Movistar+).
  const primaryEpisodeProvider = useMemo(
    () => pickPrimaryProvider(episodeStreamingProviders),
    [episodeStreamingProviders],
  );
  // Plex del usuario: enlaza a ESTE episodio en su servidor (y en la app de
  // Android), solo si lo tiene. Va al final, como en DetailsClient.
  const plexProvider = usePlexProvider({
    title: show?.name || show?.original_name,
    tmdbId: showId,
    year: String(show?.first_air_date || "").slice(0, 4),
    imdbId: show?.external_ids?.imdb_id || imdbId,
    season: seasonNumber,
    episode: episodeNumber,
  });
  const episodePlatformItems = useMemo(
    () =>
      // Mismo criterio que DetailsClient: una plataforma con varias ofertas
      // (con anuncios, canal de Prime…) llega repetida con el mismo id.
      dedupeStreamingProviders(
        plexProvider
          ? [...episodeStreamingProviders, plexProvider]
          : episodeStreamingProviders,
      )
        .slice(0, 6)
        .map((provider) =>
          createPlatformItem(provider, {
            endpointType: "tv",
            justwatchUrl: null,
            title: showName,
          }),
        )
        .filter((provider) => provider.icon && provider.hasValidLink),
    [episodeStreamingProviders, plexProvider, showName, t],
  );
  const episodeProduction = useMemo(
    () =>
      (Array.isArray(show?.production_companies)
        ? show.production_companies
        : []
      )
        .slice(0, 3)
        .map((company) => company?.name)
        .filter(Boolean)
        .join(", ") || null,
    [show?.production_companies],
  );
  const showCreators = useMemo(
    () =>
      (Array.isArray(show?.created_by) ? show.created_by : [])
        .map((creator) => creator?.name)
        .filter(Boolean)
        .join(", "),
    [show?.created_by],
  );
  const showNetwork = useMemo(
    () =>
      (Array.isArray(show?.networks) ? show.networks : [])
        .map((network) => network?.name)
        .filter(Boolean)
        .join(", "),
    [show?.networks],
  );
  const episodeDetailCards = useMemo(
    () => [
      { icon: MonitorPlay, label: t("Serie"), value: showName },
      { icon: CalendarIcon, label: t("Emisión"), value: airDate || "—" },
      {
        icon: ClockIcon,
        label: t("Duración"),
        value: runtime ? `${runtime} min` : "—",
      },
      {
        icon: StarIcon,
        label: t("Episodio"),
        value: t("T{season} · E{episode}", { season: seasonNumber, episode: episodeNumber }),
      },
    ],
    [showName, airDate, runtime, seasonNumber, episodeNumber, t],
  );

  useEffect(() => {
    setIsMounted(true);
  }, []);

  // Progreso de reproduccion local ("Continuar viendo") de ESTE episodio.
  // Si hay una fila en watch_progress para esta serie + temporada + episodio,
  // pintamos el mismo indicador integrado en la imagen que usa DetailsClient.
  const [inProgressPct, setInProgressPct] = useState(null);

  useEffect(() => {
    if (!showId || !seasonNumber || !episodeNumber) {
      setInProgressPct(null);
      return;
    }

    let abort = false;
    (async () => {
      const rows = await getLocalInProgress();
      if (abort) return;

      const match = (Array.isArray(rows) ? rows : []).find(
        (r) =>
          Number(r?.tmdbId) === Number(showId) &&
          r?.mediaType === "tv" &&
          Number(r?.season) === Number(seasonNumber) &&
          Number(r?.episode) === Number(episodeNumber),
      );
      const pct =
        match && typeof match.percent === "number"
          ? Math.round(Math.min(1, Math.max(0, match.percent)) * 100)
          : 0;

      setInProgressPct(pct >= 1 && pct < 100 ? pct : null);
    })();

    return () => {
      abort = true;
    };
  }, [showId, seasonNumber, episodeNumber]);

  useEffect(() => {
    setEpisodeCredits(episode?.credits || null);
  }, [episode, showId, seasonNumber, episodeNumber]);

  useEffect(() => {
    const controller = new AbortController();

    async function loadEpisodeStreamingLinks() {
      try {
        const params = new URLSearchParams({
          title: showName,
          tmdbId: String(showId),
          season: String(seasonNumber),
          episode: String(episodeNumber),
        });
        const showYear = Number(String(show?.first_air_date || "").slice(0, 4));
        if (Number.isInteger(showYear) && showYear > 0) {
          params.set("year", String(showYear));
        }

        const response = await fetch(`/api/streaming/episode-links?${params}`, {
          cache: "force-cache",
          signal: controller.signal,
        });
        if (!response.ok) return;

        const payload = await response.json().catch(() => null);
        const providers = Array.isArray(payload?.providers)
          ? payload.providers.filter(
              (provider) =>
                provider?.provider_id != null &&
                typeof provider?.provider_name === "string" &&
                typeof provider?.logo_path === "string" &&
                typeof provider?.url === "string" &&
                provider.url.startsWith("https://"),
            )
          : [];
        setEpisodeStreamingProviders(providers);
      } catch (error) {
        if (error?.name !== "AbortError") {
          console.warn("No se pudieron cargar los enlaces del episodio:", error);
        }
      }
    }

    setEpisodeStreamingProviders([]);
    loadEpisodeStreamingLinks();
    return () => controller.abort();
  }, [
    showId,
    seasonNumber,
    episodeNumber,
    showName,
    show?.first_air_date,
  ]);

  const parseScoreboardData = useCallback((r) => {
    if (!r?.found) return null;
    return {
      loading: false,
      rating:
        typeof r?.community?.rating === "number" ? r.community.rating : null,
      votes: typeof r?.community?.votes === "number" ? r.community.votes : null,
      stats: r?.stats || null,
      traktUrl: r?.traktUrl || null,
    };
  }, []);

  const hasNumericScoreboardStats = useCallback(
    (stats) =>
      Object.values(stats || {}).some((value) => typeof value === "number"),
    [],
  );

  const defaultScoreboard = useMemo(
    () => ({
      loading: false,
      rating: null,
      votes: null,
      stats: null,
      traktUrl: null,
    }),
    [],
  );

  const parsedInitialScoreboard = useMemo(
    () => parseScoreboardData(initialScoreboard),
    [initialScoreboard, parseScoreboardData],
  );
  const initialScoreboardHasStats = useMemo(
    () => hasNumericScoreboardStats(parsedInitialScoreboard?.stats),
    [parsedInitialScoreboard, hasNumericScoreboardStats],
  );

  // Trakt scoreboard
  const [tScoreboard, setTScoreboard] = useState(
    () => parsedInitialScoreboard || defaultScoreboard,
  );
  const [imdbData, setImdbData] = useState(() => imdb || null);
  // CARGANDO ≠ SIN PUNTUACIÓN. Guardan la ficha cuya consulta ya terminó (con
  // valor, sin él o con error): hasta entonces la insignia va `pending` y el
  // panel reserva su hueco en vez de pintar "-" justo antes de la cifra real.
  const scoreKey = `${showId}:${seasonNumber}:${episodeNumber}`;
  const [traktScoreSettledKey, setTraktScoreSettledKey] = useState(null);
  const [imdbScoreSettledKey, setImdbScoreSettledKey] = useState(null);
  const [watchedBySeason, setWatchedBySeason] = useState(
    () => initialWatchedBySeason || {},
  );
  const [watchedBySeasonLoaded, setWatchedBySeasonLoaded] = useState(
    hasInitialShowWatched,
  );

  const traktDecimal = useMemo(() => {
    if (tScoreboard.rating == null) return null;
    const v = Number(tScoreboard.rating); // Trakt ya viene 0..10
    if (!Number.isFinite(v) || v <= 0) return null;
    return v.toFixed(1); // punto
  }, [tScoreboard.rating]);

  useEffect(() => {
    const key = `${showId}:${seasonNumber}:${episodeNumber}`;
    if (initialScoreboard && initialScoreboardHasStats) {
      episodeScoreboardCache.set(key, initialScoreboard);
    }
  }, [
    showId,
    seasonNumber,
    episodeNumber,
    initialScoreboard,
    initialScoreboardHasStats,
  ]);

  useEffect(() => {
    setTScoreboard(parsedInitialScoreboard || defaultScoreboard);
  }, [parsedInitialScoreboard, defaultScoreboard]);

  useEffect(() => {
    if (initialScoreboardHasStats) return;

    let alive = true;
    const controller = new AbortController();
    const cancelSchedule = scheduleAfterFirstPaint(async () => {
      try {
        let json = await fetchEpisodeScoreboardCached({
          showId,
          seasonNumber,
          episodeNumber,
          signal: controller.signal,
        });
        if (!alive) return;

        const parsed = parseScoreboardData(json);
        const hasStats = hasNumericScoreboardStats(parsed?.stats);

        if (!hasStats) {
          const statsOnly = await fetchEpisodeStatsCached({
            showId,
            seasonNumber,
            episodeNumber,
            signal: controller.signal,
          });
          if (!alive) return;

          if (statsOnly?.found && hasNumericScoreboardStats(statsOnly?.stats)) {
            json = {
              ...(json || {}),
              found: true,
              traktUrl: json?.traktUrl || statsOnly?.traktUrl || null,
              community: json?.community || null,
              stats: statsOnly.stats,
            };
          }
        }

        setTScoreboard(parseScoreboardData(json) || defaultScoreboard);
        setTraktScoreSettledKey(scoreKey);
      } catch (error) {
        if (!alive || error?.name === "AbortError") return;
        setTScoreboard(defaultScoreboard);
        setTraktScoreSettledKey(scoreKey);
      }
    }, 80);

    return () => {
      alive = false;
      controller.abort();
      cancelSchedule();
    };
  }, [
    showId,
    seasonNumber,
    episodeNumber,
    initialScoreboardHasStats,
    parseScoreboardData,
    hasNumericScoreboardStats,
    defaultScoreboard,
    scoreKey,
  ]);

  useEffect(() => {
    setImdbData(imdb || null);
  }, [imdb, showId, seasonNumber, episodeNumber]);

  useEffect(() => {
    const key = `${showId}:${imdbId}:${seasonNumber}:${episodeNumber}`;
    if (imdb && imdbId) {
      episodeImdbCache.set(key, imdb);
    }
  }, [showId, imdbId, seasonNumber, episodeNumber, imdb]);

  useEffect(() => {
    if (imdb?.rating != null) return;

    let alive = true;
    const controller = new AbortController();
    const cancelSchedule = scheduleAfterFirstPaint(async () => {
      try {
        let nextImdb = null;

        const seriesGraphRatings = await fetchSeriesGraphRatingsCached({
          showId,
          title: showName,
          signal: controller.signal,
        });
        nextImdb = getSeriesGraphEpisodeRating({
          ratings: seriesGraphRatings,
          seasonNumber,
          episodeNumber,
          tmdbSeasons: show?.seasons,
          showId,
          title: showName,
        });

        if (nextImdb?.rating == null && imdbId) {
          nextImdb = await fetchEpisodeImdbCached({
            showId,
            seasonNumber,
            episodeNumber,
            imdbId,
            signal: controller.signal,
          });
        }

        if (alive) {
          setImdbData(nextImdb);
          setImdbScoreSettledKey(scoreKey);
        }
      } catch (error) {
        if (!alive || error?.name === "AbortError") return;
        setImdbData(null);
        setImdbScoreSettledKey(scoreKey);
      }
    }, 120);

    return () => {
      alive = false;
      controller.abort();
      cancelSchedule();
    };
  }, [
    showId,
    seasonNumber,
    episodeNumber,
    imdbId,
    imdb,
    showName,
    show?.seasons,
    scoreKey,
  ]);

  useEffect(() => {
    if (episodeCredits) return;

    let alive = true;
    const controller = new AbortController();
    const cancelSchedule = scheduleAfterFirstPaint(async () => {
      try {
        const res = await fetch(
          `/api/tmdb/tv/${encodeURIComponent(showId)}/season/${encodeURIComponent(seasonNumber)}/episode/${encodeURIComponent(episodeNumber)}/credits${contentLocaleQuery()}`,
          { cache: "force-cache", signal: controller.signal },
        );
        if (!res.ok) return;
        const credits = await res.json().catch(() => null);
        if (!alive) return;
        if (
          Array.isArray(credits?.cast) ||
          Array.isArray(credits?.guest_stars)
        ) {
          setEpisodeCredits(credits);
        }
      } catch (error) {
        if (alive && error?.name !== "AbortError") {
          setEpisodeCredits(null);
        }
      }
    }, 420);

    return () => {
      alive = false;
      controller.abort();
      cancelSchedule();
    };
  }, [episodeCredits, showId, seasonNumber, episodeNumber]);

  // =========================
  // Rating SOLO Trakt + StarRating
  // =========================
  const [userRating, setUserRating] = useState(null);
  // Arranca cargando: la estrella vacía no se muestra hasta saber si ya hay
  // una puntuación (mismo criterio que DetailsClient).
  const [ratingLoading, setRatingLoading] = useState(true);
  const [ratingSaving, setRatingSaving] = useState(false);
  const [traktConnected, setTraktConnected] = useState(true);

  // Estado de Trakt para watched
  const [trakt, setTrakt] = useState({
    loading: false,
    connected: hasInitialShowWatched
      ? initialShowWatched?.connected !== false
      : false,
    found: hasInitialShowWatched ? initialShowWatched?.found !== false : false,
    watched: getWatchedSeasonEpisodes(initialWatchedBySeason, seasonNumber)
      .map((value) => Number(value))
      .includes(Number(episodeNumber)),
    error: "",
    traktId: initialShowWatched?.traktId ?? null,
  });
  // Igual que en DetailsClient, el botón de vistos no muestra icono hasta
  // conocer el estado real (instantánea del servidor, caché o respuesta de
  // Trakt, incluido un error). Antes se pintaba "no visto" y cambiaba de golpe.
  const [watchedStateSettled, setWatchedStateSettled] = useState(
    hasInitialShowWatched,
  );
  const [watchedBusy, setWatchedBusy] = useState(false);
  const [episodePlaysOpen, setEpisodePlaysOpen] = useState(false);
  const [platformsOpen, setPlatformsOpen] = useState(false);
  const [externalLinksOpen, setExternalLinksOpen] = useState(false);
  const [episodePlaysLoading, setEpisodePlaysLoading] = useState(false);
  const [episodePlaysLoaded, setEpisodePlaysLoaded] = useState(false);
  const [episodePlays, setEpisodePlays] = useState({
    plays: 0,
    history: [],
    lastWatchedAt: null,
  });

  // Cargar rating del usuario (Trakt) en segundo plano.
  useEffect(() => {
    let alive = true;
    const controller = new AbortController();
    setUserRating(null);
    setRatingLoading(true);
    const cancelSchedule = scheduleAfterFirstPaint(async () => {
      try {
        const res = await fetch(
          `/api/trakt/ratings?type=episode&tmdbId=${Number(showId)}&season=${Number(seasonNumber)}&episode=${Number(
            episodeNumber,
          )}`,
          { cache: "no-store", signal: controller.signal },
        );

        if (!alive) return;

        if (res.status === 401) {
          setTraktConnected(false);
          setUserRating(null);
          return;
        }

        setTraktConnected(true);

        const j = await res.json().catch(() => ({}));
        setUserRating(typeof j?.rating === "number" ? j.rating : null);
      } catch (e) {
        if (e?.name === "AbortError") return;
        console.error(e);
        if (alive) {
          setUserRating(null);
          setTraktConnected(false);
        }
      } finally {
        if (alive) setRatingLoading(false);
      }
    }, 160);

    return () => {
      alive = false;
      controller.abort();
      cancelSchedule();
    };
  }, [showId, seasonNumber, episodeNumber]);

  const handleRate = useCallback(
    async (val) => {
      try {
        const next = val == null || Number(val) <= 0 ? null : Number(val);

        setRatingSaving(true);
        const res = await offlineMutationFetch(
          "/api/trakt/ratings",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              type: "episode",
              tmdbId: Number(showId), // TMDb ID de la SERIE (show)
              season: Number(seasonNumber),
              episode: Number(episodeNumber),
              rating: next, // null => remove
              title: showName,
              posterPath: showPosterPath,
            }),
          },
          {
            label:
              next == null
                ? tr("Quitar valoracion de episodio")
                : tr("Guardar valoracion de episodio"),
            dedupeKey: `trakt:episode-rating:${showId}:${seasonNumber}:${episodeNumber}`,
          },
        );

        if (res.status === 401) {
          router.push(`/login?next=/details/tv/${showId}/season/${seasonNumber}/episode/${episodeNumber}`);
          return;
        }

        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(j?.error || "Trakt rating failed");

        setTraktConnected(true);
        setUserRating(next);
      } catch (e) {
        console.error(e);
      } finally {
        setRatingSaving(false);
      }
    },
    [showId, seasonNumber, episodeNumber, showName, showPosterPath, router, t],
  );

  // Trigger (mismo hueco visual que antes)
  useEffect(() => {
    let nextWatchedBySeason = initialWatchedBySeason;
    let nextLoaded = hasInitialShowWatched;
    let nextTrakt = {
      loading: false,
      connected: hasInitialShowWatched
        ? initialShowWatched?.connected !== false
        : false,
      found: hasInitialShowWatched
        ? initialShowWatched?.found !== false
        : false,
      watched: false,
      error: "",
      traktId: initialShowWatched?.traktId ?? null,
    };

    if (typeof window !== "undefined" && !hasInitialShowWatched) {
      try {
        const cachedRaw = window.localStorage.getItem(
          traktShowWatchedStorageKey,
        );
        const cached = cachedRaw ? JSON.parse(cachedRaw) : null;
        const cachedWatched = normalizeWatchedBySeason(cached?.watchedBySeason);
        if (cachedWatched) {
          nextWatchedBySeason = cachedWatched;
          nextLoaded = true;
          nextTrakt = {
            loading: false,
            connected:
              typeof cached?.connected === "boolean" ? cached.connected : true,
            found: typeof cached?.found === "boolean" ? cached.found : true,
            watched: false,
            error: "",
            traktId: cached?.traktId ?? null,
          };
        }
      } catch {}
    }

    const seasonEpisodes = getWatchedSeasonEpisodes(
      nextWatchedBySeason,
      seasonNumber,
    );
    const isWatched = seasonEpisodes
      .map((value) => Number(value))
      .includes(Number(episodeNumber));

    traktRequestIdRef.current += 1;
    setWatchedBySeason(nextWatchedBySeason || {});
    setWatchedBySeasonLoaded(nextLoaded);
    setWatchedStateSettled(nextLoaded);
    setTrakt({
      ...nextTrakt,
      watched: isWatched,
    });
  }, [
    showId,
    seasonNumber,
    episodeNumber,
    initialShowWatched,
    initialWatchedBySeason,
    hasInitialShowWatched,
    traktShowWatchedStorageKey,
  ]);

  const applyShowWatchedPayload = useCallback(
    (payload) => {
      const nextWatchedBySeason =
        normalizeWatchedBySeason(payload?.watchedBySeason) || {};
      const seasonEpisodes = getWatchedSeasonEpisodes(
        nextWatchedBySeason,
        seasonNumber,
      );
      const isWatched = seasonEpisodes
        .map((value) => Number(value))
        .includes(Number(episodeNumber));

      setWatchedBySeason(nextWatchedBySeason);
      setWatchedBySeasonLoaded(true);
      setWatchedStateSettled(true);
      setTrakt((prev) => ({
        ...prev,
        loading: false,
        connected:
          typeof payload?.connected === "boolean"
            ? payload.connected
            : prev.connected,
        found: payload?.found !== false,
        watched: isWatched,
        error: "",
        traktId: payload?.traktId ?? prev.traktId ?? null,
      }));

      return isWatched;
    },
    [seasonNumber, episodeNumber],
  );

  const reloadEpisodeTraktState = useCallback(
    async ({ background = false } = {}) => {
      const requestId = traktRequestIdRef.current + 1;
      traktRequestIdRef.current = requestId;

      setTrakt((prev) => ({
        ...prev,
        loading: background ? prev.loading : true,
        error: "",
      }));

      try {
        const statusRes = await traktGetItemStatus({
          type: "show",
          tmdbId: Number(showId),
        });

        if (requestId !== traktRequestIdRef.current) return null;

        if (!statusRes?.connected) {
          const nextState = {
            loading: false,
            connected: false,
            found: watchedBySeasonLoaded,
            watched: trakt.watched,
            error: "",
            traktId: null,
          };
          setTrakt(nextState);
          setWatchedStateSettled(true);
          setTraktConnected(false);
          return nextState;
        }

        setTraktConnected(true);

        const watchedRes = await traktGetShowWatched({
          tmdbId: Number(showId),
        });
        if (requestId !== traktRequestIdRef.current) return null;

        applyShowWatchedPayload({
          connected: true,
          found: watchedRes?.found !== false,
          traktId: watchedRes?.traktId ?? statusRes?.traktId ?? null,
          watchedBySeason: watchedRes?.watchedBySeason,
        });
        return watchedRes;
      } catch (e) {
        console.error("Error cargando estado Trakt:", e);
        if (requestId !== traktRequestIdRef.current) return null;

        const isTransient =
          e?.code === "TRAKT_TRANSIENT" ||
          /timeout|rate limit|tempor|aborted|fetch|network/i.test(
            e?.message || "",
          );

        let nextState = null;
        setWatchedStateSettled(true);
        setTrakt((prev) => {
          nextState = {
            ...prev,
            loading: false,
            connected: isTransient ? prev.connected : false,
            error: isTransient ? "" : e?.message || "Error",
          };
          return nextState;
        });

        if (!isTransient) setTraktConnected(false);
        return nextState;
      }
    },
    [showId, watchedBySeasonLoaded, trakt.watched, applyShowWatchedPayload],
  );

  useEffect(() => {
    if (typeof window === "undefined") return;

    try {
      if (watchedBySeasonLoaded && trakt?.connected) {
        window.localStorage.setItem(
          traktShowWatchedStorageKey,
          JSON.stringify({
            connected: !!trakt.connected,
            found: !!trakt.found,
            traktId: trakt.traktId ?? null,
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
    watchedBySeasonLoaded,
    trakt?.connected,
    trakt?.found,
    trakt?.traktId,
    watchedBySeason,
    traktShowWatchedStorageKey,
  ]);

  useEffect(() => {
    const timer = window.setTimeout(
      () => {
        void reloadEpisodeTraktState({ background: true });
      },
      hasInitialShowWatched ? 2500 : 0,
    );

    return () => window.clearTimeout(timer);
  }, [reloadEpisodeTraktState, hasInitialShowWatched]);

  useEffect(() => {
    let cancelled = false;
    const timers = [];
    let ignoreFirstPageShow = true;

    const syncEpisodeTraktState = async ({ force = false } = {}) => {
      if (!force && watchedBusy) return;
      const latest = await reloadEpisodeTraktState({ background: true });
      if (cancelled) return;
      if (latest?.connected) setTraktConnected(true);
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void syncEpisodeTraktState();
      }
    };
    const handlePageShow = () => {
      if (ignoreFirstPageShow) {
        ignoreFirstPageShow = false;
        return;
      }
      void syncEpisodeTraktState();
    };

    window.addEventListener("focus", syncEpisodeTraktState);
    window.addEventListener("pageshow", handlePageShow);
    document.addEventListener("visibilitychange", handleVisibility);

    if (trakt.loading) {
      [900, 2200].forEach((delay) => {
        const timer = window.setTimeout(() => {
          void syncEpisodeTraktState({ force: true });
        }, delay);
        timers.push(timer);
      });
    }

    return () => {
      cancelled = true;
      timers.forEach((timer) => window.clearTimeout(timer));
      window.removeEventListener("focus", syncEpisodeTraktState);
      window.removeEventListener("pageshow", handlePageShow);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [
    reloadEpisodeTraktState,
    trakt.loading,
    trakt.connected,
    trakt.error,
    watchedBusy,
  ]);

  // Cargar historial de plays del episodio
  const loadEpisodePlays = useCallback(async () => {
    if (episodePlaysLoaded) return;
    setEpisodePlaysLoading(true);
    try {
      const json = await traktGetEpisodePlays({
        tmdbId: Number(showId),
        season: Number(seasonNumber),
        episode: Number(episodeNumber),
      });
      setEpisodePlays({
        plays: json?.plays ?? 0,
        history: Array.isArray(json?.history) ? json.history : [],
        lastWatchedAt: json?.lastWatchedAt ?? null,
      });
      setEpisodePlaysLoaded(true);
    } catch (e) {
      console.error("Error loading episode plays:", e);
    } finally {
      setEpisodePlaysLoading(false);
    }
  }, [showId, seasonNumber, episodeNumber, episodePlaysLoaded]);

  const handleEpisodeAddPlay = useCallback(
    async (watchedAt) => {
      setWatchedBusy(true);
      try {
        await traktAddEpisodePlay({
          tmdbId: Number(showId),
          season: Number(seasonNumber),
          episode: Number(episodeNumber),
          watchedAt,
          title: showName,
        });
        // Recargar historial después de añadir
        setEpisodePlaysLoaded(false);
        const json = await traktGetEpisodePlays({
          tmdbId: Number(showId),
          season: Number(seasonNumber),
          episode: Number(episodeNumber),
        });
        setEpisodePlays({
          plays: json?.plays ?? 0,
          history: Array.isArray(json?.history) ? json.history : [],
          lastWatchedAt: json?.lastWatchedAt ?? null,
        });
        setEpisodePlaysLoaded(true);
      } catch (e) {
        console.error("Error adding episode play:", e);
      } finally {
        setWatchedBusy(false);
      }
    },
    [showId, seasonNumber, episodeNumber, showName],
  );

  // La entrada de "Continuar viendo" del episodio se gestionó desde el modal de
  // historial: fuera el indicador y, si se dio por visto, se recargan sus plays.
  const handleEpisodeProgressChange = useCallback(
    async (event) => {
      setInProgressPct(null);
      if (event?.type !== "completed") return;
      // El botón enseña ya el visionado nuevo. Se descarta la consulta de vistos
      // que hubiera en vuelo: es anterior y lo volvería a dejar sin ver.
      traktRequestIdRef.current += 1;
      setTrakt((prev) => ({ ...prev, loading: false, watched: true }));
      setEpisodePlays((prev) => {
        const next = traktStateWithCompletedProgress(prev, event.historyItem);
        return { plays: next.plays, history: next.history, lastWatchedAt: next.lastWatchedAt };
      });
      try {
        const json = await traktGetEpisodePlays({
          tmdbId: Number(showId),
          season: Number(seasonNumber),
          episode: Number(episodeNumber),
        });
        setEpisodePlays({
          plays: json?.plays ?? 0,
          history: Array.isArray(json?.history) ? json.history : [],
          lastWatchedAt: json?.lastWatchedAt ?? null,
        });
        setEpisodePlaysLoaded(true);
      } catch (e) {
        console.error("Error reloading episode plays:", e);
      }
    },
    [showId, seasonNumber, episodeNumber],
  );

  const handleEpisodeUpdatePlay = useCallback(
    async (historyId, watchedAt) => {
      setWatchedBusy(true);
      try {
        // Remove old + add new
        await traktRemoveWatchPlay({ historyId });
        await traktAddEpisodePlay({
          tmdbId: Number(showId),
          season: Number(seasonNumber),
          episode: Number(episodeNumber),
          watchedAt,
          title: showName,
        });
        setEpisodePlaysLoaded(false);
        const json = await traktGetEpisodePlays({
          tmdbId: Number(showId),
          season: Number(seasonNumber),
          episode: Number(episodeNumber),
        });
        setEpisodePlays({
          plays: json?.plays ?? 0,
          history: Array.isArray(json?.history) ? json.history : [],
          lastWatchedAt: json?.lastWatchedAt ?? null,
        });
        setEpisodePlaysLoaded(true);
      } catch (e) {
        console.error("Error updating episode play:", e);
      } finally {
        setWatchedBusy(false);
      }
    },
    [showId, seasonNumber, episodeNumber, showName],
  );

  const handleEpisodeRemovePlay = useCallback(
    async (historyId) => {
      setWatchedBusy(true);
      try {
        await traktRemoveWatchPlay({ historyId });
        setEpisodePlaysLoaded(false);
        const json = await traktGetEpisodePlays({
          tmdbId: Number(showId),
          season: Number(seasonNumber),
          episode: Number(episodeNumber),
        });
        setEpisodePlays({
          plays: json?.plays ?? 0,
          history: Array.isArray(json?.history) ? json.history : [],
          lastWatchedAt: json?.lastWatchedAt ?? null,
        });
        setEpisodePlaysLoaded(true);
      } catch (e) {
        console.error("Error removing episode play:", e);
      } finally {
        setWatchedBusy(false);
      }
    },
    [showId, seasonNumber, episodeNumber],
  );

  // Toggle watched para el episodio
  const toggleEpisodeWatched = useCallback(async () => {
    if (trakt.loading || watchedBusy) return;

    let connected = !!trakt.connected;
    if (!connected) {
      const latest = await reloadEpisodeTraktState();
      connected = !!latest?.connected;
    }

    if (!connected) {
      router.push(`/login?next=/details/tv/${showId}/season/${seasonNumber}/episode/${episodeNumber}`);
      return;
    }

    const newWatched = !trakt.watched;
    setWatchedBusy(true);

    try {
      const res = await traktSetEpisodeWatched({
        tmdbId: Number(showId),
        season: Number(seasonNumber),
        episode: Number(episodeNumber),
        watched: newWatched,
        title: showName,
      });

      traktRequestIdRef.current += 1;
      invalidateTraktGetCache({
        tmdbId: Number(showId),
        traktId: res?.traktId ?? trakt.traktId ?? undefined,
      });
      applyShowWatchedPayload({
        connected: true,
        found: res?.found !== false,
        traktId: res?.traktId ?? trakt.traktId ?? null,
        watchedBySeason: res?.watchedBySeason,
      });
    } catch (e) {
      console.error("Error al marcar episodio:", e);
      const needsReauth = /401|unauthorized/i.test(e?.message || "");
      if (needsReauth) {
        router.push(`/login?next=/details/tv/${showId}/season/${seasonNumber}/episode/${episodeNumber}`);
        return;
      }
      await reloadEpisodeTraktState({ background: true });
    } finally {
      setWatchedBusy(false);
    }
  }, [
    trakt.loading,
    trakt.connected,
    trakt.traktId,
    trakt.watched,
    watchedBusy,
    router,
    reloadEpisodeTraktState,
    showId,
    seasonNumber,
    episodeNumber,
    showName,
    applyShowWatchedPayload,
  ]);

  // COMPARTIR (imagen y vídeo), como la ficha y las temporadas: la misma hoja y
  // las mismas rutas (/api/share/details-card y -story) con la variante de
  // episodio (`episode`). La portada es la de la cabecera móvil (las imágenes
  // apiladas de EpisodeStillStack) con «Episodio N · Temporada M» sobre el
  // nombre; la fila, los estados del usuario del episodio (visto · nota); y en
  // el vídeo, sus visionados y sus datos.
  const shareTitle = `${showName} · ${epName}`;
  const shareKicker = t("Episodio {episodeNumber} · Temporada {seasonNumber}", { episodeNumber, seasonNumber });
  // Por contenido: `mobileStillPaths` se rehace en cada render.
  const shareStillsKey = mobileStillPaths.join("|");
  const shareCard = useMemo(() => {
    const stillPaths = shareStillsKey ? shareStillsKey.split("|") : [];
    return buildShareCardPayload({
      type: "tv",
      title: epName,
      // El fondo del vídeo es la primera imagen, como el de la página al
      // hacer scroll.
      posterPath: stillPaths[0] || null,
      logoPath: null,
      episode: true,
      kicker: shareKicker,
      stillPaths,
      trakt: {
        watched: trakt.watched,
        plays: episodePlays.plays,
        badge: null,
        loading: !watchedStateSettled || (trakt.loading && !watchedBySeasonLoaded),
      },
      rating: ratingLoading ? null : userRating,
      scores: {
        tmdb: {
          value: vote?.toFixed(1),
          sub: voteCount ? formatCountShort(voteCount) : undefined,
        },
        trakt: {
          value: traktDecimal || undefined,
          sub: tScoreboard.votes ? formatCountShort(tScoreboard.votes) : undefined,
        },
        imdb: {
          value: imdbData?.rating != null ? Number(imdbData.rating).toFixed(1) : undefined,
          sub: imdbData?.votes ? formatCountShort(imdbData.votes) : undefined,
        },
      },
    });
  }, [
    epName,
    shareKicker,
    shareStillsKey,
    trakt.watched,
    trakt.loading,
    episodePlays.plays,
    watchedStateSettled,
    watchedBySeasonLoaded,
    ratingLoading,
    userRating,
    vote,
    voteCount,
    traktDecimal,
    tScoreboard.votes,
    imdbData?.rating,
    imdbData?.votes,
  ]);

  // Veces visto y fechas del episodio, para la imagen («2 veces») y la sección
  // de visionados del vídeo. Solo si está visto, después de pintar.
  useEffect(() => {
    if (!trakt.connected || !trakt.watched || episodePlaysLoaded) return undefined;
    return scheduleAfterFirstPaint(() => {
      loadEpisodePlays();
    }, 600);
  }, [trakt.connected, trakt.watched, episodePlaysLoaded, loadEpisodePlays]);

  const shareStory = useMemo(() => {
    const crew = Array.isArray(episode?.crew) ? episode.crew : [];
    const directors = crew
      .filter((member) => member?.job === "Director")
      .map((member) => member?.name);
    const creators = (Array.isArray(show?.created_by) ? show.created_by : []).map(
      (creator) => creator?.name,
    );
    return {
      type: "tv",
      // La hoja pide al abrirse el progreso de «Continuar viendo».
      tmdbId: showId,
      season: Number(seasonNumber),
      episode: Number(episodeNumber),
      episodeProgress: inProgressPct,
      watched: trakt.watched,
      plays: episodePlays.plays,
      history: episodePlays.history,
      lastWatchedAt: episodePlays.lastWatchedAt,
      details: {
        year: Number(String(episode?.air_date || "").slice(0, 4)) || null,
        runtime,
        genres: show?.genres || [],
        peopleLabel: directors.length ? t("Dirección") : t("Creadores"),
        people: (directors.length ? directors : creators).filter(Boolean),
        overview: episode?.overview || null,
        facts: {
          series: showName,
          release: airDate,
          format: t("T{season} · E{episode}", { season: seasonNumber, episode: episodeNumber }),
          duration: runtime ? `${runtime} min` : null,
          network: showNetwork || null,
          production: episodeProduction,
        },
      },
    };
  }, [
    episode?.crew,
    episode?.air_date,
    episode?.overview,
    show?.created_by,
    show?.genres,
    showId,
    seasonNumber,
    episodeNumber,
    inProgressPct,
    trakt.watched,
    episodePlays.plays,
    episodePlays.history,
    episodePlays.lastWatchedAt,
    runtime,
    showName,
    airDate,
    showNetwork,
    episodeProduction, t,
  ]);

  // Fila «Episodios»: la misma tarjeta que la temporada (EpisodeCard), con la
  // nota de IMDb de cada episodio (SeriesGraph, misma petición en caché que la
  // nota del episodio) y el indicador de visto si hay Trakt.
  const [seriesGraphRatings, setSeriesGraphRatings] = useState(null);
  useEffect(() => {
    if (nextEpisodes.length === 0) return undefined;
    let alive = true;
    const controller = new AbortController();
    const cancelSchedule = scheduleAfterFirstPaint(async () => {
      try {
        const ratings = await fetchSeriesGraphRatingsCached({
          showId,
          title: showName,
          signal: controller.signal,
        });
        if (alive) setSeriesGraphRatings(ratings || null);
      } catch {
        // Sin notas: la tarjeta sale solo con la de TMDb.
      }
    }, 600);
    return () => {
      alive = false;
      controller.abort();
      cancelSchedule();
    };
  }, [showId, showName, nextEpisodes.length]);

  const seasonWatchedSet = useMemo(() => {
    if (!trakt?.connected || !watchedBySeasonLoaded) return null;
    return new Set(
      getWatchedSeasonEpisodes(watchedBySeason, seasonNumber)
        .map((number) => Number(number))
        .filter((number) => Number.isFinite(number)),
    );
  }, [trakt?.connected, watchedBySeasonLoaded, watchedBySeason, seasonNumber]);

  const prefetchEpisodeDetails = useCallback(
    (epNum) => {
      router.prefetch(`/details/tv/${showId}/season/${seasonNumber}/episode/${epNum}`);
    },
    [router, showId, seasonNumber],
  );

  return (
    <div
      ref={heroRootRef}
      // Anterior/siguiente conserva esta ficha a la vista hasta que la nueva
      // está montada (lib/navigation/subrouteHoldTransition).
      data-subroute-root
      data-subroute-href={pathname}
      className="relative min-h-screen bg-[#101010] text-gray-100 font-sans selection:bg-yellow-500/30"
      style={heroRootStyle}
    >
      {/* Background */}
      <div className="fixed inset-0 z-0 overflow-hidden bg-[#0a0a0a] pointer-events-none">
        {/* Fondo de página.
            ESCRITORIO: UNA sola imagen, como el fondo de las temporadas (capa
            base atenuada + capa nítida anclada arriba). Es otra imagen del
            episodio o de la serie, no la del hero, que ya se ve enmarcada:
            con la misma escena detrás se repetía. Los fondos CSS de un
            elemento oculto no se descargan, así que el teléfono no la pide.
            MÓVIL: las mismas imágenes compuestas de la portada, ampliadas para
            cubrir los bordes; aparece con el scroll detrás de la portada fija. */}
        <div className="sv-hero-scroll-in absolute inset-0 max-sm:[opacity:var(--sv-hero-scroll,0)] sm:opacity-100">
          <div className="absolute inset-0 max-sm:hidden">
            {desktopBackgroundStyle ? (
              <>
                <div
                  className="absolute inset-0 bg-cover bg-center"
                  style={{ ...desktopBackgroundStyle, filter: "brightness(0.75) saturate(1.03)" }}
                />
                <div
                  className="absolute inset-0 bg-cover"
                  style={{ ...desktopBackgroundStyle, backgroundPosition: "center top" }}
                />
              </>
            ) : (
              <div className="absolute inset-0 bg-[#0a0a0a]" />
            )}
          </div>
          <div className="absolute inset-0 sm:hidden">
            {pageBackgroundStackLoad.sources.length > 0 ? (
              <div className="absolute -inset-[4%] scale-[1.08] blur-[3px] brightness-[0.62] saturate-[1.03]">
                <EpisodeStillStack load={pageBackgroundStackLoad} />
              </div>
            ) : (
              <div className="absolute inset-0 bg-[#0a0a0a]" />
            )}
          </div>
        </div>

        <MobileHeroCover
          src={null}
          lowSrc={null}
          ready={mobileCoverReady}
          animate={animateMobileEntry}
          collage={<EpisodeStillStack load={mobileStillStackLoad} />}
          // Barra de estado visible en la app de Android: su franja prolonga
          // el primer still (la banda de arriba del mosaico, mismo alto).
          topEdge={
            mobileStillStackLoad.sources.length
              ? {
                  src: mobileStillStackLoad.sources[0],
                  height: `calc(var(--mobile-cover-h) / ${mobileStillStackLoad.sources.length})`,
                }
              : null
          }
        />

        {/* Sombreados de legibilidad. En MÓVIL siguen al scroll hasta el 60%,
            como en las temporadas: la portada entra limpia. */}
        <div className="sv-hero-scroll-shade absolute inset-0 max-sm:[opacity:calc(var(--sv-hero-scroll,0)*0.6)] sm:opacity-100">
          <div className="absolute inset-0 pointer-events-none bg-gradient-to-b from-black/60 via-transparent to-transparent" />
          <div className="absolute inset-0 pointer-events-none bg-gradient-to-r from-[#101010]/60 via-transparent to-transparent" />
          <div className="absolute inset-0 pointer-events-none bg-gradient-to-l from-[#101010]/60 via-transparent to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#101010] via-[#101010]/60 to-black/20" />
          <div className="absolute inset-0 bg-gradient-to-r from-[#101010] via-transparent to-transparent opacity-30" />
        </div>
      </div>

      {/* Content */}
      <div ref={observeDetailsSections} className="sv-details-sections sv-trim-end relative z-10 px-4 py-8 lg:py-12 max-w-7xl mx-auto">
        {/* Hero */}
        <motion.div
          // El marcador y el menú de secciones comparten el cristal de
          // DetailsClient: se pintan ya completos, sin un frame inicial
          // desplazado que retrase el backdrop-filter.
          initial={false}
          animate={{ y: 0 }}
          transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
          // MÓVIL: sube hasta el borde superior (los 2rem del `py-8` + los
          // 3rem del navbar compacto) para que el hueco de la portada coincida
          // con la portada fija, como en las temporadas.
          className="-mt-[calc(5rem+var(--sv-cover-raise,0px))] flex flex-col items-start gap-5 sm:mt-0 sm:gap-8 lg:flex-row lg:gap-12 transform-gpu"
        >
          {/* MÓVIL: hueco del alto de la portada fija (que va en el fondo de
              la página) y, al pie, el título del episodio, donde las
              temporadas tienen el de su póster. */}
          <div
            ref={heroCoverSpacerRef}
            // En el panel lateral (iframe), pulsar la portada abre la ficha
            // completa, como en el panel de títulos (EmbeddedDetailsBridge).
            data-mobile-cover-spacer=""
            className="relative -mx-4 w-[calc(100%+2rem)] max-w-none flex-shrink-0 sm:hidden"
            // En el panel en pantallas bajas el hueco (con el título al pie)
            // es más corto que la portada, que no se recorta por arriba.
            style={{ height: "var(--mobile-cover-flow-h, var(--mobile-cover-h))" }}
          >
            {mobileCoverReady ? (
              <motion.div
                initial={animateMobileEntry ? { opacity: 0, y: 18, scale: 0.94 } : false}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.48, delay: 0.14, ease: [0.16, 1, 0.3, 1] }}
                className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center px-4 pb-1 pt-4 text-center motion-reduce:!transform-none motion-reduce:!opacity-100"
              >
                <div className="mb-2 text-xs font-bold uppercase tracking-widest text-zinc-300 drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">{t("Episodio {episodeNumber} · Temporada {seasonNumber}", { episodeNumber, seasonNumber })}
                </div>
                <h1
                  ref={mobileTitleRef}
                  className="line-clamp-2 max-w-[92%] text-4xl font-black leading-[1.05] tracking-tight text-white text-balance drop-shadow-[0_2px_12px_rgba(0,0,0,0.85)]"
                >
                  {epName}
                </h1>
                {inProgressPct != null ? (
                  // «Viendo»: el progreso que en escritorio va sobre la imagen.
                  <div className="mt-3 flex w-full max-w-[16rem] items-center gap-2">
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-black shadow-[0_2px_10px_rgba(16,185,129,0.55)]">
                      <PlayIcon className="h-2.5 w-2.5 fill-current" /> {t("Viendo")}
                    </span>
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/25">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-emerald-500"
                        style={{ width: `${inProgressPct}%` }}
                      />
                    </div>
                    <span className="shrink-0 text-xs font-black text-white">{inProgressPct}%</span>
                  </div>
                ) : null}
              </motion.div>
            ) : null}
          </div>

          {/* Left still (desde `sm`; en el teléfono la portada es la fija) */}
          <motion.div
            initial={{ opacity: 0, x: -20, scale: 0.985 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            transition={{ duration: 0.48, ease: [0.22, 1, 0.36, 1] }}
            className="mx-auto hidden w-full max-w-[520px] flex-shrink-0 flex-col gap-5 sm:flex lg:mx-0 lg:max-w-[560px]"
          >
            <AnimatedPosterFrame
              src={
                stillPath
                  ? `https://image.tmdb.org/t/p/original${stillPath}`
                  : null
              }
              lowSrc={
                stillPath
                  ? `https://image.tmdb.org/t/p/w300${stillPath}`
                  : null
              }
              alt={epName}
              aspect="video"
              overlay={
                <>
                  {/* Sin chip "Visto" mientras la barra de "Viendo" ocupa
                      el pie de la imagen: se solaparían. */}
                  <StreamingHoverOverlay
                    provider={primaryEpisodeProvider}
                    watched={trakt.watched && inProgressPct == null}
                    part="visual"
                  />

                  {inProgressPct != null && (
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20">
                      <div className="bg-gradient-to-t from-black/90 via-black/55 to-transparent px-3 pb-2.5 pt-9 sm:px-4 sm:pb-3">
                        <div className="mb-1.5 flex items-end justify-between gap-2">
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-black shadow-[0_2px_10px_rgba(16,185,129,0.55)]">
                            <PlayIcon className="h-2.5 w-2.5 fill-current" /> {t("Viendo")}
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
                </>
              }
              hitLayer={
                <StreamingHoverOverlay
                  provider={primaryEpisodeProvider}
                  part="hit"
                />
              }
            />

            {/* Plataformas en escritorio; en móvil se muestran desde la pestaña
                "Plataformas" para conservar el hero compacto. */}
            {episodePlatformItems.length > 0 ? (
              <div className="hidden w-full flex-row flex-wrap items-center justify-center gap-3 px-1 py-1 sm:flex">
                <div className="flex flex-row flex-nowrap items-center gap-2">
                  {episodePlatformItems.map((provider, index) => (
                    <motion.a
                      key={provider.key ?? `${provider.title}-${index}`}
                      href={provider.href}
                      initial={{ opacity: 0, y: 10, scale: 0.96 }}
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
                      <OptimizedImage
                        src={provider.icon}
                        alt=""
                        className="h-9 w-9 rounded-xl bg-white/5 object-contain shadow-lg lg:h-11 lg:w-11"
                        onError={(event) => {
                          event.target.style.display = "none";
                        }}
                      />
                      <div className="pointer-events-none absolute left-1/2 top-full z-[100] mt-2 -translate-x-1/2 scale-95 whitespace-nowrap rounded-lg border border-white/10 bg-black/90 px-2.5 py-1 text-[10px] font-bold text-white opacity-0 shadow-xl transition-all duration-200 ease-out group-hover/provider:scale-100 group-hover/provider:opacity-100 group-hover/provider:delay-[2000ms]">
                        {provider.subtitle || provider.title}
                      </div>
                    </motion.a>
                  ))}
                </div>
              </div>
            ) : null}
          </motion.div>

          {/* Right info + scoreboard */}
          <div
            // Un fundido aquí haría que el ancestro del marcador tuviese
            // `opacity < 1`, anulando su backdrop-filter hasta que terminase.
            // La entrada vertical del hero ya aporta movimiento sin retrasar el
            // cristal, igual que DetailsClient.
            className="flex-1 flex flex-col min-w-0 w-full"
          >
            {/* MÓVIL: el título va al pie de la portada. */}
            <div className="mb-4 px-1 hidden sm:flex flex-col items-center lg:items-start text-center lg:text-left w-full">
              <div className="mb-2 text-xs font-bold uppercase tracking-widest text-zinc-400">{t("Episodio {episodeNumber} · Temporada {seasonNumber}", { episodeNumber, seasonNumber })}
              </div>

              <h1 className="mb-0 text-4xl font-black leading-[1] tracking-tight text-balance text-white drop-shadow-xl md:text-5xl lg:text-6xl">
                {epName}
              </h1>
            </div>

            {/* MÓVIL: pegada a la portada (`-top-2`) y con la entrada de las
                temporadas (la fila sube y los botones caen en cascada) cuando
                la portada está lista; hasta entonces, invisible en su sitio. */}
            <div className="relative mb-6 px-1 max-sm:-top-2 max-sm:mb-4">
              <div
                ref={heroActionRowRef}
                onClick={forwardRisingTap}
                className={
                  !animateMobileEntry ? "" : mobileCoverReady ? MOBILE_ACTIONS_ENTRY_ANIMATION : "max-sm:opacity-0"
                }
              >
              <SubrouteDetailsActionRow
                seriesHref={`/details/tv/${showId}`}
                seasonHref={`/details/tv/${showId}/season/${seasonNumber}`}
                previousHref={adjacentEpisodeHrefs.previousHref}
                nextHref={adjacentEpisodeHrefs.nextHref}
                trakt={{
                  connected: trakt.connected,
                  watched: trakt.watched,
                  plays: episodePlays.plays,
                  badge: null,
                  busy: watchedBusy,
                  loading:
                    !watchedStateSettled ||
                    (trakt.loading && !watchedBySeasonLoaded),
                  // En "Continuar viendo": el botón toma su icono y su color.
                  continueWatchingPercent: inProgressPct,
                  onOpen: async () => {
                    setWatchedBusy(true);
                    try {
                      await loadEpisodePlays();
                    } finally {
                      setWatchedBusy(false);
                    }
                    setEpisodePlaysOpen(true);
                  },
                }}
                rate={{
                  rating: userRating,
                  loading: ratingLoading || ratingSaving,
                  pending: ratingLoading,
                  connected: traktConnected,
                  onConnect: () =>
                    router.push(`/login?next=/details/tv/${showId}/season/${seasonNumber}/episode/${episodeNumber}`),
                  onRate: handleRate,
                }}
              />
              </div>
            </div>

            {/* SCOREBOARD. MÓVIL: el de la ficha y las temporadas
                (`mobileScoresOnly`): puntuaciones y stats repartidas a todo el
                ancho; Plataformas, Enlaces y Compartir van debajo como
                píldoras. Desde `sm`, el marcador de siempre con sus botones. */}
            <div
              data-phone-scaled
              ref={heroScoreboardRef}
              // Centrado entre los botones y el navbar inferior (ver
              // `--mobile-scoreboard-shift` en details/MobileDetailsHero); en
              // 'compact' la barra de stats se revela con el scroll.
              // En 'hidden' (no cabe sin recortar mucho la portada) entra
              // con el scroll, como lo secundario, y ya completo.
              className={`mb-6 max-sm:mt-[var(--mobile-scoreboard-shift,0px)] ${mobileScoreboardMode === "compact" ? MOBILE_STATS_REVEAL_BASE : ""} ${
                mobileScoreboardMode === "hidden"
                  ? `${MOBILE_REVEAL_BASE} ${animateMobileEntry ? MOBILE_SCOREBOARD_REVEAL_ANIMATION : ""}`
                  : !animateMobileEntry
                    ? ""
                    : mobileCoverReady
                      ? MOBILE_SCOREBOARD_ENTRY_ANIMATION
                      : "max-sm:invisible"
              }`}
              {...(mobileScoreboardMode === "compact" ? heroStatsRevealProps : {})}
              {...(mobileScoreboardMode === "hidden" ? heroRevealProps : {})}
            >
            {/* Escritorio: Enlaces y Compartir salen del marcador y van a su
                derecha como dos bloques propios con el alto del panel, como
                en la ficha con portada vertical (DetailsClient). */}
            <div className="sv-score-row sm:flex sm:items-stretch sm:gap-3">
            <DetailsScoreboardPanel
              className="sm:min-w-0 sm:flex-1"
              mobileScoresOnly
              // Sin etiquetas de stats solo si el panel baja de 24rem (tres
              // stats; ver `.narrowStatsTrackFew`).
              narrowStatLabels="few"
              loading={tScoreboard.loading}
              tmdb={{
                value: vote?.toFixed(1),
                sub: voteCount ? formatCountShort(voteCount) : undefined,
                href: tmdbEpisodeUrl,
              }}
              trakt={{
                value: traktDecimal || undefined,
                pending:
                  !initialScoreboardHasStats &&
                  traktScoreSettledKey !== scoreKey,
                sub: tScoreboard.votes
                  ? formatCountShort(tScoreboard.votes)
                  : undefined,
                href: buildTraktHref({
                  href: tScoreboard.traktUrl,
                  type: "tv",
                  tmdbId: showId,
                }),
              }}
              imdb={{
                value:
                  imdbData?.rating != null
                    ? Number(imdbData.rating).toFixed(1)
                    : undefined,
                pending:
                  imdb?.rating == null && imdbScoreSettledKey !== scoreKey,
                sub: imdbData?.votes
                  ? formatCountShort(imdbData.votes)
                  : undefined,
                href: buildImdbEpisodeHref({
                  episodeImdbIds: [
                    episode?.external_ids?.imdb_id,
                    imdbData?.id,
                    imdbData?.episodeImdbId,
                  ],
                  showImdbId: imdbId,
                  fallbackHref: imdbUrl,
                  title: showName,
                }),
              }}
              stats={tScoreboard?.stats}
              // Reserva la fila de estadísticas mientras Trakt responde: el
              // marcador nace con su alto final.
              statsPending={
                !initialScoreboardHasStats &&
                traktScoreSettledKey !== scoreKey &&
                !hasNumericScoreboardStats(tScoreboard?.stats)
              }
              showFavoritedStat={false}
              onMorePlatforms={() => setPlatformsOpen(true)}
            />
            {/* Mismo formato que la ficha con portada vertical: por debajo
                de `xl`, uno encima de otro (icono y nombre en fila); desde
                `xl`, bloques altos uno al lado del otro. */}
            <div className="sv-score-tiles hidden sm:flex sm:shrink-0 sm:flex-col sm:gap-3 xl:flex-row xl:gap-2">
              <ScoreboardTile
                icon={Link2}
                label={t("Enlaces")}
                onClick={() => setExternalLinksOpen(true)}
                aria-haspopup="dialog"
                aria-label={t("Abrir enlaces externos")}
              />
              <ActionShareButton
                variant="tile"
                title={shareTitle}
                text={shareText}
                card={shareCard}
                story={shareStory}
              />
            </div>
            </div>
            </div>

            {/* MÓVIL: Plataformas, Enlaces y Compartir y las pestañas se
                revelan con el scroll (centinela antes), como en las
                temporadas: así el marcador cabe en la primera vista. */}
            <span
              ref={heroSecondaryTriggerRef}
              aria-hidden="true"
              className="block h-px sm:hidden"
            />
            <div data-phone-scaled className={`mb-3 sm:hidden ${MOBILE_REVEAL_BASE}`} {...heroRevealProps}>
            <ScoreboardPillRow>
              <ScoreboardPill
                iconOnly
                icon={MonitorPlay}
                label={t("Plataformas")}
                onClick={() => setPlatformsOpen(true)}
                aria-haspopup="dialog"
                aria-label={t("Abrir plataformas disponibles")}
              />
              <ScoreboardPill
                iconOnly
                icon={Link2}
                label={t("Enlaces")}
                onClick={() => setExternalLinksOpen(true)}
                aria-haspopup="dialog"
                aria-label={t("Abrir enlaces externos")}
              />
              <ActionShareButton
                variant="pill"
                iconOnly
                title={shareTitle}
                text={shareText}
                card={shareCard}
                story={shareStory}
              />
            </ScoreboardPillRow>
            </div>
            <div data-phone-scaled className={`mb-10 sm:hidden ${MOBILE_REVEAL_BASE}`} {...heroRevealProps}>
              <DetailsInfoTabs
                layoutId="episodeTabBackdrop"
                mobileLayout
                enableMobileTabSwipe
                mediaType="tv"
                overview={episode?.overview}
                creators={showCreators}
                network={showNetwork}
                productionText={episodeProduction}
                showPlatformsTab={false}
                showAwardsTab={false}
                showAwardsProductionCard={false}
                detailCards={episodeDetailCards}
              />
            </div>

          </div>
        </motion.div>

        {/* El still del episodio es horizontal, igual que una portada en modo
            backdrop. Por eso sus pestañas se colocan tras el hero: así no
            quedan limitadas a la columna de texto y usan todo el ancho de la
            ficha, como en DetailsClient. */}
        <section className="mt-8 mb-10 hidden w-full sm:block lg:mt-6">
          <DetailsInfoTabs
            layoutId="episodeTabBackdropDesktop"
            mediaType="tv"
            overview={episode?.overview}
            creators={showCreators}
            network={showNetwork}
            productionText={episodeProduction}
            showAwardsTab={false}
            detailCards={episodeDetailCards}
          />
        </section>

        {/* === ESTILOS PARA SSR SWIPER FIX (EVITAR SALTOS) === */}
        {!isMounted && (
          <style
            dangerouslySetInnerHTML={{
              __html: `
            .ssr-swiper-fix .swiper-slide { width: calc(33.333% - 8px) !important; margin-right: 12px !important; display: block; }
            @media (min-width: 500px) { .ssr-swiper-fix .swiper-slide { width: calc(33.333% - 9.33px) !important; margin-right: 14px !important; } }
            @media (min-width: 768px) { .ssr-swiper-fix .swiper-slide { width: calc(25% - 12px) !important; margin-right: 16px !important; } }
            @media (min-width: 1024px) { .ssr-swiper-fix .swiper-slide { width: calc(20% - 14.4px) !important; margin-right: 18px !important; } }
            @media (min-width: 1280px) { .ssr-swiper-fix .swiper-slide { width: calc(16.666% - 16.67px) !important; margin-right: 20px !important; } }
          `,
            }}
          />
        )}

        {nextEpisodes.length > 0 && (
          <AnimatedSection className="sv-phone-scaled-section" delay={0.04}>
            <section className="mb-16 group/section">
              <SectionTitle title={t("Episodios")} icon={MonitorPlay} />
              {/* Los siguientes episodios con la vista de la temporada: uno por
                  fila con EpisodeCard (fotograma, fecha, duración, notas,
                  sinopsis desde `sm` y visto / sin ver). */}
              <div className="space-y-4">
                {nextEpisodes.map((nextEpisode) => {
                  const nextNumber = Number(nextEpisode?.episode_number);
                  return (
                    <EpisodeCard
                      key={`${seasonNumber}-${nextNumber}`}
                      href={`/details/tv/${showId}/season/${seasonNumber}/episode/${nextNumber}`}
                      episodeNumber={nextNumber}
                      name={nextEpisode?.name}
                      overview={nextEpisode?.overview}
                      stillPath={nextEpisode?.still_path || null}
                      airDate={nextEpisode?.air_date ? formatDateEs(nextEpisode.air_date) : null}
                      runtime={nextEpisode?.runtime}
                      tmdbRating={nextEpisode?.vote_average}
                      imdbRating={
                        seriesGraphRatings
                          ? getSeriesGraphEpisodeRating({
                              ratings: seriesGraphRatings,
                              seasonNumber: Number(seasonNumber),
                              episodeNumber: nextNumber,
                              tmdbSeasons: show?.seasons,
                              showId,
                              title: showName,
                            })?.rating ?? null
                          : null
                      }
                      watched={seasonWatchedSet ? seasonWatchedSet.has(nextNumber) : null}
                      onPrefetch={() => prefetchEpisodeDetails(nextNumber)}
                    />
                  );
                })}
              </div>
            </section>
          </AnimatedSection>
        )}

        {/* === Reparto del episodio === */}
        {cast.length > 0 && (
          <AnimatedSection className="sv-phone-scaled-section" delay={0.04}>
            <section className="mb-16 group/section">
              <SectionTitle title={t("Reparto del episodio")} icon={UsersIcon} />
              <DetailsArrowCarousel
                spaceBetween={12}
                slidesPerView={3}
                breakpoints={{
                  500: { slidesPerView: 3, spaceBetween: 14 },
                  768: { slidesPerView: 4, spaceBetween: 16 },
                  1024: { slidesPerView: 5, spaceBetween: 18 },
                  1280: { slidesPerView: 6, spaceBetween: 20 },
                }}
                className={`pb-8 !overflow-visible ${!isMounted ? "ssr-swiper-fix" : ""}`}
              >
                {cast.slice(0, 20).map((actor) => (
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
          </AnimatedSection>
        )}

        {/* === Invitados === */}
        {guestStars.length > 0 && (
          <AnimatedSection className="sv-phone-scaled-section" delay={0.04}>
            <section className="mb-16 group/section">
              <SectionTitle title={t("Invitados")} icon={UsersIcon} />
              <DetailsArrowCarousel
                spaceBetween={12}
                slidesPerView={3}
                breakpoints={{
                  500: { slidesPerView: 3, spaceBetween: 14 },
                  768: { slidesPerView: 4, spaceBetween: 16 },
                  1024: { slidesPerView: 5, spaceBetween: 18 },
                  1280: { slidesPerView: 6, spaceBetween: 20 },
                }}
                className={`pb-8 !overflow-visible ${!isMounted ? "ssr-swiper-fix" : ""}`}
              >
                {guestStars.slice(0, 20).map((actor) => (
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
          </AnimatedSection>
        )}

        {/* Modal de historial de visionados del episodio */}
        <TraktWatchedModal
          open={episodePlaysOpen}
          onClose={() => {
            setEpisodePlaysOpen(false);
            invalidateTraktGetCache({
              tmdbId: Number(showId),
              traktId: trakt.traktId ?? undefined,
            });
            void reloadEpisodeTraktState({ background: true });
          }}
          plays={episodePlays.plays}
          history={episodePlays.history}
          onAddPlay={handleEpisodeAddPlay}
          onUpdatePlay={handleEpisodeUpdatePlay}
          onRemovePlay={handleEpisodeRemovePlay}
          busy={watchedBusy}
          progressTarget={
            showId && seasonNumber && episodeNumber
              ? { tmdbId: Number(showId), mediaType: "tv", season: Number(seasonNumber), episode: Number(episodeNumber) }
              : null
          }
          onProgressChange={handleEpisodeProgressChange}
        />

        <ExternalLinksModal
          open={platformsOpen}
          onClose={() => setPlatformsOpen(false)}
          links={episodePlatformItems}
          mode="platforms"
        />

        <ExternalLinksModal
          open={externalLinksOpen}
          onClose={() => setExternalLinksOpen(false)}
          links={episodeExternalLinks}
          wikipedia={showWikipediaQuery}
        />
      </div>
    </div>
  );
}

// Icon helper para el reparto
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
