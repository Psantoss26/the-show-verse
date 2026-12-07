// Datos de la comunidad de Trakt en la ficha: scoreboard (puntuación, votos,
// estadísticas y fuentes externas) y estados iniciales de sentimiento,
// comentarios y listas sembrados desde lo que trae el servidor (page.jsx).
// Funciones puras: las usan `useTraktCommunity` y la carga del scoreboard de
// DetailsClient.

import { formatTraktSentimentList } from "./traktSentiment.js";

// Scoreboard vacío. Se comparte: nadie lo muta, siempre se copia al combinar.
export const defaultScoreboard = {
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

const numberOrNull = (value) => (typeof value === "number" ? value : null);

// Respuesta de /scoreboard → estado de la ficha (null si Trakt no lo tiene).
export const parseScoreboardData = (r) => {
  if (!r?.found) return null;
  const st = r?.stats || {};
  return {
    loading: false,
    error: "",
    found: true,
    traktUrl: r?.traktUrl || null,
    rating: numberOrNull(r?.community?.rating),
    votes: numberOrNull(r?.community?.votes),
    stats: {
      watchers: numberOrNull(st?.watchers),
      plays: numberOrNull(st?.plays),
      collectors: numberOrNull(st?.collectors),
      comments: numberOrNull(st?.comments),
      lists: numberOrNull(st?.lists),
      favorited: numberOrNull(st?.favorited),
    },
    external: {
      rtAudience: r?.external?.rtAudience ?? null,
      justwatchRank: r?.external?.justwatchRank ?? null,
      justwatchDelta: r?.external?.justwatchDelta ?? null,
      justwatchCountry: r?.external?.justwatchCountry ?? "ES",
    },
  };
};

export const hasNumericScoreboardStats = (stats) =>
  Object.values(stats || {}).some((v) => typeof v === "number");

export const hasScoreboardCommunityData = (scoreboard) =>
  typeof scoreboard?.rating === "number" ||
  typeof scoreboard?.votes === "number";

export const hasScoreboardExternalData = (external) =>
  Object.values(external || {}).some((v) => typeof v === "number");

export const hasUsefulScoreboardData = (scoreboard) =>
  hasNumericScoreboardStats(scoreboard?.stats) ||
  hasScoreboardCommunityData(scoreboard) ||
  hasScoreboardExternalData(scoreboard?.external);

// Combina un scoreboard nuevo con el que ya se ve sin perder datos útiles: una
// respuesta vacía o parcial no borra la puntuación, las estadísticas ni las
// fuentes externas ya pintadas.
export const mergeScoreboardState = (current, incoming) => {
  if (!incoming) return current || defaultScoreboard;
  if (!current) return incoming;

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

// ¿El scoreboard sembrado ya trae estadísticas? Entonces lo demás de la
// comunidad (comentarios, listas…) puede cargar sin esperar.
export const isPrefetchedScoreboardComplete = (parsed) =>
  !!parsed?.found && hasNumericScoreboardStats(parsed?.stats);

// Estado inicial del scoreboard a partir de lo sembrado (ya parseado).
export const initialScoreboardStateFrom = (parsed) => {
  if (!parsed?.found) return { ...defaultScoreboard, loading: true };
  return {
    ...parsed,
    loading: !hasNumericScoreboardStats(parsed?.stats),
    error: "",
  };
};

// Pros y contras sembrados desde `initialSentiment`.
export const initialSentimentStateFrom = (initialSentiment) => {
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
};

// Comentarios sembrados desde `initialComments` ({ items, pagination }).
export const initialCommentsStateFrom = (initialComments) => {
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
  const items = Array.isArray(initialComments.items) ? initialComments.items : [];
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
};

// Listas sembradas desde `initialLists` (array de { list, user, previewPosters }).
export const initialListsStateFrom = (initialLists) => {
  const items = Array.isArray(initialLists) ? initialLists : [];
  return {
    loading: false,
    error: "",
    items,
    page: 1,
    hasMore: false,
    total: items.length,
  };
};
