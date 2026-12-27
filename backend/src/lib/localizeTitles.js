// Títulos en inglés para quien tiene la web en inglés. La base de datos y las
// cachés guardan el nombre español, así que se cambia al responder, siempre
// sobre copias.

import { db } from '../db/client.js';
import { resolveTitleNames } from './titleNames.js';

export const LANGUAGE_HEADER = 'x-showverse-language';

// Lo que espera una respuesta a sus títulos. Los que no lleguen salen en
// español esta vez y quedan guardados para la siguiente.
const TITLE_NAMES_TIMEOUT_MS = 1200;

const KIND = { movie: 'movie', tv: 'tv', show: 'tv' };

const defaultResolve = (keys, resolved) => resolveTitleNames(db, keys, resolved);

/** Quien mira tiene la web en inglés (lo dice el proxy de Next en la cabecera). */
export function wantsEnglish(req) {
  return req?.headers?.[LANGUAGE_HEADER] === 'en';
}

/** La respuesta cambia con el idioma. Se suma al `Vary: Origin` de CORS, no lo pisa. */
export function varyByLanguage(reply) {
  const current = [reply.getHeader('Vary') || []].flat().join(', ');
  if (current.toLowerCase().split(/\s*,\s*/).includes(LANGUAGE_HEADER)) return;
  reply.header('Vary', current ? `${current}, ${LANGUAGE_HEADER}` : LANGUAGE_HEADER);
}

/** Map clave → nombres con lo que dé tiempo a resolver. */
export async function titleNamesWithin(keys, resolveNames = defaultResolve, timeoutMs = TITLE_NAMES_TIMEOUT_MS) {
  const names = new Map();
  if (!keys.length) return names;
  let timer;
  await Promise.race([
    Promise.resolve(resolveNames(keys, names)).catch(() => {}),
    new Promise((resolve) => { timer = setTimeout(resolve, timeoutMs); }),
  ]);
  clearTimeout(timer);
  return names;
}

// "movie:603" si el objeto es la tarjeta de un título; null si no lo es.
function keyOf(value, parentKey) {
  if (typeof value.title !== 'string') return null;
  // Las tarjetas del resumen del año solo llevan la clave.
  if (/^(movie|tv):[1-9]\d*$/.test(value.key)) return value.key;
  const kind = KIND[value.mediaType] || KIND[value.type]
    || /^\/details\/(movie|tv)\//.exec(value.detailsHref || '')?.[1]
    || KIND[parentKey];
  const id = Number(value.tmdbId ?? value.ids?.tmdb);
  return kind && Number.isInteger(id) && id > 0 ? `${kind}:${id}` : null;
}

const isPlain = (value) => value !== null && typeof value === 'object'
  && [Object.prototype, null].includes(Object.getPrototypeOf(value));

/** Copia profunda de un JSON que pasa por `visit(copia, clavePadre)` cada objeto. */
export function walk(value, visit, parentKey = null) {
  if (Array.isArray(value)) return value.map((entry) => walk(entry, visit));
  if (!isPlain(value)) return value;
  const copy = {};
  for (const [key, entry] of Object.entries(value)) copy[key] = walk(entry, visit, key);
  visit(copy, parentKey);
  return copy;
}

/** Copia de `payload` con los títulos de películas y series en inglés. */
export async function localizeTitles(payload, resolveNames, timeoutMs) {
  const cards = [];
  const previousOfSaga = [];
  const copy = walk(payload, (value, parentKey) => {
    const key = keyOf(value, parentKey);
    if (key) cards.push([key, value]);
    // Alerta «siguiente de la saga»: nombra también la película anterior.
    const afterId = Number(value.afterTmdbId);
    if (typeof value.afterTitle === 'string' && Number.isInteger(afterId) && afterId > 0) {
      previousOfSaga.push([`movie:${afterId}`, value]);
    }
  });
  const keys = [...cards, ...previousOfSaga].map(([key]) => key);
  const names = await titleNamesWithin([...new Set(keys)], resolveNames, timeoutMs);
  for (const [key, card] of cards) {
    const english = names.get(key)?.en;
    if (!english) continue;
    const previous = card.title;
    card.title = english;
    if (typeof card.name === 'string') card.name = english;
    if (typeof card.title_es === 'string') card.title_es = english;
    // Las filas de episodios repiten ahí el nombre de la serie.
    if (card.episode?.title === previous) card.episode.title = english;
  }
  for (const [key, alert] of previousOfSaga) alert.afterTitle = names.get(key)?.en || alert.afterTitle;
  return copy;
}

/** preSerialization de las rutas que devuelven títulos guardados. */
export function localizeTitlesHook(resolveNames) {
  // Con nombre: routes/localizedTitles.test.js comprueba así quién lo registra.
  return async function localizeTitlesOnSend(req, _reply, payload) {
    return req.method === 'GET' && wantsEnglish(req) ? localizeTitles(payload, resolveNames) : payload;
  };
}
