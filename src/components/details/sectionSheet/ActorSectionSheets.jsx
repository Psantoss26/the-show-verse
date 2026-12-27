"use client";

// Vistas laterales de las secciones de la ficha de una persona (ActorDetails):
// al pulsar el título de una sección se abre su contenido COMPLETO en una
// lista, como en DetailsClient (DetailsSectionSheets), con el acento verde de
// la ficha del actor.
//
// Qué sección está abierta vive en un `valueStore`, no en el estado de la
// ficha: abrir o cerrar un panel solo re-renderiza este anfitrión.

import { memo, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  CheckCircle2,
  Clapperboard,
  ExternalLink,
  Film,
  SlidersHorizontal,
  Images,
  Star,
  Tags,
  RotateCcw,
  Trophy,
  Tv as TvIcon,
} from "lucide-react";
import OptimizedImage from "@/components/ui/OptimizedImage";
import MobileOptionsSheet, { SheetAction, SheetOptionGroup } from "@/components/ui/MobileOptionsSheet";
import SectionSheet, { SHEET_CONTROL, SectionSheetEmpty, SectionSheetLayer, SectionSheetPresence, useSheetPresence } from "./SectionSheet";
import useStagedCount from "@/hooks/useStagedCount";
import { TitleList, matches, plural, useSheetImdbScores } from "./TitleSheetList";
import TitleProgressSheet from "./TitleProgressSheet";
import FilmographySheet from "./FilmographySheet";
import { AwardRow } from "@/components/details/AwardCard";
import {
  CreditsFilterDropdowns,
  YearFilterDropdown,
} from "@/components/details/CreditFilterControls";
import { creditRole } from "@/lib/actor/creditRole";
import { isEmbeddedDetails, publishEmbeddedSheets } from "@/lib/navigation/embeddedDetails";
import { tr } from "@/lib/language/activeLanguage";
import { useLanguage } from "@/lib/language/LanguageProvider";

const SECTIONS = {
  popular: { get title() { return tr("Conocido por"); }, icon: Star },
  watched: { get title() { return tr("Títulos vistos"); }, icon: CheckCircle2 },
  // Tampoco es una sección: la abre el botón «Tu progreso».
  progress: { get title() { return tr("Tu progreso"); }, icon: CheckCircle2 },
  movies: { get title() { return tr("Películas"); }, icon: Film },
  series: { get title() { return tr("Series"); }, icon: TvIcon },
  awards: { get title() { return tr("Premios"); }, icon: Trophy },
  photos: { get title() { return tr("Fotos"); }, icon: Images },
  tagged: { get title() { return tr("Apariciones en medios"); }, icon: Tags },
  // No es una sección de la ficha: la abre su botón de acción de filmografía.
  filmography: { get title() { return tr("Filmografía"); }, icon: Clapperboard },
};

const ACCENT = "emerald";

const serverSnapshot = () => null;

/** Abre (`id`) o cierra (`null`) la vista lateral de una sección. */
export function openActorSectionSheet(store, id) {
  store?.set(SECTIONS[id] ? id : null);
}

const subscribeNever = () => () => {};
const notEmbedded = () => false;

/** Las vistas laterales de la ficha. En la vista previa (iframe) no se montan
 *  aquí: se ceden al panel, que las abre en la ventana principal a su tamaño. */
export function ActorSectionSheetsHost({ store, data }) {
  const embedded = useSyncExternalStore(subscribeNever, isEmbeddedDetails, notEmbedded);
  useEffect(() => publishEmbeddedSheets({ store, data }) ?? undefined, [store, data]);
  return embedded ? null : <ActorSectionSheets store={store} data={data} />;
}

export default function ActorSectionSheets({ store, data }) {
  useLanguage();
  const openId = useSyncExternalStore(store.subscribe, store.get, serverSnapshot);
  const close = useCallback(() => store.set(null), [store]);
  // Sigue montado mientras sale (ver SectionSheet).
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
  useLanguage();
  const meta = SECTIONS[id];
  const [tab, setTab] = useState(null);
  const [query, setQuery] = useState("");
  const props = { meta, data, onClose, tab, setTab, query, setQuery };
  if (id === "filmography") return <FilmographySheet {...props} />;
  if (id === "awards") return <AwardsSheet {...props} />;
  if (id === "photos") return <PhotosSheet {...props} />;
  if (id === "tagged") return <TaggedSheet {...props} />;
  if (id === "progress") return <TitleProgressSheet {...props} progress={data.progress} title={meta.title} />;
  if (id === "movies" || id === "series") {
    return <CreditsSheet {...props} items={data[id]} rawItems={data[`${id}Raw`]} />;
  }
  return <TitlesSheet {...props} items={data[id]} />;
});

// ─── Conocido por / Títulos vistos ────────────────────────────────────────

function TitlesSheet({ meta, items: rawItems, onClose, query, setQuery }) {
  const { t } = useLanguage();
  const items = useMemo(() => (Array.isArray(rawItems) ? rawItems : []), [rawItems]);
  const filtered = useMemo(
    () => items.filter((item) => matches(query, item.title, item.name, creditRole(item))),
    [items, query, t],
  );
  const scores = useSheetImdbScores(filtered);
  return (
    <SectionSheet
      open
      accent={ACCENT}
      onClose={onClose}
      title={meta.title}
      icon={meta.icon}
      subtitle={plural(items.length, t("título"), t("títulos"))}
      search={items.length > 8 ? { value: query, onChange: setQuery, placeholder: t("Buscar título o papel…") } : null}
    >
      {filtered.length ? (
        <TitleList items={filtered} onClose={onClose} {...scores} />
      ) : (
        <SectionSheetEmpty>{query ? t("Ningún título coincide.") : t("No hay títulos.")}</SectionSheetEmpty>
      )}
    </SectionSheet>
  );
}

// ─── Películas / Series ───────────────────────────────────────────────────


function CreditsSheet({ meta, data, items: dedupedItems, rawItems, onClose, tab, setTab, query, setQuery }) {
  const { t } = useLanguage();
  const items = useMemo(() => (Array.isArray(dedupedItems) ? dedupedItems : []), [dedupedItems]);
  const raw = useMemo(() => (Array.isArray(rawItems) ? rawItems : []), [rawItems]);
  const actingCount = items.filter((item) => item.kind === "acting").length;
  const crewCount = items.filter((item) => item.kind === "crew").length;
  const tabs =
    actingCount && crewCount
      ? [
          { id: "all", label: t("Todos"), count: items.length },
          { id: "acting", label: t("Actuación"), count: actingCount },
          { id: "crew", label: t("Equipo"), count: crewCount },
        ]
      : null;
  const activeTab = tabs ? tab || "all" : "all";
  // Los mismos filtros que la sección de la ficha (orden y años; el rol son
  // las pestañas), con su misma lógica (`data.filterCredits`).
  const [sort, setSort] = useState("date_desc");
  const [yearFrom, setYearFrom] = useState("");
  const [yearTo, setYearTo] = useState("");
  const yearOptions = useMemo(() => {
    const set = new Set(raw.map((c) => c.year).filter((y) => y > 0));
    return Array.from(set)
      .sort((a, b) => b - a)
      .map((y) => ({ value: String(y), label: String(y) }));
  }, [raw]);
  const filtered = useMemo(
    () =>
      data.filterCredits
        ? data.filterCredits(raw, { q: query, creditFilter: activeTab, sort, yearFrom, yearTo })
        : items,
    [data, raw, items, query, activeTab, sort, yearFrom, yearTo],
  );
  const filtersChanged = sort !== "date_desc" || yearFrom || yearTo;
  // El botón junto al buscador abre los filtros en la hoja inferior.
  const [filtersOpen, setFiltersOpen] = useState(false);
  const layerClassName = useContext(SectionSheetLayer);
  const scores = useSheetImdbScores(filtered);
  return (
    <>
      <SectionSheet
        open
        accent={ACCENT}
        onClose={onClose}
        title={meta.title}
        icon={meta.icon}
        subtitle={t("{n} de {total}", { n: filtered.length, total: plural(items.length, t("título"), t("títulos")) })}
        tabs={tabs}
        activeTab={activeTab}
        onTabChange={setTab}
        search={{ value: query, onChange: setQuery, placeholder: t("Buscar título o papel…") }}
        searchAccessory={
          <button
            type="button"
            onClick={() => setFiltersOpen((open) => !open)}
            aria-expanded={filtersOpen}
            aria-label={t("Filtros y ajustes")}
            title={t("Filtros y ajustes")}
            className={`relative flex h-11 w-11 shrink-0 items-center justify-center transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 ${SHEET_CONTROL} ${
              filtersOpen
                ? "text-emerald-400 !shadow-[0_0_15px_rgba(16,185,129,0.3)]"
                : "text-zinc-200 hover:from-white/15 hover:to-white/10 hover:text-white"
            }`}
          >
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            {/* Filtros cambiados: un punto, también con el desplegable cerrado. */}
            {filtersChanged ? (
              <span
                aria-hidden="true"
                className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]"
              />
            ) : null}
          </button>
        }
      >
        {filtered.length ? (
          <TitleList items={filtered} onClose={onClose} {...scores} />
        ) : (
          <div className="space-y-3">
            <SectionSheetEmpty>{query || filtersChanged ? t("Ningún título coincide.") : t("No hay créditos.")}</SectionSheetEmpty>
            {filtersChanged ? (
              <button
                type="button"
                onClick={() => {
                  setSort("date_desc");
                  setYearFrom("");
                  setYearTo("");
                }}
                className="mx-auto block text-sm font-bold text-emerald-400 hover:underline"
              >
                {t("Limpiar filtros")}
              </button>
            ) : null}
          </div>
        )}
      </SectionSheet>
      {/* Filtros en la hoja inferior, como el menú de las páginas (el rol
          son las pestañas del panel). */}
      <MobileOptionsSheet
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        layerClassName={layerClassName}
        title={t("Ordenar y filtrar")}
        subtitle={meta.title}
        accent="emerald"
        placement="sectionSheet"
      >
        <CreditsFilterDropdowns showRole={false} sort={sort} setSort={setSort} />
        <YearFilterDropdown label={t("Desde")} value={yearFrom} setValue={setYearFrom} options={yearOptions} />
        <YearFilterDropdown label={t("Hasta")} value={yearTo} setValue={setYearTo} options={yearOptions} />
        <SheetOptionGroup label={t("Acciones")} layout="stack">
          <SheetAction
            icon={RotateCcw}
            disabled={!filtersChanged}
            onClick={() => {
              setFiltersOpen(false);
              setSort("date_desc");
              setYearFrom("");
              setYearTo("");
            }}
          >
            {t("Limpiar filtros")}
          </SheetAction>
        </SheetOptionGroup>
      </MobileOptionsSheet>
    </>
  );
}

// ─── Premios ──────────────────────────────────────────────────────────────

function AwardsSheet({ meta, data, onClose, tab, setTab }) {
  const { t } = useLanguage();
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
      accent={ACCENT}
      onClose={onClose}
      title={meta.title}
      icon={meta.icon}
      subtitle={`${plural(winners.length, t("premio"), t("premios"))} · ${plural(nominees.length, t("nominación"), t("nominaciones"))}`}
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
        <SectionSheetEmpty>{t("No hay premios públicos registrados.")}</SectionSheetEmpty>
      )}
    </SectionSheet>
  );
}

// ─── Fotos y apariciones en medios ────────────────────────────────────────

const IMAGE_LINK =
  "group/img relative block overflow-hidden rounded-xl bg-zinc-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400";

function PhotosSheet({ meta, data, onClose }) {
  const { t } = useLanguage();
  const photos = Array.isArray(data.photos) ? data.photos : [];
  const shownCount = useStagedCount(photos.length);
  return (
    <SectionSheet
      open
      accent={ACCENT}
      onClose={onClose}
      title={meta.title}
      icon={meta.icon}
      subtitle={plural(photos.length, t("imagen"), t("imágenes"))}
    >
      {photos.length ? (
        <ul className="grid grid-cols-3 gap-2.5 sm:gap-3">
          {photos.slice(0, shownCount).map((image) => (
            <li key={image.file_path}>
              <a
                href={`https://image.tmdb.org/t/p/original${image.file_path}`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t("Abrir imagen original{value}", { value: imageResolution(image) ? ` (${imageResolution(image)})` : "" })}
                className={IMAGE_LINK}
              >
                <span className="relative block aspect-[2/3] overflow-hidden">
                  <OptimizedImage
                    src={`https://image.tmdb.org/t/p/w342${image.file_path}`}
                    alt=""
                    className="h-full w-full object-cover transition-transform duration-500 sv-crisp-zoom [--sv-zoom:1.03] group-hover/img:scale-100"
                    loading="lazy"
                    decoding="async"
                  />
                </span>
                {/* Resolución del original, como en «Portadas y fondos» de la ficha. */}
                {imageResolution(image) ? (
                  <span className="absolute bottom-1.5 left-1.5 right-1.5 truncate text-right text-[10px] font-bold text-zinc-200">
                    <span className="rounded-md bg-black/65 px-1.5 py-0.5">{imageResolution(image)}</span>
                  </span>
                ) : null}
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <SectionSheetEmpty>{t("No hay fotos.")}</SectionSheetEmpty>
      )}
    </SectionSheet>
  );
}

function imageResolution(image) {
  return image?.width && image?.height ? `${image.width}×${image.height}` : null;
}

// Proporción real de cada imagen: en el panel tampoco se recortan.
function imageAspect(image) {
  const ratio = Number(image?.aspect_ratio);
  if (Number.isFinite(ratio) && ratio > 0) return ratio;
  const width = Number(image?.width);
  const height = Number(image?.height);
  return width > 0 && height > 0 ? width / height : 16 / 9;
}

function TaggedSheet({ meta, data, onClose }) {
  const { t } = useLanguage();
  const images = useMemo(() => (Array.isArray(data.tagged) ? data.tagged : []), [data.tagged]);
  const shownCount = useStagedCount(images.length);
  return (
    <SectionSheet
      open
      accent={ACCENT}
      onClose={onClose}
      title={meta.title}
      icon={meta.icon}
      subtitle={plural(images.length, t("imagen"), t("imágenes"))}
    >
      {images.length ? (
        // Dos columnas tipo mosaico: cada imagen con su proporción, sin recortes.
        <ul className="columns-2 gap-2.5 sm:gap-3">
          {images.slice(0, shownCount).map((image) => {
            const title = image?.media?.title || image?.media?.name || "";
            return (
              <li key={image.file_path} className="mb-2.5 break-inside-avoid sm:mb-3">
                <a
                  href={`https://image.tmdb.org/t/p/original${image.file_path}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={title ? t("Abrir imagen de {title}", { title }) : t("Abrir imagen original")}
                  className={IMAGE_LINK}
                >
                  <span className="relative block overflow-hidden" style={{ aspectRatio: imageAspect(image) }}>
                    <OptimizedImage
                      src={`https://image.tmdb.org/t/p/w500${image.file_path}`}
                      alt=""
                      className="h-full w-full object-cover transition-transform duration-500 sv-crisp-zoom [--sv-zoom:1.03] group-hover/img:scale-100"
                      loading="lazy"
                      decoding="async"
                    />
                  </span>
                  {/* Sin `backdrop-blur`, como en «Portadas y fondos»: una capa
                      con desenfoque por foto hacía parpadear la galería. */}
                  <span className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-black/65 text-white/85">
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </a>
                {title ? (
                  <p className="mt-1.5 line-clamp-1 px-0.5 text-xs font-bold text-zinc-300">{title}</p>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <SectionSheetEmpty>{t("No hay imágenes.")}</SectionSheetEmpty>
      )}
    </SectionSheet>
  );
}
