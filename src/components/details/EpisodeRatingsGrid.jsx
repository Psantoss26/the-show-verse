"use client";

import { useMemo, useState, useRef, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "@/lib/offline/useOfflineRouter";
import {
  LayoutGrid,
  WrapText,
  ArrowUpDown,
  BarChart3,
  Info,
} from "lucide-react";
import {
  getDirectEpisodeTarget,
  getVisualEpisodeNumber,
  getVisualEpisodeOrdinal,
} from "@/lib/details/episodeRatingsStructure";
import { getSeriesGraphEpisodeCellData } from "@/lib/details/seriesGraphRatings";
import { activeLocale, contentLocaleQuery, tr, trRows } from "@/lib/language/activeLanguage";
import { useLanguage } from "@/lib/language/LanguageProvider";

const TMDB_API_KEY = process.env.NEXT_PUBLIC_TMDB_API_KEY;
const EPISODE_TOOLTIP_INTENT_DELAY_MS = 140;

/* =======================
   Hooks (perf / mobile)
======================= */
function useIsTouchLike() {
  const [isTouch, setIsTouch] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const mqHoverNone = window.matchMedia?.("(hover: none)");
    const mqCoarse = window.matchMedia?.("(pointer: coarse)");

    const compute = () => {
      const touch =
        "ontouchstart" in window ||
        (navigator?.maxTouchPoints || 0) > 0 ||
        !!mqHoverNone?.matches ||
        !!mqCoarse?.matches;
      setIsTouch(touch);
    };

    compute();

    const onChange = () => compute();
    mqHoverNone?.addEventListener?.("change", onChange);
    mqCoarse?.addEventListener?.("change", onChange);

    return () => {
      mqHoverNone?.removeEventListener?.("change", onChange);
      mqCoarse?.removeEventListener?.("change", onChange);
    };
  }, []);

  return isTouch;
}

function useInViewOnce(rootMargin = "300px") {
  const ref = useRef(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || inView) return;

    const io = new IntersectionObserver(
      (entries) => {
        if (entries?.[0]?.isIntersecting) {
          setInView(true);
          io.disconnect();
        }
      },
      { root: null, rootMargin, threshold: 0.01 },
    );

    io.observe(el);
    return () => io.disconnect();
  }, [inView, rootMargin]);

  return { ref, inView };
}

// --- Tooltip flotante en portal ---
function TooltipPortal({ activeData, anchorRect, enabled, zIndex }) {
  const tooltipRef = useRef(null);
  const [coords, setCoords] = useState({
    top: 0,
    left: 0,
    episodeKey: null,
  });
  const activeEpisodeKey = activeData?.titleKey ?? null;

  useEffect(() => {
    if (!enabled) return;
    if (!activeData) return;
    if (!anchorRect || !tooltipRef.current) return;

    const tooltip = tooltipRef.current;
    const { width: tW, height: tH } = tooltip.getBoundingClientRect();
    const { top: rTop, left: rLeft, width: rW, height: rH } = anchorRect;

    const GAP = 8;
    const VIEWPORT_PADDING = 10;

    let left = rLeft + rW / 2 - tW / 2;
    let top = rTop - tH - GAP;

    if (left < VIEWPORT_PADDING) left = VIEWPORT_PADDING;
    else if (left + tW > window.innerWidth - VIEWPORT_PADDING) {
      left = window.innerWidth - tW - VIEWPORT_PADDING;
    }

    if (top < VIEWPORT_PADDING) {
      top = rTop + rH + GAP;
    }

    // Las coordenadas pertenecen a una celda concreta. Al cambiar de episodio,
    // no reutilizamos las del anterior mientras se mide el nuevo bocadillo.
    setCoords({
      top: Math.round(top),
      left: Math.round(left),
      episodeKey: activeEpisodeKey,
    });
  }, [
    activeData?.seasonInfo,
    activeData?.titleText,
    activeData?.votesText,
    activeEpisodeKey,
    anchorRect,
    enabled,
  ]);

  if (!enabled) return null;
  if (!activeData) return null;

  const isPositionedForActiveEpisode =
    Boolean(anchorRect) &&
    coords.episodeKey === activeEpisodeKey &&
    coords.top > 0;

  return createPortal(
    <div
      ref={tooltipRef}
      className="fixed pointer-events-none transition-opacity duration-150 ease-out"
      style={{
        zIndex,
        top: coords.top,
        left: coords.left,
        // Evita que el DOM del portal, que React reutiliza, llegue a mostrar
        // el contenido anterior en la posición de la nueva celda.
        opacity: isPositionedForActiveEpisode ? 1 : 0,
      }}
    >
      <div
        key={activeEpisodeKey}
        className="bg-black/95 backdrop-blur-md text-white px-3.5 py-2.5 rounded-lg shadow-2xl max-w-[280px] sm:max-w-[320px]"
      >
        <div className="font-bold text-sm mb-1 leading-snug text-balance drop-shadow-sm">
          {activeData.titleText}
        </div>

        <div className="text-xs text-emerald-400 mb-1.5 font-bold drop-shadow-sm">
          {activeData.seasonInfo}
        </div>

        {activeData.votesText && (
          <div className="text-[11px] font-semibold text-zinc-400">
            {activeData.votesText}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

export default function EpisodeRatingsGrid({
  ratings,
  showId, // TMDb show id para poder navegar
  tmdbSeasons = [],
  initialSource = "seriesgraph", // compat
  density = "compact",
  fillMissingWithTmdb = false,
  fallbackSource = "tmdb",
  tooltipZIndex = 9999,
}) {
  const { t } = useLanguage();
  const router = useRouter();
  const isTouchLike = useIsTouchLike();
  const { ref: inViewRef, inView } = useInViewOnce("450px");

  // Controles estilo SeriesGraph
  const [layoutMode, setLayoutMode] = useState("grid"); // 'grid' | 'wrapped'
  const userPickedLayoutRef = useRef(false);

  const [inverted, setInverted] = useState(false);
  const [showSeasonAvg, setShowSeasonAvg] = useState(true);
  const [legendOpen, setLegendOpen] = useState(false);

  // Tooltip (DESACTIVADO EN MÓVIL/TOUCH)
  const tooltipEnabled = !isTouchLike;
  const [hoveredEp, setHoveredEp] = useState(null);
  const [anchorRect, setAnchorRect] = useState(null);
  const [episodeTitleCache, setEpisodeTitleCache] = useState(() => new Map());
  const episodeTitleInFlightRef = useRef(new Map());
  const activeHoverTitleKeyRef = useRef(null);
  const hoverTitleTimerRef = useRef(null);

  // Caché (por temporada) de los números de episodio REALES de TMDb. Necesaria
  // porque algunas series —sobre todo anime como One Piece— numeran los
  // episodios de forma ABSOLUTA dentro de cada temporada (p. ej. la T13 va del
  // episodio 422 al 522, no del 1 al 101). El conteo por temporada no basta
  // para deducir el número real, así que lo leemos de la propia temporada.
  const seasonEpisodeNumbersCacheRef = useRef(new Map());
  const fetchSeasonEpisodeNumbers = useCallback(
    (seasonNumber) => {
      const cache = seasonEpisodeNumbersCacheRef.current;
      const key = Number(seasonNumber);
      if (cache.has(key)) return cache.get(key);
      const promise = (async () => {
        try {
          const res = await fetch(
            `https://api.themoviedb.org/3/tv/${showId}/season/${key}?api_key=${TMDB_API_KEY}`,
            { cache: "force-cache" },
          );
          if (!res.ok) return [];
          const json = await res.json();
          return Array.isArray(json?.episodes)
            ? json.episodes
                .map((e) => Number(e?.episode_number))
                .filter((n) => Number.isFinite(n))
                .sort((a, b) => a - b)
            : [];
        } catch {
          return [];
        }
      })();
      cache.set(key, promise);
      return promise;
    },
    [showId],
  );

  // Convierte el destino "tentativo" (calculado por posición acumulada) en el
  // número de episodio REAL de TMDb. Solo hace una petición cuando el destino
  // se obtuvo por la vía ordinal (estructuras de temporadas distintas); en el
  // resto de casos el destino ya es correcto y se devuelve tal cual.
  const resolveTmdbEpisode = useCallback(
    async (routeTarget) => {
      if (!routeTarget) return null;
      if (
        routeTarget.via !== "ordinal" ||
        !Number.isFinite(routeTarget.position)
      ) {
        return {
          seasonNumber: routeTarget.seasonNumber,
          episodeNumber: routeTarget.episodeNumber,
        };
      }
      const numbers = await fetchSeasonEpisodeNumbers(routeTarget.seasonNumber);
      const real = numbers[routeTarget.position - 1];
      return {
        seasonNumber: routeTarget.seasonNumber,
        episodeNumber: Number.isFinite(real) ? real : routeTarget.episodeNumber,
      };
    },
    [fetchSeasonEpisodeNumbers],
  );

  const ensureSpanishEpisodeTitle = useCallback(
    async (tooltipData) => {
      if (!showId || !tooltipData?.titleKey || !tooltipData?.routeTarget)
        return;
      const { titleKey, routeTarget } = tooltipData;

      if (episodeTitleCache.has(titleKey))
        return episodeTitleCache.get(titleKey);
      if (episodeTitleInFlightRef.current.has(titleKey)) {
        return episodeTitleInFlightRef.current.get(titleKey);
      }

      const request = resolveTmdbEpisode(routeTarget)
        .then((resolved) =>
          fetch(
            `/api/tmdb/tv/${encodeURIComponent(showId)}/season/${encodeURIComponent(resolved.seasonNumber)}/episode/${encodeURIComponent(resolved.episodeNumber)}${contentLocaleQuery()}`,
            { cache: "force-cache" },
          ),
        )
        .then((res) => (res.ok ? res.json() : null))
        .then((json) => {
          const name =
            typeof json?.name === "string" && json.name.trim()
              ? json.name.trim()
              : null;

          setEpisodeTitleCache((prev) => {
            const next = new Map(prev);
            next.set(titleKey, name);
            return next;
          });

          return name;
        })
        .catch(() => {
          setEpisodeTitleCache((prev) => {
            const next = new Map(prev);
            next.set(titleKey, null);
            return next;
          });
          return null;
        })
        .finally(() => {
          episodeTitleInFlightRef.current.delete(titleKey);
        });

      episodeTitleInFlightRef.current.set(titleKey, request);
      return request;
    },
    [episodeTitleCache, showId, resolveTmdbEpisode],
  );

  const handleMouseEnter = useCallback(
    (e, epData) => {
      if (!tooltipEnabled || !epData) return;
      if (hoverTitleTimerRef.current) {
        clearTimeout(hoverTitleTimerRef.current);
        hoverTitleTimerRef.current = null;
      }
      const rect = e.currentTarget.getBoundingClientRect();
      setAnchorRect(rect);
      activeHoverTitleKeyRef.current = epData.titleKey;

      // El título es el dato principal del bocadillo: no mostramos el texto
      // provisional «Episodio N» mientras llega el título original de TMDb.
      // Además, al entrar en otra celda retiramos de inmediato el anterior.
      setHoveredEp(null);
      if (epData.titleText) {
        setHoveredEp(epData);
        return;
      }
      if (!epData.needsTitle) return;

      // No pedir datos por cada celda que el cursor atraviesa. Un hover breve
      // no expresa intención; tras este umbral se carga y queda en caché.
      hoverTitleTimerRef.current = window.setTimeout(() => {
        hoverTitleTimerRef.current = null;
        void ensureSpanishEpisodeTitle(epData).then((title) => {
          if (activeHoverTitleKeyRef.current !== epData.titleKey) return;
          if (!title) return;
          setHoveredEp({ ...epData, titleText: title });
        });
      }, EPISODE_TOOLTIP_INTENT_DELAY_MS);
    },
    [ensureSpanishEpisodeTitle, tooltipEnabled],
  );

  const handleMouseLeave = useCallback(() => {
    if (!tooltipEnabled) return;
    if (hoverTitleTimerRef.current) {
      clearTimeout(hoverTitleTimerRef.current);
      hoverTitleTimerRef.current = null;
    }
    activeHoverTitleKeyRef.current = null;
    setHoveredEp(null);
    setAnchorRect(null);
  }, [tooltipEnabled]);

  useEffect(
    () => () => {
      if (hoverTitleTimerRef.current) clearTimeout(hoverTitleTimerRef.current);
    },
    [],
  );

  // tamaños
  const SIZES = {
    compact: {
      cell: "w-[54px] h-[36px] sm:w-[60px] sm:h-[40px] lg:w-[66px] lg:h-[43px]",
      headerPad: "px-0 py-1.5 sm:px-1",
      stickyCol: "w-10 min-w-10 sm:w-[68px] sm:min-w-[68px] lg:w-[72px] lg:min-w-[72px]",
    },
    comfy: {
      cell: "w-[64px] h-[42px] sm:w-[70px] sm:h-[46px] lg:w-[78px] lg:h-[50px]",
      headerPad: "px-0 py-2 sm:px-1.5",
      stickyCol: "w-11 min-w-11 sm:w-[72px] sm:min-w-[72px] lg:w-[76px] lg:min-w-[76px]",
    },
  };
  const SZ = SIZES[density] ?? SIZES.compact;

  const meta = ratings?.meta || {};
  const totalSeasonsEstimate =
    meta.totalSeasons ??
    (Array.isArray(ratings?.seasons) ? ratings.seasons.length : 0);

  // helpers numéricos
  const toRatingNumber = (value) => {
    if (value == null) return null;
    if (typeof value === "number") {
      const n = Number(value);
      return Number.isFinite(n) && n > 0 ? n : null;
    }
    if (typeof value === "string") {
      const cleaned = value.replace(",", ".").trim();
      const num = Number(cleaned);
      return Number.isFinite(num) && num > 0 ? num : null;
    }
    return null;
  };

  const toNumberSafe = (value) => {
    if (value == null) return null;
    if (typeof value === "number") return Number.isFinite(value) ? value : null;
    if (typeof value === "string") {
      const cleaned = value.replace(/,/g, "").trim();
      const n = Number(cleaned);
      return Number.isFinite(n) ? n : null;
    }
    return null;
  };

  const shouldFlatten = meta.forceSingleSeason === true;
  const ratingsSource = meta.source || initialSource;

  // === Normalizar datos ===
  const { seasonsSorted, maxEpisodes, seasonAverages } = useMemo(() => {
    const rawSeasons = Array.isArray(ratings?.seasons)
      ? ratings.seasons
      : Array.isArray(ratings)
        ? ratings
        : [];

    const normalized = rawSeasons
      .map((s) => {
        const seasonNumber =
          typeof s.season_number === "number"
            ? s.season_number
            : typeof s.seasonNumber === "number"
              ? s.seasonNumber
              : null;
        if (seasonNumber == null) return null;

        const episodesArr = Array.isArray(s.episodes)
          ? [...s.episodes].sort((a, b) => {
              const aNumber = Number(
                a?.episode_number ?? a?.episodeNumber ?? 0,
              );
              const bNumber = Number(
                b?.episode_number ?? b?.episodeNumber ?? 0,
              );
              return aNumber - bNumber;
            })
          : [];

        const episodes = episodesArr
          .map((ep, episodeIndex) => {
            const sourceEpisodeNumber =
              typeof ep.episode_number === "number"
                ? ep.episode_number
                : typeof ep.episodeNumber === "number"
                  ? ep.episodeNumber
                  : null;
            const episodeNumber = getVisualEpisodeNumber({
              source: ratingsSource,
              episode: ep,
              episodeIndex,
            });
            if (episodeNumber == null) return null;

            const routeSeriesGraphData =
              ratingsSource === "seriesgraph"
                ? getSeriesGraphEpisodeCellData({
                    ratings,
                    tmdbSeasons,
                    seasonNumber,
                    episodeNumber,
                    sourceEpisode: ep,
                    showId,
                  })
                : null;

            const airDateStr = ep.air_date || ep.airDate || null;
            let isUnaired = false;
            if (airDateStr) {
              const d = new Date(airDateStr);
              if (!Number.isNaN(d.getTime()) && d > new Date())
                isUnaired = true;
            }

            const seriesGraphRating = toRatingNumber(
              routeSeriesGraphData?.rating ??
                ep.seriesGraphRating ??
                ep.seriesgraphRating ??
                ep.series_graph_rating ??
                ep.seriesGraph ??
                ep.seriesgraph ??
                (ep.source === "seriesgraph" ? ep.vote_average : null),
            );
            let tmdbRating = toRatingNumber(
              ep.tmdbRating ?? ep.tmdb ?? ep.vote_average,
            );
            let imdbRating = toRatingNumber(ep.imdbRating ?? ep.imdb);

            let displayRating = seriesGraphRating;
            if (displayRating == null && initialSource === "imdb")
              displayRating = imdbRating;
            if (displayRating == null && fallbackSource === "tmdb")
              displayRating = tmdbRating;
            if (displayRating == null && fillMissingWithTmdb)
              displayRating = tmdbRating;

            if (isUnaired) {
              tmdbRating = null;
              imdbRating = null;
              displayRating = null;
            }

            const seriesGraphVotes = toNumberSafe(
              routeSeriesGraphData?.votes ??
                ep.seriesGraphVotes ??
                ep.seriesgraphVotes ??
                ep.series_graph_votes ??
                ep.num_votes ??
                ep.votes ??
                (ep.source === "seriesgraph" ? ep.vote_count : null),
            );
            const tmdbVotes = toNumberSafe(
              ep.tmdbVotes ?? ep.tmdb_votes ?? ep.vote_count,
            );
            const imdbVotes = toNumberSafe(
              ep.imdbVotes ??
                ep.imdb_votes ??
                ep.imdbVotesCount ??
                ep.imdb_votes_count,
            );

            return {
              episodeNumber,
              sourceEpisodeNumber,
              name: ep.name || "",
              seriesGraphRating,
              tmdbRating,
              imdbRating,
              displayRating,
              seriesGraphVotes,
              tmdbVotes,
              imdbVotes,
              airDate: airDateStr,
              isUnaired,
              source:
                ep.source ||
                (seriesGraphRating != null ? "seriesgraph" : null) ||
                (imdbRating != null
                  ? "imdb"
                  : tmdbRating != null
                    ? "tmdb"
                    : null),
            };
          })
          .filter(Boolean)
          .sort((a, b) => a.episodeNumber - b.episodeNumber);

        return { season_number: seasonNumber, episodes };
      })
      .filter(Boolean);

    let seasons = normalized.filter((s) => s.episodes.length > 0);

    if (shouldFlatten && seasons.length > 1) {
      const allEpisodes = [];
      let counter = 1;

      seasons
        .slice()
        .sort((a, b) => a.season_number - b.season_number)
        .forEach((s) => {
          s.episodes.forEach((ep) => {
            if (ep.displayRating == null) return;
            // Guardamos el season/episode real para la navegación
            allEpisodes.push({
              ...ep,
              episodeNumber: counter++, // número “aplanado” (solo visual)
              _origSeasonNumber: s.season_number,
              _origEpisodeNumber: ep.episodeNumber,
            });
          });
        });

      const combined = {
        season_number: 1,
        episodes: allEpisodes,
        hasAnyRating: allEpisodes.length > 0,
      };

      seasons = combined.hasAnyRating ? [combined] : [];
    } else {
      seasons = seasons
        .map((s) => {
          const hasAnyRating = s.episodes.some(
            (ep) => typeof ep.displayRating === "number",
          );
          return { ...s, hasAnyRating };
        })
        .filter((s) => s.episodes.length > 0 && s.hasAnyRating)
        .sort((a, b) => a.season_number - b.season_number);
    }

    const maxEp = seasons.reduce((m, s) => {
      const localMax = s.episodes.reduce(
        (mm, e) =>
          typeof e.episodeNumber === "number" && e.episodeNumber > mm
            ? e.episodeNumber
            : mm,
        0,
      );
      return Math.max(m, localMax);
    }, 0);

    const seasonAveragesMap = new Map();
    seasons.forEach((s) => {
      const vals = s.episodes
        .map((e) => e.displayRating)
        .filter((v) => typeof v === "number");
      if (!vals.length) {
        seasonAveragesMap.set(s.season_number, null);
        return;
      }
      const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
      seasonAveragesMap.set(s.season_number, avg);
    });

    return {
      seasonsSorted: seasons,
      maxEpisodes: maxEp,
      seasonAverages: seasonAveragesMap,
    };
  }, [
    ratings,
    ratingsSource,
    shouldFlatten,
    fillMissingWithTmdb,
    fallbackSource,
    initialSource,
    showId,
    tmdbSeasons,
  ]);

  const singleSeasonView =
    shouldFlatten && seasonsSorted.length === 1 && totalSeasonsEstimate > 1;

  const epIndexBySeason = useMemo(() => {
    const map = new Map();
    seasonsSorted.forEach((s) => {
      const inner = new Map();
      s.episodes.forEach((e) => inner.set(e.episodeNumber, e));
      map.set(s.season_number, inner);
    });
    return map;
  }, [seasonsSorted]);

  const episodeNumbers = useMemo(() => {
    return Array.from({ length: maxEpisodes }, (_, i) => i + 1);
  }, [maxEpisodes]);

  const tmdbSeasonsSorted = useMemo(() => {
    return (Array.isArray(tmdbSeasons) ? tmdbSeasons : [])
      .map((season) => {
        const seasonNumber = Number(season?.season_number);
        const episodeCount = Number(season?.episode_count || 0);
        if (!Number.isFinite(seasonNumber) || seasonNumber <= 0) return null;
        if (!Number.isFinite(episodeCount) || episodeCount <= 0) return null;
        return {
          seasonNumber,
          episodeCount,
        };
      })
      .filter(Boolean)
      .sort((a, b) => a.seasonNumber - b.seasonNumber);
  }, [tmdbSeasons]);

  const visualEpisodeOrdinal = useCallback(
    (seasonNumber, episodeNumber, sourceEpisodeNumber) =>
      getVisualEpisodeOrdinal(
        seasonsSorted,
        seasonNumber,
        episodeNumber,
        sourceEpisodeNumber,
      ),
    [seasonsSorted],
  );

  const mapOrdinalToTmdbEpisode = useCallback(
    (ordinal) => {
      if (!Number.isFinite(ordinal) || ordinal <= 0) return null;

      let remaining = ordinal;
      for (const season of tmdbSeasonsSorted) {
        if (remaining <= season.episodeCount) {
          // `position` = índice (1-based) del episodio dentro de la temporada.
          // El `episodeNumber` aquí es solo tentativo (asume numeración 1..N);
          // `resolveTmdbEpisode` lo corrige con el número real de la temporada.
          return {
            seasonNumber: season.seasonNumber,
            episodeNumber: remaining,
            position: remaining,
          };
        }
        remaining -= season.episodeCount;
      }

      return null;
    },
    [tmdbSeasonsSorted],
  );

  const resolveEpisodeRouteTarget = useCallback(
    (ep, seasonNumber, episodeNumber) => {
      const visualSeason = Number(seasonNumber);
      const visualEpisode = Number(episodeNumber);
      if (!Number.isFinite(visualSeason) || !Number.isFinite(visualEpisode)) {
        return null;
      }

      if (!singleSeasonView) {
        const directTarget = getDirectEpisodeTarget(
          tmdbSeasonsSorted,
          visualSeason,
          visualEpisode,
        );
        if (directTarget) {
          return {
            ...directTarget,
            via: "direct",
          };
        }
      }

      const ordinal = visualEpisodeOrdinal(
        visualSeason,
        visualEpisode,
        ep?.sourceEpisodeNumber,
      );
      const mapped = mapOrdinalToTmdbEpisode(ordinal);
      if (mapped) return { ...mapped, via: "ordinal" };

      const originalSeason = Number(ep?._origSeasonNumber);
      const originalEpisode = Number(ep?._origEpisodeNumber);
      if (Number.isFinite(originalSeason) && Number.isFinite(originalEpisode)) {
        return {
          seasonNumber: originalSeason,
          episodeNumber: originalEpisode,
          via: "orig",
        };
      }

      return {
        seasonNumber: visualSeason,
        episodeNumber: visualEpisode,
        via: "visual",
      };
    },
    [
      mapOrdinalToTmdbEpisode,
      singleSeasonView,
      tmdbSeasonsSorted,
      visualEpisodeOrdinal,
    ],
  );

  const format1 = (v) => {
    if (v == null) return null;
    const num = Math.round(Number(v) * 10) / 10;
    return Number.isInteger(num) ? num.toString() : num.toFixed(1);
  };

  const toneFor = (v) => {
    if (v == null)
      return {
        bg: "bg-[#2f3035]",
        text: "text-zinc-400",
        ring: "ring-transparent",
        bar: "bg-zinc-700",
      };
    if (v >= 9.7)
      return {
        bg: "bg-[#26a8ea]",
        text: "text-white",
        ring: "ring-transparent",
        bar: "bg-[#26a8ea]",
      };
    if (v >= 9.0)
      return {
        bg: "bg-[#0b6f3d]",
        text: "text-white",
        ring: "ring-transparent",
        bar: "bg-[#0b6f3d]",
      };
    if (v >= 8.0)
      return {
        bg: "bg-[#24b260]",
        text: "text-[#10231b]",
        ring: "ring-transparent",
        bar: "bg-[#24b260]",
      };
    if (v >= 7.0)
      return {
        bg: "bg-[#f2d43b]",
        text: "text-[#1d1d1f]",
        ring: "ring-transparent",
        bar: "bg-[#f2d43b]",
      };
    if (v >= 6.0)
      return {
        bg: "bg-[#f39b16]",
        text: "text-[#1d1d1f]",
        ring: "ring-transparent",
        bar: "bg-[#f39b16]",
      };
    if (v >= 5.0)
      return {
        bg: "bg-[#f04444]",
        text: "text-white",
        ring: "ring-transparent",
        bar: "bg-[#f04444]",
      };
    return {
      bg: "bg-[#8b22d6]",
      text: "text-white",
      ring: "ring-transparent",
      bar: "bg-[#8b22d6]",
    };
  };

  const buildTooltipData = (ep, seasonNumber, episodeNumber) => {
    if (!tooltipEnabled) return null;
    if (!ep || ep.isUnaired) return null;

    const hasData = ep.seriesGraphRating != null || ep.displayRating != null;
    if (!hasData) return null;

    const routeTarget = resolveEpisodeRouteTarget(
      ep,
      seasonNumber,
      episodeNumber,
    );
    const titleKey = routeTarget
      ? `${routeTarget.seasonNumber}:${routeTarget.episodeNumber}`
      : `${seasonNumber}:${episodeNumber}`;
    const cachedSpanishTitle = episodeTitleCache.get(titleKey);
    const hasCachedTitle = episodeTitleCache.has(titleKey);
    const titleText =
      typeof cachedSpanishTitle === "string" && cachedSpanishTitle.trim()
        ? cachedSpanishTitle.trim()
        : null;
    const votes = ep.seriesGraphVotes ?? ep.tmdbVotes ?? ep.imdbVotes ?? null;
    const votesText =
      votes != null ? tr("{n} votos", { n: votes.toLocaleString(activeLocale()) }) : null;

    const seasonInfo = singleSeasonView
      ? t("Episodio {episodeNumber}", { episodeNumber })
      : t("Temporada {seasonNumber}, episodio {episodeNumber}", { seasonNumber, episodeNumber });

    return {
      titleKey,
      titleText,
      needsTitle: !hasCachedTitle,
      seasonInfo,
      votesText,
      routeTarget,
    };
  };

  // navegación a detalles
  const goToEpisode = useCallback(
    async (ep, seasonNumber, episodeNumber) => {
      if (!showId) return;
      if (!ep || ep.isUnaired) return;

      const target = resolveEpisodeRouteTarget(ep, seasonNumber, episodeNumber);
      // Corrige el número de episodio al real de TMDb antes de navegar (evita
      // 404 en series con numeración absoluta cuyas estructuras de temporadas
      // no coinciden con la tabla de valoraciones).
      const resolved = await resolveTmdbEpisode(target);
      const s = resolved?.seasonNumber;
      const e = resolved?.episodeNumber;
      if (s == null || e == null) return;

      router.push(`/details/tv/${showId}/season/${s}/episode/${e}`);
    },
    [resolveEpisodeRouteTarget, resolveTmdbEpisode, router, showId],
  );

  const gridSize = seasonsSorted.length * maxEpisodes;
  const isHeavyGrid = gridSize >= 420;

  useEffect(() => {
    if (!isTouchLike) return;
    if (userPickedLayoutRef.current) return;
    if (layoutMode !== "grid") return;
    if (isHeavyGrid) setLayoutMode("wrapped");
  }, [isTouchLike, layoutMode, isHeavyGrid]);

  // Una sola temporada real con muchos episodios → wrapped por defecto
  useEffect(() => {
    if (userPickedLayoutRef.current) return;
    if (singleSeasonView) return; // vista aplanada de multi-temporadas, no aplica
    if (seasonsSorted.length !== 1 || maxEpisodes < 12) return;
    setLayoutMode("wrapped");
  }, [singleSeasonView, seasonsSorted.length, maxEpisodes]);

  const setLayoutModeSafe = (mode) => {
    userPickedLayoutRef.current = true;
    setLayoutMode(mode);
    if (mode === "wrapped") {
      setHoveredEp(null);
      setAnchorRect(null);
    }
  };

  if (!seasonsSorted.length || maxEpisodes === 0) return null;

  const cellProps = (ep, seasonNumber, episodeNumber) => {
    const clickable = !!(ep && !ep.isUnaired && showId);
    return {
      role: clickable ? "link" : undefined,
      tabIndex: clickable ? 0 : -1,
      onClick: clickable
        ? () => goToEpisode(ep, seasonNumber, episodeNumber)
        : undefined,
      onKeyDown: clickable
        ? (e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              goToEpisode(ep, seasonNumber, episodeNumber);
            }
          }
        : undefined,
      ariaLabel: clickable ? t("Ver detalles del episodio") : undefined,
      clickable,
    };
  };

  // =======================
  // Render GRID normal
  // =======================
  const renderGrid = () => (
    <div
      className="sv-ergrid-scroller -ml-6 -mr-6 -mb-2 pl-0 pr-9 pb-2 overflow-x-auto overflow-y-hidden [-webkit-overflow-scrolling:touch] overscroll-x-contain sm:-ml-8 sm:-mr-8 sm:pr-8"
      style={{ contentVisibility: "auto", containIntrinsicSize: "900px 520px" }}
    >
      <table className="border-separate border-spacing-x-[5px] border-spacing-y-[8px] [table-layout:fixed]">
        <thead>
          <tr>
            <th data-edge="top"
              className={`
                sv-ergrid-label sticky left-0 z-10
                bg-transparent
                ${SZ.headerPad}
                text-left text-[12px] text-zinc-400 font-medium
                ${SZ.stickyCol}
              `}
            />
            {seasonsSorted.map((s) => (
              <th
                key={s.season_number}
                className={`
                  ${SZ.headerPad}
                  text-center text-[14px] lg:text-[15px] text-zinc-100 font-medium
                  bg-transparent
                `}
              >
                S{s.season_number}
              </th>
            ))}
          </tr>
        </thead>

        <tbody>
          {episodeNumbers.map((epNum, rowIndex) => (
            <tr key={`row-${epNum}`}>
              <td
                data-edge={
                  !showSeasonAvg && rowIndex === episodeNumbers.length - 1
                    ? "bottom"
                    : undefined
                }
                className={`
                  sv-ergrid-label sticky left-0 z-10
                  bg-transparent
                  ${SZ.headerPad}
                  text-center text-[13px] lg:text-[14px] text-zinc-100 font-medium
                  ${SZ.stickyCol}
                `}
              >
                E{epNum}
              </td>

              {seasonsSorted.map((s) => {
                const ep = epIndexBySeason.get(s.season_number)?.get(epNum);
                const isUpcoming = ep?.isUnaired;
                const raw = isUpcoming ? null : (ep?.displayRating ?? null);
                const val = isUpcoming ? "?" : format1(raw);
                const spec = toneFor(raw);

                const bgClass = isUpcoming ? "bg-zinc-400" : spec.bg;
                const textClass = isUpcoming ? "text-black" : spec.text;
                const isBlank = !ep;

                const tooltipData = isUpcoming
                  ? null
                  : buildTooltipData(ep, s.season_number, epNum);
                const {
                  role,
                  tabIndex,
                  onClick,
                  onKeyDown,
                  ariaLabel,
                  clickable,
                } = cellProps(ep, s.season_number, epNum);

                return (
                  <td
                    key={`s${s.season_number}-e${epNum}`}
                    className="p-0 align-middle"
                  >
                    {isBlank ? (
                      <div className={SZ.cell} aria-hidden="true" />
                    ) : (
                      <div
                        onMouseEnter={
                          tooltipEnabled
                            ? (e) =>
                                tooltipData && handleMouseEnter(e, tooltipData)
                            : undefined
                        }
                        onMouseLeave={
                          tooltipEnabled ? handleMouseLeave : undefined
                        }
                      >
                        <div
                          role={role}
                          tabIndex={tabIndex}
                          onClick={onClick}
                          onKeyDown={onKeyDown}
                          aria-label={ariaLabel}
                          className={`
                          ${bgClass} ${textClass}
                          ${SZ.cell}
                          rounded-[5px]
                          flex items-center justify-center
                          text-[21px] sm:text-[23px] lg:text-[27px]
                          sv-seriesgraph-number leading-none
                          select-none
                          ${clickable ? "cursor-pointer hover:brightness-[1.08]" : "cursor-default"}
                          ${clickable ? "focus:outline-none focus-visible:ring-2 focus-visible:ring-white/30" : ""}
                          transition duration-150
                        `}
                        >
                          {val ?? "—"}
                        </div>
                      </div>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}

          {showSeasonAvg && (
            <tr>
              <td data-edge="bottom"
                className={`
                  sv-ergrid-label sticky left-0 z-10
                  bg-transparent
                  ${SZ.headerPad}
                  text-center text-[13px] lg:text-[14px] text-zinc-300 font-semibold
                  ${SZ.stickyCol}
                `}
              >
                {t("AVG.")}
              </td>

              {seasonsSorted.map((s) => {
                const avg = seasonAverages.get(s.season_number) ?? null;
                const spec = toneFor(avg);
                const val = format1(avg);

                return (
                  <td
                    key={`avg-s${s.season_number}`}
                    className="p-0 pt-1 text-center align-bottom"
                  >
                    <div
                      className={`${SZ.cell} flex flex-col items-center justify-end gap-[5px]`}
                    >
                      <span className="sv-seriesgraph-number text-[24px] leading-none text-white lg:text-[27px]">
                        {val ?? "—"}
                      </span>
                      <span
                        className={`
                          h-[4px] w-full rounded-t-sm
                          ${avg == null ? "bg-zinc-700" : spec.bar}
                        `}
                      />
                    </div>
                  </td>
                );
              })}
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );

  // =======================
  // Render GRID invertido
  // =======================
  const renderGridInverted = () => (
    <div
      className="sv-ergrid-scroller -ml-6 -mr-6 -mb-2 pl-0 pr-9 pb-2 overflow-x-auto overflow-y-hidden [-webkit-overflow-scrolling:touch] overscroll-x-contain sm:-ml-8 sm:-mr-8 sm:pr-8"
      style={{ contentVisibility: "auto", containIntrinsicSize: "900px 520px" }}
    >
      <table className="border-separate border-spacing-x-[5px] border-spacing-y-[8px] [table-layout:fixed]">
        <thead>
          <tr>
            <th data-edge="top"
              className={`
                sv-ergrid-label sticky left-0 z-10
                bg-transparent
                ${SZ.headerPad}
                text-left text-[12px] text-zinc-400 font-medium
                ${SZ.stickyCol}
              `}
            />
            {episodeNumbers.map((epNum) => (
              <th
                key={`eh-${epNum}`}
                className={`
                  ${SZ.headerPad}
                  text-center text-[14px] lg:text-[15px] text-zinc-100 font-medium
                  bg-transparent
                `}
              >
                E{epNum}
              </th>
            ))}
            {showSeasonAvg && (
              <th
                className={`
                  ${SZ.headerPad}
                  text-center text-[14px] lg:text-[15px] text-zinc-100 font-medium
                  bg-transparent
                `}
              >
                {t("AVG.")}
              </th>
            )}
          </tr>
        </thead>

        <tbody>
          {seasonsSorted.map((s, rowIndex) => (
            <tr key={`row-s${s.season_number}`}>
              <td
                data-edge={
                  rowIndex === seasonsSorted.length - 1 ? "bottom" : undefined
                }
                className={`
                  sv-ergrid-label sticky left-0 z-10
                  bg-transparent
                  ${SZ.headerPad}
                  text-center text-[13px] lg:text-[14px] text-zinc-100 font-medium
                  ${SZ.stickyCol}
                `}
              >
                S{s.season_number}
              </td>

              {episodeNumbers.map((epNum) => {
                const ep = epIndexBySeason.get(s.season_number)?.get(epNum);

                const isUpcoming = ep?.isUnaired;
                const raw = isUpcoming ? null : (ep?.displayRating ?? null);
                const val = isUpcoming ? "?" : format1(raw);
                const spec = toneFor(raw);
                const bgClass = isUpcoming ? "bg-zinc-400" : spec.bg;
                const textClass = isUpcoming ? "text-black" : spec.text;
                const isBlank = !ep;

                const tooltipData = isUpcoming
                  ? null
                  : buildTooltipData(ep, s.season_number, epNum);
                const {
                  role,
                  tabIndex,
                  onClick,
                  onKeyDown,
                  ariaLabel,
                  clickable,
                } = cellProps(ep, s.season_number, epNum);

                return (
                  <td
                    key={`s${s.season_number}-e${epNum}`}
                    className="p-0 align-middle"
                  >
                    {isBlank ? (
                      <div className={SZ.cell} aria-hidden="true" />
                    ) : (
                      <div
                        onMouseEnter={
                          tooltipEnabled
                            ? (e) =>
                                tooltipData && handleMouseEnter(e, tooltipData)
                            : undefined
                        }
                        onMouseLeave={
                          tooltipEnabled ? handleMouseLeave : undefined
                        }
                      >
                        <div
                          role={role}
                          tabIndex={tabIndex}
                          onClick={onClick}
                          onKeyDown={onKeyDown}
                          aria-label={ariaLabel}
                          className={`
                          ${bgClass} ${textClass}
                          rounded-[5px]
                          ${SZ.cell}
                          flex items-center justify-center
                          sv-seriesgraph-number leading-none
                          text-[21px] sm:text-[23px] lg:text-[27px]
                          ${clickable ? "cursor-pointer hover:brightness-[1.08]" : "cursor-default"}
                          ${clickable ? "focus:outline-none focus-visible:ring-2 focus-visible:ring-white/30" : ""}
                          transition duration-150
                          select-none
                        `}
                        >
                          {val ?? "—"}
                        </div>
                      </div>
                    )}
                  </td>
                );
              })}

              {showSeasonAvg && (
                <td className="p-0 pt-1 text-center align-bottom">
                  {(() => {
                    const avg = seasonAverages.get(s.season_number) ?? null;
                    const spec = toneFor(avg);
                    const val = format1(avg);

                    return (
                      <div
                        className={`${SZ.cell} flex flex-col items-center justify-end gap-[5px]`}
                      >
                        <span className="sv-seriesgraph-number text-[24px] leading-none text-white lg:text-[27px]">
                          {val ?? "—"}
                        </span>
                        <span
                          className={`
                            h-[4px] w-full rounded-t-sm
                            ${avg == null ? "bg-zinc-700" : spec.bar}
                          `}
                        />
                      </div>
                    );
                  })()}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  // =======================
  // Render Wrapped
  // =======================
  const renderWrapped = () => (
    <div
      className="space-y-6 mt-2"
      style={{ contentVisibility: "auto", containIntrinsicSize: "800px 520px" }}
    >
      {seasonsSorted.map((s) => {
        const avg = seasonAverages.get(s.season_number) ?? null;
        return (
          <div key={`wrap-s${s.season_number}`}>
            <div className="flex items-center gap-3 mb-2">
              <span className="text-sm font-semibold text-zinc-100">{t("Season {season_number}", { season_number: s.season_number })}
              </span>
              {showSeasonAvg && avg != null && (
                <span className="text-xs text-zinc-400">
                  {t("Avg")}{" "}
                  <span className="sv-seriesgraph-number text-white">
                    {format1(avg)}
                  </span>
                </span>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {s.episodes.map((ep) => {
                const isUpcoming = ep.isUnaired;
                const raw = isUpcoming ? null : (ep.displayRating ?? null);
                const spec = toneFor(raw);
                const bgClass = isUpcoming ? "bg-zinc-400" : spec.bg;
                const textClass = isUpcoming ? "text-black" : spec.text;
                const val = isUpcoming ? "?" : format1(raw);

                const tooltipData = isUpcoming
                  ? null
                  : buildTooltipData(ep, s.season_number, ep.episodeNumber);

                const {
                  role,
                  tabIndex,
                  onClick,
                  onKeyDown,
                  ariaLabel,
                  clickable,
                } = cellProps(ep, s.season_number, ep.episodeNumber);

                return (
                  <div
                    key={`wrap-s${s.season_number}-e${ep.episodeNumber}`}
                    className="flex flex-col items-center gap-1"
                    onMouseEnter={
                      tooltipEnabled
                        ? (e) => tooltipData && handleMouseEnter(e, tooltipData)
                        : undefined
                    }
                    onMouseLeave={tooltipEnabled ? handleMouseLeave : undefined}
                  >
                    <div
                      role={role}
                      tabIndex={tabIndex}
                      onClick={onClick}
                      onKeyDown={onKeyDown}
                      aria-label={ariaLabel}
                      className={`
                        ${bgClass} ${textClass}
                        rounded-[5px]
                        ${SZ.cell}
                        flex items-center justify-center
                        sv-seriesgraph-number leading-none
                        text-[21px] sm:text-[23px] lg:text-[27px]
                        ${clickable ? "cursor-pointer hover:brightness-[1.08]" : "cursor-default"}
                        ${clickable ? "focus:outline-none focus-visible:ring-2 focus-visible:ring-white/30" : ""}
                        transition duration-150
                        select-none
                      `}
                    >
                      {val ?? "—"}
                    </div>
                    <span className="text-[10px] text-zinc-400">
                      E{ep.episodeNumber}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );

  // En móvil, si el grid es pesado, no lo montamos hasta que el usuario lo elija (y esté cerca en viewport)
  const shouldRenderHeavyGrid =
    layoutMode === "grid" && (!isTouchLike || !isHeavyGrid)
      ? true
      : layoutMode === "grid" && inView;

  return (
    <>
      <div ref={inViewRef} className="sv-seriesgraph-grid space-y-3">
        {/* Controles */}
        <div className="flex items-center justify-between gap-1.5 sm:gap-2.5 w-full">
          <div className="flex items-center gap-1.5 sm:gap-2.5">
            <ViewModeControl value={layoutMode} onChange={setLayoutModeSafe} />

            <IconToggle
              icon={ArrowUpDown}
              label={t("Invertida")}
              checked={inverted}
              disabled={layoutMode === "wrapped"}
              onChange={(v) => {
                if (layoutMode === "grid") setInverted(v);
              }}
            />

            <IconToggle
              icon={BarChart3}
              label={t("Media")}
              checked={showSeasonAvg}
              onChange={setShowSeasonAvg}
            />
          </div>

          <LegendPopover open={legendOpen} setOpen={setLegendOpen} />
        </div>

        {/* Layout */}
        {layoutMode === "grid" ? (
          shouldRenderHeavyGrid ? (
            inverted ? (
              renderGridInverted()
            ) : (
              renderGrid()
            )
          ) : (
            <div className="mt-2 rounded-xl bg-black/30 p-4 text-sm text-zinc-300">
              {t("Cargando vista Grid…")}
            </div>
          )
        ) : (
          renderWrapped()
        )}
      </div>

      <TooltipPortal
        activeData={hoveredEp}
        anchorRect={anchorRect}
        enabled={tooltipEnabled}
        zIndex={tooltipZIndex}
      />
    </>
  );
}

/* =======================
   Controles auxiliares
======================= */

const LEGEND_ITEMS = trRows([
  ["bg-[#26a8ea]", "Absolute Cinema"],
  ["bg-[#0b6f3d]", "Awesome"],
  ["bg-[#24b260]", "Great"],
  ["bg-[#f2d43b]", "Good"],
  ["bg-[#f39b16]", "Average"],
  ["bg-[#f04444]", "Bad"],
  ["bg-[#8b22d6]", "Garbage"],
  ["bg-[#2f3035]", "Sin nota"],
]);

function ViewModeControl({ value, onChange }) {
  const { t } = useLanguage();
  const options = [
    { id: "grid", label: t("Grid"), icon: LayoutGrid },
    { id: "wrapped", label: t("Wrapped"), icon: WrapText },
  ];

  return (
    <div className="inline-flex h-9 items-center rounded-full border border-transparent p-0.5 gap-0 bg-white/[0.035] backdrop-blur-sm shadow-none">
      {options.map((opt) => {
        const active = opt.id === value;
        const Icon = opt.icon;

        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange(opt.id)}
            aria-pressed={active}
            className={`
              h-7 rounded-full px-3 text-[11px] font-bold uppercase tracking-wider leading-none
              inline-flex items-center gap-1.5 transition-all duration-200 focus:outline-none
              ${
                active
                  ? "bg-white/[0.075] text-white font-extrabold border border-transparent shadow-none"
                  : "text-zinc-500 hover:bg-white/[0.045] hover:text-zinc-200 border border-transparent"
              }
            `}
          >
            <Icon className="block h-3.5 w-3.5 shrink-0" />
            <span className="hidden leading-none [text-box:trim-both_cap_alphabetic] sm:inline-flex">
              {opt.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function IconToggle({ icon: Icon, label, checked, onChange, disabled }) {
  return (
    <div
      className={`
        inline-flex h-9 items-center gap-2 px-1 text-[11px] font-bold uppercase tracking-wider text-zinc-400
        ${disabled ? "opacity-35 pointer-events-none" : ""}
      `}
    >
      <Icon className={`h-3.5 w-3.5 transition-colors duration-200 ${checked ? "text-emerald-400" : "text-zinc-400"}`} />
      <span className="hidden sm:inline transition-colors duration-200">{label}</span>
      <button
        type="button"
        disabled={disabled}
        onClick={() => !disabled && onChange(!checked)}
        className={`
          relative h-5 w-9 rounded-full transition-all duration-200 focus:outline-none backdrop-blur-sm
          ${
            disabled
              ? "cursor-not-allowed bg-zinc-950/70"
              : checked
                ? "bg-emerald-500/[0.12] shadow-none"
                : "bg-white/[0.045] shadow-none"
          }
        `}
        aria-label={label}
        aria-pressed={checked}
      >
        <span
          className={`
            absolute left-[3px] top-1/2 h-3.5 w-3.5 -translate-y-1/2 rounded-full shadow-sm
            transition-all duration-200
            ${
              checked
                ? "translate-x-4 bg-emerald-300 shadow-none"
                : "translate-x-0 bg-white/80 shadow-none"
            }
          `}
        />
      </button>
    </div>
  );
}

function LegendPopover({ open, setOpen }) {
  const { t } = useLanguage();
  const show = () => setOpen(true);
  const hide = () => setOpen(false);

  return (
    <div
      className="relative"
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
    >
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-label={t("Ver leyenda de colores")}
        className={`
          inline-flex h-9 w-9 items-center justify-center rounded-full
          transition-all duration-250 focus:outline-none
          ${
            open
              // El estado activo se lee por el degradado, el reflejo interior y
              // el `scale-105`; no hace falta un aro. Con él fuera, la rama
              // inactiva ya no necesita su borde transparente de reserva (ni el
              // que se encendía al pasar por encima).
              ? "bg-gradient-to-br from-white/10 to-white/5 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.15),0_0_12px_rgba(255,255,255,0.08)] backdrop-blur-md scale-105"
              : "bg-transparent text-zinc-400 hover:bg-gradient-to-br hover:from-white/8 hover:to-white/2 hover:text-white hover:scale-105"
          }
        `}
      >
        <Info className="h-4.5 w-4.5" />
      </button>

      {open && (
        <div className="absolute right-0 top-full z-30 mt-2 w-[min(78vw,260px)] rounded-xl bg-[#111214]/95 p-3 shadow-2xl backdrop-blur-xl sm:w-[300px]">
          <div className="mb-2 text-[11px] font-bold uppercase tracking-wide text-zinc-400">
            {t("Leyenda")}
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {LEGEND_ITEMS.map(([c, l]) => (
              <span
                key={l}
                className="inline-flex items-center gap-2 text-[12px] font-medium text-zinc-100"
              >
                <span
                  className={`inline-block h-3.5 w-3.5 rounded-full ${c}`}
                />
                {l}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
