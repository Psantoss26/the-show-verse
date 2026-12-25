// src/lib/search/tmdbSearch.js
// Motor de la búsqueda general en TMDb: películas, series, personas y
// colecciones buscadas en español e inglés, sin resultados vacíos, ordenadas por
// parecido y por lo conocidas que son, y con tolerancia a erratas. Lo comparten
// el buscador del Navbar y el modal «Añadir título» de Continuar viendo, para
// que la misma consulta dé los mismos títulos en los dos sitios.
import { contentLocale } from "../language/activeLanguage.js";
import { fuzzySimilarity, tokenFuzzyMatches } from "./fuzzy.js";
import {
  isEmptySearchResult,
  isWeakSearchResultSet,
  searchReachScore,
  withoutEmptySearchResults,
} from "./ranking.js";
import { getTitleCandidates, normalizeSearchText } from "./titleMatching.js";

// Búsqueda tolerante a erratas: por debajo de esta longitud de consulta el fuzzy
// es ruido (todo "se parece"), así que se mantiene el comportamiento por substring.
const FUZZY_MIN_QUERY_LEN = 4;
// Similitud mínima [0,1] para dar puntos fuzzy (~1-2 letras de diferencia).
const FUZZY_MIN_SIMILARITY = 0.7;
// Prefix-fallback: TMDB NO tolera erratas, pero SÍ busca por prefijo. Si una
// consulta (≥ esta longitud) no devuelve nada, se reintenta con un prefijo
// recortado (la errata suele ir al final) y el fuzzy re-rankea el resultado real.
const SEARCH_FALLBACK_MIN_LEN = 5;
// Endpoints de la búsqueda inicial según el filtro. Solo la primera página de
// cada tipo y sin `/search/multi`: TMDb ya ordena por relevancia y popularidad,
// así que lo representativo llega en ella; el resto, con «Más resultados».
const SEARCH_PATHS = {
  all: ["/search/movie", "/search/tv", "/search/person", "/search/collection"],
  movies: ["/search/movie"],
  series: ["/search/tv"],
  people: ["/search/person"],
  collections: ["/search/collection"],
};
// Endpoints que se siguen paginando para cada filtro. `/search/multi` no hace
// falta: sus resultados ya salen de los tres primeros.
const SEARCH_MORE_ENDPOINTS = {
  all: ["/search/movie", "/search/tv", "/search/person"],
  movies: ["/search/movie"],
  series: ["/search/tv"],
  people: ["/search/person"],
  collections: ["/search/collection"],
};
// Relevancia mínima de título (fuzzy) para conservar un candidato del fallback,
// y así no colar ruido del prefijo corto (que puede devolver cientos de títulos).
const FALLBACK_TITLE_MIN_SIMILARITY = 0.6;
// Siempre los dos idiomas, para encontrar un título por cualquiera de sus nombres.
// Al quitar repetidos queda el primero, así que va delante el elegido: es el del
// título, la sinopsis y el póster que se ven.
const searchLanguages = () =>
  contentLocale() === "en-US" ? ["en-US", "es-ES"] : ["es-ES", "en-US"];
const ENDPOINT_MEDIA_TYPES = {
  "/search/movie": "movie",
  "/search/tv": "tv",
  "/search/person": "person",
};

function isActorOrDirector(item) {
  return ["Acting", "Directing"].includes(item?.known_for_department);
}

function scoreSearchResult(item, normalizedQuery) {
  const titles = getTitleCandidates(item);
  if (!titles.length || !normalizedQuery) return 0;

  const queryTokens = normalizedQuery.split(" ").filter(Boolean);
  let bestTitleScore = 0;

  for (const candidate of titles) {
    const title = normalizeSearchText(candidate);
    if (!title) continue;

    let titleScore = 0;
    if (title === normalizedQuery) titleScore += 10000;
    else if (title.startsWith(normalizedQuery)) titleScore += 7000;
    // Palabra entera dentro del título («nolan» en «christopher nolan») vale
    // casi como empezar por ella; un trozo suelto de palabra, menos.
    else if (` ${title} `.includes(` ${normalizedQuery} `)) titleScore += 6500;
    else if (title.includes(normalizedQuery)) titleScore += 5000;
    else if (normalizedQuery.length >= FUZZY_MIN_QUERY_LEN) {
      // Sin coincidencia por substring: puntuación tolerante a erratas para que
      // un título en cualquiera de los dos idiomas siga apareciendo arriba.
      const sim = fuzzySimilarity(normalizedQuery, title);
      if (sim >= FUZZY_MIN_SIMILARITY) titleScore += sim * 5000;
    }

    const titleTokens = title.split(" ").filter(Boolean);
    const matchedTokens = queryTokens.filter((token) =>
      token.length >= FUZZY_MIN_QUERY_LEN
        ? tokenFuzzyMatches(token, titleTokens)
        : title.includes(token),
    );
    if (queryTokens.length) {
      titleScore += (matchedTokens.length / queryTokens.length) * 3000;
    }

    bestTitleScore = Math.max(bestTitleScore, titleScore);
  }

  // Votos y popularidad (ver `searchReachScore`): sin ellos, la coincidencia
  // exacta de un título vacío ganaba a uno conocido que empieza por la consulta.
  return bestTitleScore + searchReachScore(item);
}

function normalizeSearchResult(item, fallbackMediaType = null) {
  if (!item?.id) return null;
  const mediaType = item.media_type || fallbackMediaType;
  if (!["movie", "tv", "person"].includes(mediaType)) return null;
  return { ...item, media_type: mediaType };
}

function addLocalizedSearchTitles(item) {
  if (!item?._search_language) return item;
  const lang = item._search_language.startsWith("en")
    ? "en"
    : item._search_language.startsWith("es")
      ? "es"
      : "";
  if (!lang) return item;
  return {
    ...item,
    [`title_${lang}`]: item.title || item[`title_${lang}`],
    [`name_${lang}`]: item.name || item[`name_${lang}`],
  };
}

function dedupeSearchResults(results) {
  const seen = new Set();
  const byKey = new Map();
  const out = [];
  for (const item of results) {
    const normalized = addLocalizedSearchTitles(normalizeSearchResult(item));
    if (!normalized) continue;
    const key = `${normalized.media_type}:${normalized.id}`;
    if (seen.has(key)) {
      const existing = byKey.get(key);
      for (const field of [
        "title_es",
        "name_es",
        "title_en",
        "name_en",
        "original_title",
        "original_name",
      ]) {
        if (!existing[field] && normalized[field]) {
          existing[field] = normalized[field];
        }
      }
      continue;
    }
    seen.add(key);
    byKey.set(key, normalized);
    out.push(normalized);
  }
  return out;
}

/**
 * Una página de un endpoint de búsqueda de TMDb en todos los idiomas de
 * búsqueda. Cada resultado lleva `_search_language` para el emparejado de
 * títulos, igual que en la búsqueda inicial.
 */
async function fetchTmdbSearchPage(path, query, page, signal) {
  const apiKey = process.env.NEXT_PUBLIC_TMDB_API_KEY;
  const payloads = await Promise.all(
    searchLanguages().map(async (language) => {
      const params = new URLSearchParams({
        api_key: apiKey || "",
        language,
        query,
        page: String(page),
        include_adult: "false",
      });
      const res = await fetch(
        `https://api.themoviedb.org/3${path}?${params.toString()}`,
        { signal },
      );
      if (!res.ok) return { language, payload: { results: [] } };
      return { language, payload: await res.json() };
    }),
  );
  return {
    totalPages: Math.max(
      0,
      ...payloads.map(({ payload }) => Number(payload?.total_pages) || 0),
    ),
    items: payloads.flatMap(({ language, payload }) =>
      (payload?.results || []).map((item) => ({
        ...item,
        _search_language: language,
      })),
    ),
  };
}

export function searchResultKey(item) {
  return `${item?.media_type}:${item?.id}`;
}

function compareByScore(normalizedQuery) {
  return (a, b) =>
    scoreSearchResult(b, normalizedQuery) -
      scoreSearchResult(a, normalizedQuery) ||
    (b.popularity || 0) - (a.popularity || 0);
}

function normalizeCollections(raw) {
  const seen = new Set();
  return raw
    .filter((collection) => {
      if (!collection?.id || seen.has(collection.id)) return false;
      seen.add(collection.id);
      return true;
    })
    .map((collection) => ({
      ...collection,
      media_type: "collection",
      title: collection.name,
    }));
}

// Primera página de cada endpoint, ya ensamblada. El orden es SIEMPRE contra la
// consulta original normalizada, así el fuzzy elige el título correcto aunque
// se haya buscado por prefijo.
async function fetchAndAssemble(paths, searchQuery, normalizedQuery, signal) {
  const pages = await Promise.all(
    paths.map((path) => fetchTmdbSearchPage(path, searchQuery, 1, signal)),
  );
  const media = [];
  let collections = [];
  const totalPages = {};
  paths.forEach((path, index) => {
    const page = pages[index];
    totalPages[path] = page.totalPages;
    if (path === "/search/collection") {
      collections = normalizeCollections(page.items);
      return;
    }
    media.push(
      ...page.items
        .map((item) => normalizeSearchResult(item, ENDPOINT_MEDIA_TYPES[path]))
        .filter(Boolean),
    );
  });
  const items = withoutEmptySearchResults(dedupeSearchResults(media)).sort(
    compareByScore(normalizedQuery),
  );
  return { items, collections, totalPages };
}

/**
 * Busca en TMDb como el buscador general.
 * - `filter`: "all" | "movies" | "series" | "people" | "collections".
 * - `items`: películas, series y personas (solo actores y directores), por orden.
 * - `collections`: colecciones, por orden.
 * - `remote`: estado para pedir más páginas con `fetchNextSearchBatch`.
 */
export async function searchTmdb({ query, filter = "all", signal }) {
  const trimmedQuery = String(query || "").trim();
  const normalizedQuery = normalizeSearchText(trimmedQuery);
  const paths = SEARCH_PATHS[filter] || [];

  let { items, collections, totalPages } = await fetchAndAssemble(
    paths,
    trimmedQuery,
    normalizedQuery,
    signal,
  );
  let usedPrefixFallback = false;
  if (filter === "people") items = items.filter(isActorOrDirector);

  // Sin resultados y consulta con cuerpo: TMDB no tolera erratas pero SÍ busca
  // por prefijo. Reintentamos con un prefijo recortado (la errata suele ir al
  // final) y conservamos solo candidatos con relevancia fuzzy real respecto a
  // la consulta ORIGINAL (para no colar el ruido de un prefijo corto).
  //
  // También cuando lo que hay es todo desconocido (ningún título con votos de
  // verdad): con «interstelar» TMDb solo daba dos títulos vacíos de nombre
  // parecido y nunca se buscaba «Interstellar». En ese caso lo del prefijo se
  // SUMA a lo que había, y el orden decide.
  const weakResults = items.length > 0 && isWeakSearchResultSet(items);
  if (
    filter !== "collections" &&
    (items.length === 0 || weakResults) &&
    normalizedQuery.length >= SEARCH_FALLBACK_MIN_LEN
  ) {
    const prefix = trimmedQuery
      .slice(0, Math.max(4, trimmedQuery.length - 2))
      .trim();
    if (prefix.length >= 4 && prefix !== trimmedQuery) {
      const alt = await fetchAndAssemble(paths, prefix, normalizedQuery, signal);
      const filtered = alt.items.filter(
        (item) =>
          isRelevantFallback(item, normalizedQuery) &&
          (filter !== "people" || isActorOrDirector(item)),
      );
      if (filtered.length) {
        if (weakResults) {
          items = dedupeSearchResults([...items, ...filtered]).sort(
            compareByScore(normalizedQuery),
          );
        } else {
          items = filtered;
          collections = alt.collections;
        }
        usedPrefixFallback = true;
      }
    }
  }

  // Qué endpoints admiten más páginas. Con el fallback por prefijo no se sigue
  // paginando: sus resultados se filtran por parecido con la consulta original
  // y las páginas siguientes serían casi todo ruido.
  const endpoints = usedPrefixFallback
    ? []
    : (SEARCH_MORE_ENDPOINTS[filter] || [])
        .map((path) => ({ path, nextPage: 2, totalPages: totalPages[path] || 0 }))
        .filter((endpoint) => endpoint.nextPage <= endpoint.totalPages);

  return {
    items: items.filter(
      (item) => item.media_type !== "person" || isActorOrDirector(item),
    ),
    collections: collections.slice().sort(compareByScore(normalizedQuery)),
    remote: {
      key: `${filter}|${trimmedQuery}`,
      query: trimmedQuery,
      normalizedQuery,
      endpoints,
    },
  };
}

function isRelevantFallback(item, normalizedQuery) {
  return getTitleCandidates(item)
    .map((title) => normalizeSearchText(title))
    .filter(Boolean)
    .some((title) => {
      if (title.includes(normalizedQuery)) return true;
      if (
        fuzzySimilarity(normalizedQuery, title) >= FALLBACK_TITLE_MIN_SIMILARITY
      ) {
        return true;
      }
      const titleTokens = title.split(" ").filter(Boolean);
      return normalizedQuery
        .split(" ")
        .filter((token) => token.length >= FUZZY_MIN_QUERY_LEN)
        .some((token) => tokenFuzzyMatches(token, titleTokens));
    });
}

/**
 * Siguiente página de cada endpoint de `remote` (lo devuelve `searchTmdb`), ya
 * filtrada y ordenada. Avanza `remote.endpoints`: vacío cuando no queda más.
 * Puede repetir resultados ya mostrados; los quita quien llama.
 */
export async function fetchNextSearchBatch(remote, signal) {
  const pages = await Promise.all(
    remote.endpoints.map((endpoint) =>
      fetchTmdbSearchPage(endpoint.path, remote.query, endpoint.nextPage, signal),
    ),
  );
  const media = [];
  const collections = [];
  remote.endpoints = remote.endpoints
    .map((endpoint, index) => {
      const page = pages[index];
      if (endpoint.path === "/search/collection") {
        collections.push(...page.items);
      } else {
        media.push(
          ...page.items
            .map((item) =>
              normalizeSearchResult(item, ENDPOINT_MEDIA_TYPES[endpoint.path]),
            )
            .filter(Boolean),
        );
      }
      return {
        ...endpoint,
        nextPage: endpoint.nextPage + 1,
        totalPages: page.totalPages || endpoint.totalPages,
      };
    })
    .filter((endpoint) => endpoint.nextPage <= endpoint.totalPages);

  return [
    ...dedupeSearchResults(media).filter(
      (item) =>
        !isEmptySearchResult(item) &&
        (item.media_type !== "person" || isActorOrDirector(item)),
    ),
    ...normalizeCollections(collections),
  ].sort(compareByScore(remote.normalizedQuery));
}
