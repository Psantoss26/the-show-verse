"use client";

// Vistas laterales de las secciones de DetailsClient: al pulsar el título de
// una sección se abre su contenido COMPLETO en una lista (SectionSheet).
//
// Qué sección está abierta vive en un `valueStore` (lib/details/valueStore),
// no en el estado de DetailsClient: abrir o cerrar un panel solo re-renderiza
// este anfitrión, no la ficha entera (cada render de la ficha cuesta y a mitad
// de una animación la deja a tirones). Los datos llegan como props desde la
// ficha, que ya los tiene cargados; el equipo técnico y las notas de IMDb de
// recomendaciones se piden aquí al abrir su vista, con caché compartida.

import { memo, startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  Bookmark,
  Check,
  ChevronDown,
  ArrowUpRight,
  ArrowUpDown,
  ExternalLink,
  Heart,
  Languages,
  Image as ImageIcon,
  Layers,
  ListVideo,
  Loader2,
  MessageSquare,
  MonitorPlay,
  Music2,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Trophy,
  Users,
} from "lucide-react";
import OptimizedImage from "@/components/ui/OptimizedImage";
import { COMMENT_TABS, DEFAULT_COMMENT_TAB, normalizeCommentFilters } from "@/lib/details/commentFilters";
import { tmdbSrcSet } from "@/lib/tmdb/imageSrcSet";
import {
  animateArtworkRowHeight,
  artworkImagesReady,
  fadeOutArtworkRow,
  playArtworkRowEntrance,
  preloadArtworkImages,
} from "@/lib/details/artworkRowTransition";
import SectionSheet, {
  SHEET_CONTROL,
  SectionSheetEmpty,
  SectionSheetGroupTitle,
  SectionSheetPresence,
  useSheetPresence,
} from "./SectionSheet";
import { ListRow, PersonRow, TitleRow, TrackRow, VideoRow } from "./SectionSheetRows";
import { AwardRow } from "@/components/details/AwardCard";
import SeasonCard from "@/components/details/SeasonCard";
import TraktCommentCard from "@/components/details/TraktCommentCard";
import { buildCrewGroups, crewRoleLabel } from "@/lib/details/sectionSheetData";
import { videoTypeOptions } from "@/lib/details/videos";
import { DropdownItem, InlineDropdown } from "@/components/details/CreditFilterControls";
import MobileOptionsSheet, { SheetAction, SheetOptionGroup } from "@/components/ui/MobileOptionsSheet";
import useImdbScoreLoader from "@/hooks/useImdbScoreLoader";
import useStagedCount from "@/hooks/useStagedCount";
import useArtworkVoteCounts from "@/lib/hooks/useArtworkVoteCounts";
import { getScoreItemKey, readScoreCache } from "@/lib/userLists/listScoreCache";
import { useLanguage } from "@/lib/language/LanguageProvider";
import { activeLocale, tr } from "@/lib/language/activeLanguage";

const SECTIONS = {
  cast: { get title() { return tr("Reparto"); }, icon: Users },
  recs: { get title() { return tr("Recomendaciones"); }, icon: MonitorPlay },
  collection: { get title() { return tr("Colección"); }, icon: Layers },
  awards: { get title() { return tr("Premios"); }, icon: Trophy },
  images: { get title() { return tr("Portadas y fondos"); }, icon: ImageIcon },
  videos: { get title() { return tr("Tráiler y vídeos"); }, icon: MonitorPlay },
  soundtrack: { get title() { return tr("Soundtrack y música"); }, icon: Music2 },
  sentiment: { get title() { return tr("Análisis de sentimientos"); }, icon: Sparkles },
  seasons: { get title() { return tr("Temporadas"); }, icon: Layers },
  comments: { get title() { return tr("Comentarios"); }, icon: MessageSquare },
  lists: { get title() { return tr("Listas"); }, icon: ListVideo },
};


function plural(count, one, many, { t, tmdb }) {
  return `${Number(count).toLocaleString(tmdb)} ${t(count === 1 ? one : many)}`;
}

function matches(query, ...values) {
  if (!query) return true;
  const needle = query.toLocaleLowerCase(activeLocale());
  return values.some((value) => String(value || "").toLocaleLowerCase(activeLocale()).includes(needle));
}

const serverSnapshot = () => null;

// Viven en un módulo ligero para abrir vistas sin cargar este (va en diferido).
export { hasSectionSheet, openSectionSheet } from "@/lib/details/sectionSheetIds";

export default function DetailsSectionSheets({ store, data }) {
  useLanguage();
  const openId = useSyncExternalStore(store.subscribe, store.get, serverSnapshot);
  const close = useCallback(() => store.set(null), [store]);
  const { shownId, presence } = useSheetPresence(openId && SECTIONS[openId] ? openId : null);
  if (!shownId) return null;
  // `key`: cada apertura empieza con su pestaña y su búsqueda limpias.
  return (
    <SectionSheetPresence.Provider value={presence}>
      <SheetContent key={shownId} id={shownId} data={data} onClose={close} />
    </SectionSheetPresence.Provider>
  );
}

// `memo`: al cerrar solo cambia la presencia (que lee SectionSheet por
// contexto); sin él, el clic en la X volvía a renderizar toda la lista antes
// de que arrancara la salida.
const SheetContent = memo(function SheetContent({ id, data, onClose }) {
  const { t } = useLanguage();
  const section = SECTIONS[id];
  const meta = useMemo(() => ({ ...section, title: t(section.title) }), [section, t]);
  const [tab, setTab] = useState(null);
  const [query, setQuery] = useState("");
  const props = { data, onClose, tab, setTab, query, setQuery };

  const views = {
    cast: CastSheet,
    recs: RecommendationsSheet,
    collection: CollectionSheet,
    awards: AwardsSheet,
    images: ImagesSheet,
    videos: VideosSheet,
    soundtrack: SoundtrackSheet,
    sentiment: SentimentSheet,
    seasons: SeasonsSheet,
    comments: CommentsSheet,
    lists: ListsSheet,
  };
  const View = views[id];
  return <View meta={meta} {...props} />;
});

// ─── Reparto y equipo ──────────────────────────────────────────────────────

function useCrew({ type, tmdbId, enabled, creators }) {
  const { tmdb } = useLanguage();
  const [state, setState] = useState({ loading: false, groups: null, error: false });
  const loaded = state.groups != null;
  useEffect(() => {
    // Solo la primera vez que se abre la pestaña. Depende de `loaded` y no de
    // `loading`: si no, marcar la carga re-ejecutaba el efecto y su limpieza
    // cancelaba la propia petición.
    if (!enabled || loaded) return undefined;
    const key = process.env.NEXT_PUBLIC_TMDB_API_KEY;
    if (!key || !tmdbId) {
      setState({ loading: false, groups: buildCrewGroups([], { creators }), error: true });
      return undefined;
    }
    const controller = new AbortController();
    setState((prev) => ({ ...prev, loading: true }));
    const path = type === "tv" ? `tv/${tmdbId}/aggregate_credits` : `movie/${tmdbId}/credits`;
    fetch(`https://api.themoviedb.org/3/${path}?api_key=${key}&language=${tmdb}`, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => setState({ loading: false, groups: buildCrewGroups(json?.crew, { creators }), error: !json }))
      .catch((error) => {
        if (error?.name !== "AbortError") setState({ loading: false, groups: buildCrewGroups([], { creators }), error: true });
      });
    return () => controller.abort();
    // `creators` se lee al cargar: llegan con la ficha, antes de abrir el panel.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, loaded, tmdb, tmdbId, type]);
  return state;
}

function CastSheet({ meta, data, onClose, tab, setTab, query, setQuery }) {
  const locale = useLanguage();
  const { t, lang } = locale;
  const activeTab = tab || "cast";
  const cast = Array.isArray(data.cast) ? data.cast : [];
  const crew = useCrew({ type: data.type, tmdbId: data.tmdbId, enabled: activeTab === "crew", creators: data.creators });
  const filteredCast = cast.filter((person) => matches(query, person.name, person.character));
  const shownCount = useStagedCount(filteredCast.length);
  const crewGroups = (crew.groups || [])
    .map((group) => ({
      ...group,
      people: group.people.filter((person) => matches(query, person.name, ...person.jobs.map((job) => job.job))),
    }))
    .filter((group) => group.people.length);

  return (
    <SectionSheet
      open
      onClose={onClose}
      title={meta.title}
      icon={meta.icon}
      subtitle={activeTab === "cast" ? plural(cast.length, "persona", "personas", locale) : t("Equipo técnico")}
      tabs={[
        { id: "cast", label: t("Reparto"), count: cast.length },
        { id: "crew", label: t("Equipo") },
      ]}
      activeTab={activeTab}
      onTabChange={setTab}
      search={{ value: query, onChange: setQuery, placeholder: t("Buscar nombre, personaje o trabajo…") }}
    >
      {activeTab === "cast" ? (
        filteredCast.length ? (
          <ul className="space-y-2">
            {filteredCast.slice(0, shownCount).map((person) => (
              <li key={person.id}>
                <PersonRow
                  person={person}
                  role={person.character}
                  episodes={data.type === "tv" ? person.total_episode_count || null : null}
                />
              </li>
            ))}
          </ul>
        ) : (
          <SectionSheetEmpty>{query ? t("Nadie coincide con la búsqueda.") : t("No hay reparto disponible.")}</SectionSheetEmpty>
        )
      ) : crew.loading || crew.groups == null ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-zinc-500" aria-label={t("Cargando equipo")} />
        </div>
      ) : crewGroups.length ? (
        crewGroups.map((group) => (
          <section key={group.department} className="mt-7 first:mt-0">
            <SectionSheetGroupTitle title={t(group.label)} count={group.people.length} />
            <ul className="space-y-2">
              {group.people.map((person) => (
                <li key={`${group.department}-${person.id}`}>
                  <PersonRow
                    person={person}
                    role={person.jobs.map((job) => crewRoleLabel(job.job, lang)).join(", ")}
                    episodes={data.type === "tv" ? person.episodes || null : null}
                  />
                </li>
              ))}
            </ul>
          </section>
        ))
      ) : (
        <SectionSheetEmpty>
          {crew.error ? t("No se pudo cargar el equipo.") : query ? t("Nadie coincide con la búsqueda.") : t("No hay equipo disponible.")}
        </SectionSheetEmpty>
      )}
    </SectionSheet>
  );
}

// ─── Títulos: recomendaciones y colección ─────────────────────────────────

function RecommendationsSheet({ meta, data, onClose, query, setQuery }) {
  const locale = useLanguage();
  const { t } = locale;
  const items = useMemo(
    () => (Array.isArray(data.recommendations) ? data.recommendations : []).map((item) => ({
      ...item,
      media_type: item.media_type || data.type,
    })),
    [data.recommendations, data.type],
  );
  const [imdbScores, setImdbScores] = useState(() => readScoreCache("imdb"));
  const [imdbLoading, setImdbLoading] = useState(true);
  useImdbScoreLoader({
    items,
    enabled: true,
    frozen: false,
    setImdbScores,
    setLoading: setImdbLoading,
    batchSize: 6,
    parallelBatches: 2,
  });
  const filtered = items.filter((item) => matches(query, item.title, item.name));
  const shownCount = useStagedCount(filtered.length);
  return (
    <SectionSheet
      open
      onClose={onClose}
      title={meta.title}
      icon={meta.icon}
      subtitle={plural(items.length, tr("título"), tr("títulos"), locale)}
      search={items.length > 8 ? { value: query, onChange: setQuery, placeholder: t("Buscar título…") } : null}
    >
      {/* Orden aún sin decidir (usePersonalOrder): no enseñar uno que cambie. */}
      {data.recommendationsPending ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-zinc-500" aria-label={t("Cargando…")} />
        </div>
      ) : filtered.length ? (
        <ul className="space-y-2">
          {filtered.slice(0, shownCount).map((item) => (
            <li key={`${item.media_type || data.type}-${item.id}`}>
              <TitleRow
                item={item}
                mediaType={item.media_type}
                onOpenTitle={data.onOpenTitle}
                showImdb
                imdbRating={imdbScores.get(getScoreItemKey(item))}
                imdbLoading={imdbLoading && !imdbScores.has(getScoreItemKey(item))}
                posterLoading={Boolean(item._englishPosterPending)}
                showTitleMeta
              />
            </li>
          ))}
        </ul>
      ) : (
        <SectionSheetEmpty>{query ? t("Ningún título coincide.") : t("No hay recomendaciones.")}</SectionSheetEmpty>
      )}
    </SectionSheet>
  );
}

function CollectionSheet({ meta, data, onClose }) {
  const locale = useLanguage();
  const { t } = locale;
  const collection = data.collection || {};
  const items = useMemo(
    () => (Array.isArray(collection.items) ? collection.items : []).map((item) => ({
      ...item,
      media_type: "movie",
    })),
    [collection.items],
  );
  const [imdbScores, setImdbScores] = useState(() => readScoreCache("imdb"));
  const [imdbLoading, setImdbLoading] = useState(true);
  useImdbScoreLoader({
    items,
    enabled: true,
    frozen: false,
    setImdbScores,
    setLoading: setImdbLoading,
    batchSize: 6,
    parallelBatches: 2,
  });
  const shownCount = useStagedCount(items.length);
  return (
    <SectionSheet
      open
      onClose={onClose}
      title={(collection.name || "").replace(/\s*[-–—]\s*(colecci[oó]n|collection)\s*$/i, "").trim() || meta.title}
      icon={meta.icon}
      subtitle={plural(items.length, tr("película"), tr("películas"), locale)}
      headerAction={
        collection.id ? (
          // El mismo botón que el de cerrar del panel (SectionSheet): mismo
          // círculo, fondo y estados; el nombre va de tooltip.
          <Link
            href={`/lists/collection/${collection.id}`}
            aria-label={t("Abrir colección completa")}
            title={t("Abrir colección")}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/5 text-white/70 transition hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-400"
          >
            <ArrowUpRight className="h-5 w-5" aria-hidden="true" />
          </Link>
        ) : null
      }
    >
      {items.length ? (
        <ul className="space-y-2">
          {items.slice(0, shownCount).map((item) => (
            <li key={item.id}>
              <TitleRow
                item={item}
                mediaType="movie"
                onOpenTitle={data.onOpenTitle}
                showImdb
                imdbRating={imdbScores.get(getScoreItemKey(item))}
                imdbLoading={imdbLoading && !imdbScores.has(getScoreItemKey(item))}
                posterLoading={Boolean(item._englishPosterPending)}
                showTitleMeta
              />
            </li>
          ))}
        </ul>
      ) : (
        <SectionSheetEmpty>{t("No hay películas en la colección.")}</SectionSheetEmpty>
      )}
    </SectionSheet>
  );
}

// ─── Premios ───────────────────────────────────────────────────────────────

function AwardsSheet({ meta, data, onClose, tab, setTab }) {
  const locale = useLanguage();
  const { t } = locale;
  const items = Array.isArray(data.awards) ? data.awards : [];
  const winners = items.filter((item) => item?.result === "winner");
  const nominees = items.filter((item) => item?.result === "nominee");
  const tabs =
    winners.length && nominees.length
      ? [
          { id: "all", label: t("Todos"), count: items.length },
          { id: "winner", label: t("Ganados"), count: winners.length },
          { id: "nominee", label: t("Nominaciones"), count: nominees.length },
        ]
      : null;
  const activeTab = tab || "all";
  const visible = activeTab === "winner" ? winners : activeTab === "nominee" ? nominees : items;
  const shownCount = useStagedCount(visible.length);
  return (
    <SectionSheet
      open
      onClose={onClose}
      title={meta.title}
      icon={meta.icon}
      subtitle={`${plural(winners.length, "premio", "premios", locale)} · ${plural(nominees.length, tr("nominación"), "nominaciones", locale)}`}
      tabs={tabs}
      activeTab={activeTab}
      onTabChange={setTab}
    >
      {visible.length ? (
        <ul className="space-y-2">
          {visible.slice(0, shownCount).map((item) => (
            <li key={item.id}>
              <AwardRow item={item} />
            </li>
          ))}
        </ul>
      ) : (
        <SectionSheetEmpty>{t("No hay premios registrados.")}</SectionSheetEmpty>
      )}
    </SectionSheet>
  );
}

// ─── Portadas y fondos ────────────────────────────────────────────────────

// Orden y filtro de idioma de «Portadas y fondos».
const IMAGE_SORTS = [
  { id: "default", get label() { return tr("Por defecto"); } },
  { id: "res_desc", get label() { return tr("Mayor resolución"); } },
  { id: "res_asc", get label() { return tr("Menor resolución"); } },
];
// Imágenes sin idioma (sin texto): TMDb las marca con null, "" o "xx".
const NO_LANGUAGE = "none";
const imageLanguage = (image) => {
  const code = String(image?.iso_639_1 || "").toLowerCase();
  return code && code !== "xx" ? code : NO_LANGUAGE;
};
const imagePixels = (image) => (Number(image?.width) || 0) * (Number(image?.height) || 0);
const languageNames = new Map();
function languageLabel(code, { t, lang }) {
  if (code === NO_LANGUAGE) return t("Sin idioma");
  try {
    if (!languageNames.has(lang)) languageNames.set(lang, new Intl.DisplayNames([lang], { type: "language" }));
    const name = languageNames.get(lang).of(code);
    return name ? name.charAt(0).toLocaleUpperCase(activeLocale()) + name.slice(1) : code.toUpperCase();
  } catch {
    return code.toUpperCase();
  }
}

// Idioma con el que abre una pestaña. «Portada» en el móvil trae también las
// portadas con idioma y abre en «Sin idioma» (`defaultLanguage`), salvo que la
// elegida tenga idioma: entonces en el suyo, para que se vea marcada. El
// resto, en «Todos».
function defaultTabLanguage(tab) {
  if (!tab?.defaultLanguage) return "all";
  const active = tab.activePath ? tab.images?.find((image) => image.file_path === tab.activePath) : null;
  return active ? imageLanguage(active) : tab.defaultLanguage;
}

// `src`, `srcSet` y `sizes` de una tarjeta de la cuadrícula: los mismos en la
// tarjeta y en su precarga (ver `artworkRowTransition`).
function sheetCardImage(image, { isPoster, isLogo }) {
  return {
    src: `https://image.tmdb.org/t/p/${isPoster ? "w342" : isLogo ? "w500" : "w780"}${image.file_path}`,
    srcSet: isLogo ? undefined : tmdbSrcSet(image.file_path, isPoster ? "poster" : "backdrop"),
    sizes: isPoster ? "(min-width: 640px) 250px, 48vw" : "(min-width: 640px) 400px, 75vw",
  };
}
// Tarjetas que se esperan antes de cambiar de cuadrícula: la primera pantalla
// de un teléfono alto (5 filas de 3 pósters u 8 de 2 apaisadas) y la que asoma.
const SHEET_PRELOAD_COUNT = 18;

// Insignias de las tarjetas de «Portadas y fondos»: píldoras pequeñas, casi
// opacas y sin borde. Sin `backdrop-blur`: una capa
// con desenfoque por tarjeta hacía parpadear las portadas en el móvil al mover
// la galería.
const IMAGE_CARD_CHIP =
  "pointer-events-auto inline-flex h-5 items-center gap-1 rounded-full bg-zinc-950/80 px-1.5 text-[11px] font-bold leading-none tabular-nums text-white shadow-[0_2px_8px_rgba(0,0,0,0.35)] transition";
// Calidad en corto (la escala del filtro de resolución de la ficha): cabe en
// las tarjetas de tres columnas del móvil junto a las selecciones. La medida
// exacta va en el `title` y en la etiqueta accesible.
function imageQualityLabel(image) {
  const long = Math.max(Number(image?.width) || 0, Number(image?.height) || 0);
  if (!long) return null;
  if (long >= 3840) return "4K";
  if (long >= 2560) return "2K";
  if (long >= 1920) return "1080p";
  if (long >= 1280) return "720p";
  return "SD";
}
// En el ordenador, solo al pasar por la tarjeta o al llegar con el teclado.
const IMAGE_CARD_HOVER_ONLY =
  "[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/card:opacity-100 [@media(hover:hover)]:group-focus-within/card:opacity-100";

export function ImagesSheet({ meta, data, onClose, tab, setTab }) {
  const locale = useLanguage();
  const { t } = locale;
  // Pestañas ya calculadas por la ficha (lib/details/artworkSheetTabs): las
  // mismas que su galería, con la imagen elegida primero.
  const tabs = Array.isArray(data.images?.tabs) ? data.images.tabs : [];
  const onSelect = data.images?.onSelect;
  const onReset = data.images?.onReset;
  // Cuántas veces está elegida cada imagen (`voteTarget`: { type, id } del
  // título, temporada o colección): cada tarjeta enseña las suyas desde 1.
  const voteCounts = useArtworkVoteCounts(data.images?.voteTarget);
  const current = tabs.find((item) => item.id === tab) || tabs[0] || null;
  const currentImages = current?.images;
  const tabImages = useMemo(() => currentImages || [], [currentImages]);
  const isPoster = current?.aspect === "poster";
  const isLogo = current?.aspect === "logo";
  const total = tabs.reduce((sum, item) => sum + item.count, 0);
  // Orden por resolución y filtro por idioma. El idioma depende de la
  // pestaña: al cambiarla vuelve al de esa pestaña (`defaultTabLanguage`).
  // Se guarda junto a la pestaña en la que se eligió; sin elección (o en otra
  // pestaña), el de la pestaña.
  const [sort, setSort] = useState("default");
  const defaultLanguage = defaultTabLanguage(current);
  const [languageChoice, setLanguageChoice] = useState({ tabId: null, value: null });
  const language =
    languageChoice.tabId === current?.id && languageChoice.value != null ? languageChoice.value : defaultLanguage;
  const setLanguage = (value) => setLanguageChoice({ tabId: current?.id ?? null, value });
  const languages = useMemo(() => {
    const counts = new Map();
    tabImages.forEach((image) => {
      const code = imageLanguage(image);
      counts.set(code, (counts.get(code) || 0) + 1);
    });
    // Sin idioma primero; luego por número de imágenes.
    return [...counts.entries()]
      .sort(([a, na], [b, nb]) => (a === NO_LANGUAGE ? -1 : b === NO_LANGUAGE ? 1 : nb - na))
      .map(([code, count]) => ({ code, count, label: languageLabel(code, locale) }));
  }, [tabImages, locale]);
  const images = useMemo(() => {
    const filtered =
      language === "all" ? tabImages : tabImages.filter((image) => imageLanguage(image) === language);
    if (sort === "default") return filtered;
    const direction = sort === "res_asc" ? 1 : -1;
    return [...filtered].sort((a, b) => direction * (imagePixels(a) - imagePixels(b)));
  }, [tabImages, language, sort]);
  const changeTab = (id) => {
    setLanguageChoice({ tabId: null, value: null });
    setTab(id);
  };
  // Al cambiar de tipo de imagen o de idioma, la cuadrícula anterior se queda
  // hasta que la nueva tiene su primera pantalla descargada y decodificada;
  // entonces se apaga y la nueva entra en cascada. Antes se cambiaba al
  // momento y las tarjetas salían en negro hasta pintar su imagen.
  const gridKey = `${current?.id ?? ""}|${language}`;
  const gridRef = useRef(null);
  const [shownGrid, setShownGrid] = useState(() => ({ key: gridKey, images, current }));
  // Sin cuadrícula anterior que mantener (una vista que abre antes de tener
  // las imágenes: editar portada de temporada o colección), la nueva entra
  // directamente, como al abrir «Portadas y fondos» en la ficha.
  if (shownGrid.key !== gridKey && !shownGrid.images.length) {
    setShownGrid({ key: gridKey, images, current });
  }
  const gridStale = shownGrid.key !== gridKey && shownGrid.images.length > 0;
  const gridEntranceRef = useRef(null);
  const latestGridRef = useRef(null);
  // Va ANTES del efecto de abajo (los efectos corren en orden): ese lee la
  // cuadrícula de este render sin depender de ella.
  useEffect(() => {
    latestGridRef.current = { key: gridKey, images, current, isPoster, isLogo };
  });
  useEffect(() => {
    if (!gridStale) return undefined;
    const target = latestGridRef.current;
    const pending = target.images
      .slice(0, SHEET_PRELOAD_COUNT)
      .map((image) => sheetCardImage(image, target));
    let cancelled = false;
    const commit = async () => {
      const grid = gridRef.current;
      const fromHeight = grid?.getBoundingClientRect().height || 0;
      await fadeOutArtworkRow(grid);
      if (cancelled) return;
      gridEntranceRef.current = { key: target.key, fromHeight };
      setShownGrid({ key: target.key, images: target.images, current: target.current });
    };
    if (!pending.length || artworkImagesReady(pending)) commit();
    else preloadArtworkImages(pending).then(() => !cancelled && commit());
    return () => {
      cancelled = true;
    };
  }, [gridStale, gridKey]);
  useLayoutEffect(() => {
    const entrance = gridEntranceRef.current;
    if (!entrance || entrance.key !== shownGrid.key || gridStale) return;
    gridEntranceRef.current = null;
    const grid = gridRef.current;
    if (!grid) return;
    // La entrada cancela antes el apagado: el alto, después.
    const toHeight = grid.getBoundingClientRect().height;
    playArtworkRowEntrance(grid, grid.querySelectorAll(":scope > li"), { stagger: 25 });
    animateArtworkRowHeight(grid, entrance.fromHeight, toHeight);
  }, [shownGrid, gridStale]);
  // Mientras tanto se ve la anterior (sin poder pulsarla: es de otro tipo).
  // Si ya es la misma, la de este render: trae el orden y la elegida al día.
  const gridImages = gridStale ? shownGrid.images : images;
  const shownCount = useStagedCount(gridImages.length);
  const gridCurrent = gridStale ? shownGrid.current : current;
  const gridIsPoster = gridCurrent?.aspect === "poster";
  const gridIsLogo = gridCurrent?.aspect === "logo";
  // El botón junto a las pestañas abre los filtros en la hoja inferior
  // (MobileOptionsSheet). Elegir un filtro reordena la galería en una
  // transición, para que la píldora responda en el mismo toque.
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersChanged = sort !== "default" || language !== defaultLanguage;
  // Con varias pestañas va junto a ellas, en su misma pastilla; con una sola
  // no hay barra y va en la cabecera, junto a la X y con su mismo diseño (en
  // una fila propia se quedaba solo, en medio de la nada).
  const singleTab = tabs.length <= 1;
  const filtersButton =
    tabImages.length > 1 ? (
      <button
        type="button"
        onClick={() => setFiltersOpen((open) => !open)}
        aria-haspopup="dialog"
        aria-expanded={filtersOpen}
        aria-label={t("Filtros: ordenar e idioma")}
        title={t("Ordenar y filtrar por idioma")}
        className={
          singleTab
            ? `relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-400 ${
                filtersOpen ? "bg-white/15 text-white" : "bg-white/5 text-white/70 hover:bg-white/10 hover:text-white"
              }`
            : `relative flex min-h-9 w-9 items-center justify-center rounded-xl transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-400 ${
                filtersOpen ? "bg-white/15 text-white" : "text-zinc-400 hover:bg-white/5 hover:text-white"
              }`
        }
      >
        <SlidersHorizontal className={singleTab ? "h-5 w-5" : "h-4 w-4"} aria-hidden="true" />
        {/* Filtros cambiados: un punto, también cerrado. */}
        {filtersChanged ? (
          <span
            aria-hidden="true"
            className={`absolute h-1.5 w-1.5 rounded-full bg-yellow-400 shadow-[0_0_6px_rgba(250,204,21,0.9)] ${
              singleTab ? "right-1.5 top-1.5" : "right-1 top-1"
            }`}
          />
        ) : null}
      </button>
    ) : null;
  // La misma pastilla que la barra de pestañas (SectionSheet).
  const filtersToggle =
    filtersButton && !singleTab ? <div className={`flex shrink-0 p-1 ${SHEET_CONTROL}`}>{filtersButton}</div> : null;
  const sortLabel = t(IMAGE_SORTS.find((item) => item.id === sort)?.label || IMAGE_SORTS[0].label);
  const languageValue = language === "all" ? t("Todos") : languageLabel(language, locale);
  return (
    <>
      <SectionSheet
        open
        onClose={onClose}
        title={meta.title}
        icon={meta.icon}
        subtitle={
          language === "all"
            ? plural(total, "imagen", tr("imágenes"), locale)
            : t("{length} de {n}", { length: images.length, n: plural(tabImages.length, "imagen", "imágenes", locale) })
        }
        tabs={tabs.map(({ id, label, count }) => ({ id, label, count }))}
        activeTab={current?.id}
        onTabChange={changeTab}
        tabsAccessory={filtersToggle}
        headerAction={
          <>
          {singleTab ? filtersButton : null}
          {onReset ? (
            // El mismo «restablecer» que la galería de la ficha: vuelve a las
            // imágenes por defecto en todas las pestañas.
            <button
              type="button"
              onClick={onReset}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/5 text-red-400 transition hover:bg-red-500/20 hover:text-red-300 hover:shadow-[0_0_15px_rgba(239,68,68,0.3)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-400"
              aria-label={t("Restaurar valores por defecto")}
              title={t("Restaurar valores por defecto")}
            >
              <RotateCcw className="h-5 w-5" aria-hidden="true" />
            </button>
          ) : null}
          </>
        }
      >
        {data.images?.notice ? (
          <p className="mb-3 rounded-xl bg-yellow-500/10 p-3 text-xs font-medium text-yellow-200">{t(data.images.notice)}</p>
        ) : null}
        {/* Mientras llegan las imágenes, nada: sin indicador ni «no hay». */}
        {data.images?.loading ? null : gridImages.length ? (
          <ul
            ref={gridRef}
            aria-busy={gridStale || undefined}
            className={`grid gap-2.5 sm:gap-3 ${gridIsPoster ? "grid-cols-3" : "grid-cols-2"} ${gridStale ? "pointer-events-none" : ""}`}
          >
            {gridImages.slice(0, shownCount).map((image) => {
              const active = image.file_path === gridCurrent.activePath;
              const card = sheetCardImage(image, { isPoster: gridIsPoster, isLogo: gridIsLogo });
              const resolution = image.width && image.height ? `${image.width}×${image.height}` : null;
              const badge = [gridIsPoster ? null : image.iso_639_1?.toUpperCase(), imageQualityLabel(image)].filter(Boolean).join(" · ");
              const votes = voteCounts?.[gridCurrent.voteKind || gridCurrent.kind]?.[image.file_path] || 0;
              const votesLabel = votes ? plural(votes, tr("selección"), "selecciones", locale) : null;
              // La que da el criterio automático (sin elecciones ni votos),
              // solo como información.
              const isDefault = Boolean(gridCurrent.defaultPath) && image.file_path === gridCurrent.defaultPath;
              return (
                <li key={image.file_path} className="group/card relative">
                  <button
                    type="button"
                    onClick={() => {
                      if (!active) onSelect?.(gridCurrent.kind, image.file_path);
                    }}
                    aria-pressed={active}
                    aria-label={`${active ? tr("Seleccionada") : tr("Seleccionar")}${resolution ? ` (${resolution})` : ""}${votesLabel ? `, ${votesLabel}` : ""}${isDefault ? tr(", imagen por defecto") : ""}`}
                    className={`group/img relative block w-full overflow-hidden rounded-xl bg-zinc-900 after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:content-[''] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-400 ${
                      active
                        ? "shadow-[0_0_12px_rgba(16,185,129,0.35)] after:shadow-[inset_0_0_0_2px_rgba(52,211,153,1)]"
                        : ""
                    }`}
                  >
                    <span
                      className={`relative block overflow-hidden ${gridIsPoster ? "aspect-[2/3]" : "aspect-video"} ${
                        gridIsLogo ? "bg-[repeating-conic-gradient(#27272a_0%_25%,#18181b_0%_50%)] bg-[length:16px_16px]" : ""
                      }`}
                    >
                      {/* El relleno de los logos va en este envoltorio: la
                          imagen de `sv-crisp-zoom` se coloca en % de la caja
                          de relleno de su padre e ignoraría un `p-4`. */}
                      <span className={`absolute block ${gridIsLogo ? "inset-4" : "inset-0"}`}>
                      <OptimizedImage
                        src={card.src}
                        srcSet={card.srcSet}
                        sizes={card.sizes}
                        alt=""
                        className={`h-full w-full ${gridIsLogo ? "object-contain" : "object-cover"} transition-transform duration-500 sv-crisp-zoom [--sv-zoom:1.03] group-hover/img:scale-100`}
                        loading="lazy"
                        decoding="async"
                      />
                      </span>
                    </span>
                    {active || isDefault ? (
                      <span aria-hidden="true" className="absolute left-2 top-2 flex max-w-[calc(100%-2.5rem)] items-center gap-1">
                        {active ? (
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white shadow-[0_2px_8px_rgba(0,0,0,0.4)] ring-1 ring-inset ring-white/25">
                            <Check className="h-3 w-3" strokeWidth={3.5} />
                          </span>
                        ) : null}
                        {/* La imagen por defecto según el criterio automático
                            (la que se ve sin elecciones ni votos): solo el
                            icono, en un círculo amarillo relleno igual que la
                            marca verde; el texto,
                            en el `title` y la etiqueta accesible. */}
                        {isDefault ? (
                          <span
                            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-yellow-400 text-zinc-950 shadow-[0_2px_8px_rgba(0,0,0,0.4)] ring-1 ring-inset ring-white/25"
                            title={t("Imagen por defecto según el criterio automático")}
                          >
                            <Bookmark className="h-3 w-3 fill-current" strokeWidth={2.5} />
                          </span>
                        ) : null}
                      </span>
                    ) : null}
                    {/* Selecciones de todos los usuarios (cada elección es un
                        voto): solo con 1 o más, siempre a la vista. */}
                    {votes ? (
                      <span aria-hidden="true" className={`${IMAGE_CARD_CHIP} absolute bottom-2 left-2`} title={votesLabel}>
                        <Users className="h-3 w-3 text-emerald-300" strokeWidth={2.5} />
                        {/* PT Sans queda medio píxel alta en la caja: medio
                            píxel abajo la centra con el icono (medido; `pt-px`
                            la bajaba uno entero). */}
                        <span className="translate-y-[0.5px]">{votes}</span>
                      </span>
                    ) : null}
                    {/* Idioma y resolución: en el ordenador, al pasar por la
                        tarjeta (con la imagen limpia en reposo); en táctil,
                        siempre. */}
                    {badge ? (
                      <span
                        aria-hidden="true"
                        className={`${IMAGE_CARD_CHIP} ${IMAGE_CARD_HOVER_ONLY} absolute bottom-2 right-2 text-white/85 ${
                          votes ? "max-w-[calc(100%-4rem)]" : "max-w-[calc(100%-1rem)]"
                        }`}
                      >
                        <span className="translate-y-[0.5px] truncate" title={resolution || undefined}>{badge}</span>
                      </span>
                    ) : null}
                  </button>
                  <a
                    href={`https://image.tmdb.org/t/p/original${image.file_path}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`${IMAGE_CARD_CHIP} ${IMAGE_CARD_HOVER_ONLY} absolute right-2 top-2 w-5 justify-center !px-0 text-white/85 hover:bg-zinc-800/90 hover:text-white focus-visible:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-400`}
                    aria-label={t("Abrir imagen original{s}", { s: resolution ? ` (${resolution})` : "" })}
                    title={t("Abrir original")}
                  >
                    <ExternalLink className="h-3 w-3" strokeWidth={2.5} aria-hidden="true" />
                  </a>
                </li>
              );
            })}
          </ul>
        ) : (
          <SectionSheetEmpty>{tabImages.length ? t("Ninguna imagen en ese idioma.") : t("No hay imágenes.")}</SectionSheetEmpty>
        )}
      </SectionSheet>
      {/* Filtros en la hoja inferior, como el menú de las páginas. */}
      {tabImages.length > 1 ? (
        <MobileOptionsSheet
          open={filtersOpen}
          onClose={() => setFiltersOpen(false)}
          title={t("Ordenar y filtrar")}
          subtitle={meta.title}
          accent="yellow"
          placement="sectionSheet"
        >
          <InlineDropdown
            accent="yellow"
            label={t("Ordenar")}
            valueLabel={sortLabel}
            icon={ArrowUpDown}
          >
            {({ close }) =>
              IMAGE_SORTS.map((option) => (
                <DropdownItem
                  key={option.id}
                  active={sort === option.id}
                  onClick={() => {
                    close();
                    startTransition(() => setSort(option.id));
                  }}
                >
                  {option.label}
                </DropdownItem>
              ))
            }
          </InlineDropdown>
          <InlineDropdown
            accent="yellow"
            label={t("Idioma")}
            valueLabel={languageValue}
            icon={Languages}
          >
            {({ close }) => (
              <>
                <DropdownItem
                  active={language === "all"}
                  count={tabImages.length}
                  onClick={() => {
                    close();
                    startTransition(() => setLanguage("all"));
                  }}
                >
                  {t("Todos")}
                </DropdownItem>
                {languages.map((option) => (
                  <DropdownItem
                    key={option.code}
                    active={language === option.code}
                    count={option.count}
                    onClick={() => {
                      close();
                      startTransition(() => setLanguage(option.code));
                    }}
                  >
                    {option.label}
                  </DropdownItem>
                ))}
              </>
            )}
          </InlineDropdown>
          <SheetOptionGroup label={t("Acciones")} layout="stack">
            <SheetAction
              icon={RotateCcw}
              disabled={!filtersChanged}
              onClick={() => {
                setFiltersOpen(false);
                startTransition(() => {
                  setSort("default");
                  setLanguage(null);
                });
              }}
            >
              {t("Limpiar filtros")}
            </SheetAction>
          </SheetOptionGroup>
        </MobileOptionsSheet>
      ) : null}
    </>
  );
}

// ─── Vídeos y soundtrack ──────────────────────────────────────────────────

// Pestaña que junta los tipos de vídeo que no caben en la fila.
const VIDEO_TYPES_OVERFLOW = { id: "other-types", get label() { return tr("Otros"); } };

function VideosSheet({ meta, data, onClose, tab, setTab }) {
  const locale = useLanguage();
  const { t } = locale;
  const videos = Array.isArray(data.videos) ? data.videos : [];
  const [foldedTypes, setFoldedTypes] = useState([]);
  // Pestañas por tipo (Tráiler, Teaser, Clip…), en el orden de relevancia en
  // que llega la lista; solo si hay más de un tipo.
  const typeOptions = videoTypeOptions(videos, locale);
  const tabs =
    typeOptions.length > 1
      ? [
          { id: "all", label: t("Todos"), count: videos.length },
          ...typeOptions.map((option) => ({ id: option.type, label: option.label, count: option.count })),
        ]
      : null;
  // Con «Otros» elegido, si al ensancharse el panel ya caben todas: «Todos».
  const activeTab =
    tabs && tab && !(tab === VIDEO_TYPES_OVERFLOW.id && !foldedTypes.length) ? tab : "all";
  // «Otros», o un tipo que ha quedado dentro de «Otros» al estrecharse el panel.
  const showFolded = activeTab === VIDEO_TYPES_OVERFLOW.id || foldedTypes.includes(activeTab);
  const visible =
    activeTab === "all"
      ? videos
      : videos.filter((video) =>
          showFolded ? foldedTypes.includes(video?.type || "Other") : (video?.type || "Other") === activeTab,
        );
  const shownCount = useStagedCount(visible.length);
  return (
    <SectionSheet
      open
      onClose={onClose}
      title={meta.title}
      icon={meta.icon}
      subtitle={plural(videos.length, tr("vídeo"), tr("vídeos"), locale)}
      tabs={tabs}
      tabsOverflow={{ ...VIDEO_TYPES_OVERFLOW, label: t(VIDEO_TYPES_OVERFLOW.label) }}
      onTabsOverflowChange={setFoldedTypes}
      activeTab={activeTab}
      onTabChange={setTab}
    >
      {visible.length ? (
        <ul className="space-y-2">
          {visible.slice(0, shownCount).map((video) => (
            <li key={video.id || video.key}>
              <VideoRow
                video={video}
                onPlay={(item) => {
                  // El reproductor de la ficha se abre encima: el panel se cierra.
                  onClose();
                  data.onPlayVideo?.(item);
                }}
              />
            </li>
          ))}
        </ul>
      ) : (
        <SectionSheetEmpty>{t("No hay vídeos.")}</SectionSheetEmpty>
      )}
    </SectionSheet>
  );
}

function SoundtrackSheet({ meta, data, onClose, query, setQuery }) {
  const locale = useLanguage();
  const { t } = locale;
  const tracks = Array.isArray(data.soundtrack) ? data.soundtrack : [];
  const filtered = tracks.filter((track) => matches(query, track.trackName, track.artistName, track.collectionName));
  const shownCount = useStagedCount(filtered.length);
  return (
    <SectionSheet
      open
      onClose={onClose}
      title={meta.title}
      icon={meta.icon}
      subtitle={plural(tracks.length, tr("canción"), "canciones", locale)}
      search={tracks.length > 8 ? { value: query, onChange: setQuery, placeholder: t("Buscar canción o artista…") } : null}
    >
      {filtered.length ? (
        <ul className="space-y-2">
          {filtered.slice(0, shownCount).map((track) => (
            <li key={track.id}>
              <TrackRow
                track={track}
                onPlay={(item) => {
                  onClose();
                  data.onPlayTrack?.(item.id);
                }}
              />
            </li>
          ))}
        </ul>
      ) : (
        <SectionSheetEmpty>{query ? t("Ninguna canción coincide.") : t("No hay canciones.")}</SectionSheetEmpty>
      )}
    </SectionSheet>
  );
}

// ─── Sentimientos ─────────────────────────────────────────────────────────

function SentimentSheet({ meta, data, onClose }) {
  const locale = useLanguage();
  const { t } = locale;
  const pros = Array.isArray(data.sentiment?.pros) ? data.sentiment.pros : [];
  const cons = Array.isArray(data.sentiment?.cons) ? data.sentiment.cons : [];
  const groups = [
    { id: "pros", title: t("Lo mejor"), items: pros, dot: "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.6)]" },
    { id: "cons", title: t("Lo peor"), items: cons, dot: "bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.6)]" },
  ];
  return (
    <SectionSheet open onClose={onClose} title={meta.title} icon={meta.icon} subtitle={t("Según los comentarios de la comunidad")}>
      {groups.map((group) => (
        <section key={group.id} className="mt-7 first:mt-0">
          <SectionSheetGroupTitle title={group.title} count={group.items.length} />
          {group.items.length ? (
            <ul className="space-y-2">
              {group.items.map((text, index) => (
                <li key={index} className="flex items-start gap-3 rounded-2xl bg-black/15 p-3.5 text-sm leading-relaxed text-zinc-200">
                  <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${group.dot}`} />
                  <span>{text}</span>
                </li>
              ))}
            </ul>
          ) : (
            <SectionSheetEmpty>{t("No hay suficientes datos.")}</SectionSheetEmpty>
          )}
        </section>
      ))}
    </SectionSheet>
  );
}

// ─── Temporadas ───────────────────────────────────────────────────────────

function SeasonsSheet({ meta, data, onClose }) {
  const locale = useLanguage();
  const { t } = locale;
  const seasons = Array.isArray(data.seasons) ? data.seasons : [];
  const shownCount = useStagedCount(seasons.length);
  return (
    <SectionSheet open onClose={onClose} title={meta.title} icon={meta.icon} subtitle={plural(seasons.length, "temporada", "temporadas", locale)}>
      {seasons.length ? (
        <ul className="space-y-3">
          {seasons.slice(0, shownCount).map(({ key, onClick, ...season }) => (
            <li key={key}>
              <SeasonCard
                {...season}
                compact
                onClick={onClick}
              />
            </li>
          ))}
        </ul>
      ) : (
        <SectionSheetEmpty>{t("No hay temporadas.")}</SectionSheetEmpty>
      )}
    </SectionSheet>
  );
}

// ─── Comentarios ──────────────────────────────────────────────────────────

function CommentsSheet({ meta, data, onClose }) {
  const locale = useLanguage();
  const { t } = locale;
  const comments = data.comments || {};
  const onLoadPage = comments.onLoadPage;
  const initialProfileUsernames = comments.profileUsernames;
  const sourceState = comments.state || {};
  const initialFilters = normalizeCommentFilters(comments.tab || DEFAULT_COMMENT_TAB, comments.byLikes);
  // La primera página de la ficha sirve si es del MISMO filtro.
  const seededItems = sourceState.page === 1 && Array.isArray(sourceState.items)
    ? sourceState.items
    : [];
  const [activeTab, setActiveTab] = useState(initialFilters.tab);
  const [byLikes, setByLikes] = useState(initialFilters.byLikes);
  const [state, setState] = useState(() => ({
    items: seededItems,
    page: seededItems.length ? 1 : 0,
    pageCount: Number(sourceState.pageCount || 0),
    total: Number(sourceState.total || 0),
    // La sembrada es la página 1: hay más si la ficha lo dice o si hay más páginas.
    hasMore: seededItems.length > 0 && (Boolean(sourceState.hasMore) || Number(sourceState.pageCount || 0) > 1),
    loading: !seededItems.length,
    error: "",
    profileUsernames: initialProfileUsernames || new Map(),
  }));
  // El centinela va en estado (ref de callback), no en un ref: SectionSheet no
  // pinta nada hasta tener el portal listo, así que en el primer efecto aún no
  // existe. Con el nodo como dependencia el observador se engancha al montarse;
  // si no, la primera pestaña no cargaba más hasta cambiar de filtro.
  const [sentinel, setSentinel] = useState(null);
  const loadingRef = useRef(false);
  const requestIdRef = useRef(0);
  const items = state.items;

  const fetchPage = useCallback(async (page, tab, append = false, likes = false) => {
    if (!onLoadPage || loadingRef.current) return;
    loadingRef.current = true;
    const requestId = ++requestIdRef.current;
    setState((current) => ({ ...current, loading: true, error: "" }));
    try {
      const payload = await onLoadPage(page, tab, likes);
      if (requestId !== requestIdRef.current) return;
      const nextItems = Array.isArray(payload?.items) ? payload.items : [];
      const pagination = payload?.pagination || {};
      const currentPage = Number(pagination.page || page) || page;
      const pageCount = Number(pagination.pageCount || 0);
      let resolvedProfiles = new Map();
      const usernames = [...new Set(nextItems.map((item) => String(item?.user?.username || "").trim()).filter(Boolean))];
      if (usernames.length) {
        try {
          const response = await fetch(`/api/users/resolve-usernames?usernames=${encodeURIComponent(usernames.join(","))}`, { cache: "no-store" });
          if (response.ok) {
            const result = await response.json();
            resolvedProfiles = new Map((Array.isArray(result?.usernames) ? result.usernames : []).map((username) => [String(username).toLowerCase(), String(username)]));
          }
        } catch {}
      }
      if (requestId !== requestIdRef.current) return;
      setState((current) => {
        const profileUsernames = new Map(append ? current.profileUsernames : initialProfileUsernames || []);
        for (const [username, profile] of resolvedProfiles) profileUsernames.set(username, profile);
        return {
          items: append ? [...current.items, ...nextItems] : nextItems,
          page: currentPage,
          pageCount,
          total: Number(pagination.itemCount || current.total || 0),
          hasMore: pageCount > currentPage,
          loading: false,
          error: "",
          profileUsernames,
        };
      });
    } catch (error) {
      if (requestId !== requestIdRef.current) return;
      setState((current) => ({ ...current, loading: false, error: error?.message || tr("Error cargando comentarios") }));
    } finally {
      if (requestId === requestIdRef.current) loadingRef.current = false;
    }
  }, [initialProfileUsernames, onLoadPage]);

  useEffect(() => {
    if (!state.page && state.loading && !state.error) fetchPage(1, activeTab, false, byLikes);
  }, [activeTab, byLikes, fetchPage, state.error, state.loading, state.page]);

  // Al cambiar de filtro NO se vacía la lista: los comentarios de antes se
  // quedan atenuados hasta que llegan los nuevos (los ya vistos o precargados
  // llegan al instante desde la caché de la sesión, vía `onLoadPage`).
  const resetForFilter = () => {
    requestIdRef.current += 1;
    loadingRef.current = false;
    setState((current) => ({ ...current, page: 0, hasMore: false, loading: true, error: "" }));
  };
  const changeTab = (tab) => {
    if (tab === activeTab) return;
    setActiveTab(tab);
    comments.onTabChange?.(tab);
    resetForFilter();
  };
  const changeLikes = (next) => {
    if (next === byLikes) return;
    setByLikes(next);
    comments.onLikesChange?.(next);
    resetForFilter();
  };

  useEffect(() => {
    if (!sentinel || !state.hasMore || state.loading || state.error || typeof IntersectionObserver === "undefined") return undefined;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && !loadingRef.current) fetchPage(state.page + 1, activeTab, true, byLikes);
    }, { root: sentinel.closest(".details-sheet-scroll"), rootMargin: "0px 0px 240px", threshold: 0.01 });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [activeTab, byLikes, fetchPage, sentinel, state.error, state.hasMore, state.loading, state.page]);

  return (
    <SectionSheet
      open
      onClose={onClose}
      title={meta.title}
      icon={meta.icon}
      subtitle={state.total > 0 ? plural(state.total, "comentario", "comentarios", locale) : null}
      tabs={COMMENT_TABS}
      activeTab={activeTab}
      onTabChange={changeTab}
      // «Más likes» junto a las pestañas, solo con el icono (como en la ficha).
      tabsAccessory={(
        <button
          type="button"
          onClick={() => changeLikes(!byLikes)}
          aria-pressed={byLikes}
          aria-label={t("Ordenar por likes")}
          title={byLikes ? t("Quitar el orden por likes") : t("Ordenar por likes")}
          className={`flex w-11 shrink-0 items-center justify-center transition-colors ${SHEET_CONTROL} ${
            byLikes ? "!from-white/20 !to-white/15 text-white" : "text-zinc-400 hover:from-white/15 hover:to-white/10 hover:text-white"
          }`}
        >
          <Heart className={`h-4 w-4 ${byLikes ? "fill-pink-400 text-pink-400" : ""}`} aria-hidden="true" />
        </button>
      )}
    >
      {state.loading && !items.length ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-zinc-500" aria-label={t("Cargando comentarios")} />
        </div>
      ) : items.length ? (
        <ul aria-busy={state.loading} className={`space-y-3 transition-opacity duration-200 ${state.loading ? "opacity-50" : "opacity-100"}`}>
          {items.map((comment) => (
            <li key={String(comment?.id || `${comment?.user?.username}-${comment?.created_at}`)}>
              <TraktCommentCard
                comment={comment}
                profileUsernames={state.profileUsernames}
                mediaType={comments.mediaType}
                tmdbId={comments.tmdbId}
                canLike={comments.canLike}
              />
            </li>
          ))}
        </ul>
      ) : (
        <SectionSheetEmpty>{t("Todavía no hay comentarios.")}</SectionSheetEmpty>
      )}

      {state.hasMore ? (
        <div ref={setSentinel} className="flex min-h-12 items-center justify-center" aria-live="polite">
          {state.loading ? <Loader2 className="h-5 w-5 animate-spin text-zinc-500" aria-label={t("Cargando más comentarios")} /> : null}
        </div>
      ) : null}
      {state.error ? (
        <button type="button" onClick={() => fetchPage(state.page + 1, activeTab, true, byLikes)} className="mt-3 w-full py-3 text-sm font-bold text-emerald-300">
          {t("Reintentar cargar comentarios")}
        </button>
      ) : null}
    </SectionSheet>
  );
}

// ─── Listas ───────────────────────────────────────────────────────────────

function ListsSheet({ meta, data, onClose, query, setQuery }) {
  const locale = useLanguage();
  const { t } = locale;
  const lists = data.lists || {};
  const state = lists.state || {};
  const items = Array.isArray(state.items) ? state.items : [];
  const filtered = items.filter((row) => matches(query, (row?.list || row)?.name, (row?.user || row?.list?.user)?.username));
  const shownCount = useStagedCount(filtered.length);
  return (
    <SectionSheet
      open
      onClose={onClose}
      title={meta.title}
      icon={meta.icon}
      subtitle={plural(items.length, "lista", "listas", locale)}
      search={items.length > 8 ? { value: query, onChange: setQuery, placeholder: t("Buscar lista o autor…") } : null}
    >
      {state.loading && !items.length ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-zinc-500" aria-label={t("Cargando listas")} />
        </div>
      ) : filtered.length ? (
        <ul className="space-y-2">
          {filtered.slice(0, shownCount).map((row, index) => {
            const list = row?.list || row || {};
            return (
              <li key={String(list.id || `${list.name}-${index}`)}>
                <ListRow row={row} />
              </li>
            );
          })}
        </ul>
      ) : (
        <SectionSheetEmpty>{query ? t("Ninguna lista coincide.") : t("No hay listas con este título.")}</SectionSheetEmpty>
      )}
      {state.hasMore && !query ? (
        <button
          type="button"
          onClick={lists.onLoadMore}
          disabled={state.loading}
          className="mx-auto mt-4 flex min-h-10 items-center gap-2 rounded-full bg-white/5 px-5 text-xs font-bold text-zinc-200 transition hover:bg-white/10 disabled:opacity-50"
        >
          {state.loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ChevronDown className="h-4 w-4" aria-hidden="true" />}
          {t("Cargar más listas")}
        </button>
      ) : null}
    </SectionSheet>
  );
}
