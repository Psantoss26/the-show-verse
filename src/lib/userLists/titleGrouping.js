// Orden y agrupaciones de las páginas de usuario Favoritos y Pendientes, para
// las secciones de títulos del Perfil (Favoritos, Pendientes y Puntuaciones).
// Los grupos se calculan igual que en esas páginas (`buildFavoriteGroupMetas`
// y `sortFavoriteGroups` de FavoritesClient): mismas claves, etiquetas, tramos
// de nota y orden. Los datos de cada título llegan por accesores, porque las
// entradas del Perfil no traen fechas de estreno, géneros ni notas.

import { buildWatchCountGroupMeta, getGenreName, sortWatchCountGroups } from "./advancedFilters";
import { tr, trRows } from "../language/activeLanguage.js";

export const FAVORITES_GROUP_OPTIONS = [
  { key: "none", get label() { return tr("Sin agrupar"); }, get itemLabel() { return tr("Sin agrupar"); } },
  { key: "year", get label() { return tr("Año"); }, get itemLabel() { return tr("Por año"); } },
  { key: "decade", get label() { return tr("Década"); }, get itemLabel() { return tr("Por década"); } },
  { key: "genre", get label() { return tr("Género"); }, get itemLabel() { return tr("Por género"); } },
  { key: "provider", get label() { return tr("Plataformas"); }, get itemLabel() { return tr("Por plataforma"); } },
  { key: "tmdb_rating", label: "TMDb", get itemLabel() { return tr("Puntuación TMDb"); } },
  { key: "imdb_rating", label: "IMDb", get itemLabel() { return tr("Puntuación IMDb"); } },
  { key: "trakt_rating", label: "Trakt", get itemLabel() { return tr("Puntuación Trakt"); } },
  { key: "user_rating", get label() { return tr("Mis notas"); }, get itemLabel() { return tr("Mis puntuaciones"); } },
  { key: "watch_count", get label() { return tr("Veces vista"); }, get itemLabel() { return tr("Por veces vista"); } },
];

// Pendientes no agrupa por nota propia (son títulos sin ver).
export const WATCHLIST_GROUP_OPTIONS = FAVORITES_GROUP_OPTIONS.filter((option) => option.key !== "user_rating");

// [valor, texto del menú, texto en el botón]. «Valoración» es la nota de IMDb.
export const FAVORITES_SORT_OPTIONS = trRows([
  ["title-asc", "Título A-Z", "A-Z"],
  ["title-desc", "Título Z-A", "Z-A"],
  ["rating-desc", "Valoración más alta", "Mejor valorado"],
  ["rating-asc", "Valoración más baja", "Peor valorado"],
  ["added-desc", "Añadido reciente", "Añadido reciente"],
  ["added-asc", "Añadido antiguo", "Añadido antiguo"],
  ["watched-desc", "Vista reciente", "Vista reciente"],
  ["watched-asc", "Vista antigua", "Vista antigua"],
], 1, 2);

export const WATCHLIST_SORT_OPTIONS = FAVORITES_SORT_OPTIONS.filter(([value]) => !value.startsWith("watched-"));

// Opciones que dependen de la cuenta del que mira (sus notas y su historial).
export const VIEWER_GROUP_KEYS = new Set(["user_rating", "watch_count"]);
export const VIEWER_SORT_KEYS = new Set(["watched-desc", "watched-asc"]);

const NO_RATING_KEYS = ["unrated", "no_tmdb", "no_imdb", "no_trakt"];

export function isRatingGroupKey(groupBy) {
  return groupBy === "tmdb_rating" || groupBy === "imdb_rating" || groupBy === "trakt_rating" || groupBy === "user_rating";
}

function formatRatingBucketLabel(bucket) {
  return Number.isInteger(bucket) ? `${bucket}` : bucket.toFixed(1);
}

function ratingRangeMeta(rating, emptyKey, emptyLabel, step = 0.5) {
  const numericRating = Number(rating);
  if (!Number.isFinite(numericRating) || numericRating <= 0) return { key: emptyKey, label: emptyLabel };
  const normalized = Math.max(0, Math.min(10, numericRating));
  const rawBucket = Math.floor((normalized + Number.EPSILON) / step) * step;
  const bucket = Math.round(Math.max(0, Math.min(10 - step, rawBucket)) * 10) / 10;
  const next = Math.min(10, bucket + step);
  return { key: bucket.toString(), label: `${formatRatingBucketLabel(bucket)} - ${formatRatingBucketLabel(next)}` };
}

function singleRatingMeta(rating, step = 0.5) {
  if (!rating) return { key: "unrated", label: tr("Sin puntuar") };
  const bucket = Math.floor(rating / step) * step;
  return { key: bucket.toString(), label: formatRatingBucketLabel(bucket) };
}

// `get`: { mediaType, year, genreIds, providers (undefined = cargando),
// tmdbRating, imdbRating, traktRating, userRating, watchCount } por título.
export function buildTitleGroupMetas(item, groupBy, get, { ratingStep = 0.5, forceUserRatingRange = false } = {}) {
  if (groupBy === "none") return [];
  if (groupBy === "genre") {
    const genreIds = get.genreIds(item) || [];
    if (!genreIds.length) return [{ key: "no_genre", label: tr("Sin género") }];
    return genreIds.map((id) => ({ key: String(id), label: getGenreName(id) }));
  }
  if (groupBy === "provider") {
    const providers = get.providers(item);
    if (!providers) return [{ key: "loading_providers", label: tr("Cargando plataformas...") }];
    if (!providers.length) return [{ key: "no_provider", label: tr("Sin plataforma disponible") }];
    return providers.map((provider) => ({
      key: `provider-${provider?.platform_key ?? String(provider?.provider_name || "").toLowerCase()}`,
      label: provider.provider_name,
    }));
  }
  if (groupBy === "year") {
    const year = get.year(item);
    return [{ key: year ? String(year) : "Sin año", label: year ? String(year) : tr("Sin año") }];
  }
  if (groupBy === "decade") {
    const year = get.year(item);
    if (!year) return [{ key: "Sin década", label: tr("Sin década") }];
    const decade = Math.floor(year / 10) * 10;
    return [{ key: String(decade), label: `${decade}s` }];
  }
  if (groupBy === "watch_count") {
    return [buildWatchCountGroupMeta({ media_type: get.mediaType(item) }, get.watchCount(item) || 0)];
  }
  if (groupBy === "tmdb_rating") return [ratingRangeMeta(get.tmdbRating(item), "no_tmdb", tr("Sin puntuación TMDb"), ratingStep)];
  if (groupBy === "imdb_rating") return [ratingRangeMeta(get.imdbRating(item), "no_imdb", tr("Sin puntuación IMDb"), ratingStep)];
  if (groupBy === "trakt_rating") return [ratingRangeMeta(get.traktRating(item), "no_trakt", tr("Sin puntuación Trakt"), ratingStep)];
  if (groupBy === "user_rating") {
    const rating = get.userRating(item) || 0;
    return [forceUserRatingRange ? ratingRangeMeta(rating, "unrated", tr("Sin puntuar"), ratingStep) : singleRatingMeta(rating, ratingStep)];
  }
  return [];
}

export function sortTitleGroups(groups, groupBy) {
  if (groupBy === "year" || groupBy === "decade") {
    return groups.sort((a, b) => {
      if (a.key === "Sin año" || a.key === "Sin década") return 1;
      if (b.key === "Sin año" || b.key === "Sin década") return -1;
      return parseInt(b.key, 10) - parseInt(a.key, 10);
    });
  }
  if (isRatingGroupKey(groupBy)) {
    return groups.sort((a, b) => {
      const aNone = NO_RATING_KEYS.includes(a.key);
      const bNone = NO_RATING_KEYS.includes(b.key);
      if (aNone !== bNone) return aNone ? 1 : -1;
      if (aNone) return 0;
      return parseFloat(b.key) - parseFloat(a.key);
    });
  }
  if (groupBy === "watch_count") return sortWatchCountGroups(groups);
  const last = groupBy === "genre" ? ["no_genre"] : groupBy === "provider" ? ["loading_providers", "no_provider"] : [];
  return groups.sort((a, b) => {
    const aLast = last.includes(a.key);
    const bLast = last.includes(b.key);
    if (aLast !== bLast) return aLast ? 1 : -1;
    return a.label.localeCompare(b.label, "es");
  });
}

function collectGroups(items, groupBy, get, metaOptions) {
  const groups = new Map();
  for (const item of items) {
    for (const meta of buildTitleGroupMetas(item, groupBy, get, metaOptions)) {
      if (!groups.has(meta.key)) groups.set(meta.key, { key: meta.key, label: meta.label, items: [] });
      groups.get(meta.key).items.push(item);
    }
  }
  return sortTitleGroups(Array.from(groups.values()), groupBy);
}

// Grupos y, si hay, subgrupos. Como en Favoritos, los subgrupos por nota van
// en tramos de un punto (y «Mis notas» también en tramos).
export function buildTitleGroups(items, groupBy, subGroupBy, get) {
  if (groupBy === "none") return [{ key: "all", label: null, items }];
  const groups = collectGroups(items, groupBy, get);
  if (!subGroupBy || subGroupBy === "none" || subGroupBy === groupBy) return groups;
  const subOptions = isRatingGroupKey(subGroupBy) ? { ratingStep: 1, forceUserRatingRange: true } : undefined;
  return groups.map((group) => ({ ...group, subgroups: collectGroups(group.items, subGroupBy, get, subOptions) }));
}

// Qué datos hacen falta para el orden y las agrupaciones elegidas.
export function getTitleGroupingNeeds({ sort, group, subGroup }) {
  const keys = new Set([group, subGroup]);
  return {
    titleMeta: ["year", "decade", "genre", "tmdb_rating"].some((key) => keys.has(key)),
    providers: keys.has("provider"),
    imdb: keys.has("imdb_rating") || sort === "rating-desc" || sort === "rating-asc",
    trakt: keys.has("trakt_rating"),
    userRatings: keys.has("user_rating"),
    watch: keys.has("watch_count") || sort === "watched-desc" || sort === "watched-asc",
  };
}
