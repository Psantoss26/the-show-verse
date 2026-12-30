"use client";
import { useServerOnline } from "@/context/ServerStatusContext";
import {
  LIQUID_GLASS_CARD,
  LIQUID_GLASS_DETAIL_SURFACE,
  LIQUID_GLASS_PANEL,
  LIQUID_GLASS_MODAL_HEADER,
} from "@/lib/ui/liquidGlass";

// LIQUID GLASS DENTRO DEL MODAL. El panel de series lleva el acabado de
// DetailModal (LIQUID_GLASS_DETAIL_SURFACE) con el desenfoque en una capa
// HERMANA del contenido (ver PanelGlass). Si el desenfoque fuera en el propio
// panel, este sería un backdrop root: los controles de dentro, con su propio
// cristal, solo verían el fondo oscuro del modal y se quedaban oscuros. Así ven
// la página y son cristal de verdad.
//   - GLASS_CONTROL: temporadas, episodios y controles del contenido. El
//     mismo cristal que las tarjetas de información de la ficha.
//   - PAGE_CONTROL / PAGE_MENU: la barra de herramientas y sus desplegables,
//     con el acabado de las páginas de usuario (ver más abajo).
const GLASS_CONTROL = LIQUID_GLASS_CARD;
// BARRA DE HERRAMIENTAS (buscador, vista, filtros, añadir, historial): el
// mismo acabado que la barra de las páginas de usuario (Favoritos, Pendientes,
// Listas…), que también va superpuesta sobre el contenido. Controles de 44px
// con `rounded-2xl` y desplegables con su panel translúcido.
const PAGE_CONTROL =
  "bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg shadow-lg";
const PAGE_CONTROL_HOVER = "hover:from-white/15 hover:to-white/10 hover:text-white";
const PAGE_MENU =
  "rounded-2xl bg-black/40 bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-2xl p-2 shadow-2xl";

function PanelGlass() {
  return (
    <div
      aria-hidden="true"
      className="sv-modal-panel-glass pointer-events-none absolute inset-0 -z-10 rounded-[inherit] backdrop-blur-[16px] backdrop-saturate-[140%]"
    />
  );
}


import OptimizedImage from "@/components/ui/OptimizedImage";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "@/lib/offline/useOfflineRouter";
import { motion, AnimatePresence } from "framer-motion";
import useModalGuard from "@/hooks/useModalGuard";
import useActionModalMotion from "@/hooks/useActionModalMotion";
import CalendarPickerModal, { formatPickerValue } from "@/components/trakt/CalendarPickerModal";
import {
  dismissLocalProgress,
  getLocalInProgress,
} from "@/lib/api/progressClient";
import FadePresence from "@/components/ui/FadePresence";
import { offlineMutationFetch } from "@/lib/offline/syncQueue";
import StarRating from "@/components/ui/StarRating";
import {
  playSeasonEntrance,
  playSeasonExit,
  prefersReducedMotion,
} from "@/lib/trakt/episodesSeasonTransition";
import ListToggleConfirmModal from "@/components/details/ListToggleConfirmModal";
import {
  Check,
  Eye,
  EyeOff,
  CalendarDays,
  CalendarClock,
  Loader2,
  Hourglass,
  X,
  Search,
  List,
  Table2,
  Filter,
  ChevronRight,
  Tv,
  Plus,
  History,
  ChevronDown,
  Trash2,
  SlidersHorizontal,
  Star,
  Repeat,
  Globe,
} from "lucide-react";
import ModalTitleIcon from "@/components/details/ModalTitleIcon";
import usePixelSnappedTop from "@/hooks/usePixelSnappedTop";
import MobileOptionsSheet, { SheetAction, SheetOption, SheetOptionGroup } from "@/components/ui/MobileOptionsSheet";
import { activeLocale, tr } from "@/lib/language/activeLanguage";
import { readClientLanguage } from "@/lib/language/languageCookiesClient";
import { useLanguage } from "@/lib/language/LanguageProvider";

const TMDB_API_KEY = process.env.NEXT_PUBLIC_TMDB_API_KEY;

const pad2 = (n) => String(n).padStart(2, "0");

const toLocalDatetimeInput = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(
    d.getMinutes(),
  )}`;
};

const fromLocalDatetimeInput = (value) => {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
};

// Campo de fecha y hora: abre el calendario de cristal (CalendarPickerModal)
// en lugar del desplegable nativo de `datetime-local`. Mismo valor
// ("YYYY-MM-DDTHH:mm") para no tocar la lógica que lo convierte a ISO.
function DateTimeField({
  value,
  onChange,
  disabled = false,
  title = tr("Fecha y hora"),
  placeholder = tr("Elegir fecha y hora"),
  accent = "emerald",
  allowClear = false,
  // Compacto en móvil: botón de 36px como el control segmentado de al lado.
  compact = false,
  className = "",
}) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const label = formatPickerValue(value, { withTime: true });
  const ring = accent === "purple" ? "focus-visible:ring-purple-300/50" : "focus-visible:ring-emerald-300/50";
  const icon = accent === "purple" ? "text-purple-200" : "text-emerald-300";
  return (
    <>
      <div className={`flex items-center gap-2 ${className}`}>
        <button
          type="button"
          disabled={disabled}
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
          aria-label={`${title}: ${label || placeholder}`}
          className={`flex min-w-0 flex-1 items-center rounded-2xl ${PAGE_CONTROL} text-left font-semibold text-zinc-200 transition ${PAGE_CONTROL_HOVER} focus-visible:outline-none focus-visible:ring-2 ${ring} disabled:cursor-not-allowed disabled:opacity-50 ${
            compact
              ? "h-9 gap-2 rounded-xl px-2.5 text-xs sm:h-11 sm:gap-2.5 sm:rounded-2xl sm:px-3.5 sm:text-sm"
              : "h-11 gap-2.5 px-3.5 text-sm"
          }`}
        >
          <CalendarDays className={`h-4 w-4 shrink-0 ${icon}`} />
          <span className={`truncate ${label ? "" : "text-white/50"}`}>{label || placeholder}</span>
        </button>
        {allowClear && label && !disabled && (
          <button
            type="button"
            onClick={() => onChange("")}
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${PAGE_CONTROL} text-zinc-300 transition ${PAGE_CONTROL_HOVER}`}
            aria-label={t("Quitar fecha")}
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
      <CalendarPickerModal
        open={open}
        withTime
        title={title}
        value={value}
        onSelect={(next) => {
          onChange(next);
          setOpen(false);
        }}
        onClose={() => setOpen(false)}
      />
    </>
  );
}

const formatDate = (iso) => {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString(activeLocale(), {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  } catch {
    return iso;
  }
};

// Fecha corta para la etiqueta del rewatch en la cabecera («12 jun 25»): cabe
// en la misma fila que la barra incluso en un móvil estrecho.
const formatShortDate = (iso) => {
  if (!iso) return "—";
  try {
    return new Date(iso)
      .toLocaleDateString(activeLocale(), { year: "2-digit", month: "short", day: "numeric" })
      .replace(".", "");
  } catch {
    return iso;
  }
};

const formatDateTime = (iso) => {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString(activeLocale(), {
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
};

const seasonLabelText = (sn, name) => {
  if (name) return name;
  return sn === 0 ? tr("Especiales") : tr("Temporada {sn}", { sn });
};

const getAvailableEpisodeTotal = (season) => {
  const total = Number(season?.episode_count || 0);
  return Number.isFinite(total) && total > 0 ? Math.floor(total) : 0;
};

const getWatchedEpisodeSetForSeason = (watchedBySeason, seasonNumber, total) => {
  const episodes = watchedBySeason?.[seasonNumber] || [];
  if (!Array.isArray(episodes) || total <= 0) return new Set();

  return new Set(
    episodes
      .map((episode) => Number(episode))
      .filter((episode) => (
        Number.isInteger(episode) && episode >= 1 && episode <= total
      )),
  );
};

const getWatchedEpisodeCountForSeason = (
  watchedBySeason,
  seasonNumber,
  total,
) => getWatchedEpisodeSetForSeason(watchedBySeason, seasonNumber, total).size;

const MAX_EPISODES_RENDER = 120;
const MOVIE_BUSY_KEY = "MOVIE";
const SHOW_BUSY_KEY = "SHOW";

/**
 * Cada apertura empieza con el estado limpio, pero la instancia nueva se monta
 * al acabar de CERRAR la anterior (cerrada no pinta nada). Al pulsar el botón
 * solo hay que pintar el modal, y la ficha no se repinta por ello.
 */
export default function TraktEpisodesWatchedModal(props) {
  const [session, setSession] = useState(0);
  const onExited = useCallback(() => setSession((n) => n + 1), []);
  return <EpisodesWatchedSession key={session} {...props} onExited={onExited} />;
}

function EpisodesWatchedSession({
  open,
  onClose,
  onExited,

  mediaType = "tv",
  tmdbId,
  title,

  connected,

  seasons = [],
  watchedBySeason = {},

  // (rewatch / vistas)
  showPlays = [], // array de plays (strings ISO o { watched_at })
  showReleaseDate = null, // ISO fecha estreno (opcional)
  onAddShowPlay, // (watchedAtIsoOrNull, meta) => Promise
  rewatchRuns = [],
  activeView, // 'global' o ISO del play (ej: '2024-01-01T12:00:00.000Z')
  onChangeView, // (viewId) => void
  watchedBySeasonRewatch = {}, // watchedBySeason del rewatch seleccionado (según activeView)
  // aliases legacy desde DetailsClient
  activeEpisodesView,
  onChangeEpisodesView,
  rewatchStartAt = null,
  rewatchWatchedBySeason,
  onToggleEpisodeRewatch, // (seasonNumber, episodeNumber, { viewId, watchedAt })
  onCreateRewatchRun, // (startedAtIso) => Promise  (opcional, si quieres crear la vista rewatch en backend)
  onDeleteRewatchRun,

  busyKey = "",
  onToggleEpisodeWatched,

  movieWatchedAt = null,
  onToggleMovieWatched,

  onToggleShowWatched, // marcar serie completa (global)
  onRefreshPlays, // () => vuelve a leer plays y rewatches (quita los que quedan vacíos)
}) {
  const { t, tmdb } = useLanguage();
  const serverOnline = useServerOnline();
  const router = useRouter();
  const [activeSeason, setActiveSeason] = useState(null);
  const [displaySeason, setDisplaySeason] = useState(null);
  const [onlyUnwatched, setOnlyUnwatched] = useState(false);
  const [viewMode, setViewMode] = useState("list");
  const [query, setQuery] = useState("");
  const [expandedSeason, setExpandedSeason] = useState({});
  const [seasonCache, setSeasonCache] = useState({});
  const [movieEditValue, setMovieEditValue] = useState("");
  const [showError, setShowError] = useState("");
  const episodeListRef = useRef(null);
  const seasonSwipeStartRef = useRef(null);
  const seasonSwipeClickGuardRef = useRef(0);
  // Relevo animado de temporada (ver `episodesSeasonTransition.js`). Mientras
  // salen los episodios de la temporada actual, `seasonExitPending` retiene el
  // cambio de `displaySeason`; `seasonSwapRef` guarda hacia dónde se va y un
  // `token` para que un relevo interrumpido por otro no pise al nuevo.
  const [seasonExitPending, setSeasonExitPending] = useState(false);
  const seasonSwapRef = useRef({ token: 0, to: null, direction: 0 });
  const shownSeasonRef = useRef(null);
  const seasonCacheRef = useRef({});

  // local view fallback si el padre no controla activeView/onChangeView
  const [localView, setLocalView] = useState("global");

  // Modales extra
  const [addPlayOpen, setAddPlayOpen] = useState(false);
  const [addPlayMode, setAddPlayMode] = useState("play"); // play | rewatch
  const [addPlayPreset, setAddPlayPreset] = useState("just_finished"); // just_finished | release_date | unknown | other_date
  const [addPlayOtherValue, setAddPlayOtherValue] = useState(
    toLocalDatetimeInput(new Date().toISOString()),
  );
  const [addPlayBusy, setAddPlayBusy] = useState(false);
  const [addPlayError, setAddPlayError] = useState("");
  const [rewatchMarkPreset, setRewatchMarkPreset] = useState("today"); // today | other_date
  const [rewatchMarkOtherValue, setRewatchMarkOtherValue] = useState(
    toLocalDatetimeInput(new Date().toISOString()),
  );

  const [historyOpen, setHistoryOpen] = useState(false);
  // Al abrir el historial, plays al día: no enseña rewatches que se han quedado
  // sin visionados por cambios hechos fuera de este modal.
  useEffect(() => {
    if (historyOpen) onRefreshPlays?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [historyOpen]);
  const [historyLimit, setHistoryLimit] = useState(60);
  const [deleteRunBusyId, setDeleteRunBusyId] = useState("");
  // Rewatch del historial pendiente de confirmar su borrado: { id, startedAt }.
  const [confirmDeleteRun, setConfirmDeleteRun] = useState(null);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [viewMenuOpen, setViewMenuOpen] = useState(false);

  // optimistic plays para que el dropdown/historial no “parpadee”
  const [optimisticPlays, setOptimisticPlays] = useState([]); // array de ISO strings

  const panelRef = useRef(null);
  // Entrada desde el botón pulsado y salida de vuelta a él (ver useActionModalMotion).
  const actionMotion = useActionModalMotion(open);
  const wasPresentRef = useRef(false);
  useEffect(() => {
    if (wasPresentRef.current && !actionMotion.present) onExited();
    wasPresentRef.current = actionMotion.present;
  }, [actionMotion.present, onExited]);
  const setPanelNode = useCallback((node) => {
    panelRef.current = node;
    actionMotion.panelRef.current = node;
  }, [actionMotion.panelRef]);
  const wasOpenRef = useRef(false);

  const isMovie = mediaType === "movie";
  const isConnected =
    typeof connected === "object" ? !!connected?.connected : !!connected;

  const movieWatched = !!movieWatchedAt;
  const busyMovie = busyKey === MOVIE_BUSY_KEY;
  const busyShow = busyKey === SHOW_BUSY_KEY;

  const hasShowHandler = typeof onToggleShowWatched === "function";
  const hasAddPlayHandler = typeof onAddShowPlay === "function";
  const hasCreateRewatchHandler = typeof onCreateRewatchRun === "function";

  const resolvedActiveView =
    typeof activeView === "string" && activeView
      ? activeView
      : typeof activeEpisodesView === "string" && activeEpisodesView
        ? activeEpisodesView
        : null;

  const resolvedOnChangeView =
    typeof onChangeView === "function"
      ? onChangeView
      : typeof onChangeEpisodesView === "function"
        ? onChangeEpisodesView
        : null;

  const resolvedWatchedBySeasonRewatch =
    watchedBySeasonRewatch && typeof watchedBySeasonRewatch === "object"
      ? watchedBySeasonRewatch
      : rewatchWatchedBySeason && typeof rewatchWatchedBySeason === "object"
        ? rewatchWatchedBySeason
        : {};

  const effectiveViewId = useMemo(() => {
    const v =
      typeof resolvedActiveView === "string" && resolvedActiveView
        ? resolvedActiveView
        : localView;
    return v || "global";
  }, [resolvedActiveView, localView]);

  const isRewatchView = effectiveViewId !== "global";

  const changeView = useCallback(
    (next) => {
      const v = next || "global";
      setShowError("");
      if (typeof resolvedOnChangeView === "function") {
        resolvedOnChangeView(v);
      } else {
        setLocalView(v);
      }
    },
    [resolvedOnChangeView],
  );

  // Filtramos temporadas: > 0 (NO especiales)
  const usableSeasons = useMemo(() => {
    const list = Array.isArray(seasons) ? seasons : [];
    return [...list]
      .filter(
        (s) => s && typeof s.season_number === "number" && s.season_number > 0,
      )
      .sort((a, b) => (a.season_number ?? 0) - (b.season_number ?? 0));
  }, [seasons]);

  // watchedBySeason “activo” según vista (global o rewatch)
  const watchedBySeasonActive = useMemo(() => {
    if (!isRewatchView) return watchedBySeason || {};
    return resolvedWatchedBySeasonRewatch || {};
  }, [isRewatchView, watchedBySeason, resolvedWatchedBySeasonRewatch]);

  // plays normalizados + optimistic
  const normalizedPlays = useMemo(() => {
    const base = Array.isArray(showPlays) ? showPlays : [];
    const out = [];

    base.forEach((p) => {
      if (!p) return;
      if (typeof p === "string") out.push(p);
      else if (typeof p === "object") {
        const iso = p.watched_at || p.watchedAt || p.date || null;
        if (iso) out.push(iso);
      }
    });
    (Array.isArray(optimisticPlays) ? optimisticPlays : []).forEach((iso) => {
      if (iso) out.push(iso);
    });

    // uniq + sort desc
    const uniq = Array.from(new Set(out.filter(Boolean)));
    uniq.sort((a, b) => new Date(b).getTime() - new Date(a).getTime());
    return uniq;
  }, [showPlays, optimisticPlays]);

  const normalizedRuns = useMemo(() => {
    const list = Array.isArray(rewatchRuns) ? rewatchRuns : [];
    return list
      .map((r) => {
        const id = String(r?.id || r?.startedAt || "");
        const startedAt = String(r?.startedAt || r?.id || "");
        if (!id || !startedAt) return null;
        return {
          id,
          startedAt,
          label: t("Rewatch · {value}", { value: formatDate(startedAt) }),
        };
      })
      .filter(Boolean)
      .sort(
        (a, b) =>
          new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime(),
      );
  }, [rewatchRuns, t]);

  const rewatchItems = useMemo(() => {
    if (normalizedRuns.length > 0) return normalizedRuns;
    return normalizedPlays.map((iso) => ({
      id: iso,
      startedAt: iso,
      label: t("Rewatch · {value}", { value: formatDate(iso) }),
    }));
  }, [normalizedRuns, normalizedPlays, t]);

  const activeViewLabel = useMemo(() => {
    if (effectiveViewId === "global") return t("Global");
    return (
      rewatchItems.find((item) => item.id === effectiveViewId)?.label ||
      "Rewatch"
    );
  }, [effectiveViewId, rewatchItems, t]);

  const currentRewatchStartedAt = useMemo(() => {
    if (effectiveViewId === "global") return null;
    return (
      rewatchItems.find((item) => item.id === effectiveViewId)?.startedAt ||
      rewatchStartAt ||
      effectiveViewId
    );
  }, [effectiveViewId, rewatchItems, rewatchStartAt]);

  const viewMenuItems = useMemo(
    () => [
      { id: "global", label: t("Global"), kind: "global" },
      ...rewatchItems.map((item) => ({
        id: item.id,
        label: item.label,
        mobileLabel: formatDate(item.startedAt),
        kind: "rewatch",
      })),
    ],
    [rewatchItems, t],
  );

  // El historial enseña todos los visionados y rewatches, sin buscador.
  const filteredHistory = rewatchItems;

  const visibleHistory = useMemo(
    () => filteredHistory.slice(0, historyLimit),
    [filteredHistory, historyLimit],
  );

  // Progreso (por vista actual)
  const totals = useMemo(() => {
    const totalEpisodes = usableSeasons.reduce(
      (acc, s) => acc + getAvailableEpisodeTotal(s),
      0,
    );
    const watchedEpisodes = usableSeasons.reduce((acc, s) => {
      const sn = s.season_number;
      const total = getAvailableEpisodeTotal(s);
      return acc + getWatchedEpisodeCountForSeason(
        watchedBySeasonActive,
        sn,
        total,
      );
    }, 0);
    return { totalEpisodes, watchedEpisodes };
  }, [usableSeasons, watchedBySeasonActive]);

  const progressPct = useMemo(() => {
    if (!totals.totalEpisodes) return 0;
    return Math.min(
      100,
      Math.max(
        0,
        Math.round((totals.watchedEpisodes / totals.totalEpisodes) * 100),
      ),
    );
  }, [totals]);

  // Etiqueta de vista de la cabecera (Global / Rewatch) al píxel entero: la
  // cabecera cae en media fracción de píxel y Chrome pinta el texto en píxel
  // entero pero el icono no, así que se descuadraban medio píxel.
  const viewPillRef = usePixelSnappedTop({
    enabled: actionMotion.present && !isMovie && totals.totalEpisodes > 0,
    observe: "[data-episodes-header]",
    viewport: true,
  });

  const showCompleted = useMemo(() => {
    return (
      totals.totalEpisodes > 0 && totals.watchedEpisodes >= totals.totalEpisodes
    );
  }, [totals]);

  // marcar serie completa SOLO en global
  const canToggleShow =
    isConnected && !isRewatchView && usableSeasons.length > 0 && !busyShow;

  const tmdbImg = (path, size = "w300") =>
    path ? `https://image.tmdb.org/t/p/${size}${path}` : null;

  const openAddPlayDialog = useCallback((mode = "play") => {
    setAddPlayError("");
    setAddPlayMode(mode);
    setAddPlayPreset("just_finished");
    setAddPlayOtherValue(toLocalDatetimeInput(new Date().toISOString()));
    setAddPlayOpen(true);
  }, []);

  // Init
  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;

    setShowError("");
    setAddPlayError("");
    setAddPlayBusy(false);
    setAddPlayOpen(false);
    setAddPlayMode("play");
    setHistoryOpen(false);
    setHistoryLimit(60);
    setViewMenuOpen(false);
    setRewatchMarkPreset("today");
    setRewatchMarkOtherValue(toLocalDatetimeInput(new Date().toISOString()));

    if (typeof resolvedOnChangeView !== "function") setLocalView("global");

    if (isMovie) {
      const fallbackIso = movieWatchedAt || new Date().toISOString();
      setMovieEditValue(toLocalDatetimeInput(fallbackIso));
      setQuery("");
      return;
    }

    const first =
      usableSeasons.find((s) => (s?.season_number ?? 0) >= 1) ||
      usableSeasons[0] ||
      null;
    const sn = first?.season_number ?? null;
    // Un relevo que quedase a medias al cerrar no sigue al reabrir.
    seasonSwapRef.current = { token: seasonSwapRef.current.token + 1, to: null, direction: 0 };
    setSeasonExitPending(false);
    setActiveSeason(sn);
    setDisplaySeason(sn);
    setOnlyUnwatched(false);
    setViewMode("list");
    setQuery("");
  }, [open, usableSeasons, isMovie, movieWatchedAt, resolvedOnChangeView]);

  // Bloqueo de scroll de fondo + cierre con Escape
  useModalGuard({ open, onClose, closeOnBack: true });

  useEffect(() => {
    if (!viewMenuOpen) return;
    const onDocMouseDown = (e) => {
      if (!e.target.closest("[data-view-menu]")) setViewMenuOpen(false);
    };
    document.addEventListener("mousedown", onDocMouseDown);
    return () => document.removeEventListener("mousedown", onDocMouseDown);
  }, [viewMenuOpen]);

  const loadSeason = useCallback(
    async (sn) => {
      if (!TMDB_API_KEY || !tmdbId || sn == null) return;
      if (
        Array.isArray(seasonCache?.[sn]?.episodes) ||
        seasonCache?.[sn]?.loading
      )
        return;

      setSeasonCache((p) => ({
        ...p,
        [sn]: { ...(p?.[sn] || {}), loading: true, error: "" },
      }));

      try {
        const res = await fetch(
          `https://api.themoviedb.org/3/tv/${tmdbId}/season/${sn}?api_key=${TMDB_API_KEY}&language=${readClientLanguage().tmdb}`,
        );
        const json = await res.json();
        if (!res.ok)
          throw new Error(json?.status_message || tr("Error cargando temporada"));
        setSeasonCache((p) => ({
          ...p,
          [sn]: { loading: false, error: "", episodes: json.episodes || [] },
        }));
      } catch (e) {
        setSeasonCache((p) => ({
          ...p,
          [sn]: { loading: false, error: e?.message || "Error", episodes: [] },
        }));
      }
    },
    [tmdbId, seasonCache, t],
  );

  const selectSeason = useCallback(
    (seasonNumber) => {
      if (seasonNumber == null) return;

      setActiveSeason(seasonNumber);
      const swap = seasonSwapRef.current;
      const shown = shownSeasonRef.current;
      // Sentido respecto a la temporada hacia la que ya se iba (si se pulsa
      // otra a mitad de un relevo) o, si no, respecto a la que se ve.
      const from = swap.to ?? shown;
      const indexOf = (sn) =>
        usableSeasons.findIndex((season) => season?.season_number === sn);
      const direction = Math.sign(indexOf(seasonNumber) - indexOf(from));
      const token = ++swap.token;
      swap.to = seasonNumber;
      swap.direction = direction;

      const list = episodeListRef.current;
      if (seasonNumber === shown) {
        // Vuelta a la que se estaba yendo: sus episodios siguen montados,
        // solo hay que traerlos de vuelta.
        setSeasonExitPending(false);
        playSeasonEntrance(list, direction);
        return;
      }
      if (!list || prefersReducedMotion()) {
        setSeasonExitPending(false);
        return;
      }
      setSeasonExitPending(true);
      playSeasonExit(list, direction).then(
        () => {
          if (seasonSwapRef.current.token !== token) return;
          // Las filas ya no se ven: si la temporada aún carga, el indicador
          // queda arriba y la nueva arranca desde el principio.
          list.scrollTo({ top: 0, behavior: "instant" });
          setSeasonExitPending(false);
          // Ya cargada: se pinta en el mismo render (sin esperar al efecto,
          // que costaría otro render del modal antes de la entrada).
          if (Array.isArray(seasonCacheRef.current?.[seasonNumber]?.episodes)) {
            setDisplaySeason(seasonNumber);
          }
        },
        () => {
          // Cancelada por otro relevo: ese decide.
        },
      );
    },
    [usableSeasons],
  );

  useLayoutEffect(() => {
    seasonCacheRef.current = seasonCache;
  }, [seasonCache]);

  // Auto-load season
  useEffect(() => {
    if (!open || isMovie || viewMode !== "list" || activeSeason == null) return;
    loadSeason(activeSeason);
  }, [open, isMovie, viewMode, activeSeason, tmdbId, loadSeason]);

  useEffect(() => {
    if (!open || isMovie || viewMode !== "list" || activeSeason == null) return;
    // Mientras sale la temporada anterior, el cambio espera a que acabe.
    if (seasonExitPending) return;
    if (Array.isArray(seasonCache?.[activeSeason]?.episodes))
      setDisplaySeason(activeSeason);
  }, [open, isMovie, viewMode, activeSeason, seasonCache, seasonExitPending]);

  const initialSeasonNumber = usableSeasons[0]?.season_number ?? null;
  const selectedSeasonObj = useMemo(
    () => usableSeasons.find((s) => s?.season_number === activeSeason) || null,
    [usableSeasons, activeSeason],
  );

  // La temporada inicial se escoge en un efecto al abrir el modal. Usamos la
  // primera disponible también durante ese primer render para que el contenido
  // se trate como pendiente de carga, en lugar de enseñar momentáneamente el
  // estado vacío antes de que arranque la petición. Los selectores de
  // temporada marcan la activa con `selectedSn` por lo mismo: con
  // `activeSeason` (null en ese render) el botón se pintaba inactivo y saltaba
  // al color de seleccionado con `transition-all`, un cambio de color visible.
  const selectedSn = selectedSeasonObj?.season_number ?? initialSeasonNumber;
  const displaySn = displaySeason ?? activeSeason ?? initialSeasonNumber;

  // Temporada nueva pintada: arriba del todo y entrada desde el lado hacia el
  // que se va. En layout effect, antes de pintar, para que las filas nuevas
  // no se vean un fotograma con la salida ya cancelada.
  useLayoutEffect(() => {
    const previous = shownSeasonRef.current;
    shownSeasonRef.current = displaySn;
    const list = episodeListRef.current;
    if (previous == null || previous === displaySn || !list) return;
    list.scrollTo({ top: 0, behavior: "instant" });
    const swap = seasonSwapRef.current;
    playSeasonEntrance(list, swap.to === displaySn ? swap.direction : 0);
  }, [displaySn]);

  const handleEpisodeListTouchStart = useCallback((event) => {
    if (window.matchMedia("(min-width: 768px)").matches) return;

    // Los botones de puntuación y visionado también inician el gesto: el
    // navegador no dispara su clic si el dedo se desplaza, y si alguno se
    // colara tras cambiar de temporada lo anula handleEpisodeListClickCapture.
    const target = event.target;
    if (
      event.touches.length !== 1 ||
      target.closest?.("input, select, textarea, [contenteditable='true']")
    ) {
      seasonSwipeStartRef.current = null;
      return;
    }

    const touch = event.touches[0];
    seasonSwipeStartRef.current = { x: touch.clientX, y: touch.clientY };
  }, []);

  const handleEpisodeListTouchEnd = useCallback(
    (event) => {
      const start = seasonSwipeStartRef.current;
      seasonSwipeStartRef.current = null;
      if (!start || window.matchMedia("(min-width: 768px)").matches) return;

      const touch = event.changedTouches[0];
      if (!touch) return;

      const deltaX = touch.clientX - start.x;
      const deltaY = touch.clientY - start.y;
      if (Math.abs(deltaX) < 56 || Math.abs(deltaX) <= Math.abs(deltaY)) {
        return;
      }

      const currentIndex = usableSeasons.findIndex(
        (season) => season?.season_number === selectedSn,
      );
      const nextSeason = usableSeasons[
        currentIndex + (deltaX < 0 ? 1 : -1)
      ];
      if (!nextSeason) return;
      seasonSwipeClickGuardRef.current = performance.now();
      selectSeason(nextSeason.season_number);
    },
    [selectSeason, selectedSn, usableSeasons],
  );

  const handleEpisodeListClickCapture = useCallback((event) => {
    const swipedAt = seasonSwipeClickGuardRef.current;
    if (!swipedAt) return;
    seasonSwipeClickGuardRef.current = 0;
    if (performance.now() - swipedAt > 400) return;
    event.preventDefault();
    event.stopPropagation();
  }, []);

  const displayCache = displaySn != null ? seasonCache?.[displaySn] : null;
  const episodes = Array.isArray(displayCache?.episodes)
    ? displayCache.episodes
    : [];
  const watchedSet = useMemo(
    () => new Set(watchedBySeasonActive?.[displaySn] || []),
    [watchedBySeasonActive, displaySn],
  );

  // Puntuaciones del usuario de los episodios de ESTA serie: "S{n}E{m}" -> nota.
  // Se piden todas de una vez al abrir el modal para mostrar la nota (o la
  // estrella para puntuar) junto al botón de visto de cada episodio.
  const [episodeRatings, setEpisodeRatings] = useState({});
  const [ratingsConnected, setRatingsConnected] = useState(true);
  const [ratingBusyKey, setRatingBusyKey] = useState(null);

  useEffect(() => {
    if (isMovie || !tmdbId) {
      setEpisodeRatings({});
      return;
    }
    // Al cerrar no se vacía: el modal sigue visible durante la animación de salida.
    if (!open) return;

    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch(
          `/api/trakt/ratings?type=episode&tmdbId=${Number(tmdbId)}`,
          { cache: "no-store", signal: controller.signal },
        );
        if (res.status === 401) {
          setRatingsConnected(false);
          setEpisodeRatings({});
          return;
        }
        setRatingsConnected(true);
        const j = await res.json().catch(() => ({}));
        const next = {};
        for (const r of Array.isArray(j?.results) ? j.results : []) {
          const sn = Number(r?.season);
          const en = Number(r?.episode);
          const rating = Number(r?.rating);
          if (!Number.isInteger(sn) || !Number.isInteger(en)) continue;
          if (!Number.isFinite(rating)) continue;
          next[`S${sn}E${en}`] = rating;
        }
        setEpisodeRatings(next);
      } catch (e) {
        if (e?.name !== "AbortError") setEpisodeRatings({});
      }
    })();

    return () => controller.abort();
  }, [open, isMovie, tmdbId]);

  // Devuelve false si falla para que el selector de puntuación siga abierto.
  const rateEpisode = useCallback(
    async (sn, en, val) => {
      const key = `S${sn}E${en}`;
      const next = val == null || Number(val) <= 0 ? null : Number(val);
      setRatingBusyKey(key);
      try {
        const res = await offlineMutationFetch(
          "/api/trakt/ratings",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              type: "episode",
              tmdbId: Number(tmdbId), // TMDb ID de la SERIE
              season: Number(sn),
              episode: Number(en),
              rating: next, // null => quitar
              title,
            }),
          },
          {
            label:
              next == null
                ? tr("Quitar valoracion de episodio")
                : tr("Guardar valoracion de episodio"),
            dedupeKey: `trakt:episode-rating:${tmdbId}:${sn}:${en}`,
          },
        );

        if (res.status === 401) {
          setRatingsConnected(false);
          return false;
        }
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(j?.error || "Rating failed");

        setEpisodeRatings((prev) => {
          const updated = { ...prev };
          if (next == null) delete updated[key];
          else updated[key] = next;
          return updated;
        });
        return true;
      } catch (e) {
        console.error(e);
        return false;
      } finally {
        setRatingBusyKey((current) => (current === key ? null : current));
      }
    },
    [tmdbId, title, t],
  );

  const goToLogin = useCallback(() => {
    const nextPath = `${window.location.pathname}${window.location.search}`;
    window.location.href = `/login?next=${encodeURIComponent(nextPath)}`;
  }, []);

  // Progreso de reproduccion local ("Continuar viendo") por episodio de ESTA
  // serie: "S{n}E{m}" -> % (1..99). Un episodio con progreso se pinta como
  // "en curso" (Hourglass en verde, con la fila destacada y una barra de progreso) en
  // lugar de visto / no visto. Se refresca en cada apertura del modal.
  // Valor: { pct, id } — `id` es la fila de watch_progress, necesaria para
  // quitar el episodio de "Continuar viendo" (DELETE /api/progress?id=).
  const [inProgressByKey, setInProgressByKey] = useState({});

  useEffect(() => {
    if (isMovie || !tmdbId) {
      setInProgressByKey({});
      return;
    }
    // Al cerrar no se vacía: el modal sigue visible durante la animación de salida.
    if (!open) return;

    let abort = false;
    (async () => {
      const rows = await getLocalInProgress();
      if (abort) return;

      const next = {};
      for (const r of Array.isArray(rows) ? rows : []) {
        if (r?.mediaType !== "tv" || Number(r?.tmdbId) !== Number(tmdbId)) {
          continue;
        }
        const sn = Number(r?.season);
        const en = Number(r?.episode);
        if (!Number.isInteger(sn) || !Number.isInteger(en)) continue;
        const pct =
          typeof r?.percent === "number"
            ? Math.round(Math.min(1, Math.max(0, r.percent)) * 100)
            : 0;
        if (pct >= 1 && pct < 100) {
          next[`S${sn}E${en}`] = { pct, id: r?.id != null ? String(r.id) : null };
        }
      }
      setInProgressByKey(next);
    })();

    return () => {
      abort = true;
    };
  }, [open, isMovie, tmdbId]);

  const canLoadSelectedSeason = Boolean(
    TMDB_API_KEY && tmdbId && selectedSn != null,
  );
  const loadingSeason = Boolean(seasonCache?.[selectedSn]?.loading) || (
    canLoadSelectedSeason &&
    !Array.isArray(displayCache?.episodes) &&
    !displayCache?.error
  );

  const filteredEpisodes = useMemo(() => {
    const q2 = (query || "").trim().toLowerCase();
    let base = episodes;
    if (onlyUnwatched)
      base = base.filter((ep) => !watchedSet.has(ep.episode_number));
    if (!q2) return base;
    return base.filter(
      (ep) =>
        (ep.name || "").toLowerCase().includes(q2) ||
        String(ep.episode_number) === q2,
    );
  }, [episodes, onlyUnwatched, watchedSet, query]);

  const seasonsFilteredForTable = useMemo(() => {
    const q2 = (query || "").trim().toLowerCase();
    if (!q2) return usableSeasons;
    return usableSeasons.filter((s) =>
      seasonLabelText(s.season_number, s.name).toLowerCase().includes(q2),
    );
  }, [usableSeasons, query, t]);

  const onClickToggleShow = async () => {
    setShowError("");
    if (!canToggleShow) return;

    if (!hasShowHandler) {
      setShowError(
        "Falta implementar/pasar onToggleShowWatched desde DetailsClient.jsx",
      );
      return;
    }

    try {
      await onToggleShowWatched(
        showCompleted ? null : new Date().toISOString(),
      );
      onRefreshPlays?.();
    } catch (e) {
      setShowError(e?.message || t("Error al actualizar la serie"));
    }
  };

  const resolvePlayDate = () => {
    if (addPlayPreset === "just_finished") return new Date().toISOString();
    if (addPlayPreset === "unknown") return null;
    if (addPlayPreset === "release_date") {
      if (!showReleaseDate) return null;
      const d = new Date(showReleaseDate);
      if (Number.isNaN(d.getTime())) return null;
      return d.toISOString();
    }
    if (addPlayPreset === "other_date")
      return fromLocalDatetimeInput(addPlayOtherValue);
    return new Date().toISOString();
  };

  const resolveRewatchStartDate = () => {
    if (addPlayPreset === "other_date")
      return fromLocalDatetimeInput(addPlayOtherValue);
    return new Date().toISOString();
  };

  const onConfirmAddPlay = async () => {
    setAddPlayError("");
    setShowError("");

    if (!isConnected) {
      setAddPlayError(t("Inicia sesión para añadir visionados."));
      return;
    }
    if (addPlayMode === "play" && !hasAddPlayHandler) {
      setAddPlayError(t("No se puede añadir el visionado desde aquí."));
      return;
    }
    if (addPlayMode === "rewatch" && !hasCreateRewatchHandler) {
      setAddPlayError(t("No se puede crear el rewatch desde aquí."));
      return;
    }

    const watchedAt =
      addPlayMode === "rewatch" ? resolveRewatchStartDate() : resolvePlayDate();

    if (addPlayPreset === "other_date" && !watchedAt) {
      setAddPlayError(t("Elige una fecha válida."));
      return;
    }
    if (
      addPlayMode === "play" &&
      addPlayPreset === "release_date" &&
      !showReleaseDate
    ) {
      setAddPlayError(t("No tengo la fecha de estreno de la serie."));
      return;
    }

    setAddPlayBusy(true);
    try {
      if (addPlayMode === "rewatch") {
        await onCreateRewatchRun(watchedAt);
        setAddPlayOpen(false);
        return;
      }

      await onAddShowPlay(watchedAt, { preset: addPlayPreset });
      onRefreshPlays?.();

      // Si hay fecha, la usamos como “id” del rewatch y cambiamos a esa vista
      if (watchedAt) {
        setOptimisticPlays((prev) => {
          const arr = Array.isArray(prev) ? prev : [];
          if (arr.includes(watchedAt)) return arr;
          return [watchedAt, ...arr];
        });

        // opcional: crear “run” en backend si lo usas así
        if (typeof onCreateRewatchRun === "function") {
          await onCreateRewatchRun(watchedAt);
        }

        changeView(watchedAt);
      }

      setAddPlayOpen(false);
    } catch (e) {
      setAddPlayError(e?.message || t("Error al añadir visionado"));
    } finally {
      setAddPlayBusy(false);
    }
  };

  const handleDeleteRewatch = useCallback(
    async (runId, startedAt) => {
      setShowError("");
      if (typeof onDeleteRewatchRun !== "function") {
        setShowError(tr("No se puede borrar este rewatch desde aquí."));
        return;
      }

      if (!runId) return;

      setDeleteRunBusyId(runId);
      try {
        await onDeleteRewatchRun(runId);

        // Limpia plays optimistas ligados a ese rewatch
        if (startedAt) {
          setOptimisticPlays((prev) =>
            (Array.isArray(prev) ? prev : []).filter(
              (iso) => iso !== startedAt,
            ),
          );
        }

        if (
          effectiveViewId === runId ||
          (startedAt && effectiveViewId === startedAt)
        ) {
          changeView("global");
        }
      } catch (e) {
        setShowError(e?.message || tr("No se pudo borrar el rewatch."));
      } finally {
        setDeleteRunBusyId("");
      }
    },
    [onDeleteRewatchRun, effectiveViewId, changeView, t],
  );

  // `markedAt`: fecha elegida en el diálogo al marcar en un rewatch (ya
  // validada allí).
  const toggleEpisode = async (sn, en, markedAt = null) => {
    setShowError("");
    if (!isConnected) return;

    try {
      if (!isRewatchView) {
        if (typeof onToggleEpisodeWatched !== "function") {
          throw new Error(
            "Falta pasar onToggleEpisodeWatched desde DetailsClient.jsx",
          );
        }
        await onToggleEpisodeWatched(sn, en);
        onRefreshPlays?.();
        return;
      }

      // Rewatch. `next` = ¿se va a marcar? (el episodio aún no está en esta vista)
      const next = !(watchedBySeasonActive?.[sn] || [])
        .map(Number)
        .includes(Number(en));
      if (typeof onToggleEpisodeRewatch !== "function") {
        throw new Error(
          t("Falta pasar onToggleEpisodeRewatch para marcar episodios en rewatch."),
        );
      }

      const watchedAt = next ? markedAt || new Date().toISOString() : null;

      await onToggleEpisodeRewatch(sn, en, {
        viewId: effectiveViewId,
        watchedAt,
      });
    } catch (e) {
      setShowError(e?.message || t("Error al actualizar el episodio"));
    }
  };

  // Botón de estado de un episodio (lista y tabla):
  //   - no visto y sin progreso → se marca visto directamente;
  //   - en "Continuar viendo"   → confirmar y QUITAR SU PROGRESO (no se marca
  //     visto: antes el botón llamaba a toggleEpisode y lo daba por visto);
  //   - visto                   → confirmar antes de desmarcarlo.
  const [pendingUnmark, setPendingUnmark] = useState(null);
  const [unmarkBusy, setUnmarkBusy] = useState(false);
  // Último contenido mostrado: el diálogo lo sigue pintando mientras se
  // desvanece al cerrarse (pendingUnmark ya es null).
  const lastPendingRef = useRef(null);
  if (pendingUnmark) lastPendingRef.current = pendingUnmark;
  const shownPending = pendingUnmark || lastPendingRef.current;

  const handleEpisodeStatusClick = (sn, en, { watched, name } = {}) => {
    const key = `S${sn}E${en}`;
    const progress = inProgressByKey[key];
    if (progress) {
      setPendingUnmark({ sn, en, name, kind: "progress", pct: progress.pct, id: progress.id });
      return;
    }
    if (watched) {
      setPendingUnmark({ sn, en, name, kind: "watched" });
      return;
    }
    // Rewatch: cada episodio pide su fecha (hoy u otra) al marcarlo.
    if (isRewatchView) {
      setRewatchMarkPreset("today");
      setRewatchMarkOtherValue(toLocalDatetimeInput(new Date().toISOString()));
      setMarkError("");
      setPendingMark({ sn, en, name });
      return;
    }
    toggleEpisode(sn, en);
  };

  // Diálogo de fecha al marcar un episodio visto en un rewatch.
  const [pendingMark, setPendingMark] = useState(null);
  const [markBusy, setMarkBusy] = useState(false);
  const [markError, setMarkError] = useState("");
  const lastPendingMarkRef = useRef(null);
  if (pendingMark) lastPendingMarkRef.current = pendingMark;
  const shownPendingMark = pendingMark || lastPendingMarkRef.current;

  const cancelMark = useCallback(() => {
    if (!markBusy) setPendingMark(null);
  }, [markBusy]);

  const confirmMark = async () => {
    const pending = pendingMark;
    if (!pending || markBusy) return;
    const watchedAt =
      rewatchMarkPreset === "other_date"
        ? fromLocalDatetimeInput(rewatchMarkOtherValue)
        : new Date().toISOString();
    if (!watchedAt) {
      setMarkError(t("Elige una fecha válida para marcar el episodio."));
      return;
    }
    const runStartMs = currentRewatchStartedAt
      ? new Date(currentRewatchStartedAt).getTime()
      : Number.NaN;
    if (
      Number.isFinite(runStartMs) &&
      new Date(watchedAt).getTime() < runStartMs
    ) {
      setMarkError(
        t("La fecha no puede ser anterior al inicio del rewatch activo."),
      );
      return;
    }
    setMarkBusy(true);
    try {
      await toggleEpisode(pending.sn, pending.en, watchedAt);
    } finally {
      setMarkBusy(false);
      setPendingMark(null);
    }
  };

  useModalGuard({
    open: Boolean(pendingMark),
    onClose: cancelMark,
    lockScroll: false,
  });

  const cancelUnmark = useCallback(() => {
    if (!unmarkBusy) setPendingUnmark(null);
  }, [unmarkBusy]);

  const confirmUnmark = async () => {
    const pending = pendingUnmark;
    if (!pending || unmarkBusy) return;
    setUnmarkBusy(true);
    try {
      if (pending.kind === "watched") {
        await toggleEpisode(pending.sn, pending.en);
      } else {
        const ok = pending.id ? await dismissLocalProgress(pending.id) : false;
        if (!ok) {
          setShowError(t("No se pudo quitar el episodio de Continuar viendo"));
        } else {
          setInProgressByKey((prev) => {
            const nextMap = { ...prev };
            delete nextMap[`S${pending.sn}E${pending.en}`];
            return nextMap;
          });
        }
      }
    } finally {
      setUnmarkBusy(false);
      setPendingUnmark(null);
    }
  };

  // Escape cierra SOLO la confirmación (useModalGuard atiende al de encima).
  useModalGuard({
    open: Boolean(pendingUnmark),
    onClose: cancelUnmark,
    lockScroll: false,
  });

  const openEpisodeDetails = useCallback(
    (sn, en) => {
      if (!tmdbId || mediaType !== "tv") return;
      // Sin cerrar el modal: la pantalla de la ficha sigue montada (oculta) y
      // al volver atrás aparece con el modal abierto, como se dejó.
      router.push(`/details/tv/${tmdbId}/season/${sn}/episode/${en}`);
    },
    [router, tmdbId, mediaType],
  );

  if (!actionMotion.present) return null;

  // La ficha de episodios mantiene una altura estable antes de cargar. Ambos
  // modales de episodios se limitan a 90dvh para respirar un 5% por arriba y
  // abajo, en cualquier tamaño de pantalla.
  const PanelClass = `sv-modal-glass-panel relative z-[10060] flex w-full max-w-5xl ${isMovie ? "sv-modal-max-h" : "sv-modal-h"} flex-col overflow-hidden rounded-[2rem] ${LIQUID_GLASS_DETAIL_SURFACE}`;

  const ButtonBase =
    "inline-flex items-center justify-center gap-2 rounded-xl text-sm font-bold transition-all disabled:opacity-50 disabled:cursor-not-allowed";

  // --- MOVIE RENDER ---
  if (isMovie) {
    return (
      <div
        data-mobile-page-swipe-ignore=""
        className={`fixed inset-0 z-[99999] flex items-center justify-center p-4${actionMotion.closing ? " pointer-events-none" : ""}`}
      >
        <div
          ref={actionMotion.backdropRef}
          className="absolute inset-0 bg-black/60 backdrop-blur-lg"
          onClick={onClose}
          aria-hidden="true"
        />

        <div
          ref={setPanelNode}
          className={`${PanelClass} sm:max-w-lg sm:h-auto`}
          role="dialog"
          aria-modal="true"
          aria-label={t("Marcar película")}
        >
          <div className="flex items-start justify-between gap-4 bg-white/[0.035] p-5 backdrop-blur-xl">
            <div>
              <h3 className="text-xl font-black text-white">{t("Marcar película")}</h3>
              <p className="mt-0.5 line-clamp-1 text-sm text-white/55">
                {title}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/5 text-white/70 shadow-sm transition hover:bg-white/10 hover:text-white"
              aria-label={t("Cerrar")}
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="p-6 space-y-6">
            {!isConnected ? (
              <div className="text-center py-8">
                <p className="text-zinc-300 font-medium mb-4">
                  {t("Inicia sesión para gestionar tu historial.")}
                </p>
                <Link
                  href="/trakt"
                  className={`${ButtonBase} px-6 py-2.5 bg-emerald-600 text-white hover:bg-emerald-500`}
                >
                  {t("Ir a Conectar")}
                </Link>
              </div>
            ) : (
              <>
                <div>
                  <label className="block text-xs font-bold text-zinc-500 uppercase tracking-wider mb-2">
                    {t("Fecha y hora (opcional)")}
                  </label>
                  <DateTimeField
                    value={movieEditValue}
                    onChange={setMovieEditValue}
                    title={t("Fecha de visionado")}
                    placeholder={t("Ahora")}
                    allowClear
                  />
                  {movieWatchedAt && (
                    <p className="mt-2 text-xs text-emerald-400">{t("Visto el: {n}", { n: new Date(movieWatchedAt).toLocaleString(tmdb) })}
                    </p>
                  )}
                </div>

                <div className="flex gap-3 pt-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className={`${ButtonBase} flex-1 bg-white/5 py-3 text-white/75 hover:bg-white/10 hover:text-white`}
                  >
                    {t("Cancelar")}
                  </button>

                  {movieWatched ? (
                    <button data-online-only="true"
                      type="button"
                      onClick={() => !busyMovie && onToggleMovieWatched?.(null)}
                      disabled={busyMovie || !serverOnline}
                      className={`${ButtonBase} flex-1 py-3 bg-red-500/10 text-red-400 border border-red-500/20 hover:bg-red-500/20`}
                    >
                      {busyMovie ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <EyeOff className="w-4 h-4" />
                      )}
                      {t("Quitar de vistos")}
                    </button>
                  ) : (
                    <button data-online-only="true"
                      type="button"
                      onClick={() =>
                        !busyMovie &&
                        onToggleMovieWatched?.(
                          fromLocalDatetimeInput(movieEditValue) ||
                            new Date().toISOString(),
                        )
                      }
                      disabled={busyMovie || !serverOnline}
                      className={`${ButtonBase} flex-1 py-3 bg-emerald-600 text-white hover:bg-emerald-500 shadow-lg shadow-emerald-900/20`}
                    >
                      {busyMovie ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                      {t("Marcar como visto")}
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  // --- TV RENDER ---
  return (
    <div
      data-mobile-page-swipe-ignore=""
      className={`fixed inset-0 z-[99999] flex items-center justify-center p-4${actionMotion.closing ? " pointer-events-none" : ""}`}
    >
      <div
        ref={actionMotion.backdropRef}
        className="absolute inset-0 bg-black/60 backdrop-blur-lg"
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        ref={setPanelNode}
        className={PanelClass}
        role="dialog"
        aria-modal="true"
        aria-label={t("Episodios vistos")}
      >
        <PanelGlass />
        {/* Header */}
        <div data-episodes-header="" className={`z-30 flex shrink-0 items-center justify-between ${LIQUID_GLASS_MODAL_HEADER} px-6 py-5 sm:px-8 sm:pt-8 sm:pb-6`}>
          {/* Rejilla: el icono abarca todas las filas (título, serie y
              progreso) y queda centrado en vertical con el bloque entero, a
              la altura del botón de cerrar; la barra va alineada con el texto. */}
          <div className="grid min-w-0 flex-1 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 pr-3 sm:gap-x-4 sm:pr-4">
            <ModalTitleIcon
              icon={Eye}
              tone="green"
              className={totals.totalEpisodes > 0 ? "row-span-3" : "row-span-2"}
            />
            <div className="contents">
              <h2 className="truncate text-lg font-black leading-tight text-white drop-shadow-md sm:text-xl">
                {t("Episodios vistos")}
              </h2>
              <p className="truncate text-xs text-white/55 sm:text-sm">{title}</p>

              {totals.totalEpisodes > 0 && (
                // Barra, porcentaje y vista en UNA fila (nunca baja de línea):
                // la barra (6 px, pista hundida, relleno en degradado) ocupa lo
                // que dejan la cifra y la etiqueta, entre 40 y 128 px (160 desde `sm`). La
                // etiqueta es una píldora de 20 px (6 px de relleno a cada lado: con el
                // aire propio del icono y del texto, la tinta queda a 7 px; «Global» lleva
                // 7 px a la derecha porque la «l» final no tiene aire) con icono (Globe para la
                // vista global, Repeat para un rewatch) y fecha corta; la
                // palabra «Rewatch» solo se escribe desde `sm`. PT Sans solo
                // trae 400 y 700 (`font-bold`).
                <div className="col-start-2 mt-2 flex min-w-0 flex-nowrap items-center gap-2">
                  <div
                    className="h-1.5 min-w-10 flex-1 overflow-hidden rounded-full bg-white/10 shadow-[inset_0_1px_1px_rgba(0,0,0,0.4)] max-w-32 sm:max-w-40"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={progressPct}
                    aria-label={t("Episodios vistos")}
                  >
                    <div
                      className={`h-full rounded-full bg-gradient-to-r ${isRewatchView ? "from-purple-400 to-purple-300" : "from-emerald-400 to-emerald-300"}`}
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                  <span className="w-[4ch] shrink-0 text-right text-xs font-bold leading-none tabular-nums text-white/80">
                    {progressPct}%
                  </span>

                  <span
                    ref={viewPillRef}
                    className={`inline-flex h-5 shrink-0 items-center gap-1 whitespace-nowrap rounded-full pl-1.5 text-[11px] font-bold leading-none ${
                      isRewatchView
                        ? "pr-1.5 bg-purple-500/15 text-purple-200"
                        : "pr-[7px] bg-emerald-500/15 text-emerald-200"
                    }`}
                    title={
                      isRewatchView
                        ? t("Rewatch · {value} (vista independiente)", { value: formatDate(effectiveViewId) })
                        : t("Vista global")
                    }
                  >
                    {isRewatchView ? (
                      <>
                        <Repeat className="h-3 w-3" aria-hidden="true" />
                        <span className="hidden sm:inline">{t("Rewatch ·")}</span>
                        <span className="tabular-nums">{formatShortDate(effectiveViewId)}</span>
                      </>
                    ) : (
                      <>
                        <Globe className="h-3 w-3" aria-hidden="true" />
                        {t("Global")}
                      </>
                    )}
                  </span>
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-0 bg-white/5 text-white/70 shadow-none transition hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/80"
            aria-label={t("Cerrar (Esc)")}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Toolbar */}
        <div className="z-20 shrink-0 space-y-2 px-4 py-3">
          {/* Móvil: búsqueda + toggle filtros */}
          <div className="flex items-center gap-2 lg:hidden">
            <div className="relative h-11 flex-1">
              <Search className="pointer-events-none absolute z-10 left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  viewMode === "list"
                    ? t("Buscar episodio...")
                    : t("Buscar temporada...")
                }
                className={`h-11 w-full rounded-2xl ${PAGE_CONTROL} py-2.5 pl-10 pr-4 text-sm text-white transition placeholder:text-zinc-400 focus:ring-2 focus:ring-emerald-300/50 focus:outline-none`}
              />
            </div>
            <button
              type="button"
              onClick={() => setMobileFiltersOpen(true)}
              aria-label={t("Opciones")}
              aria-haspopup="dialog"
              aria-expanded={mobileFiltersOpen}
              className={`h-11 w-11 shrink-0 flex items-center justify-center rounded-2xl ${PAGE_CONTROL} transition-all ${
                mobileFiltersOpen
                  ? "text-emerald-400"
                  : "text-zinc-200 hover:text-white"
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>
          </div>

          {/* Móvil: vista, modo, filtro y acciones en la hoja inferior
              común (por encima del modal, que vive en z-[99999]). */}
          <MobileOptionsSheet
            open={mobileFiltersOpen}
            onClose={() => setMobileFiltersOpen(false)}
            title={t("Opciones")}
            subtitle={title || null}
            accent="emerald"
            layerClassName="z-[100001]"
          >
            <SheetOptionGroup label={t("Vista")} icon={isRewatchView ? History : Tv}>
              {viewMenuItems.map((item) => (
                <SheetOption
                  key={item.id}
                  active={item.id === effectiveViewId}
                  disabled={!isConnected || !serverOnline}
                  onClick={() => changeView(item.id)}
                >
                  {item.kind === "rewatch"
                    ? `Rewatch · ${item.mobileLabel}`
                    : item.label}
                </SheetOption>
              ))}
            </SheetOptionGroup>

            <SheetOptionGroup label={t("Mostrar como")} icon={viewMode === "list" ? List : Table2}>
              <SheetOption active={viewMode === "list"} onClick={() => setViewMode("list")}>
                {t("Lista")}
              </SheetOption>
              <SheetOption active={viewMode === "table"} onClick={() => setViewMode("table")}>
                {t("Tabla")}
              </SheetOption>
            </SheetOptionGroup>

            <SheetOptionGroup label={t("Episodios")} icon={Filter}>
              <SheetOption active={!onlyUnwatched} onClick={() => setOnlyUnwatched(false)}>
                {t("Todos")}
              </SheetOption>
              <SheetOption active={onlyUnwatched} onClick={() => setOnlyUnwatched(true)}>
                {t("No vistos")}
              </SheetOption>
            </SheetOptionGroup>

            <SheetOptionGroup label={t("Acciones")} layout="stack">
              <SheetAction
                icon={History}
                disabled={!isConnected || rewatchItems.length === 0}
                onClick={() => {
                  setMobileFiltersOpen(false);
                  setHistoryLimit(60);
                  setHistoryOpen(true);
                }}
              >{t("Historial{value}", { value: isConnected && rewatchItems.length > 0
                  ? ` · ${rewatchItems.length}`
                  : "" })}
              </SheetAction>
              <SheetAction
                icon={Plus}
                disabled={!isConnected || !serverOnline}
                onClick={() => {
                  setMobileFiltersOpen(false);
                  openAddPlayDialog("play");
                }}
              >
                {t("Añadir / Rewatch")}
              </SheetAction>
              {/* Marcar / Quitar serie: la hoja sigue abierta para ver el
                  progreso y el resultado. */}
              <SheetAction
                icon={busyShow ? Loader2 : showCompleted ? EyeOff : Eye}
                tone={showCompleted ? "danger" : "default"}
                disabled={!canToggleShow || !serverOnline}
                onClick={onClickToggleShow}
                className={busyShow ? "[&>svg]:animate-spin" : ""}
              >
                {!isConnected
                  ? t("Conecta Trakt")
                  : isRewatchView
                    ? t("Marcar serie (solo en vista Global)")
                    : usableSeasons.length === 0
                      ? t("Sin temporadas disponibles")
                      : showCompleted
                        ? t("Quitar serie")
                        : t("Marcar serie")}
              </SheetAction>
            </SheetOptionGroup>
          </MobileOptionsSheet>

          {/* Desktop: fila única */}
          <div className="hidden lg:flex gap-1.5 xl:gap-3 items-center min-w-0">
            <div className="relative flex-1 min-w-[140px] xl:min-w-[220px]">
              <Search className="pointer-events-none absolute z-10 left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  viewMode === "list"
                    ? t("Buscar episodio...")
                    : t("Buscar temporada...")
                }
                className={`h-11 w-full rounded-2xl ${PAGE_CONTROL} py-2.5 pl-10 pr-4 text-sm text-white transition placeholder:text-zinc-400 focus:ring-2 focus:ring-emerald-300/50 focus:outline-none`}
              />
            </div>

            {/* Selector de vista */}
            <div
              className={`relative shrink-0 ${
                // `w-max` absorbe solo el ancho que libera Añadir/Rewatch al
                // pasar a icono, sin alterar los gaps ni el tamaño de los demás
                // controles de la barra.
                isRewatchView ? "w-max" : "w-[122px] xl:w-[168px]"
              }`}
              data-view-menu=""
            >
              <button
                type="button"
                onClick={() => setViewMenuOpen((v) => !v)}
                disabled={!isConnected || !serverOnline}
                aria-label={t("Cambiar vista (Global o Rewatch por visionado)")}
                className={`h-11 w-full inline-flex items-center gap-2 rounded-2xl px-2.5 xl:px-3 text-[11px] xl:text-sm font-semibold transition ${
                  !isConnected
                    ? "opacity-50 cursor-not-allowed bg-black/25 text-white/30"
                    : `${PAGE_CONTROL} text-zinc-200 ${PAGE_CONTROL_HOVER}`
                }`}
              >
                <span
                  className={`inline-flex h-6 w-6 items-center justify-center rounded-md shrink-0 ${
                    isRewatchView
                      ? "bg-purple-500/10 text-purple-300"
                      : "bg-red-500/10 text-red-400"
                  }`}
                >
                  {isRewatchView ? (
                    <History className="w-3.5 h-3.5" />
                  ) : (
                    <Tv className="w-3.5 h-3.5" />
                  )}
                </span>
                <span className="flex-1 text-left truncate">
                  {isRewatchView
                    ? `Rewatch · ${formatDate(currentRewatchStartedAt)}`
                    : activeViewLabel}
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-zinc-500 transition-transform ${viewMenuOpen ? "rotate-180" : ""}`}
                />
              </button>

              <AnimatePresence>
                {viewMenuOpen && isConnected && (
                  <motion.div
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.16, ease: "easeOut" }}
                    className={`absolute left-0 top-full z-40 mt-1 w-[230px] overflow-hidden ${PAGE_MENU}`}
                  >
                    <div className="max-h-56 space-y-1 overflow-y-auto">
                      {viewMenuItems.map((item) => {
                        const active = item.id === effectiveViewId;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              changeView(item.id);
                              setViewMenuOpen(false);
                            }}
                            className={`w-full rounded-xl px-3 py-2 text-left text-sm flex items-center gap-2.5 transition ${
                              active
                                ? item.kind === "rewatch"
                                  ? "bg-purple-500/12 text-purple-200"
                                  : "bg-emerald-500/12 text-emerald-300"
                                : item.kind === "rewatch"
                                  ? "text-purple-200 hover:bg-purple-500/10"
                                  : "text-zinc-300 hover:bg-white/5"
                            }`}
                          >
                            {item.kind === "global" ? (
                              <Tv className="w-4 h-4 text-red-400 shrink-0" />
                            ) : (
                              <History className="w-4 h-4 text-purple-400 shrink-0" />
                            )}
                            <span className="flex-1 truncate">
                              {item.label}
                            </span>
                            {active && <Check className="w-4 h-4 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Lista / Tabla */}
            <div className={`flex h-11 shrink-0 gap-1 rounded-2xl ${PAGE_CONTROL} p-1`}>
              <button
                type="button"
                onClick={() => setViewMode("list")}
                aria-label={t("Vista lista")}
                className={`sv-optical h-full w-9 rounded-xl text-xs font-bold inline-flex items-center justify-center transition-all ${
                  viewMode === "list"
                    ? "bg-white/90 text-black shadow-lg"
                    : "text-zinc-400 hover:bg-white/10 hover:text-white"
                }`}
              >
                <List className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode("table")}
                aria-label={t("Vista tabla")}
                className={`h-full w-9 rounded-xl text-xs font-bold inline-flex items-center justify-center transition-all ${
                  viewMode === "table"
                    ? "bg-white/90 text-black shadow-lg"
                    : "text-zinc-400 hover:bg-white/10 hover:text-white"
                }`}
              >
                <Table2 className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Todos / No vistos */}
            <button
              type="button"
              onClick={() => setOnlyUnwatched(!onlyUnwatched)}
              className={`h-11 inline-flex items-center gap-1.5 xl:gap-2 px-2.5 xl:px-4 rounded-2xl text-[11px] xl:text-sm font-semibold transition whitespace-nowrap shrink-0 ${
                onlyUnwatched
                  ? "bg-emerald-500/10 text-emerald-400"
                  : `${PAGE_CONTROL} text-zinc-200 ${PAGE_CONTROL_HOVER}`
              }`}
              aria-label={onlyUnwatched ? t("Mostrar no vistos") : t("Mostrar todos")}
            >
              <Filter className="w-4 h-4" />
              <span className="hidden xl:inline">
                {onlyUnwatched ? t("No vistos") : t("Todos")}
              </span>
            </button>

            {/* Añadir visionado */}
            <button
              type="button"
              disabled={!isConnected || !serverOnline}
              onClick={() => openAddPlayDialog("play")}
              className={`h-11 inline-flex items-center justify-center rounded-2xl text-[11px] xl:text-sm font-semibold transition whitespace-nowrap shrink-0 ${
                !isConnected
                  ? "opacity-50 cursor-not-allowed bg-black/25 text-white/30"
                  : `${PAGE_CONTROL} text-zinc-200 ${PAGE_CONTROL_HOVER}`
              } ${
                isRewatchView ? "w-11" : "gap-1.5 xl:gap-2 px-2.5 xl:px-4"
              }`}
              aria-label={
                !isConnected
                  ? t("Conecta Trakt")
                  : t("Añadir un play completo o crear un rewatch vacío")
              }
            >
              <Plus className="w-4 h-4" />
              {!isRewatchView && (
                <>
                  <span className="hidden xl:inline">{t("Añadir / Rewatch")}</span>
                  <span className="xl:hidden">{t("Añadir")}</span>
                </>
              )}
            </button>

            {/* Historial */}
            <button
              type="button"
              disabled={!isConnected || rewatchItems.length === 0}
              onClick={() => {
                            setHistoryLimit(60);
                setHistoryOpen(true);
              }}
              className={`h-11 inline-flex items-center gap-1.5 xl:gap-2 px-2.5 xl:px-4 rounded-2xl text-[11px] xl:text-sm font-semibold transition whitespace-nowrap shrink-0 ${
                !isConnected || rewatchItems.length === 0
                  ? "opacity-50 cursor-not-allowed bg-black/25 text-white/30"
                  : `${PAGE_CONTROL} text-zinc-200 ${PAGE_CONTROL_HOVER}`
              }`}
              aria-label={
                !isConnected
                  ? t("Conecta Trakt")
                  : rewatchItems.length === 0
                    ? t("Sin visionados")
                    : t("Ver todos los visionados")
              }
            >
              <History className="w-4 h-4 text-emerald-400" />
              <span className="hidden xl:inline">{t("Historial")}</span>
              {isConnected && rewatchItems.length > 0 && (
                <span className="text-[10px] font-black px-1.5 py-0.5 rounded-full bg-white/5 text-zinc-300">
                  {rewatchItems.length}
                </span>
              )}
            </button>

            {/* Marcar / Quitar serie */}
            <button data-online-only="true"
              type="button"
              disabled={!canToggleShow || !serverOnline}
              onClick={onClickToggleShow}
              // Mismo botón que el de la fila móvil, sin aro por el mismo
              // motivo: el tinte y el icono ya dicen en qué estado está.
              className={`h-11 w-11 inline-flex items-center justify-center rounded-2xl transition shrink-0
                ${
                  showCompleted
                    ? "bg-red-500/10 text-red-300 hover:bg-red-500/20"
                    : "bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20"
                }
                ${!canToggleShow ? "opacity-50 cursor-not-allowed" : ""}`}
              aria-label={
                !isConnected
                  ? t("Conecta Trakt")
                  : isRewatchView
                    ? t("En rewatch no se usa marcar serie completa")
                    : usableSeasons.length === 0
                      ? t("Sin temporadas disponibles")
                      : undefined
              }
            >
              {busyShow ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : showCompleted ? (
                <EyeOff className="w-4 h-4" />
              ) : (
                <Eye className="w-4 h-4" />
              )}
            </button>
          </div>

          {!!showError && (
            <div className="text-xs text-red-300 font-medium">{t(showError)}</div>
          )}

        </div>

        {/* Content Area */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden relative">
          {!isConnected ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8">
              <p className="text-zinc-400 mb-4">
                {t("Debes conectar Trakt para gestionar el progreso.")}
              </p>
              <Link
                href="/trakt"
                className={`${ButtonBase} px-6 py-2.5 bg-emerald-600 text-white hover:bg-emerald-500`}
              >
                {t("Conectar Trakt")}
              </Link>
            </div>
          ) : viewMode === "list" ? (
            <>
              {/* Sidebar Temporadas (Desktop). Sin fondo ni desenfoque propios:
                  sobre el cristal del panel dibujaban un rectángulo con los
                  cantos superior y derecho a la vista. */}
              <div className="hidden w-64 flex-col overflow-y-auto no-scrollbar md:flex">
                <div className="p-3 space-y-1">
                  {usableSeasons.map((s) => {
                    const sn = s.season_number;
                    const total = getAvailableEpisodeTotal(s);
                    const watched = getWatchedEpisodeCountForSeason(
                      watchedBySeasonActive,
                      sn,
                      total,
                    );
                    const active = sn === selectedSn;

                    return (
                      <button
                        key={sn}
                        type="button"
                        onClick={() => selectSeason(sn)}
                        // La temporada seleccionada se lee por su TINTE y por el
                        // color del rótulo, no por un aro. Con el aro fuera, la
                        // rama inactiva tampoco necesita su borde transparente:
                        // solo existía para reservarle el hueco de 1px.
                        className={`w-full text-left px-4 py-3 rounded-xl transition-all flex justify-between items-center gap-3 group ${
                          active
                            ? isRewatchView
                              ? "bg-purple-500/10"
                              : "bg-emerald-500/10"
                            : "hover:bg-white/10"
                        }`}
                      >
                        {/* `min-w-0 flex-1` + el `gap-3` del botón: un título
                            largo pasa a la siguiente línea con margen respecto
                            a la flecha en lugar de pegarse a ella. */}
                        <div className="min-w-0 flex-1">
                          <div
                            className={`text-sm font-bold break-words ${
                              active
                                ? isRewatchView
                                  ? "text-purple-200"
                                  : "text-emerald-400"
                                : "text-zinc-300 group-hover:text-white"
                            }`}
                          >
                            {seasonLabelText(sn, s.name)}
                          </div>
                          <div className="mt-1 text-[11px] font-medium tabular-nums text-zinc-400 2xl:text-xs">
                            {watched} / {total} {t("vistos")}
                          </div>
                        </div>
                        <ChevronRight
                          className={`w-4 h-4 shrink-0 ${
                            active
                              ? isRewatchView
                                ? "text-purple-400"
                                : "text-emerald-500"
                              : "text-zinc-600"
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Mobile Season Selector. SIN fondo ni desenfoque propios: el
                  modal ya es de cristal, y un `backdrop-blur` anidado dentro de
                  él no ve la página de detrás, solo el fondo oscuro del modal,
                  así que pintaba una franja más oscura detrás de los botones.
                  La fila no se superpone a nada (la lista se desplaza debajo),
                  así que solo quedan los botones sobre el fondo del modal. */}
              {/* El scroll horizontal recorta también en vertical: el halo
                  (`shadow-lg`) de la temporada elegida baja ~22px y con `pb-3`
                  se cortaba en una línea. La fila deja 24px abajo y 4px arriba
                  y los devuelve con márgenes negativos: la lista de episodios
                  arranca donde antes y su relleno superior (vacío) queda bajo
                  el halo. `relative z-10` lo pinta encima de la lista. */}
              <div className="sv-modal-flat-glass relative z-10 -mt-1 -mb-3 w-full shrink-0 overflow-x-auto no-scrollbar md:hidden">
                {/* Mismo margen lateral (16px) que la barra de herramientas y la
                    lista de episodios: las tres zonas arrancan alineadas. */}
                <div className="flex min-w-max gap-2 px-4 pb-6 pt-1">
                  {usableSeasons.map((s) => {
                    const sn = s.season_number;
                    const active = sn === selectedSn;
                    return (
                      <button
                        key={sn}
                        type="button"
                        onClick={() => selectSeason(sn)}
                        className={`px-4 py-2 rounded-lg text-xs font-bold whitespace-nowrap transition-all ${
                          active
                            ? isRewatchView
                              ? "bg-purple-400 text-black shadow-lg shadow-purple-500/20"
                              : "bg-emerald-500 text-black shadow-lg shadow-emerald-500/20"
                            : `${GLASS_CONTROL} text-white/55 hover:bg-white/10 hover:text-white`
                        }`}
                      >
                        {t("T{season}", { season: sn })}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Episodes List */}
              <div
                ref={episodeListRef}
                onTouchStart={handleEpisodeListTouchStart}
                onTouchEnd={handleEpisodeListTouchEnd}
                onClickCapture={handleEpisodeListClickCapture}
                onTouchCancel={() => {
                  seasonSwipeStartRef.current = null;
                }}
                className="sv-modal-scroll-fade sv-modal-flat-glass relative flex-1 overflow-y-auto scroll-smooth p-4 pb-6 touch-pan-y no-scrollbar sm:pb-4 md:touch-auto"
              >
                {/* Temporada elegida aún cargando con la anterior ya fuera. */}
                {!seasonExitPending &&
                  displaySn !== selectedSn &&
                  seasonCache?.[selectedSn]?.loading && (
                    <div className="pointer-events-none absolute inset-x-0 top-0 flex justify-center pt-16">
                      <Loader2 className="h-6 w-6 animate-spin text-white/45" />
                    </div>
                  )}
                <div className="space-y-3">
                  {filteredEpisodes.length === 0 && !loadingSeason ? (
                    <div className="text-center py-12 text-zinc-500 text-sm">
                      {t("No hay episodios que coincidan.")}
                    </div>
                  ) : (
                    filteredEpisodes.map((ep) => {
                      const sn = displaySn;
                      const en = ep.episode_number;
                      const key = `S${sn}E${en}`;
                      const busy = busyKey === key;

                      const watched = watchedSet.has(en);
                      const progressPct = inProgressByKey[key]?.pct ?? null;
                      const inProgress = progressPct != null;
                      const img = tmdbImg(ep.still_path);

                      return (
                        <div
                          key={en}
                          data-season-episode-row
                          role="button"
                          tabIndex={0}
                          onClick={() => openEpisodeDetails(sn, en)}
                          onKeyDown={(e) => {
                            // Solo la propia fila: Enter/Espacio en sus botones
                            // o en el selector de puntuación (portal, que en
                            // React burbujea hasta aquí) no abren el episodio.
                            if (e.target !== e.currentTarget) return;
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              openEpisodeDetails(sn, en);
                            }
                          }}
                          className={`group flex cursor-pointer gap-3 rounded-2xl border-0 bg-gradient-to-r p-2 shadow-none backdrop-blur-xl transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 sm:gap-4 sm:p-3 ${
                            inProgress
                              ? "bg-emerald-500/[0.08] from-emerald-500/25 via-emerald-500/10 to-emerald-500/[0.03] hover:bg-emerald-500/[0.14]"
                              : "bg-white/[0.035] from-white/[0.055] via-white/[0.03] to-transparent hover:bg-white/[0.075]"
                          } ${
                            isRewatchView
                              ? "focus-visible:outline-purple-300/60"
                              : "focus-visible:outline-emerald-300/60"
                          }`}
                        >
                          {/* Velo de visto / en curso: desenfoca la IMAGEN con `filter` (se
                              rasteriza una vez) en vez de un `backdrop-filter` encima,
                              que costaba una pasada por fotograma y por fila al
                              abrir y cerrar el modal. */}
                          <div className={`relative aspect-video w-24 shrink-0 overflow-hidden rounded-xl border-0 bg-black/30 shadow-none sm:w-32${inProgress || watched ? " [&_img]:blur-[1px]" : ""}`}>
                            {img ? (
                              <OptimizedImage
                                src={img}
                                alt=""
                                className="w-full h-full object-cover"
                                loading="lazy"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center">
                                <Tv className="w-6 h-6 text-zinc-700" />
                              </div>
                            )}

                            {inProgress ? (
                              <div className="absolute inset-0 flex items-center justify-center bg-emerald-500/20 pb-2 sm:pb-0">
                                <Hourglass className="h-6 w-6 text-emerald-300 drop-shadow-md sm:h-7 sm:w-7" />
                                <span className="absolute inset-x-2 bottom-1 h-1 overflow-hidden rounded-full bg-black/60" aria-hidden="true">
                                  <span
                                    className="block h-full rounded-full bg-emerald-400"
                                    style={{ width: `${progressPct}%` }}
                                    data-episode-progress
                                  />
                                </span>
                              </div>
                            ) : watched && (
                              <div
                                className={`absolute inset-0 flex items-center justify-center ${
                                  isRewatchView
                                    ? "bg-purple-500/20"
                                    : "bg-emerald-500/20"
                                }`}
                              >
                                <Check
                                  className={`w-8 h-8 drop-shadow-md ${isRewatchView ? "text-purple-200" : "text-emerald-400"}`}
                                />
                              </div>
                            )}
                          </div>

                          <div className="flex-1 min-w-0 flex flex-col justify-center gap-1">
                            <div className="flex justify-between items-start gap-2">
                              <div className="min-w-0">
                                <h4 className="text-sm font-bold text-white truncate pr-2">
                                  {en}. {ep.name || t("Episodio {en}", { en })}
                                </h4>
                                <p className="text-xs text-zinc-500 mt-0.5">
                                  {formatDate(ep.air_date)}
                                </p>
                              </div>

                              <div className="flex shrink-0 items-center gap-1.5">
                              <StarRating
                                rating={episodeRatings[key] ?? null}
                                loading={ratingBusyKey === key}
                                connected={ratingsConnected}
                                onConnect={goToLogin}
                                onRate={(val) => rateEpisode(sn, en, val)}
                                layerClassName="z-[100000]"
                                renderTrigger={({
                                  onClick,
                                  hasRating,
                                  rating,
                                  label,
                                  loading,
                                  disabled,
                                  readOnly,
                                }) => (
                                  <button data-online-only="true"
                                    type="button"
                                    disabled={disabled || readOnly}
                                    onClick={onClick}
                                    title={label}
                                    aria-label={t("{label}. Episodio {en}", { label, en })}
                                    className={`inline-flex h-9 w-9 items-center justify-center rounded-lg transition shrink-0 ${
                                      hasRating
                                        ? "text-yellow-300 bg-yellow-500/10 hover:bg-yellow-500/20"
                                        : "text-zinc-500 hover:text-white hover:bg-white/10"
                                    }`}
                                  >
                                    {loading ? (
                                      <Loader2 className="w-5 h-5 animate-spin" />
                                    ) : hasRating ? (
                                      <span className="text-base font-black leading-none tracking-tighter">
                                        {rating}
                                      </span>
                                    ) : (
                                      <Star className="w-5 h-5" />
                                    )}
                                  </button>
                                )}
                              />

                              <button data-online-only="true"
                                type="button"
                                disabled={busy || !serverOnline}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleEpisodeStatusClick(sn, en, {
                                    watched,
                                    name: ep.name,
                                  });
                                }}
                                className={`inline-flex h-9 w-9 items-center justify-center rounded-lg transition shrink-0 ${
                                  inProgress
                                    ? "text-emerald-300 bg-emerald-500/20 hover:bg-emerald-500/30"
                                    : watched
                                    ? isRewatchView
                                      ? "text-purple-200 bg-purple-500/10 hover:bg-purple-500/20"
                                      : "text-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/20"
                                    : "text-zinc-500 hover:text-white hover:bg-white/10"
                                }`}
                                aria-label={
                                  inProgress
                                    ? t("Viendo ({progressPct}%). Quitar de Continuar viendo", { progressPct })
                                    : isRewatchView
                                      ? watched
                                        ? t("Quitar de vistos (este rewatch)")
                                        : t("Marcar como visto (este rewatch)")
                                      : watched
                                        ? t("Quitar de vistos")
                                        : t("Marcar como visto")
                                }
                              >
                                {busy ? (
                                  <Loader2 className="w-5 h-5 animate-spin" />
                                ) : inProgress ? (
                                  <Hourglass className="w-5 h-5" />
                                ) : watched ? (
                                  <Eye className="w-5 h-5" />
                                ) : (
                                  <EyeOff className="w-5 h-5" />
                                )}
                              </button>
                              </div>
                            </div>

                            <p className="text-xs sm:text-sm text-zinc-400 line-clamp-2 leading-relaxed max-h-[2.8rem] overflow-hidden hidden sm:block">
                              {ep.overview}
                            </p>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </>
          ) : (
            // TABLE MODE
            <div className="flex-1 overflow-y-auto no-scrollbar p-4 space-y-4 pb-6 sm:pb-4">
              {seasonsFilteredForTable.map((s) => {
                const sn = s.season_number;
                const total = getAvailableEpisodeTotal(s);
                const watchedSetLocal = getWatchedEpisodeSetForSeason(
                  watchedBySeasonActive,
                  sn,
                  total,
                );
                const watchedCount = watchedSetLocal.size;

                if (onlyUnwatched && watchedCount >= total) return null;

                const nums = Array.from(
                  {
                    length: Math.min(
                      total,
                      expandedSeason[sn] ? total : MAX_EPISODES_RENDER,
                    ),
                  },
                  (_, i) => i + 1,
                );
                const hasMore =
                  total > MAX_EPISODES_RENDER && !expandedSeason[sn];
                const remaining = total - MAX_EPISODES_RENDER;

                return (
                  <div
                    key={sn}
                    className="rounded-2xl bg-white/[0.045] p-4 backdrop-blur-xl"
                  >
                    <div className="flex justify-between items-center mb-3">
                      <h4 className="text-sm font-bold text-white">
                        {seasonLabelText(sn, s.name)}
                      </h4>
                      <span className="rounded-md bg-black/30 px-2 py-1 text-xs font-medium text-white/45">
                        {watchedCount}/{total}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {nums.map((en) => {
                        const w = watchedSetLocal.has(en);
                        const key = `S${sn}E${en}`;
                        const progressPct = inProgressByKey[key]?.pct ?? null;
                        const busy = busyKey === key;

                        return (
                          <button data-online-only="true"
                            key={en}
                            type="button"
                            disabled={busy || !serverOnline}
                            onClick={() =>
                              handleEpisodeStatusClick(sn, en, { watched: w })
                            }
                            className={`w-9 h-9 rounded-lg text-xs font-bold flex items-center justify-center transition ${
                              progressPct != null
                                ? "bg-emerald-500/20 text-emerald-200 ring-2 ring-inset ring-emerald-300"
                                : w
                                ? isRewatchView
                                  ? "bg-purple-600 text-white"
                                  : "bg-emerald-600 text-white"
                                : `${GLASS_CONTROL} text-white/55 hover:bg-white/10 hover:text-white`
                            } ${busy ? "opacity-50" : ""}`}
                            aria-label={t("Episodio {en}: {value}", { en, value: progressPct != null
                                ? t("viendo ({progressPct}%). Quitar de Continuar viendo", { progressPct })
                                : isRewatchView
                                  ? w
                                    ? t("quitar (rewatch)")
                                    : t("marcar (rewatch)")
                                  : w
                                    ? t("quitar de vistos")
                                    : t("marcar como visto") })}
                          >
                            {busy ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              en
                            )}
                          </button>
                        );
                      })}

                      {hasMore && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedSeason((p) => ({ ...p, [sn]: true }))
                          }
                          className={`h-9 rounded-lg ${GLASS_CONTROL} px-3 text-xs font-bold text-white/55 transition hover:bg-white/10 hover:text-white`}
                        >
                          +{remaining}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* ===== Modal: Añadir visionado ===== */}
        <AnimatePresence>
          {addPlayOpen && (
            <motion.div
              className="absolute inset-0 z-[200] flex items-center justify-center p-4"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !addPlayBusy && setAddPlayOpen(false)}
            >
              <div className="absolute inset-0 bg-black/60 backdrop-blur-lg" />
              <motion.div
                initial={{ opacity: 0, y: 10, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 10, scale: 0.98 }}
                transition={{ duration: 0.18 }}
                onClick={(e) => e.stopPropagation()}
                className={`relative w-full max-w-lg overflow-hidden rounded-[2rem] ${LIQUID_GLASS_PANEL}`}
                role="dialog"
                aria-modal="true"
                aria-label={
                  addPlayMode === "rewatch"
                    ? t("Crear rewatch")
                    : t("Añadir visionado")
                }
              >
                <div className={`flex items-start justify-between gap-4 ${LIQUID_GLASS_MODAL_HEADER} p-5`}>
                  <div>
                    <h3 className="text-lg font-black text-white">
                      {addPlayMode === "rewatch"
                        ? t("Crear rewatch")
                        : t("Añadir visionado")}
                    </h3>
                    <p className="text-xs text-zinc-400 mt-1">
                      {addPlayMode === "rewatch"
                        ? t("Crea un rewatch vacío. No marcará la serie completa y después podrás ir episodio a episodio.")
                        : t("Añade un visionado completo. Si tiene fecha, también podrás usarlo como vista de rewatch.")}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={addPlayBusy}
                    onClick={() => setAddPlayOpen(false)}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/5 text-white/70 shadow-sm transition hover:bg-white/10 hover:text-white disabled:opacity-50"
                    aria-label={t("Cerrar")}
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="p-5 space-y-4">
                  <div className="space-y-2">
                    <div className="text-[11px] font-black text-zinc-400 uppercase tracking-wider">
                      {t("Tipo")}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={addPlayBusy}
                        onClick={() => {
                          setAddPlayMode("play");
                          setAddPlayPreset("just_finished");
                        }}
                        className={`px-3 py-3 rounded-2xl text-sm font-black transition text-left ${
                          addPlayMode === "play"
                            ? "bg-emerald-500/10 text-emerald-300"
                            : "bg-black/30 text-white/70 hover:bg-white/10"
                        }`}
                      >
                        <div>{t("Visionado completo")}</div>
                        <div className="text-[11px] font-medium text-zinc-500 mt-1">
                          {t("Registra la serie como visionado completo.")}
                        </div>
                      </button>

                      <button
                        type="button"
                        disabled={addPlayBusy || !hasCreateRewatchHandler}
                        onClick={() => {
                          setAddPlayMode("rewatch");
                          setAddPlayPreset("just_finished");
                        }}
                        className={`px-3 py-3 rounded-2xl text-sm font-black transition text-left ${
                          addPlayMode === "rewatch"
                            ? "bg-purple-500/10 text-purple-200"
                            : "bg-black/30 text-white/70 hover:bg-white/10"
                        } ${!hasCreateRewatchHandler ? "opacity-50 cursor-not-allowed" : ""}`}
                      >
                        <div>{t("Rewatch vacío")}</div>
                        <div className="text-[11px] font-medium text-zinc-500 mt-1">
                          {t("Empieza un rewatch sin completar episodios por defecto.")}
                        </div>
                      </button>
                    </div>
                  </div>

                  <div className="text-[11px] font-black text-zinc-400 uppercase tracking-wider">
                    {addPlayMode === "rewatch"
                      ? t("Inicio del rewatch")
                      : t("Fecha del visionado")}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {(addPlayMode === "rewatch"
                      ? [
                          { id: "just_finished", label: t("Hoy") },
                          { id: "other_date", label: t("Otra fecha") },
                        ]
                      : [
                          { id: "just_finished", label: t("Recién terminado") },
                          {
                            id: "release_date",
                            label: t("Fecha de estreno"),
                            disabled: !showReleaseDate,
                          },
                          { id: "unknown", label: t("Fecha desconocida") },
                          { id: "other_date", label: t("Otra fecha") },
                        ]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={addPlayBusy || opt.disabled}
                        onClick={() => setAddPlayPreset(opt.id)}
                        className={`px-3 py-2 rounded-xl text-xs font-black transition
                          ${
                            addPlayPreset === opt.id
                              ? "bg-emerald-500/10 text-emerald-300"
                              : "bg-black/30 text-white/70 hover:bg-white/10"
                          }
                          ${opt.disabled ? "opacity-40 cursor-not-allowed" : ""}`}
                        aria-label={
                          opt.id === "release_date" && !showReleaseDate
                            ? t("Fecha de estreno no disponible")
                            : undefined
                        }
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {addPlayPreset === "other_date" && (
                    <div className="mt-2">
                      <label className="block text-[11px] font-bold text-zinc-500 mb-2">
                        {t("Elige fecha y hora")}
                      </label>
                      <DateTimeField
                        value={addPlayOtherValue}
                        onChange={setAddPlayOtherValue}
                        disabled={addPlayBusy}
                        title={addPlayMode === "rewatch" ? t("Inicio del rewatch") : t("Fecha del visionado")}
                      />
                    </div>
                  )}

                  {!!addPlayError && (
                    <div className="text-xs text-red-300 font-medium">
                      {t(addPlayError)}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <button
                      type="button"
                      disabled={addPlayBusy}
                      onClick={() => setAddPlayOpen(false)}
                      className="rounded-full bg-white/5 py-3 text-sm font-black text-white/75 transition hover:bg-white/10 hover:text-white disabled:opacity-50"
                    >
                      {t("Cancelar")}
                    </button>

                    <button
                      type="button"
                      disabled={
                        addPlayBusy ||
                        (addPlayMode === "rewatch" && !hasCreateRewatchHandler)
                      }
                      data-online-only="true"
                      onClick={onConfirmAddPlay}
                      className="py-3 rounded-2xl font-black text-sm transition flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50"
                    >
                      {addPlayBusy ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Plus className="w-4 h-4" />
                      )}
                      {addPlayMode === "rewatch"
                        ? t("Crear rewatch")
                        : t("Añadir visionado")}
                    </button>
                  </div>

                  <div className="text-[11px] text-zinc-500 leading-relaxed">
                    <span className="text-zinc-300 font-semibold">{t("Consejo:")}</span>{" "}
                    {addPlayMode === "rewatch"
                      ? t("Crea el rewatch con la fecha más antigua que vayas a usar para sus episodios.")
                      : t("Si añades una fecha, aparecerá también como “Rewatch · fecha” en el selector de vista.")}
                  </div>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ===== Modal: Historial de visionados ===== */}
        <AnimatePresence>
          {historyOpen && (
            <motion.div
              className="absolute inset-0 z-[210] flex items-center justify-center p-4"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setHistoryOpen(false)}
            >
              <div className="absolute inset-0 bg-black/60 backdrop-blur-lg" />
              <motion.div
                initial={{ opacity: 0, y: 10, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 10, scale: 0.98 }}
                transition={{ duration: 0.18 }}
                onClick={(e) => e.stopPropagation()}
                className={`relative w-full max-w-2xl overflow-hidden rounded-[2rem] ${LIQUID_GLASS_PANEL}`}
                role="dialog"
                aria-modal="true"
                aria-label={t("Historial de visionados")}
              >
                <div className={`p-5 ${LIQUID_GLASS_MODAL_HEADER} flex items-start justify-between gap-4`}>
                  <div>
                    <h3 className="text-lg font-black text-white">
                      {t("Historial de visionados")}
                    </h3>
                    <p className="text-xs text-zinc-400 mt-1">{t("Plays registrados para esta serie ({n}).", { n: rewatchItems.length })}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setHistoryOpen(false)}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/5 text-white/70 shadow-sm transition hover:bg-white/10 hover:text-white"
                    aria-label={t("Cerrar")}
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="p-5 space-y-4">
                  <div className="max-h-[55vh] overflow-y-auto space-y-2 pr-1">
                    {visibleHistory.length === 0 ? (
                      <div className="text-center py-10 text-zinc-500 text-sm">
                        {t("Aún no hay visionados registrados.")}
                      </div>
                    ) : (
                      visibleHistory.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-3 rounded-2xl bg-white/[0.06] px-4 py-3 backdrop-blur-xl"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-extrabold text-white truncate">
                              {formatDate(item.startedAt)}
                            </div>
                            <div className="text-xs text-zinc-400 mt-0.5">
                              {formatDateTime(item.startedAt)}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                changeView(item.id);
                                setHistoryOpen(false);
                              }}
                              className="px-3 py-2 rounded-xl text-xs font-black bg-purple-500/10 text-purple-200 hover:bg-purple-500/15 transition"
                              aria-label={t("Abrir esta vista rewatch")}
                            >
                              {t("Abrir rewatch")}
                            </button>

                            {typeof onDeleteRewatchRun === "function" && (
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmDeleteRun({ id: item.id, startedAt: item.startedAt })
                                }
                                disabled={deleteRunBusyId === item.id || !serverOnline}
                                className="px-2.5 py-2 rounded-xl text-xs font-black bg-red-500/10 text-red-300 hover:bg-red-500/15 transition disabled:opacity-60"
                                aria-label={t("Borrar rewatch")}
                              >
                                {deleteRunBusyId === item.id ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Trash2 className="w-3.5 h-3.5" />
                                )}
                              </button>
                            )}
                          </div>
                        </div>
                      ))
                    )}

                    {visibleHistory.length < filteredHistory.length && (
                      <button
                        type="button"
                        onClick={() => setHistoryLimit((n) => n + 60)}
                        className="w-full mt-2 py-3 rounded-2xl bg-white/5 hover:bg-white/10 text-white font-black text-sm transition"
                      >
                        {t("Mostrar más (")}
                        {filteredHistory.length - visibleHistory.length})
                      </button>
                    )}
                  </div>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
        {/* Borrar un rewatch del historial: la misma confirmación que borrar un
            visionado de una película (TraktWatchedModal), por encima de este
            modal (z-[99999]). */}
        <ListToggleConfirmModal
          open={Boolean(confirmDeleteRun)}
          kind="play"
          active
          itemTitle={confirmDeleteRun?.startedAt ? formatDate(confirmDeleteRun.startedAt) : ""}
          subject={t("este rewatch")}
          layerClassName="z-[100000]"
          onConfirm={() => {
            const run = confirmDeleteRun;
            setConfirmDeleteRun(null);
            if (run) handleDeleteRewatch(run.id, run.startedAt);
          }}
          onClose={() => setConfirmDeleteRun(null)}
        />
        {/* Fecha al marcar un episodio visto en un rewatch: hoy u otra,
            episodio a episodio. Mismo diálogo que la confirmación de abajo. */}
        <FadePresence
          show={Boolean(pendingMark)}
          className="absolute inset-0 z-[70] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={cancelMark}
        >
          {shownPendingMark && (
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="episode-mark-title"
              onClick={(e) => e.stopPropagation()}
              className={`w-full max-w-sm rounded-3xl p-6 ${LIQUID_GLASS_PANEL}`}
            >
              <div className="flex items-start gap-3">
                <span
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-purple-500/15 text-purple-200"
                  aria-hidden="true"
                >
                  <CalendarClock className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <h3 id="episode-mark-title" className="text-base font-bold text-white">
                    {t("¿Cuándo lo viste?")}
                  </h3>
                  <p className="mt-1.5 truncate text-sm font-semibold text-white">
                    {t("T{season} · E{episode}", { season: shownPendingMark.sn, episode: shownPendingMark.en })}
                    {shownPendingMark.name ? ` · ${shownPendingMark.name}` : ""}
                  </p>
                </div>
              </div>

              {/* Mismo control segmentado que Lista / Tabla de la barra. */}
              <div
                role="group"
                aria-label={t("Fecha del episodio")}
                className={`mt-5 flex h-11 gap-1 rounded-2xl ${PAGE_CONTROL} p-1`}
              >
                {[
                  { id: "today", label: t("Hoy") },
                  { id: "other_date", label: t("Otra fecha") },
                ].map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => {
                      setRewatchMarkPreset(option.id);
                      setMarkError("");
                    }}
                    aria-pressed={rewatchMarkPreset === option.id}
                    className={`h-full flex-1 whitespace-nowrap rounded-xl text-sm font-semibold transition-all ${
                      rewatchMarkPreset === option.id
                        ? "bg-white/90 text-black shadow-lg"
                        : "text-zinc-300 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>

              {rewatchMarkPreset === "other_date" && (
                <DateTimeField
                  value={rewatchMarkOtherValue}
                  onChange={(next) => {
                    setRewatchMarkOtherValue(next);
                    setMarkError("");
                  }}
                  title={t("Fecha del episodio")}
                  accent="purple"
                  className="mt-2 w-full"
                />
              )}

              {markError && (
                <p role="alert" className="mt-3 text-xs font-semibold text-red-300">
                  {t(markError)}
                </p>
              )}

              <div className="mt-6 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={cancelMark}
                  disabled={markBusy}
                  className="h-11 rounded-xl bg-white/5 text-sm font-bold text-zinc-200 transition hover:bg-white/10 hover:text-white disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60"
                >
                  {t("Cancelar")}
                </button>
                <button data-online-only="true"
                  type="button"
                  autoFocus
                  onClick={confirmMark}
                  disabled={markBusy || !serverOnline}
                  className="flex h-11 items-center justify-center gap-2 rounded-xl bg-purple-500/90 text-sm font-bold text-white transition hover:bg-purple-500 disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple-300"
                >
                  {markBusy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  {t("Marcar visto")}
                </button>
              </div>
            </div>
          )}
        </FadePresence>

        {/* Confirmación al desmarcar un episodio visto o quitarlo de
            "Continuar viendo". Vive dentro del panel (lo cubre) para no
            competir con las capas del modal. */}
        <FadePresence
          show={Boolean(pendingUnmark)}
          className="absolute inset-0 z-[70] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={cancelUnmark}
        >
          {shownPending && (
            <div
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="episode-unmark-title"
              aria-describedby="episode-unmark-desc"
              onClick={(e) => e.stopPropagation()}
              className={`w-full max-w-sm rounded-3xl p-6 ${LIQUID_GLASS_PANEL}`}
            >
              <div className="flex items-start gap-3">
                <span
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-300"
                  aria-hidden="true"
                >
                  {shownPending.kind === "progress" ? (
                    <Hourglass className="h-5 w-5" />
                  ) : (
                    <EyeOff className="h-5 w-5" />
                  )}
                </span>
                <div className="min-w-0">
                  <h3 id="episode-unmark-title" className="text-base font-bold text-white">
                    {shownPending.kind === "progress"
                      ? t("¿Quitar de Continuar viendo?")
                      : t("¿Quitar de vistos?")}
                  </h3>
                  <p id="episode-unmark-desc" className="mt-1.5 text-sm leading-relaxed text-zinc-300">
                    <span className="font-semibold text-white">
                      {t("T{season} · E{episode}", { season: shownPending.sn, episode: shownPending.en })}
                      {shownPending.name ? ` · ${shownPending.name}` : ""}
                    </span>
                    <br />
                    {shownPending.kind === "progress"
                      ? t("Se borrará su progreso ({pct}%). No se marcará como visto.", { pct: shownPending.pct })
                      : isRewatchView
                        ? t("Se desmarcará como visto en este rewatch.")
                        : t("Se desmarcará como visto.")}
                  </p>
                </div>
              </div>
              <div className="mt-6 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  autoFocus
                  onClick={cancelUnmark}
                  disabled={unmarkBusy}
                  className="h-11 rounded-xl bg-white/5 text-sm font-bold text-zinc-200 transition hover:bg-white/10 hover:text-white disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60"
                >
                  {t("Cancelar")}
                </button>
                <button data-online-only="true"
                  type="button"
                  onClick={confirmUnmark}
                  disabled={unmarkBusy || !serverOnline}
                  className="flex h-11 items-center justify-center gap-2 rounded-xl bg-red-500/90 text-sm font-bold text-white transition hover:bg-red-500 disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-300"
                >
                  {unmarkBusy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  {t("Quitar")}
                </button>
              </div>
            </div>
          )}
        </FadePresence>
      </div>
    </div>
  );
}
