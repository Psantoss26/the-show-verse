// src/lib/letterboxdTmdb.js
// Comprueba en TMDb cada título que llega de Letterboxd antes de guardarlo.
//
// Letterboxd enlaza cada ficha con un id de TMDb, pero ese enlace se queda
// viejo: TMDb borra o fusiona películas (episodios y series que estaban dados
// de alta como película, vídeos de YouTube…) y Letterboxd sigue apuntando al
// id muerto. Guardado tal cual, el título no tiene ficha ni portada y no
// aparece en ninguna parte. Aquí cada id se valida; si TMDb ya no lo tiene se
// busca por título y año (película y luego serie) y, si no está, se descarta.

const TMDB_API = 'https://api.themoviedb.org/3';

/** "La La Land (2016)" → { title: 'La La Land', year: 2016 }. */
export function cleanLetterboxdTitle(name, year = null) {
  const text = String(name || '').trim();
  const match = text.match(/^(.*\S)\s+\((\d{4})\)$/);
  const known = Number(year);
  return {
    title: (match ? match[1] : text) || null,
    year: Number.isInteger(known) && known > 0 ? known : match ? Number(match[2]) : null,
  };
}

const normalize = (value) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '');

/**
 * Resultado de una búsqueda de TMDb que es ese título: mismo nombre (o nombre
 * original) y, si se sabe el año, el mismo o uno de diferencia (Letterboxd y
 * TMDb a veces discrepan en el estreno).
 */
export function pickTmdbMatch(results, { title, year }, mediaType) {
  const wanted = normalize(title);
  if (!wanted) return null;
  for (const result of Array.isArray(results) ? results : []) {
    const names = mediaType === 'tv' ? [result.name, result.original_name] : [result.title, result.original_title];
    if (!names.some((name) => normalize(name) === wanted)) continue;
    const released = Number(String((mediaType === 'tv' ? result.first_air_date : result.release_date) || '').slice(0, 4));
    if (year && released && Math.abs(released - year) > 1) continue;
    return result;
  }
  return null;
}

/**
 * Crea el resolutor. `fetchJson(url)` → objeto, `null` si TMDb responde 404 y
 * `undefined` si no responde (red, límite, 5xx). Los resultados definitivos
 * se recuerdan durante la vida del proceso.
 */
export function createLetterboxdTmdbResolver({ apiKey, fetchJson } = {}) {
  const cache = new Map();

  const get = (path, params = {}) => {
    const query = new URLSearchParams({ api_key: apiKey, ...params });
    return fetchJson(`${TMDB_API}${path}?${query}`);
  };

  const found = (mediaType, data, title) => ({
    tmdbId: Number(data.id),
    mediaType,
    title: title || data.title || data.name || null,
    posterPath: typeof data.poster_path === 'string' ? data.poster_path : null,
  });

  async function search(mediaType, wanted) {
    if (!wanted.title) return null;
    const params = { query: wanted.title, include_adult: 'false' };
    // Primero con el año (menos ruido); si no sale, sin él (el año puede discrepar).
    const tries = wanted.year
      ? [{ ...params, [mediaType === 'tv' ? 'first_air_date_year' : 'year']: String(wanted.year) }, params]
      : [params];
    for (const attempt of tries) {
      const data = await get(`/search/${mediaType}`, attempt);
      if (data === undefined) return undefined;
      const match = pickTmdbMatch(data?.results, wanted, mediaType);
      if (match) return match;
    }
    return null;
  }

  /**
   * { tmdbId, mediaType?, title, year? } → { tmdbId, mediaType, title,
   * posterPath } si TMDb lo tiene, null si no existe y undefined si TMDb no
   * respondió (se puede reintentar más tarde).
   */
  async function resolve(item) {
    const wanted = cleanLetterboxdTitle(item?.title, item?.year);
    const tmdbId = Number(item?.tmdbId);
    const mediaType = item?.mediaType === 'tv' ? 'tv' : 'movie';
    const key = `${mediaType}:${tmdbId}:${normalize(wanted.title)}:${wanted.year || ''}`;
    if (cache.has(key)) return cache.get(key);
    if (!apiKey) return undefined;

    let result = null;
    if (Number.isInteger(tmdbId) && tmdbId > 0) {
      const data = await get(`/${mediaType}/${tmdbId}`);
      if (data === undefined) return undefined;
      if (data) result = found(mediaType, data, wanted.title);
    }
    for (const type of ['movie', 'tv']) {
      if (result) break;
      const match = await search(type, wanted);
      if (match === undefined) return undefined;
      if (match) result = found(type, match, wanted.title);
    }
    cache.set(key, result);
    return result;
  }

  return resolve;
}

export async function defaultFetchJson(url) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
      if (res.status === 404) return null;
      if (res.ok) return await res.json();
      if (res.status !== 429 && res.status < 500) return undefined;
    } catch (_) {}
    await new Promise((done) => setTimeout(done, 1000 * (attempt + 1)));
  }
  return undefined;
}

let shared = null;

/** Resolutor con la clave de TMDb del entorno (compartido por el proceso). */
export function resolveLetterboxdTitle(item) {
  if (!shared) {
    shared = createLetterboxdTmdbResolver({
      apiKey: process.env.TMDB_API_KEY || process.env.NEXT_PUBLIC_TMDB_API_KEY,
      fetchJson: defaultFetchJson,
    });
  }
  return shared(item);
}

/**
 * Pasa una lista por el resolutor: cada elemento sale con el id, el tipo, el
 * título sin año y la portada de TMDb. Los que no existen se quitan
 * (`dropped`); los que no se pudieron comprobar también (`unresolved`), para
 * no guardar nada sin validar: la siguiente pasada los reintenta.
 */
export async function resolveLetterboxdItems(items, resolve = resolveLetterboxdTitle) {
  const out = [];
  const dropped = [];
  const unresolved = [];
  for (const item of Array.isArray(items) ? items : []) {
    const result = await resolve(item);
    if (result === undefined) unresolved.push(item);
    else if (result === null) dropped.push(item);
    else out.push({ ...item, tmdbId: result.tmdbId, mediaType: result.mediaType, title: result.title, posterPath: result.posterPath });
  }
  return { items: out, dropped, unresolved };
}
