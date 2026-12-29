"use client";

import UserPageBackdrop from "@/components/ui/UserPageBackdrop";
import { loadProfileCharts } from "@/lib/profile/loadProfileCharts";

import { createContext, useCallback, useContext, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter } from "@/lib/offline/useOfflineRouter";
import { isServerReachable } from "@/lib/offline/client";
import { useReducedMotion } from "framer-motion";
import { useIsHistoryNavigation } from "@/lib/hooks/useIsHistoryNavigation";
import OptimizedImage from "@/components/ui/OptimizedImage";
import Avatar from "@/components/ui/Avatar";
import NativeRowEdgeFade from "@/components/ui/NativeRowEdgeFade";
import { useAuth } from "@/context/AuthContext";
import PosterTile from "@/components/social/PosterTile";
import { titleStateKey, useViewerTitleStates } from "@/components/social/useViewerTitleStates";
import { LIQUID_GLASS_PANEL, LIQUID_GLASS_TOOLTIP } from "@/lib/ui/liquidGlass";
import { LIST_ROW_SURFACE } from "@/lib/ui/listRowSurface";
import usePreviewOpen from "@/components/preview/usePreviewOpen";
import LevelBadge from "@/components/level/LevelBadge";
import LevelProgress from "@/components/level/LevelProgress";
import LevelPanel from "@/components/level/LevelPanel";
import { formatXp } from "@/lib/level/tiers.mjs";
import RecapPreviewCard from "@/components/recap/RecapPreviewCard";
import ProfileSection, { PROFILE_USER_PAGE_ENTRANCE_SECTIONS } from "./ProfileSection";
import ProfileTitleRow from "./ProfileTitleRow";
import { PROFILE_MENU_IDS, PROFILE_TAB_IDS, profileMenuTab, profileTabHref } from "./profileRoutes";
import { translateGenreName } from "@/lib/dashboard/media";
import { getActivityDetailsHref } from "@/lib/profile/activityRatingTarget";
import { hasTargetActivity, likeTargetHref, likeTargetName, likeVerb } from "@/lib/profile/activityLikes";
import {
  NEURAL_DEFAULTS,
  hasNeuralPreferences,
  readNeuralPreferences,
  saveNeuralPreferences,
} from "@/lib/profile/neuralPreferences";
import { formatStars, profileSectionStatCards } from "@/lib/profile/sectionStatCards";
import { prefetchNeuralGraph } from "@/lib/profile/neuralGraphData";
import { HEADER_MORPH_EASING, HEADER_MORPH_MS, morphProfileHeader } from "@/lib/profile/headerMorph";
import NeuralGraphSkeleton from "@/components/profile/neural/NeuralGraphSkeleton";
import NeuralPreviewCard from "@/components/profile/neural/NeuralPreviewCard";
import ProGate from "@/components/billing/ProGate";
import PlanBadge from "@/components/billing/PlanBadge";
import PageStatCard from "@/components/ui/PageStatCard";
import { useSlidingSectionIndicator } from "@/components/ui/useSlidingSectionIndicator";
import { getOwnCardPoster } from "@/lib/artworkApi";
import { useOwnCardPostersVersion } from "@/lib/hooks/useOwnCardPoster";
import CountBadge from "@/components/ui/CountBadge";
import {
  Activity,
  Award,
  BookmarkPlus,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Eye,
  Film,
  Flame,
  Heart,
  Loader2,
  PieChart,
  Star,
  Target,
  UserRoundCheck,
  Users,
  ThumbsUp,
  MessageSquare,
  Tv,
} from "lucide-react";
import { activeLocale, tr } from "@/lib/language/activeLanguage";
import { useLanguage } from "@/lib/language/LanguageProvider";
import { afterVisibleImages, isMobileData } from "@/lib/network/mobileData";

const ChartLoading = ({ className = "h-[280px]" }) => (
  <div className={`${className} w-full animate-pulse rounded-2xl bg-white/[0.035]`} />
);
// Mientras la cabecera hace su morph (entrar o salir de Neuronal), las gráficas
// no se montan: llega su módulo (recharts) a mitad del viaje y montar las seis
// de golpe bloqueaba ~250 ms el hilo principal, con la cabecera congelada a
// medio camino. Durante el morph se pinta su hueco y se adelanta el módulo; al
// terminar se montan.
const DeferChartsContext = createContext(false);
function deferrableChart(Chart, loadingClassName) {
  function DeferrableChart(props) {
    const defer = useContext(DeferChartsContext);
    useEffect(() => {
      if (defer) loadProfileCharts().catch(() => {});
    }, [defer]);
    return defer ? <ChartLoading className={loadingClassName} /> : <Chart {...props} />;
  }
  return DeferrableChart;
}
const MonthlyActivityChart = deferrableChart(dynamic(
  () => loadProfileCharts().then((module) => module.MonthlyActivityChart),
  { ssr: false, loading: () => <ChartLoading /> },
));
const TimeDistributionChart = deferrableChart(dynamic(
  () => loadProfileCharts().then((module) => module.TimeDistributionChart),
  { ssr: false, loading: () => <ChartLoading className="h-[250px]" /> },
), "h-[250px]");
const HourOfDayChart = deferrableChart(dynamic(
  () => loadProfileCharts().then((module) => module.HourOfDayChart),
  { ssr: false, loading: () => <ChartLoading /> },
));
const DayOfWeekChart = deferrableChart(dynamic(
  () => loadProfileCharts().then((module) => module.DayOfWeekChart),
  { ssr: false, loading: () => <ChartLoading /> },
));
const GenreRadarChart = deferrableChart(dynamic(
  () => loadProfileCharts().then((module) => module.GenreRadarChart),
  { ssr: false, loading: () => <ChartLoading /> },
));
// Vista neuronal: carga diferida (canvas, d3-force y su worker). Mientras se
// descarga se muestra su esqueleto, con el mismo tamaño que el lienzo. El
// código se precarga en reposo (ver `preloadNeuralView`), así que al abrir la
// pestaña casi nunca llega a verse.
const loadNeuralView = () => import("@/components/profile/neural/NeuralGraphView");
const NeuralGraphView = dynamic(loadNeuralView, { ssr: false, loading: () => <NeuralGraphSkeleton /> });
function preloadNeuralView(username) {
  loadNeuralView().catch(() => {});
  if (username) prefetchNeuralGraph(username);
}
const RatingsBarChart = deferrableChart(dynamic(
  () => loadProfileCharts().then((module) => module.RatingsBarChart),
  { ssr: false, loading: () => <ChartLoading /> },
));

// Conserva la última ficha durante la vida de la pestaña. Al volver desde una
// ficha de título el perfil se pinta de inmediato y se refresca en segundo
// plano, en lugar de volver a mostrar una pantalla de espera.
const profileCache = new Map();
// v3 descarta instantáneas creadas con decisiones de artwork anteriores a la
// caché versionada del backend. Así móvil no restaura primero pósters ES.
const PROFILE_CACHE_STORAGE_PREFIX = "showverse:profile:snapshot:v3:";

function profileCacheKey(username) {
  return String(username || "").trim().toLocaleLowerCase();
}

function getCachedProfile(key) {
  const memory = profileCache.get(key);
  if (memory) return memory;
  if (!key || typeof window === "undefined") return null;
  try {
    const snapshot = JSON.parse(window.sessionStorage.getItem(`${PROFILE_CACHE_STORAGE_PREFIX}${key}`) || "null");
    if (snapshot?.user?.username) {
      profileCache.set(key, snapshot);
      return snapshot;
    }
  } catch {
    // Una instantánea dañada nunca debe bloquear la carga de la ficha.
  }
  return null;
}

function cacheProfile(key, profile) {
  if (!key || !profile) return;
  profileCache.set(key, profile);
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(`${PROFILE_CACHE_STORAGE_PREFIX}${key}`, JSON.stringify(profile));
  } catch {
    // La caché en memoria sigue evitando el estado vacío durante esta sesión.
  }
}

// Fondo común de las páginas de usuario, variante del Perfil.
function ProfileBackdrop() {
  return <UserPageBackdrop variant="profile" />;
}

function ProfilePendingSurface() {
  return (
    <div className="relative min-h-screen bg-black text-zinc-100" aria-busy="true">
      <ProfileBackdrop />
    </div>
  );
}

// ─────────────────────────────────────────────
// Utilidades de presentación
// ─────────────────────────────────────────────

function ProfileAvatar({ user, size = "h-22 w-22 @[640px]/detail-page:h-26 @[640px]/detail-page:w-26", morph }) {
  return (
    <div data-header-morph={morph} className={`flex ${size} items-center justify-center overflow-hidden rounded-full bg-neutral-800 text-3xl font-black text-white ring-2 ring-white/10`}>
      <Avatar
        src={user?.avatarUrl}
        name={user?.displayName || user?.username}
        priority
      />
    </div>
  );
}

// Icono y color de las tarjetas de cada sección (ver `profileSectionStatCards`).
const SECTION_STAT_ICONS = {
  activity: { icon: Activity, colorClass: "text-emerald-400" },
  month: { icon: CalendarDays, colorClass: "text-teal-400" },
  watched: { icon: Eye, colorClass: "text-emerald-400" },
  episodes: { icon: Tv, colorClass: "text-violet-400" },
  // Naranja de las reseñas, como su botón en la ficha.
  reviews: { icon: MessageSquare, colorClass: "text-orange-500" },
  likes: { icon: ThumbsUp, colorClass: "text-pink-400" },
  favorites: { icon: Heart, colorClass: "text-red-400" },
  watchlist: { icon: BookmarkPlus, colorClass: "text-blue-400" },
  ratings: { icon: Star, colorClass: "text-amber-400" },
  average: { icon: Target, colorClass: "text-yellow-300" },
};

// `swapGroup` e `iconKey` solo los pasan las dos tarjetas que cambian con la
// sección: al cambiar, su icono, cifra y etiqueta se relevan animados (como
// entre Historial y Continuar viendo).
function CountStat({ value, label, shortLabel, href, icon, iconClassName = "text-emerald-400", iconKey, swapGroup, swapIndex, entranceDelay = null, dense = false, morph }) {
  // La tarjeta compartida de las cabeceras (mini tarjeta en móvil). Sin
  // cristal, como ha sido siempre en el Perfil. Crece en su turno de la entrada
  // (`entranceDelay`, ms), como las de Favoritos.
  return (
    <div
      data-header-morph={morph}
      className={`min-w-0${entranceDelay == null ? "" : " sv-section-stat-in"}`}
      style={entranceDelay == null ? undefined : { "--sv-enter-delay": `${entranceDelay}ms` }}
    >
    <PageStatCard
      value={value ?? 0}
      label={label}
      shortLabel={shortLabel}
      href={href}
      icon={icon}
      iconKey={iconKey}
      colorClass={iconClassName}
      animateChanges={swapGroup != null}
      // Su contenido cambia con la sección: nunca el tamaño de las tarjetas.
      fit={swapGroup != null}
      swapGroup={swapGroup}
      swapIndex={swapIndex}
      glass={false}
      dense={dense}
      focusRingClass="focus-visible:ring-emerald-400/70"
    />
    </div>
  );
}

// Tarjeta de recuento en píldora, para la cabecera compacta de la vista neuronal.
// Mismo icono y color que CountStat; en móvil solo icono y número.
function CompactCount({ value, label, href, icon: Icon, iconClassName, morph }) {
  const className = "inline-flex h-8 items-center gap-1.5 rounded-full bg-gradient-to-br from-white/10 to-white/5 px-2.5 text-xs shadow-lg transition hover:from-white/[0.16] hover:to-white/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70";
  const body = (
    <>
      <Icon className={`h-3.5 w-3.5 shrink-0 ${iconClassName}`} aria-hidden="true" />
      <span className="font-black tabular-nums text-white">{value ?? 0}</span>
      <span className="hidden text-[10px] font-bold uppercase tracking-wider text-zinc-400 @[1024px]/detail-page:inline">{label}</span>
    </>
  );
  if (href) {
    return (
      <Link href={href} data-header-morph={morph} className={className} aria-label={`${value ?? 0} ${label}`}>
        {body}
      </Link>
    );
  }
  return (
    <span data-header-morph={morph} className={className} aria-label={`${value ?? 0} ${label}`}>
      {body}
    </span>
  );
}

function ProfilePosterGrid({
  items,
  showStars = false,
  viewerTitleStates,
  label,
  prioritizeHorizontalScroll = false,
  fixedIndicator = false,
  showFixedIndicator = true,
  // Índice de la primera tarjeta en la cascada de entrada del resumen (las tres
  // filas forman una sola cascada); `null` = sin entrada (al volver atrás).
  entranceStart = null,
}) {
  // Móvil: desplazamiento nativo LIBRE, sin imán entre pósters, como las filas
  // de los dashboards y de la ficha (lib/ui/rowSwiperTouch.js): sigue al dedo y
  // frena con la inercia del sistema. Antes `snap-mandatory` la hacía saltar de
  // póster en póster al soltar.
  return (
    <NativeRowEdgeFade itemCount={items.length}>
      <div
        data-profile-horizontal-scroll
        data-user-details-sequence
        data-profile-swipe-exempt={prioritizeHorizontalScroll || undefined}
        // El Perfil vive dentro de MobileUserPageSwipeNavigation: sin esta marca,
        // arrastrar la fila hacia la derecha también saltaba a Pendientes.
        data-mobile-page-swipe-ignore={prioritizeHorizontalScroll || undefined}
        role="region"
        aria-label={label}
        className={`flex gap-3 overflow-x-auto pb-1 touch-manipulation overscroll-x-contain [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden @[640px]/detail-page:grid @[640px]/detail-page:grid-cols-5 @[640px]/detail-page:overflow-visible @[640px]/detail-page:pb-0`}
      >
        {items.map((item, index) => (
          <div
            key={`${item.mediaType}:${item.tmdbId}`}
            className={`w-[calc((100%_-_1.5rem)_/_3)] shrink-0 @[640px]/detail-page:w-auto${
              entranceStart == null ? "" : " sv-section-card-grow"
            }`}
            style={entranceStart == null ? undefined : profileEntranceDelay(entranceStart + index)}
          >
            <PosterTile
              item={item}
              showStars={showStars}
              viewerState={viewerTitleStates[titleStateKey(item)]}
              indicatorSize="profile"
              sheen
              fixedIndicator={fixedIndicator}
              showFixedIndicator={showFixedIndicator}
            />
          </div>
        ))}
      </div>
    </NativeRowEdgeFade>
  );
}

// Entrada del resumen del Perfil: la MISMA que el resto de páginas de usuario
// (Favoritos, secciones del dashboard): nombre que baja, tarjetas de
// información que suben y crecen una tras otra, pestañas que se funden y suben,
// pósters en cascada (30 ms entre tarjetas) y el lateral desde la derecha. Con
// las clases `sv-section-*` de globals.css, que arrancan en el primer pintado.
const PROFILE_CARD_STAGGER_MS = 30;
const PROFILE_STAT_DELAYS_MS = [500, 600, 700, 800];

function profileEntranceDelay(cardIndex) {
  return { "--sv-enter-delay": `${cardIndex * PROFILE_CARD_STAGGER_MS}ms` };
}

// Aviso de fila vacía del resumen: aparece con la etiqueta de su sección.
function ProfileEmptyNote({ entranceIndex = null, children }) {
  return (
    <p
      className={`text-sm text-zinc-600${entranceIndex == null ? "" : " sv-section-label-in"}`}
      style={entranceIndex == null ? undefined : profileEntranceDelay(entranceIndex)}
    >
      {children}
    </p>
  );
}

function SectionHeader({ label, action, onClick, entranceIndex = null }) {
  return (
    <div
      className={`mb-3 flex items-center justify-between border-b border-white/10 pb-2${
        entranceIndex == null ? "" : " sv-section-label-in"
      }`}
      style={entranceIndex == null ? undefined : profileEntranceDelay(entranceIndex)}
    >
      <h2 className="text-xs font-bold uppercase tracking-widest text-zinc-400">
        {onClick ? (
          <button
            type="button"
            onClick={onClick}
            className="group -my-1 -ml-1 inline-flex items-center gap-1 rounded-md px-1 py-1 text-xs font-bold uppercase tracking-widest [font:inherit] transition-colors hover:text-emerald-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70"
          >
            <span>{label}</span>
            <ChevronRight className="relative -top-px h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
          </button>
        ) : label}
      </h2>
      {action}
    </div>
  );
}

function PendingPreview({ username, items, onOpen }) {
  const { t } = useLanguage();
  const previewClick = usePreviewOpen();
  const [pendingItems, setPendingItems] = useState(() => (
    Array.isArray(items) ? items.slice(0, 5) : []
  ));
  const [pendingStatus, setPendingStatus] = useState(() => (
    Array.isArray(items) && items.length ? "ready" : "loading"
  ));

  useEffect(() => {
    let cancelled = false;
    setPendingStatus("loading");
    (async () => {
      try {
        const response = await fetch(
          `/api/users/${encodeURIComponent(username)}/watchlist?limit=5&offset=0`,
          { cache: "no-store" },
        );
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const payload = await response.json();
        if (cancelled) return;
        setPendingItems(Array.isArray(payload.items) ? payload.items.slice(0, 5) : []);
        setPendingStatus("ready");
      } catch {
        if (!cancelled) setPendingStatus("ready");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [username]);

  const maxItems = pendingItems.length;
  // Re-renderiza el mazo al elegir otra portada en la ficha.
  useOwnCardPostersVersion();

  return (
    <section>
      <SectionHeader
        label={t("Pendientes")}
        onClick={onOpen}
      />
      {pendingItems.length ? (
        /* Mazo de pósters apilados sin fondo ni borde contenedor */
        <div className="relative flex h-[170px] @[640px]/detail-page:h-[190px] w-full items-center justify-start overflow-visible py-3">
          {pendingItems.map((item, index) => {
            const posterPath =
              getOwnCardPoster(item.mediaType === "tv" ? "tv" : "movie", item.tmdbId) || item.posterPath;
            const source = posterPath ? `https://image.tmdb.org/t/p/w342${posterPath}` : null;
            const href = `/details/${item.mediaType === "tv" ? "tv" : "movie"}/${item.tmdbId}`;
            const titleText = item.title || item.name || t("Título");
            const cardWidthPercent = 28;
            const leftPercent = maxItems > 1 ? (index * (100 - cardWidthPercent)) / (maxItems - 1) : 0;

            return (
              <Link
                key={`${item.mediaType}:${item.tmdbId}`}
                href={href}
                onClick={previewClick(item)}
                className="group/poster absolute top-3 bottom-3 aspect-[2/3] overflow-hidden rounded-card shadow-xl transition-all duration-300 ease-out hover:!z-50 hover:-translate-y-3 hover:scale-105 hover:shadow-[0_20px_40px_rgba(0,0,0,0.95)] focus-visible:outline-none"
                style={{ left: `${leftPercent}%`, zIndex: index + 1 }}
              >
                {source ? (
                  <OptimizedImage
                    src={source}
                    alt={titleText}
                    className="h-full w-full object-cover transition-transform duration-300 sv-crisp-zoom group-hover/poster:scale-100"
                    loading="lazy"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center bg-zinc-900 p-2 text-center text-zinc-600">
                    <Film className="h-6 w-6 opacity-60" aria-hidden="true" />
                    <span className="mt-1 line-clamp-2 text-[10px] font-semibold text-zinc-400">
                      {titleText}
                    </span>
                  </div>
                )}
              </Link>
            );
          })}
        </div>
      ) : pendingStatus === "loading" ? (
        // Misma altura que el mazo de pósters para que al cargar no salte lo de debajo.
        <div className="flex h-[170px] @[640px]/detail-page:h-[190px] w-full items-center justify-center rounded-2xl border border-white/[0.06] bg-white/[0.025]">
          <Loader2 className="h-5 w-5 animate-spin text-emerald-400/70" aria-label={t("Cargando pendientes")} />
        </div>
      ) : (
        <button
          type="button"
          onClick={onOpen}
          className="flex h-20 w-full items-center justify-center rounded-2xl border border-dashed border-white/[0.08] px-4 text-center text-xs font-semibold text-zinc-500 transition-colors hover:border-emerald-400/35 hover:text-emerald-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70"
        >
          {t("No hay títulos pendientes todavía.")}
        </button>
      )}
    </section>
  );
}

function relativeSidebarActivityTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const elapsed = Math.max(0, Date.now() - date.getTime());
  const minutes = Math.floor(elapsed / 60_000);
  if (minutes < 1) return tr("ahora");
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} d`;
  return new Intl.DateTimeFormat(activeLocale(), { day: "numeric", month: "short" }).format(date);
}

function SidebarActivityTitle({ item }) {
  const { t } = useLanguage();
  const previewClick = usePreviewOpen();
  if (!item?.tmdbId || !item?.mediaType) return null;
  const mediaType = ["tv", "show", "season", "episode"].includes(item.mediaType) ? "tv" : "movie";
  const href = getActivityDetailsHref(item) || `/details/${mediaType}/${item.tmdbId}`;
  return (
    <Link
      href={href}
      onClick={previewClick(item)}
      className="font-extrabold text-white transition-colors hover:text-emerald-400 focus-visible:outline-none focus-visible:text-emerald-400"
    >
      {item.title || t("Ver ficha")}
    </Link>
  );
}

// Conjugación de la actividad. En tu propio perfil el timeline te habla a ti
// ("has escrito"); en el de otro miembro sigue siendo tercera persona ("ha
// escrito"), que es lo correcto para quien lo lee.
function activityVerbs(isSelf) {
  return isSelf
    ? { escrito: (tr("has escrito una reseña de") + " "), anadido: (tr("has añadido") + " "), puntuado: (tr("has puntuado") + " "), creado: (tr("has creado la lista") + " "), visto: (tr("has visto") + " ") }
    : { escrito: (tr("ha escrito una reseña de") + " "), anadido: (tr("ha añadido") + " "), puntuado: (tr("ha puntuado") + " "), creado: (tr("ha creado la lista") + " "), visto: (tr("ha visto") + " ") };
}

function SidebarActivityText({ item, isSelf = false }) {
  const { t } = useLanguage();
  const verb = activityVerbs(isSelf);
  const seasonNumber = Number(item?.season ?? item?.seasonNumber ?? item?.season_number);
  const episodeNumber = Number(item?.episode ?? item?.episodeNumber ?? item?.episode_number);
  const episodeLabel =
    item.type === "watched" &&
    Number.isInteger(seasonNumber) &&
    seasonNumber >= 0 &&
    Number.isInteger(episodeNumber) &&
    episodeNumber >= 0
    ? t("S{value}E{value2} de", { value: String(seasonNumber).padStart(2, "0"), value2: String(episodeNumber).padStart(2, "0") })
    : "";

  if (item.type === "review") {
    return <><span className="text-zinc-300">{verb.escrito}</span><SidebarActivityTitle item={item} /></>;
  }
  if (item.type === "watchlist") {
    return <><span className="text-zinc-300">{verb.anadido}</span><SidebarActivityTitle item={item} /><span className="text-zinc-300"> {t("a Pendientes")}</span></>;
  }
  if (item.type === "favorite") {
    return <><span className="text-zinc-300">{verb.anadido}</span><SidebarActivityTitle item={item} /><span className="text-zinc-300"> {t("a Favoritos")}</span></>;
  }
  if (item.type === "rating") {
    return <><span className="text-zinc-300">{verb.puntuado}</span><SidebarActivityTitle item={item} /><span className="text-zinc-300 font-medium">{typeof item.rating === "number" ? ` · ${item.rating}/10` : ""}</span></>;
  }
  if (item.type === "list") {
    return <><span className="text-zinc-300">{verb.creado}</span><Link href={`/lists/${String(item.id || "").replace("list:", "")}`} className="font-extrabold text-white transition-colors hover:text-emerald-400">{item.name || t("sin título")}</Link></>;
  }
  if (item.type === "list_item") {
    return <><span className="text-zinc-300">{verb.anadido}</span><SidebarActivityTitle item={item} /><span className="text-zinc-300">{" "}{item.listName ? t("a {name}", { name: item.listName }) : t("a una lista")}</span></>;
  }
  if (hasTargetActivity(item)) {
    const likeHref = likeTargetHref(item);
    return (
      <>
        <span className="text-zinc-300">{likeVerb(item, { firstPerson: isSelf }).toLocaleLowerCase(activeLocale())} </span>
        {likeHref ? (
          <Link href={likeHref} className="font-extrabold text-white transition-colors hover:text-emerald-400">{likeTargetName(item)}</Link>
        ) : (
          <SidebarActivityTitle item={item} />
        )}
      </>
    );
  }
  return <><span className="text-zinc-300">{verb.visto}</span><span className="text-zinc-300">{episodeLabel}</span><SidebarActivityTitle item={item} /></>;
}

// Revelado "punto a punto" del timeline de actividad lateral: la línea se dibuja
// de arriba abajo mientras cada punto y su fila entran escalonados (no de golpe).
// Última actividad pintada en el lateral, por usuario. Solo se escribe en el
// cliente (en un efecto).
const sidebarActivityCache = new Map();

function ActivitySidebarPreview({ username, onOpen, isSelf = false }) {
  const { t } = useLanguage();
  const [items, setItems] = useState(() => sidebarActivityCache.get(username) || []);
  const [status, setStatus] = useState(() => (sidebarActivityCache.has(username) ? "ready" : "loading"));
  // Al volver atrás o con "reducir movimiento" NO se anima: se pinta estático.
  const isBackNav = useIsHistoryNavigation();
  const reduceMotion = useReducedMotion();
  const animate = !isBackNav && !reduceMotion;

  // Al volver al resumen (montado de nuevo o revelado) se pinta lo último y se
  // pide otra vez por detrás: pasar por el esqueleto parpadeaba.
  useEffect(() => {
    let cancelled = false;
    const cached = sidebarActivityCache.get(username);
    setItems(cached || []);
    setStatus(cached ? "ready" : "loading");
    (async () => {
      try {
        const response = await fetch(
          `/api/users/${encodeURIComponent(username)}/activity?limit=5&offset=0`,
          { cache: "no-store" },
        );
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const payload = await response.json();
        if (cancelled) return;
        const next = Array.isArray(payload.items) ? payload.items.slice(0, 5) : [];
        sidebarActivityCache.set(username, next);
        setItems(next);
        setStatus("ready");
      } catch {
        if (!cancelled) setStatus("ready");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [username]);

  return (
    <section>
      <SectionHeader label={t("Actividad")} onClick={onOpen} />
      {status === "loading" ? (
        // El esqueleto REPLICA la estructura del timeline (5 filas con punto +
        // texto + hora) para reservar su altura final: así, al llegar los datos,
        // nada de lo que hay debajo (Puntuaciones…) salta de posición.
        <ol className="relative ml-1 space-y-3.5 py-1" aria-label={t("Cargando actividad")}>
          {[0, 1, 2, 3, 4].map((index) => (
            <li key={index} className="relative pl-4">
              <span className="absolute -left-[5px] top-1.5 h-2.5 w-2.5 rounded-full bg-white/10" aria-hidden="true" />
              <div className="h-5 w-11/12 animate-pulse rounded bg-white/[0.06]" />
              <div className="mt-0.5 h-4 w-10 animate-pulse rounded bg-white/[0.045]" />
            </li>
          ))}
        </ol>
      ) : items.length ? (
        <ol className="relative ml-1 space-y-3.5 py-1" role="list">
          {items.map((item, index) => (
            <li
              key={item.id}
              className={`relative pl-4${animate ? " sv-activity-row-in" : ""}`}
              style={animate ? { "--sv-enter-delay": `${60 + index * 130}ms` } : undefined}
            >
              <span
                className={`absolute -left-[5px] top-1.5 h-2.5 w-2.5 rounded-full bg-emerald-400/90 ring-4 ring-black shadow-[0_0_8px_rgba(52,211,153,0.4)]${animate ? " sv-activity-dot-in" : ""}`}
                aria-hidden="true"
              />
              {/* Una sola línea (truncada): altura fija por item → el esqueleto la
                  reserva exactamente y nada de debajo salta al cargar. */}
              <p className="truncate text-[13px] leading-5 text-zinc-300">
                <SidebarActivityText item={item} isSelf={isSelf} />
              </p>
              <time dateTime={item.createdAt} className="mt-0.5 block text-[11px] font-semibold leading-4 text-zinc-400">
                {relativeSidebarActivityTime(item.createdAt)}
              </time>
            </li>
          ))}
          {/* Línea vertical que se "dibuja" de arriba abajo acompañando a los puntos. */}
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute left-0 top-0 bottom-0 w-px origin-top bg-white/15${animate ? " sv-activity-line-in" : ""}`}
            style={animate ? { "--sv-enter-duration": `${Math.max(400, items.length * 130 + 250)}ms` } : undefined}
          />
        </ol>
      ) : (
        <button
          type="button"
          onClick={onOpen}
          className="flex h-20 w-full items-center justify-center rounded-2xl border border-dashed border-white/[0.08] px-4 text-center text-xs font-semibold text-zinc-500 transition-colors hover:border-emerald-400/35 hover:text-emerald-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70"
        >
          {t("Aún no hay actividad pública.")}
        </button>
      )}
    </section>
  );
}

function buildHalfStarHistogram(histogram) {
  return Array.from({ length: 10 }, (_, index) => ({
    star: (index + 1) / 2,
    value: Number(histogram?.[index] || 0),
  })).filter((item) => Number.isFinite(item.value) && item.value > 0);
}

function StarRatingHistogram({ histogram }) {
  const { t } = useLanguage();
  const ratings = buildHalfStarHistogram(histogram);
  const max = Math.max(1, ...ratings.map((item) => item.value));
  const [selectedStar, setSelectedStar] = useState(null);
  const handleStarSelection = useCallback((star) => {
    // El estado fijado es una alternativa al hover solo para pantallas táctiles.
    // En escritorio el globo sigue siendo estrictamente temporal al pasar el
    // cursor por la barra, sin posibilidad de dejarlo fijado con un clic.
    if (!window.matchMedia("(max-width: 767px)").matches) return;
    setSelectedStar((current) => current === star ? null : star);
  }, []);
  // Entrada: cada barra "crece" desde su base, escalonada de izquierda a derecha.
  // No se anima al volver atrás ni con "reducir movimiento".
  const isBackNav = useIsHistoryNavigation();
  const reduceMotion = useReducedMotion();
  const animate = !isBackNav && !reduceMotion;
  if (!ratings.length) return null;

  return (
    <div className="flex h-20 items-end gap-1.5" aria-label={t("Distribución de puntuaciones por medias estrellas")}>
      <Star className="mb-1.5 h-3.5 w-3.5 shrink-0 fill-emerald-400 text-emerald-400" aria-hidden="true" />
      <ul className="flex h-full min-w-0 flex-1 items-end gap-1" role="list">
        {ratings.map((item, index) => {
          const starText = `${formatStars(item.star)} ${item.star === 1 ? t("estrella") : t("estrellas")}`;
          const label = t("{value} valoraciones con {starText}", { value: item.value, starText });
          const isSelected = selectedStar === item.star;
          return (
            <li
              key={item.star}
              className="relative flex h-full min-w-0 flex-1 items-end"
            >
              <button
                type="button"
                aria-label={label}
                aria-pressed={isSelected}
                onClick={() => handleStarSelection(item.star)}
                className="group relative flex h-full w-full min-w-0 items-end border-0 bg-transparent p-0 text-left focus-visible:outline-none"
              >
                <span
                  className={`pointer-events-none absolute bottom-[calc(100%+0.5rem)] left-1/2 z-30 w-max -translate-x-1/2 rounded-2xl ${LIQUID_GLASS_TOOLTIP} px-3 py-2 text-center text-xs font-bold text-white opacity-0 translate-y-1.5 scale-95 transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:opacity-100 group-hover:translate-y-0 group-hover:scale-100 group-focus-visible:opacity-100 group-focus-visible:translate-y-0 group-focus-visible:scale-100 ${isSelected ? "opacity-100 translate-y-0 scale-100" : ""} will-change-transform transform-gpu shadow-2xl`}
                >
                  <span className="block text-white font-extrabold drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">{item.value} {item.value === 1 ? t("valoración") : t("valoraciones")}</span>
                  <span className="mt-0.5 inline-flex items-center justify-center gap-1 text-emerald-400 drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">
                    <Star className="h-3 w-3 fill-current" aria-hidden="true" />
                    <span className="text-zinc-200 font-semibold">{starText}</span>
                  </span>
                </span>
                {/* Envoltorio que anima el crecimiento (scaleY desde la base); el
                    <span> interior conserva el hover (scale-x) sin conflicto. */}
                <span
                  className={`block w-full origin-bottom${animate ? " sv-star-bar-in" : ""}`}
                  style={{
                    height: `${Math.max(5, (item.value / max) * 100)}%`,
                    ...(animate ? { "--sv-enter-delay": `${280 + index * 45}ms` } : null),
                  }}
                  aria-hidden="true"
                >
                  <span className={`block h-full w-full rounded-t-sm bg-gradient-to-t from-slate-500/85 to-slate-300/90 transition-transform duration-200 group-hover:scale-x-110 group-hover:from-emerald-500/80 group-hover:to-emerald-300 group-focus-visible:scale-x-110 group-focus-visible:from-emerald-500/80 group-focus-visible:to-emerald-300 ${isSelected ? "scale-x-110 from-emerald-500/80 to-emerald-300" : ""}`} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <span className="sr-only" aria-live="polite">
        {selectedStar === null
          ? ""
          : (() => {
            const selected = ratings.find((item) => item.star === selectedStar);
            return selected
              ? t("{n} {ratings} con {stars} {unit}", {
                n: selected.value,
                ratings: selected.value === 1 ? t("valoración") : t("valoraciones"),
                stars: formatStars(selected.star),
                unit: selected.star === 1 ? t("estrella") : t("estrellas"),
              })
              : "";
          })()}
      </span>
      <span className="mb-1 inline-flex shrink-0 items-center gap-px text-emerald-400" aria-hidden="true">
        {Array.from({ length: 5 }).map((_, index) => (
          <Star key={index} className="h-3 w-3 fill-current" />
        ))}
      </span>
    </div>
  );
}

// Mientras el endpoint público se actualiza con las métricas agregadas, el
// perfil propio puede seguir usando la fuente privada que ya alimentaba la
// página Profile anterior. Solo se transforma información agregada para las
// gráficas, sin alterar el resto de la vista social.
function buildAnalyticsFromPrivateProfile(payload) {
  if (!payload || typeof payload !== "object") return null;

  const now = new Date();
  const months = new Map();
  for (let offset = 11; offset >= 0; offset -= 1) {
    const date = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    months.set(key, {
      date: key,
      label: new Intl.DateTimeFormat(activeLocale(), { month: "short" }).format(date).replace(".", ""),
      movies: 0,
      episodes: 0,
      total: 0,
    });
  }

  const dayOfWeek = [tr("Dom"), tr("Lun"), tr("Mar"), tr("Mié"), tr("Jue"), tr("Vie"), tr("Sáb")].map((name) => ({ name, value: 0 }));
  const hourOfDay = Array.from({ length: 24 }, (_, hour) => ({ name: `${hour}h`, value: 0 }));
  for (const item of Array.isArray(payload.history) ? payload.history : []) {
    const date = new Date(item?.watched_at || item?.watchedAt || "");
    if (Number.isNaN(date.getTime()) || date > now) continue;
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    const month = months.get(key);
    if (month) {
      if (item?.type === "movie" || item?.mediaType === "movie") month.movies += 1;
      else month.episodes += 1;
      month.total += 1;
    }
    dayOfWeek[date.getDay()].value += 1;
    hourOfDay[date.getHours()].value += 1;
  }

  const genreEntries = Array.isArray(payload.genres)
    ? payload.genres.map((item) => [item?.name, item?.value ?? item?.count])
    : Object.entries(payload.genres || {});
  const genres = genreEntries
    .map(([name, value]) => ({ name, value: Number(value || 0) }))
    .filter((item) => item.name && item.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, 6);
  const ratings = Object.entries(payload.stats?.ratings?.distribution || {})
    .map(([name, value]) => ({ name, value: Number(value || 0) }))
    .sort((a, b) => Number(a.name) - Number(b.name));
  const ratingCount = ratings.reduce((sum, item) => sum + item.value, 0);
  const monthlyActivity = [...months.values()];
  const top = (items) => items.reduce((best, item) => item.value > (best?.value || 0) ? item : best, null);
  const movieMinutes = Number(payload.stats?.movies?.minutes || 0);
  const episodeMinutes = Number(payload.stats?.episodes?.minutes || 0);
  const totalMinutes = movieMinutes + episodeMinutes;
  const currentMonth = monthlyActivity.at(-1) || { movies: 0, episodes: 0, total: 0 };
  const thisMonth = { ...currentMonth, minutes: 0 };

  return {
    totalMinutes,
    formattedTotalTime: `${Math.floor(totalMinutes / 60)}h ${totalMinutes % 60}m`,
    thisMonth,
    monthlyActivity,
    timeDistribution: [
      { name: tr("Películas"), value: movieMinutes, color: "#3b82f6" },
      { name: tr("Series"), value: episodeMinutes, color: "#a855f7" },
    ],
    dayOfWeek,
    hourOfDay,
    genres,
    ratings,
    insights: {
      currentStreak: 0,
      bestStreak: 0,
      averageRating: ratingCount
        ? ratings.reduce((sum, item) => sum + Number(item.name) * item.value, 0) / ratingCount
        : null,
      topGenre: genres[0] || null,
      topDay: top(dayOfWeek)?.value ? top(dayOfWeek) : null,
      peakHour: top(hourOfDay)?.value ? top(hourOfDay) : null,
    },
  };
}

// ─────────────────────────────────────────────
// Componente principal
// ─────────────────────────────────────────────

export default function ProfileClient({ username, initialTab = "profile", routeBase = null }) {
  const { t } = useLanguage();
  const { user: viewer } = useAuth();
  // Cerrar sesión pide confirmación, igual que en el resto de páginas de usuario.
  // Cabecera compacta: solo en la vista neuronal, para que el lienzo gane alto.
  // Por defecto compacta; la preferencia guardada se aplica antes de pintar.
  const [neuralHeaderCollapsed, setNeuralHeaderCollapsed] = useState(NEURAL_DEFAULTS.headerCollapsed);
  const router = useRouter();
  const isBackNav = useIsHistoryNavigation();
  // Entrada del perfil (cabecera, pestañas, contenido): solo al ENTRAR. Al
  // volver desde una ficha la página se pinta ESTÁTICA; antes la animación CSS
  // `sv-profile-entry` arrancaba igual desde opacidad 0 y el contenido
  // parpadeaba ~0,4 s (en ordenador y en móvil, con cualquier gesto atrás).
  const entry = isBackNav ? "" : "sv-profile-entry";
  // Cabecera, pestañas y resumen entran como el resto de páginas de usuario
  // (`profileEntranceDelay`); al volver atrás, nada.
  const enter = (className) => (isBackNav ? "" : ` ${className}`);
  const entranceStart = (cardIndex) => (isBackNav ? null : cardIndex);
  const profileSwipe = useRef(null);
  // Rejilla de tarjetas de la cabecera: ProfileTitleRow la mide y, si con los
  // botones recogidos el nombre sigue sin caber, pide achicarla (`denseStats`).
  const statsRef = useRef(null);
  const [denseStats, setDenseStats] = useState(false);
  // Al volver desde DetailsClient este montaje sólo existe en el cliente y ya
  // conocemos que es una navegación de historial. Sembrar la instantánea aquí
  // evita el frame vacío entre la restauración de scroll y el layout effect.
  // En una carga normal `isBackNav` es false, por lo que el HTML inicial sigue
  // siendo idéntico al del servidor y no se compromete la hidratación.
  const [state, setState] = useState(() => {
    const key = profileCacheKey(username);
    const cachedProfile = isBackNav ? getCachedProfile(key) : null;
    return cachedProfile
      ? { key, status: "ready", profile: cachedProfile }
      : { key, status: "pending", profile: null };
  });
  const routeTab = PROFILE_TAB_IDS.includes(initialTab) ? initialTab : "profile";
  // La primera ruta hija todavía puede no estar en la caché del App Router.
  // Conservamos la estructura del perfil y cambiamos su contenido de forma
  // optimista mientras Next termina de sincronizar la URL, para que el primer
  // clic no remonte ni vuelva a animar cabecera, métricas y navegación.
  const [pendingTab, setPendingTab] = useState(null);
  const tab = pendingTab || routeTab;
  // El menú y su indicador cambian en el mismo toque; el contenido de la
  // pestaña se monta en un render de baja prioridad que no bloquea esa
  // animación. La vista neuronal va sin diferir: su cabecera compacta hace un
  // morph con el contenido como seguidor y deben cambiar a la vez.
  const deferredTab = useDeferredValue(tab);
  const contentTab = tab === "neuronal" || deferredTab === "neuronal" ? tab : deferredTab;
  // Pestaña con la que se entró: la suya entra con la página; las demás, al
  // cambiar de pestaña, sin esperar.
  const [entryTab] = useState(tab);
  const compactHeader = tab === "neuronal" && neuralHeaderCollapsed;
  // Cualquier cambio de la cabecera (botón o cambio de pestaña) se anima como
  // un morph entre las dos cabeceras (ver `morphProfileHeader`). En efecto de
  // layout: el DOM ya está en el estado final y se anima ANTES de pintarlo.
  // `headerMorphing`: verdadero desde el render que cambia la cabecera hasta
  // que acaba su morph (ver DeferChartsContext). Se marca en el propio render
  // para que las gráficas no lleguen a montarse en ese primer commit.
  const [morphedCompact, setMorphedCompact] = useState(compactHeader);
  const [headerMorphing, setHeaderMorphing] = useState(false);
  if (morphedCompact !== compactHeader) {
    setMorphedCompact(compactHeader);
    setHeaderMorphing(true);
  }
  const previousCompactRef = useRef(compactHeader);
  const headerBoxRef = useRef(null);
  const compactLayerRef = useRef(null);
  const fullLayerRef = useRef(null);
  const cancelHeaderMorphRef = useRef(null);
  useLayoutEffect(() => {
    if (previousCompactRef.current === compactHeader) return;
    previousCompactRef.current = compactHeader;
    cancelHeaderMorphRef.current?.();
    cancelHeaderMorphRef.current = null;
    const box = headerBoxRef.current;
    const compactLayer = compactLayerRef.current;
    const fullLayer = fullLayerRef.current;
    if (!box || !compactLayer || !fullLayer || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setHeaderMorphing(false);
      return;
    }
    cancelHeaderMorphRef.current = morphProfileHeader({
      incoming: compactHeader ? compactLayer : fullLayer,
      outgoing: compactHeader ? fullLayer : compactLayer,
      // Pestañas y contenido: los hermanos que siguen a la caja.
      followers: (() => {
        const list = [];
        for (let el = box.nextElementSibling; el; el = el.nextElementSibling) list.push(el);
        return list;
      })(),
      onFinish: () => setHeaderMorphing(false),
    });
  }, [compactHeader]);
  useEffect(() => () => cancelHeaderMorphRef.current?.(), []);

  // Preferencia guardada de la cabecera compacta (por cuenta). Antes del primer
  // pintado se aplica SIN animación —ni recorte—: es el estado de partida, no un
  // cambio. Si llega después (la sesión termina de cargar), se anima normal.
  const paintedRef = useRef(false);
  useEffect(() => {
    paintedRef.current = true;
  }, []);
  const viewerId = viewer?.id || null;
  useLayoutEffect(() => {
    const collapsed = readNeuralPreferences(viewerId).headerCollapsed;
    if (!paintedRef.current) previousCompactRef.current = tab === "neuronal" && collapsed;
    setNeuralHeaderCollapsed(collapsed);
    // Solo al cambiar de cuenta: la pestaña no debe volver a leerla.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewerId]);
  const [refreshToken, setRefreshToken] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [privateAnalytics, setPrivateAnalytics] = useState(null);

  useEffect(() => {
    if (pendingTab === routeTab) setPendingTab(null);
  }, [pendingTab, routeTab]);

  useEffect(() => {
    const prefetchSections = () => {
      for (const section of PROFILE_TAB_IDS) {
        router.prefetch(profileTabHref(username, section, routeBase));
      }
      // Código de la vista neuronal siempre; sus DATOS solo si esta cuenta ya
      // la ha usado (es una petición: no se gasta en quien no la abre).
      loadNeuralView().catch(() => {});
      if (hasNeuralPreferences(viewerId)) prefetchNeuralGraph(username);
    };

    if (typeof window === "undefined") return undefined;
    // Con datos móviles, primero las portadas de la sección abierta.
    if (isMobileData()) return afterVisibleImages(prefetchSections);
    if (typeof window.requestIdleCallback === "function") {
      const idleId = window.requestIdleCallback(prefetchSections, { timeout: 1500 });
      return () => window.cancelIdleCallback(idleId);
    }

    const timeoutId = window.setTimeout(prefetchSections, 0);
    return () => window.clearTimeout(timeoutId);
  }, [routeBase, router, username, viewerId]);

  useLayoutEffect(() => {
    const key = profileCacheKey(username);
    const cachedProfile = getCachedProfile(key);
    if (!cachedProfile) return;
    setState((current) => (
      current.key === key && current.profile === cachedProfile && current.status === "ready"
        ? current
        : { key, status: "ready", profile: cachedProfile }
    ));
  }, [username]);

  useEffect(() => {
    let cancelled = false;
    const isRefresh = refreshToken > 0;
    const key = profileCacheKey(username);
    const cachedProfile = getCachedProfile(key);
    if (!isRefresh) setState({ key, status: cachedProfile ? "ready" : "pending", profile: cachedProfile });
    else setSyncing(true);
    (async () => {
      try {
        const res = await fetch(`/api/users/${encodeURIComponent(username)}/profile`, {
          cache: "no-store",
        });
        if (res.status === 404) {
          if (!cancelled) setState({ key, status: "notfound", profile: null });
          return;
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (!cancelled) {
          cacheProfile(key, data.profile);
          setState({ key, status: "ready", profile: data.profile });
        }
      } catch {
        if (!cancelled && !isRefresh && !cachedProfile) {
          setState({ key, status: "error", profile: null });
        }
      } finally {
        if (!cancelled && isRefresh) setSyncing(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [username, refreshToken]);

  const activeCacheKey = profileCacheKey(username);
  const isCurrentProfile = state.key === activeCacheKey;
  const profile = isCurrentProfile
    ? state.profile
    : null;
  const status = isCurrentProfile
    ? state.status
    : "pending";
  const navigateToTab = useCallback((nextTab) => {
    if (!PROFILE_TAB_IDS.includes(nextTab) || nextTab === tab) return;
    setPendingTab(nextTab);
    const href = profileTabHref(username, nextTab, routeBase);
    // Sin conexión el router abriría la ruta guardada con una recarga completa
    // del documento. Todas las secciones comparten este lienzo, así que basta
    // con cambiar la pestaña local y reflejarla en la URL. Se copia el estado
    // actual (con `__NA`) para que Next NO intercepte el pushState: si no,
    // lanza una restauración del árbol que, sin servidor, repinta el perfil.
    if (!isServerReachable()) {
      window.history.pushState({ ...window.history.state }, "", href);
      return;
    }
    router.push(href, { scroll: false });
  }, [routeBase, router, tab, username]);

  // Atrás/adelante entre secciones creadas sin conexión: el árbol del App
  // Router no cambió, así que la pestaña se deduce de la URL restaurada.
  useEffect(() => {
    const syncFromLocation = () => {
      if (isServerReachable()) return;
      const base = profileTabHref(username, "profile", routeBase);
      const path = window.location.pathname.replace(/\/+$/, "");
      if (path !== base && !path.startsWith(`${base}/`)) return;
      const section = path === base ? "profile" : path.slice(base.length + 1);
      if (PROFILE_TAB_IDS.includes(section)) setPendingTab(section);
    };
    window.addEventListener("popstate", syncFromLocation);
    return () => window.removeEventListener("popstate", syncFromLocation);
  }, [routeBase, username]);

  useEffect(() => {
    const currentProfile = profile;
    const isOwnProfile = Boolean(
      currentProfile?.isSelf ||
      (viewer?.username && viewer.username === currentProfile?.user?.username),
    );
    if (!isOwnProfile || currentProfile?.analytics) {
      setPrivateAnalytics(null);
      return undefined;
    }

    let cancelled = false;
    (async () => {
      try {
        const response = await fetch("/api/profile?posters=0", {
          cache: "no-store",
          credentials: "include",
        });
        if (!response.ok) return;
        const payload = await response.json();
        const analytics = buildAnalyticsFromPrivateProfile(payload);
        if (!cancelled && analytics) setPrivateAnalytics(analytics);
      } catch {
        // Las gráficas permanecen disponibles cuando la API pública ya trae
        // analytics; este fallback no debe degradar la página si falla.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [profile, viewer?.username, refreshToken]);

  const profileFavoriteMovies = useMemo(() => {
    if (Array.isArray(profile?.favoriteMovies)) return profile.favoriteMovies;
    return (profile?.favorites || []).filter((item) => item?.mediaType === "movie");
  }, [profile?.favoriteMovies, profile?.favorites]);
  const profileFavoriteSeries = useMemo(() => {
    if (Array.isArray(profile?.favoriteSeries)) return profile.favoriteSeries;
    return (profile?.favorites || []).filter((item) => item?.mediaType === "tv");
  }, [profile?.favoriteSeries, profile?.favorites]);
  const profileTitleItems = useMemo(
    () => [...profileFavoriteMovies, ...profileFavoriteSeries, ...(profile?.recentWatched || [])],
    [profileFavoriteMovies, profileFavoriteSeries, profile?.recentWatched],
  );
  const viewerTitleStates = useViewerTitleStates(profileTitleItems, Boolean(viewer?.username));

  if (status === "pending") return <ProfilePendingSurface />;

  if (status === "notfound") {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-black px-6 text-center">
        <Users className="h-12 w-12 text-zinc-700" />
        <h1 className="text-2xl font-black text-white">{t("Usuario no encontrado")}</h1>
        <p className="max-w-sm text-sm text-zinc-500">
          {t("No existe ningún miembro con el usuario")}{" "}
          <span className="text-zinc-300">@{username}</span>.
        </p>
        <Link
          href="/members"
          className="mt-2 inline-flex h-11 items-center rounded-full bg-emerald-500 px-6 text-sm font-bold text-black hover:bg-emerald-400"
        >
          {t("Buscar miembros")}
        </Link>
      </div>
    );
  }

  if (status === "error" || !profile) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-black px-6 text-center">
        <h1 className="text-2xl font-black text-white">{t("No se pudo cargar el perfil")}</h1>
        <p className="max-w-sm text-sm text-zinc-500">
          {t("Ha habido un problema temporal. Vuelve a intentarlo en un momento.")}
        </p>
      </div>
    );
  }

  const isSelf = Boolean(
    profile.isSelf || (viewer?.username && viewer.username === profile.user.username),
  );
  const {
    user,
    counts,
    recentWatched,
    pendingPreview,
    followingPreview,
    stats,
    analytics,
    sections,
  } = profile;
  const resolvedAnalytics = analytics || privateAnalytics;
  const monthlyActivity = resolvedAnalytics?.monthlyActivity?.at(-1) || {};
  const thisMonth = resolvedAnalytics?.thisMonth || monthlyActivity;
  // Las dos primeras tarjetas de la cabecera: Películas y Series o, en las
  // secciones, las suyas.
  const sectionCards = profileSectionStatCards(tab, {
    sections,
    stats,
    highlights: profile.sectionHighlights,
  });
  const leadCards = sectionCards
    ? sectionCards.map((card) => ({ ...card, ...SECTION_STAT_ICONS[card.iconKey] }))
    : [
        { iconKey: "films", label: t("Películas"), value: counts.films, icon: Film, colorClass: "text-sky-400" },
        { iconKey: "shows", label: t("Series"), value: stats.completedShows, icon: CheckCircle2, colorClass: "text-violet-400" },
      ];

  const handleProfileTouchStart = (event) => {
    if (window.matchMedia("(min-width: 640px)").matches || event.touches.length !== 1) return;
    const target = event.target;
    // Las filas desplazables y el menú de pestañas consumen su gesto
    // horizontal propio. Fuera de esas zonas el gesto cambia de sección.
    const preservesHorizontalScroll = target instanceof Element && Boolean(
      target.closest("[data-profile-swipe-exempt]"),
    );
    profileSwipe.current = {
      x: event.touches[0].clientX,
      y: event.touches[0].clientY,
      preservesHorizontalScroll,
    };
  };

  const handleProfileTouchEnd = (event) => {
    const gesture = profileSwipe.current;
    profileSwipe.current = null;
    if (!gesture || gesture.preservesHorizontalScroll || event.changedTouches.length !== 1) return;

    const deltaX = event.changedTouches[0].clientX - gesture.x;
    const deltaY = event.changedTouches[0].clientY - gesture.y;
    if (Math.abs(deltaX) < 64 || Math.abs(deltaX) <= Math.abs(deltaY) * 1.25) return;

    const currentIndex = PROFILE_MENU_IDS.indexOf(profileMenuTab(tab));
    const direction = deltaX < 0 ? 1 : -1;
    const nextIndex = Math.min(
      PROFILE_MENU_IDS.length - 1,
      Math.max(0, currentIndex + direction),
    );
    navigateToTab(PROFILE_MENU_IDS[nextIndex]);
  };

  return (
    <div
      className="min-h-screen bg-black text-zinc-100 pb-0 @[1024px]/detail-page:pb-24"
      onTouchStartCapture={handleProfileTouchStart}
      onTouchEndCapture={handleProfileTouchEnd}
      onTouchCancelCapture={() => { profileSwipe.current = null; }}
    >
      {/* Fondo decorativo sutil */}
      <ProfileBackdrop />

      <div
        className={`relative z-10 mx-auto max-w-[1600px] px-4 pb-8 pt-4 transition-[padding] duration-(--sv-header-morph-ms) ease-(--sv-header-morph-easing) motion-reduce:transition-none @[640px]/detail-page:px-6 @[640px]/detail-page:pb-8 @[1024px]/detail-page:px-8 @[1024px]/detail-page:pb-12 ${
          compactHeader ? "@[640px]/detail-page:pt-4" : "@[640px]/detail-page:pt-8 @[1024px]/detail-page:pt-12"
        }`}
        // Márgenes de cabecera y pestañas con la misma curva que el morph.
        style={{ "--sv-header-morph-ms": `${HEADER_MORPH_MS}ms`, "--sv-header-morph-easing": HEADER_MORPH_EASING }}
      >
        {/* ── CABECERA (completa y compacta) ──
            Las dos están montadas y superpuestas: la activa ocupa sitio y la
            otra queda encima, absoluta e invisible. El cambio lo anima
            `morphProfileHeader` (altura de la caja, fundido y viaje de avatar,
            nombre y tarjetas). */}
        <div ref={headerBoxRef} className="relative">
        {/* Compacta (vista neuronal): una fila con avatar, nombre y recuentos. */}
        <div
          ref={compactLayerRef}
          aria-hidden={!compactHeader}
          inert={!compactHeader || undefined}
          // El hueco hasta las pestañas va DENTRO de cada cabecera (padding):
          // así forma parte de la altura que anima el morph.
          className={compactHeader ? "pb-1.5" : "pointer-events-none absolute inset-x-0 top-0 pb-1.5 opacity-0"}
        >
            <div className="flex items-center gap-3 py-1.5">
              <ProfileAvatar user={user} size="h-8 w-8 shrink-0" morph="avatar" />
              {/* El nombre va aparte del @usuario: es lo que viaja desde el
                  título grande (el @usuario solo se funde). */}
              <p className="flex min-w-0 flex-1 items-baseline text-sm font-black tracking-tight text-white @[640px]/detail-page:text-base">
                <span data-header-morph="name" className="min-w-0 truncate">
                  {user.displayName}<span className="text-emerald-400">.</span>
                </span>
                <span className="ml-2 hidden shrink-0 text-xs font-semibold text-zinc-500 @[480px]/detail-page:inline">@{user.username}</span>
                <PlanBadge plan={user.plan} collapse showFree className="ml-2 self-center" />
              </p>
              {/* Las cuatro tarjetas de recuento, en píldoras. */}
              <div className="flex shrink-0 items-center gap-1.5">
                <CompactCount value={counts.films} label={t("Películas")} icon={Film} iconClassName="text-sky-400" morph="stat-0" />
                <CompactCount value={stats.completedShows} label={t("Series")} icon={CheckCircle2} iconClassName="text-violet-400" morph="stat-1" />
                <CompactCount
                  value={counts.following}
                  label={t("Siguiendo")}
                  icon={UserRoundCheck}
                  iconClassName="text-emerald-400"
                  href={`/u/${user.username}/following`}
                  morph="stat-2"
                />
                <CompactCount
                  value={counts.followers}
                  label={t("Seguidores")}
                  icon={Users}
                  iconClassName="text-amber-400"
                  href={`/u/${user.username}/followers`}
                  morph="stat-3"
                />
              </div>
            </div>
        </div>

        {/* Completa. */}
        <div
          ref={fullLayerRef}
          aria-hidden={compactHeader}
          inert={compactHeader || undefined}
          className={`pb-3 @[640px]/detail-page:pb-8 ${compactHeader ? "pointer-events-none absolute inset-x-0 top-0 opacity-0" : ""}`}
        >
        <header className="flex flex-wrap items-center gap-3 @[1024px]/detail-page:flex-nowrap @[1024px]/detail-page:justify-between @[1024px]/detail-page:gap-6">
          <ProfileAvatar user={user} size={`h-16 w-16 shrink-0 @[640px]/detail-page:h-26 @[640px]/detail-page:w-26${enter("sv-section-header-in")}`} morph="avatar" />
          <div className={`min-w-0 flex-1 text-left${enter("sv-section-header-in")}`}>
            <ProfileTitleRow
              profile={profile}
              isSelf={isSelf}
              syncing={syncing}
              onSync={() => setRefreshToken((value) => value + 1)}
              statsRef={statsRef}
              onDenseStatsChange={setDenseStats}
              subtitle={
                /* @usuario y plan bajo el nombre: el @usuario se corta con «…»
                   y la insignia se queda entera. Va dentro de la fila del
                   nombre para que los botones se centren con las dos líneas. */
                <div className="mt-1.5 flex min-w-0 items-center gap-2 @[640px]/detail-page:mt-2">
                  <p className="min-w-0 truncate text-xs font-semibold tracking-tight text-zinc-500 @[640px]/detail-page:text-sm">@{user.username}</p>
                  <PlanBadge plan={user.plan} size="md" showFree snap />
                </div>
              }
            />
            {user.bio && (
              <p className="mt-3 max-w-xl text-sm leading-relaxed text-zinc-400">
                {user.bio}
              </p>
            )}
          </div>

          {/* Contadores */}
          <div
            ref={statsRef}
            data-dense={String(denseStats)}
            className={`order-3 grid w-full grid-cols-4 gap-2 @[640px]/detail-page:gap-3 @[1024px]/detail-page:order-none @[1024px]/detail-page:w-auto @[1024px]/detail-page:pl-4${enter("sv-section-stats-in")}`}>
            {leadCards.map((card, index) => (
              // La clave es la posición: la tarjeta sigue montada y solo se
              // releva lo que muestra.
              <CountStat
                key={index}
                dense={denseStats}
                value={card.value}
                label={card.label}
                shortLabel={card.shortLabel}
                icon={card.icon}
                iconClassName={card.colorClass}
                iconKey={card.iconKey}
                swapGroup={sectionCards ? tab : "resumen"}
                swapIndex={index}
                entranceDelay={isBackNav ? null : PROFILE_STAT_DELAYS_MS[index]}
                morph={`stat-${index}`}
              />
            ))}
            <CountStat
              dense={denseStats}
              value={counts.following}
              label={t("Siguiendo")}
              icon={UserRoundCheck}
              iconClassName="text-emerald-400"
              href={`/u/${user.username}/following`}
              entranceDelay={isBackNav ? null : PROFILE_STAT_DELAYS_MS[2]}
              morph="stat-2"
            />
            <CountStat
              dense={denseStats}
              value={counts.followers}
              label={t("Seguidores")}
              icon={Users}
              iconClassName="text-amber-400"
              href={`/u/${user.username}/followers`}
              entranceDelay={isBackNav ? null : PROFILE_STAT_DELAYS_MS[3]}
              morph="stat-3"
            />
          </div>
        </header>
          </div>
        </div>

        {/* ── BARRA DE PESTAÑAS ── */}
        <div className={enter("sv-section-toolbar-in")} data-profile-tabs-entrance="">
          <ProfileTabs
            tab={tab}
            username={user.username}
            sections={sections}
            onNavigate={navigateToTab}
            routeBase={routeBase}
          />
        </div>

        {contentTab === "level" ? (
          <div className={`${entry} sv-profile-entry--content`}>
            <LevelPanel username={user.username} initialSummary={profile.level} />
          </div>
        ) : contentTab === "statistics" ? (
          <div className={`${entry} sv-profile-entry--content mt-8`}>
            <ProGate feature="stats">
            {/* Fila de vistas previas: el resumen anual (solo en el propio
                perfil) y la vista neuronal. Si el resumen no tiene datos no se
                pinta, y la neuronal ocupa la fila entera. Sin sesión no hay
                fila: el backend no sirve la red a visitantes. */}
            {isSelf || viewer ? (
              <div className="mb-8 flex flex-col gap-6 @[640px]/detail-page:flex-row [&>*]:min-w-0 @[640px]/detail-page:[&>*]:flex-1">
                {isSelf ? (
                  <RecapPreviewCard
                    fill
                    renderHeader={(year) => (
                      <SectionHeader label={t("Tu {year}", { year })} onClick={() => router.push("/recap")} />
                    )}
                  />
                ) : null}
                <section>
                  <SectionHeader
                    label={t("Vista neuronal")}
                    onClick={() => navigateToTab("neuronal")}
                  />
                  <NeuralPreviewCard
                    fill
                    username={user.username}
                    onOpen={() => navigateToTab("neuronal")}
                    onIntent={() => preloadNeuralView(user.username)}
                  />
                </section>
              </div>
            ) : null}
            {resolvedAnalytics ? (
              <DeferChartsContext.Provider value={headerMorphing}>
                <ProfileAnalytics analytics={resolvedAnalytics} />
              </DeferChartsContext.Provider>
            ) : (
              <section className="flex min-h-72 flex-col items-center justify-center rounded-2xl border border-dashed border-white/[0.08] bg-white/[0.02] px-6 text-center">
                <Activity className="h-7 w-7 text-emerald-400/70" />
                <h2 className="mt-4 text-lg font-black text-white">{t("Estadísticas en preparación")}</h2>
                <p className="mt-1 max-w-sm text-sm text-zinc-500">
                  {t("Este miembro todavía no tiene datos suficientes para mostrar sus gráficas.")}
                </p>
              </section>
            )}
            </ProGate>
          </div>
        ) : contentTab === "neuronal" ? (
          <div className={`${entry} sv-profile-entry--content mt-3 @[640px]/detail-page:mt-6`}>
            <ProGate feature="neural">
              <NeuralGraphView
                username={user.username}
                headerCollapsed={neuralHeaderCollapsed}
                headerMorphing={headerMorphing}
                onToggleHeader={() => {
                  const next = !neuralHeaderCollapsed;
                  setNeuralHeaderCollapsed(next);
                  saveNeuralPreferences(viewerId, { headerCollapsed: next });
                }}
              />
            </ProGate>
          </div>
        ) : contentTab !== "profile" ? (
          <div
            className={`${
              // Favoritos, Pendientes y Puntuaciones: barra y tarjetas entran
              // como en las páginas de usuario, sin el fundido del bloque.
              PROFILE_USER_PAGE_ENTRANCE_SECTIONS.has(contentTab) ? "" : `${entry} sv-profile-entry--content `
            }mt-5 @[640px]/detail-page:mt-6`}
          >
            {/* `key={tab}` remonta la sección al cambiar de pestaña: evita un
                render intermedio con el layout nuevo pero los items del layout
                anterior (que no comparten forma de `key`) → aviso de keys. */}
            <ProfileSection
              key={contentTab}
              username={user.username}
              section={contentTab}
              actor={user}
              entrance={isBackNav ? null : contentTab === entryTab ? "page" : "tab"}
            />
          </div>
        ) : (
        <div className="mt-8 grid grid-cols-1 gap-8 @[1280px]/detail-page:grid-cols-[minmax(0,1fr)_360px] @[1536px]/detail-page:grid-cols-[minmax(0,1fr)_400px]">
          {/* ── COLUMNA PRINCIPAL ── */}
          <div className="space-y-10">
            {/* Favoritos curados, separados por tipo para mostrar cinco de cada uno.
                Las tres filas forman UNA cascada: 0-4, 5-9 y 10-14. */}
            <section>
              <SectionHeader label={t("Películas favoritas")} entranceIndex={entranceStart(0)} />
              {profileFavoriteMovies.length ? (
                <ProfilePosterGrid
                  items={profileFavoriteMovies}
                  viewerTitleStates={viewerTitleStates}
                  label={t("Películas favoritas")}
                  prioritizeHorizontalScroll
                  entranceStart={entranceStart(0)}
                  fixedIndicator="favorite"
                  showFixedIndicator={!isSelf}
                />
              ) : (
                <ProfileEmptyNote entranceIndex={entranceStart(0)}>
                  {isSelf
                    ? t("Aún no has elegido películas favoritas. Edítalas en Ajustes.")
                    : t("Este miembro todavía no ha destacado películas favoritas.")}
                </ProfileEmptyNote>
              )}
            </section>

            <section>
              <SectionHeader label={t("Series favoritas")} entranceIndex={entranceStart(5)} />
              {profileFavoriteSeries.length ? (
                <ProfilePosterGrid
                  items={profileFavoriteSeries}
                  viewerTitleStates={viewerTitleStates}
                  label={t("Series favoritas")}
                  prioritizeHorizontalScroll
                  entranceStart={entranceStart(5)}
                  fixedIndicator="favorite"
                  showFixedIndicator={!isSelf}
                />
              ) : (
                <ProfileEmptyNote entranceIndex={entranceStart(5)}>
                  {isSelf
                    ? t("Aún no has elegido series favoritas. Edítalas en Ajustes.")
                    : t("Este miembro todavía no ha destacado series favoritas.")}
                </ProfileEmptyNote>
              )}
            </section>

            {/* Actividad reciente */}
            <section>
              <SectionHeader label={t("Actividad reciente")} entranceIndex={entranceStart(10)} />
              {recentWatched?.length ? (
                <ProfilePosterGrid
                  items={recentWatched}
                  showStars
                  viewerTitleStates={viewerTitleStates}
                  label={t("Actividad reciente")}
                  prioritizeHorizontalScroll
                  entranceStart={entranceStart(10)}
                />
              ) : (
                <ProfileEmptyNote entranceIndex={entranceStart(10)}>{t("Sin actividad reciente.")}</ProfileEmptyNote>
              )}
            </section>
          </div>

          {/* ── COLUMNA LATERAL ── */}
          <aside className={`space-y-8${enter("sv-profile-aside-in")} @[1280px]/detail-page:sticky @[1280px]/detail-page:top-24 @[1280px]/detail-page:self-start`}>
            {/* Nivel y experiencia: encabeza el lateral, antes del resumen del mes */}
            <ProfileLevelSidebar
              level={profile.level}
              username={user.username}
              routeBase={routeBase}
              onNavigate={navigateToTab}
            />

            {/* Vista previa del resumen anual: solo en el propio perfil (sus
                datos son privados). Rota sola y abre /recap. */}
            {isSelf ? (
              <RecapPreviewCard
                renderHeader={(year) => (
                  <SectionHeader label={t("Tu {year}", { year })} onClick={() => router.push("/recap")} />
                )}
              />
            ) : null}

            <ActivitySidebarPreview
              username={user.username}
              onOpen={() => navigateToTab("activity")}
              isSelf={isSelf}
            />

            {/* Resumen del mes actual */}
            <section>
              <SectionHeader
                label={t("Este mes")}
                onClick={() => navigateToTab("statistics")}
              />
              <dl className="grid grid-cols-4 gap-2">
                <StatCell value={thisMonth.movies || 0} label={t("Películas")} />
                <StatCell value={thisMonth.episodes || 0} label={t("Episodios")} />
                <StatCell value={thisMonth.total || 0} label={t("Visionados")} />
                <StatCell value={formatProfileTime(thisMonth.minutes)} label={t("Tiempo visto")} />
              </dl>
            </section>

            <section>
              <SectionHeader
                label={t("Puntuaciones")}
                onClick={() => navigateToTab("ratings")}
              />
              {stats.totalRatings > 0 ? (
                <StarRatingHistogram histogram={stats.ratingHistogram} />
              ) : (
                <button
                  type="button"
                  onClick={() => navigateToTab("ratings")}
                  className="flex h-20 w-full items-center justify-center rounded-2xl border border-dashed border-white/[0.08] px-4 text-center text-xs font-semibold text-zinc-500 transition-colors hover:border-emerald-400/35 hover:text-emerald-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70"
                >
                  {t("Aún no hay puntuaciones.")}
                </button>
              )}
            </section>

            <PendingPreview username={user.username} items={pendingPreview} onOpen={() => navigateToTab("watchlist")} />

            {/* Siguiendo (avatares) */}
            {followingPreview?.length > 0 && (
              <section>
                <SectionHeader
                  label={t("Siguiendo")}
                  onClick={() => navigateToTab("social")}
                />
                <div className="flex flex-wrap gap-2">
                  {followingPreview.map((f) => (
                    <Link
                      key={f.username}
                      href={`/u/${f.username}`}
                      className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-full bg-neutral-800 text-sm font-black text-white transition-transform hover:scale-110 shadow-sm"
                    >
                      <Avatar
                        src={f.avatarUrl}
                        name={f.displayName || f.username}
                        loading="lazy"
                      />
                    </Link>
                  ))}
                </div>
              </section>
            )}
          </aside>
        </div>
        )}
      </div>
    </div>
  );
}

// Subrayado de la pestaña activa, dibujado en el ::after de la caja que mueve
// useSlidingSectionIndicator (misma caja que la pestaña).
const PROFILE_TAB_UNDERLINE =
  "after:absolute after:inset-x-2 after:-bottom-px after:h-0.5 after:rounded-full after:bg-emerald-400 after:content-['']";

// Barra de pestañas del perfil. "Perfil" = resumen; el resto carga su sección
// bajo demanda. El conteo solo se ve desde 640 px de contenedor (no en móvil).
// Allí cada pestaña mide un cuarto del menú: siempre se ven cuatro enteras.
function ProfileTabs({ tab, username, sections, onNavigate, routeBase }) {
  const { t } = useLanguage();
  const navRef = useRef(null);
  const items = [
    { id: "profile", label: t("Perfil") },
    { id: "level", label: t("Nivel") },
    { id: "statistics", label: t("Estadísticas") },
    { id: "activity", label: t("Actividad"), count: sections?.activity },
    { id: "watched", label: t("Diario"), count: sections?.watched },
    { id: "reviews", label: t("Reseñas"), count: sections?.reviews },
    { id: "favorites", label: t("Favoritos"), count: sections?.favorites },
    { id: "watchlist", label: t("Pendientes"), count: sections?.watchlist },
    { id: "ratings", label: t("Puntuaciones"), count: sections?.ratings },
    { id: "lists", label: t("Listas"), count: sections?.lists },
    { id: "social", label: t("Social") },
  ];
  // El subrayado de la pestaña activa se desliza de una a otra, como el del
  // menú Detalles · Producción · Sinopsis de la ficha. Vive dentro del nav con
  // scroll horizontal (se mide por offsetLeft), así que acompaña al scroll.
  const menuTab = profileMenuTab(tab);
  const { ready: indicatorReady, indicator } = useSlidingSectionIndicator({
    navRef,
    activeKey: menuTab,
    groupId: "profile-tabs",
    className: PROFILE_TAB_UNDERLINE,
    // Subrayado fino: el ancho se anima con scaleX en el compositor y no se
    // frena mientras se monta la sección nueva.
    compositorWidth: true,
  });

  useEffect(() => {
    const activeTab = navRef.current?.querySelector("[data-profile-tab-active='true']");
    if (!activeTab) return;
    activeTab.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      block: "nearest",
      inline: "center",
    });
  }, [menuTab]);

  return (
    <nav
      ref={navRef}
      data-profile-horizontal-scroll
      data-profile-swipe-exempt
      data-mobile-page-swipe-ignore
      aria-label={t("Secciones del perfil")}
      // Sin margen superior: el hueco con la cabecera es el padding inferior
      // de cada cabecera (con la compacta, igual al hueco de encima para que
      // la fila quede centrada entre la barra de navegación y las pestañas).
      className="relative flex gap-1 overflow-x-auto border-b border-white/10 pb-px snap-x snap-proximity overscroll-x-contain [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
    >
      {indicator}
      {items.map((it) => {
        const active = menuTab === it.id;
        const handleNavigate = (event) => {
          // Se conservan los modificadores del enlace para abrir en otra
          // pestaña o copiar la URL. Para la navegación normal adelantamos el
          // estado local antes de que llegue el primer RSC de la ruta hija.
          // `tab`, no `active`: en la vista neuronal «Stats» va marcada y
          // aun así lleva a las estadísticas.
          if (
            tab === it.id ||
            event.defaultPrevented ||
            event.button !== 0 ||
            event.metaKey ||
            event.ctrlKey ||
            event.shiftKey ||
            event.altKey
          ) return;
          event.preventDefault();
          onNavigate?.(it.id);
        };
        return (
          <Link
            key={it.id}
            href={profileTabHref(username, it.id, routeBase)}
            scroll={false}
            onClick={handleNavigate}
            data-offline-local-nav="true"
            data-profile-tab-active={active || undefined}
            data-section-key={it.id}
            className={`relative z-10 flex w-[calc((100%_-_0.75rem)_/_4)] shrink-0 snap-start items-center justify-center overflow-hidden whitespace-nowrap @[640px]/detail-page:overflow-visible px-0 py-2.5 text-[clamp(0.625rem,2.7vw,0.6875rem)] font-bold uppercase tracking-normal transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-400/70 @[640px]/detail-page:w-auto @[640px]/detail-page:justify-start @[640px]/detail-page:px-3.5 @[640px]/detail-page:text-xs @[640px]/detail-page:tracking-widest ${
              active ? "text-white" : "text-zinc-500 hover:text-zinc-300"
            }`}
          >
            <span>{it.label}</span>
            {typeof it.count === "number" && (
              <CountBadge tone={active ? "active" : "glass"} className="@max-[640px]/detail-page:hidden @[640px]/detail-page:ml-1.5">
                {it.count}
              </CountBadge>
            )}
            {/* Hasta medir (HTML del servidor, primer render) la pestaña
                activa pinta su propio subrayado. */}
            {active && !indicatorReady && (
              <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-emerald-400" />
            )}
          </Link>
        );
      })}
    </nav>
  );
}

// Bloque de nivel de la columna lateral. Vive aquí, junto a StatCell, porque es
// composición propia del perfil: la insignia y la barra son los componentes
// compartidos de components/level. Sigue el acabado discreto del resto del
// lateral (zinc-900/40), no el degradado de la cabecera.
function ProfileLevelSidebar({ level, username, routeBase, onNavigate }) {
  const { t } = useLanguage();
  if (!level) return null;

  const goToLevel = (event) => {
    // Se conservan los modificadores para abrir en otra pestaña o copiar la URL.
    if (event.defaultPrevented || event.button !== 0 || event.metaKey
      || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onNavigate?.("level");
  };

  const totalAchievements = Number(level.achievementsTotal) || 0;
  const streak = Number(level.streak) || 0;

  return (
    <section>
      <SectionHeader label={t("Nivel")} onClick={() => onNavigate?.("level")} />
      <Link
        href={profileTabHref(username, "level", routeBase)}
        scroll={false}
        onClick={goToLevel}
        data-offline-local-nav="true"
        className="block rounded-2xl bg-zinc-900/40 px-3.5 py-3 shadow-sm transition-colors hover:bg-zinc-900/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70"
        title={t("Nivel {level} · {value}", { level: level.level, value: level.tier?.name ? t(level.tier.name) : "" })}
      >
        {/* Compacto: insignia y rango a la izquierda, la XP actual a la derecha
            en la misma fila; debajo la barra y, al final, los logros. */}
        <div className="flex items-center justify-between gap-3">
          <LevelBadge level={level.level} tier={level.tier} size="md" showTierName />
          <div className="min-w-0 text-right">
            <p className="text-lg font-black leading-none tabular-nums tracking-tight text-white">
              {formatXp(level.xp)} <span className="text-[11px] font-bold text-zinc-400">{t("XP")}</span>
            </p>
            <p className="mt-1 text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              {level.isMax ? t("Nivel máximo") : t("{value} para el {value2}", { value: formatXp(level.xpToNextLevel), value2: Number(level.level) + 1 })}
            </p>
          </div>
        </div>
        <LevelProgress
          className="mt-2.5"
          level={level.level}
          tier={level.tier}
          progress={level}
          xp={level.xp}
          showLabels={false}
          barClassName="h-1.5"
        />
        {totalAchievements > 0 && (
          <p className="mt-2 text-[10px] font-bold uppercase tracking-wider text-zinc-500">
            {t("{achievementsUnlocked} de {totalAchievements} logros", { achievementsUnlocked: level.achievementsUnlocked, totalAchievements })}{streak > 0 && (" " + t("· racha de {streak} d", { streak }))}
          </p>
        )}
      </Link>
    </section>
  );
}

function StatCell({ value, label }) {
  return (
    <div className="min-w-0 rounded-xl bg-zinc-900/40 px-1.5 py-2.5 text-center shadow-sm @[640px]/detail-page:px-2">
      <span className="block text-base font-black leading-none text-white @[640px]/detail-page:text-lg">{value ?? 0}</span>
      <span className="mt-1 block text-[8px] font-bold uppercase leading-3 tracking-[0.08em] text-zinc-500 @[640px]/detail-page:text-[9px]">
        {label}
      </span>
    </div>
  );
}

function formatProfileTime(minutes) {
  const value = Math.max(0, Number(minutes || 0));
  if (value < 60) return `${value} min`;
  return `${Math.floor(value / 60)} h`;
}

function AnalyticsCard({ title, icon: Icon, iconClassName = "text-emerald-400", children, className = "" }) {
  return (
    <section
      className={`min-w-0 ${LIST_ROW_SURFACE} p-4 @[640px]/detail-page:p-5 ${className}`}
    >
      <div className="mb-3 flex items-center gap-2.5">
        {/* El icono va SUELTO: sin pastilla de fondo ni borde. Antes vivía dentro
            de un cuadro de 32px con `bg-white/[0.045]`, que competía con la
            tarjeta (que ya tiene su propio fondo) y encajonaba el icono. Al
            quitarlo se sube el tamaño de 16 a 20px para que no quede escuálido,
            y el hueco pasa de `gap-3` a `gap-2.5` porque la caja ya no aporta
            aire lateral. */}
        {Icon && (
          <Icon className={`h-5 w-5 shrink-0 ${iconClassName}`} aria-hidden="true" />
        )}
        {/* Misma tipografía que las cabeceras de sección del Perfil
            (`SectionHeader`) y del panel de Nivel: versalita en mayúsculas,
            `text-xs`, `font-bold`, `tracking-widest` y `text-zinc-400`. Antes
            era `text-sm font-black text-white`, que no se parecía a ninguna
            otra cabecera de la página.

            El `top-px` es una corrección ÓPTICA, no un capricho: `items-center`
            centra la CAJA DE LÍNEA (16px), pero un texto en mayúsculas no ocupa
            los 4px de descendente que esa caja reserva, así que su mancha queda
            alta. Medido con PT Sans 700 a 12px: la banda de mayúsculas caía 1px
            por encima del centro de tinta del icono en las seis tarjetas.
            Bajarla 1px las alinea (comprobado: desviación 0,00px). */}
        <h2 className="relative top-px min-w-0 text-xs font-bold uppercase tracking-widest text-zinc-400">
          {title}
        </h2>
      </div>
      {children}
    </section>
  );
}

function ProfileAnalytics({ analytics }) {
  const { t } = useLanguage();
  const hasActivity = analytics.monthlyActivity?.some((item) => item.total > 0);
  return (
    <section className="space-y-4">
      <div className="grid min-w-0 gap-4 @[1280px]/detail-page:grid-cols-12">
        <AnalyticsCard
          title={t("Actividad mensual")}
          icon={Activity}
          iconClassName="text-indigo-400"
          className="@[1280px]/detail-page:col-span-6"
        >
          {hasActivity ? (
            <MonthlyActivityChart data={analytics.monthlyActivity} />
          ) : (
            <EmptyChart message={t("Aún no hay actividad para representar.")} />
          )}
        </AnalyticsCard>
        <AnalyticsCard
          title={t("Tiempo de visionado")}
          icon={PieChart}
          iconClassName="text-violet-400"
          className="@[1280px]/detail-page:col-span-3"
        >
          {analytics.totalMinutes > 0 ? (
            <TimeDistributionChart
              data={analytics.timeDistribution || []}
              formattedTotalTime={analytics.formattedTotalTime || "0h 0m"}
            />
          ) : (
            <EmptyChart message={t("Aún no hay tiempo de visionado registrado.")} />
          )}
        </AnalyticsCard>
        <aside
          aria-label={t("Resumen de hábitos")}
          className="grid min-w-0 grid-cols-3 gap-2 @[640px]/detail-page:grid-cols-2 @[1280px]/detail-page:col-span-3"
        >
          <HabitMetrics insights={analytics.insights} />
        </aside>
      </div>
      <div className="grid min-w-0 gap-4 @[768px]/detail-page:grid-cols-2">
        <AnalyticsCard title={t("Hora del día")} icon={Clock3} iconClassName="text-pink-400">
          {hasActivity ? <HourOfDayChart data={analytics.hourOfDay || []} /> : <EmptyChart />}
        </AnalyticsCard>
        <AnalyticsCard title={t("Día de la semana")} icon={CalendarDays} iconClassName="text-cyan-400">
          {hasActivity ? <DayOfWeekChart data={analytics.dayOfWeek || []} /> : <EmptyChart />}
        </AnalyticsCard>
        <AnalyticsCard title={t("Gustos por género")} icon={Target} iconClassName="text-lime-400">
          {analytics.genres?.length ? <GenreRadarChart data={analytics.genres} /> : <EmptyChart />}
        </AnalyticsCard>
        <AnalyticsCard title={t("Puntuaciones")} icon={Star} iconClassName="text-amber-400">
          {analytics.ratings?.length ? <RatingsBarChart data={analytics.ratings} /> : <EmptyChart />}
        </AnalyticsCard>
      </div>
    </section>
  );
}

function EmptyChart({ message = tr("Todavía no hay datos suficientes.") }) {
  useLanguage();
  return (
    <div className="flex h-[280px] items-center justify-center rounded-xl border border-dashed border-white/[0.08] px-6 text-center text-sm text-zinc-600">
      {tr(message)}
    </div>
  );
}

function HabitMetrics({ insights = {} }) {
  const { t } = useLanguage();
  const items = [
    { icon: Flame, label: t("Racha actual"), value: t("{value} días", { value: insights.currentStreak || 0 }), tone: "orange" },
    { icon: Award, label: t("Mejor racha"), value: t("{value} días", { value: insights.bestStreak || 0 }), tone: "rose" },
    { icon: Star, label: t("Nota media"), value: insights.averageRating != null ? insights.averageRating.toFixed(1) : "—", tone: "amber" },
    // Mismo arreglo que el radar de "Gustos por género": este nombre sale
    // agregado del backend tal cual lo da TMDb, que deja sin traducir los
    // géneros combinados de TV.
    { icon: Activity, label: t("Género top"), value: translateGenreName(insights.topGenre?.name) || "—", tone: "emerald" },
    { icon: CalendarDays, label: t("Día favorito"), value: insights.topDay?.name || "—", tone: "sky" },
    { icon: Clock3, label: t("Hora punta"), value: insights.peakHour?.name || "—", tone: "violet" },
  ];

  return items.map(({ icon, label, value, tone }) => (
    <HabitMetric key={label} icon={icon} label={label} value={value} tone={tone} />
  ));
}

function HabitMetric({ icon: Icon, label, value, tone = "emerald" }) {
  const toneClass = {
    amber: "text-amber-400",
    emerald: "text-emerald-400",
    orange: "text-orange-400",
    rose: "text-rose-400",
    sky: "text-sky-400",
    violet: "text-violet-400",
  }[tone] || "text-emerald-400";

  return (
    <div
      className={`relative flex min-w-0 flex-col items-center justify-center overflow-hidden ${LIST_ROW_SURFACE} px-2 py-2.5 text-center`}
      aria-label={`${label}: ${value}`}
    >
      <span className={`relative z-10 mb-1 inline-flex h-6 w-6 items-center justify-center drop-shadow-[0_0_5px_currentColor] ${toneClass}`}>
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>
      <span className="relative z-10 block max-w-full truncate text-base font-black tracking-tight text-white drop-shadow-md @[640px]/detail-page:text-lg">
        {value}
      </span>
      <span className="relative z-10 mt-0.5 block max-w-full truncate text-[8px] font-bold uppercase tracking-wider text-zinc-300 @[640px]/detail-page:text-[9px]">
        {label}
      </span>
    </div>
  );
}
