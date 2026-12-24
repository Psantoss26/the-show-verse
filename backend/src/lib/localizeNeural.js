// Red neuronal del perfil en inglés. Se guarda en español y el cliente la
// conserva por su firma: la inglesa lleva la suya (`-en`) para no mezclarlas.

import { englishGenre } from './localizeLabels.js';
import { titleNamesWithin } from './localizeTitles.js';

const ENGLISH_SUFFIX = '-en';

/** Firma con la que preguntar al grafo guardado, o null si hay que mandarlo entero. */
export function neuralSince(since, english) {
  if (!since) return null;
  if (!english) return since;
  return since.endsWith(ENGLISH_SUFFIX) ? since.slice(0, -ENGLISH_SUFFIX.length) : null;
}

/**
 * Copia del grafo con títulos, géneros y sagas en inglés. Mientras falten
 * nombres por resolver no lleva la firma inglesa y los cuenta en `missing`,
 * para que el cliente vuelva a pedirlo en vez de darlo por bueno.
 */
export async function localizeNeural(graph, resolveNames, timeoutMs) {
  if (graph.unchanged) return { ...graph, v: graph.v + ENGLISH_SUFFIX };

  const titleKey = ([id, isTv]) => `${isTv ? 'tv' : 'movie'}:${id}`;
  const sagaKey = ([id]) => `collection:${id}`;
  const keys = [...new Set([...graph.titles.map(titleKey), ...graph.sagas.map(sagaKey)])];
  const names = await titleNamesWithin(keys, resolveNames, timeoutMs);
  const pending = keys.filter((key) => !names.has(key)).length;

  return {
    ...graph,
    v: pending ? graph.v : graph.v + ENGLISH_SUFFIX,
    missing: (graph.missing || 0) + pending,
    genres: graph.genres.map(([id, name, ...rest]) => [id, englishGenre(name), ...rest]),
    sagas: graph.sagas.map((saga) => {
      const [id, name, ...rest] = saga;
      const english = names.get(sagaKey(saga))?.en?.replace(/\s+Collection$/i, '');
      return [id, english || name, ...rest];
    }),
    titles: graph.titles.map((row) => {
      const [id, isTv, title, ...rest] = row;
      return [id, isTv, names.get(titleKey(row))?.en || title, ...rest];
    }),
  };
}
