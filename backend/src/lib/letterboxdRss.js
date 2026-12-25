// src/lib/letterboxdRss.js
// Feed RSS público de un perfil de Letterboxd (https://letterboxd.com/<user>/rss/).
// Trae las últimas ~50 entradas del diario, cada una con su fecha de visionado,
// si fue rewatch, la puntuación, el "me gusta" (letterboxd:memberLike), el
// texto de la reseña (en la descripción) y el id de TMDb de la película: con
// eso se sincroniza sin API (la oficial es privada) y sin buscar títulos.
// La watchlist no tiene feed: llega con la exportación oficial.

const FEED_TIMEOUT_MS = 15000;
const USER_AGENT = 'TheShowVerse/1.0 (Letterboxd RSS sync)';

/**
 * Usuario de Letterboxd a partir de lo que escriba la persona: "usuario",
 * "@usuario" o la URL del perfil. null si no es un nombre válido.
 */
export function normalizeLetterboxdUsername(input) {
  let value = String(input || '').trim();
  const fromUrl = value.match(/letterboxd\.com\/([^/?#\s]+)/i);
  if (fromUrl) value = fromUrl[1];
  value = value.replace(/^@/, '').toLowerCase();
  return /^[a-z0-9_]{2,30}$/.test(value) ? value : null;
}

export function letterboxdFeedUrl(username) {
  return `https://letterboxd.com/${encodeURIComponent(username)}/rss/`;
}

// nbsp: las páginas del perfil (lib/letterboxdBackfill) lo traen escrito así;
// sin decodificar, la misma reseña no se reconoce al llegar por el RSS.
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decodeXml(value) {
  return String(value || '')
    .replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code) => {
      if (code[0] === '#') {
        const point = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1));
        return Number.isFinite(point) ? String.fromCodePoint(point) : match;
      }
      return ENTITIES[code.toLowerCase()] ?? match;
    })
    .trim();
}

function rawTag(block, name) {
  const escaped = name.replace(':', '\\:');
  const match = block.match(new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)</${escaped}>`, 'i'));
  return match ? match[1] : null;
}

function tag(block, name) {
  const raw = rawTag(block, name);
  return raw == null ? '' : decodeXml(raw);
}

// El HTML de la descripción (CDATA, o escapado como texto).
function descriptionHtml(block) {
  const raw = rawTag(block, 'description');
  if (raw == null) return '';
  const cdata = raw.match(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/);
  return cdata ? cdata[1] : decodeXml(raw);
}

export const LETTERBOXD_REVIEW_MAX = 2000;

/**
 * Reseña de la descripción de una entrada: { body, spoiler } o null. La
 * descripción lleva el póster, la reseña en párrafos y, si no hay reseña, una
 * línea "Watched on …". El aviso de spoilers va en su propio párrafo.
 */
export function parseLetterboxdReview(html) {
  const paragraphs = (String(html || '').match(/<p\b[^>]*>[\s\S]*?<\/p>/gi) || []).map((paragraph) =>
    decodeXml(
      paragraph
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<[^>]+>/g, ''),
    )
      .replace(/[ \t]+\n/g, '\n')
      .trim(),
  );
  let spoiler = false;
  const body = paragraphs
    .filter((text) => {
      if (!text) return false;
      // En las páginas del perfil el aviso lleva el botón «I can handle the truth.».
      if (/^this review may contain spoilers\.?( i can handle the truth\.?)?$/i.test(text)) {
        spoiler = true;
        return false;
      }
      return !/^(re)?watched on [^.]+\.?$/i.test(text) && !/^added .+ to .+$/i.test(text);
    })
    .join('\n\n')
    .trim();
  if (!body) return null;
  return {
    body: body.length > LETTERBOXD_REVIEW_MAX ? `${body.slice(0, LETTERBOXD_REVIEW_MAX - 1).trimEnd()}…` : body,
    spoiler,
  };
}

/** "2024-01-01" → mediodía UTC de ese día (igual que la importación por ZIP). */
function dayIso(value) {
  const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/**
 * Entradas del diario del feed: [{ guid, tmdbId, mediaType, title, year, watchedAt,
 * rewatch, rating, publishedAt }]. Las listas y lo que no trae id de TMDb o
 * fecha de visionado se ignoran.
 */
export function parseLetterboxdRss(xml) {
  const items = [];
  const blocks = String(xml || '').match(/<item\b[\s\S]*?<\/item>/gi) || [];
  for (const block of blocks) {
    // Las fichas que en TMDb son series traen tmdb:tvId en vez de tmdb:movieId.
    const tvId = Number(tag(block, 'tmdb:tvId'));
    const isTv = !tag(block, 'tmdb:movieId') && Number.isInteger(tvId) && tvId > 0;
    const tmdbId = isTv ? tvId : Number(tag(block, 'tmdb:movieId'));
    const watchedAt = dayIso(tag(block, 'letterboxd:watchedDate'));
    if (!Number.isInteger(tmdbId) || tmdbId <= 0 || !watchedAt) continue;
    const stars = Number(tag(block, 'letterboxd:memberRating'));
    const rating = Number.isFinite(stars) && stars > 0 ? Math.round(stars * 2) : null;
    const published = new Date(tag(block, 'pubDate'));
    const year = Number(tag(block, 'letterboxd:filmYear'));
    items.push({
      guid: tag(block, 'guid') || `${tmdbId}:${watchedAt}`,
      tmdbId,
      mediaType: isTv ? 'tv' : 'movie',
      title: tag(block, 'letterboxd:filmTitle') || null,
      year: Number.isInteger(year) && year > 0 ? year : null,
      watchedAt,
      rewatch: /^yes$/i.test(tag(block, 'letterboxd:rewatch')),
      rating: rating >= 1 && rating <= 10 ? rating : null,
      liked: /^yes$/i.test(tag(block, 'letterboxd:memberLike')),
      review: parseLetterboxdReview(descriptionHtml(block)),
      publishedAt: Number.isNaN(published.getTime()) ? watchedAt : published.toISOString(),
    });
  }
  return items;
}

export class LetterboxdFeedError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

/** Descarga y parsea el feed. Lanza LetterboxdFeedError('not_found' | 'unavailable'). */
export async function fetchLetterboxdFeed(username, { fetchImpl = fetch } = {}) {
  let res;
  try {
    res = await fetchImpl(letterboxdFeedUrl(username), {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/rss+xml, application/xml, text/xml' },
      signal: AbortSignal.timeout(FEED_TIMEOUT_MS),
    });
  } catch {
    throw new LetterboxdFeedError('unavailable', 'No se pudo conectar con Letterboxd.');
  }
  if (res.status === 404) {
    throw new LetterboxdFeedError('not_found', 'No existe ese usuario de Letterboxd o su perfil es privado.');
  }
  if (!res.ok) {
    throw new LetterboxdFeedError('unavailable', 'Letterboxd no está disponible ahora mismo.');
  }
  const xml = await res.text();
  if (!/<rss\b/i.test(xml)) {
    throw new LetterboxdFeedError('unavailable', 'Letterboxd no devolvió un feed válido.');
  }
  return parseLetterboxdRss(xml);
}

/**
 * Qué toca en esta pasada:
 *   fresh    entradas que no se habían visto (por guid): visionados nuevos.
 *   edited   entradas ya vistas que siguen en el feed con otra nota (la
 *            persona editó el registro en Letterboxd).
 *   ratings  la nota más reciente de cada película entre las nuevas y las
 *            editadas. Las entradas ya vistas sin cambios no vuelven a
 *            aplicar su nota: si luego la cambias en The Show Verse, la
 *            siguiente pasada no la pisa.
 *
 * @param seenRatings  { guid: nota } de las entradas del feed anterior. Sin él
 *                     (cuentas de antes de existir) no se detectan ediciones.
 */
export function pendingLetterboxdEntries(items, seenGuids = [], seenRatings = null) {
  const seen = new Set(seenGuids);
  const fresh = items.filter((item) => !seen.has(item.guid));
  const edited = seenRatings
    ? items.filter(
        (item) =>
          seen.has(item.guid) &&
          Object.prototype.hasOwnProperty.call(seenRatings, item.guid) &&
          (seenRatings[item.guid] ?? null) !== (item.rating ?? null),
      )
    : [];
  const ratings = new Map();
  for (const item of [...fresh, ...edited]) {
    if (!item.rating) continue;
    const key = `${item.mediaType || 'movie'}:${item.tmdbId}`;
    const current = ratings.get(key);
    if (!current || current.publishedAt < item.publishedAt) ratings.set(key, item);
  }
  return { fresh, edited, ratings: [...ratings.values()] };
}

/** Nota de cada entrada del feed actual, para detectar ediciones en la siguiente pasada. */
export function nextSeenRatings(items) {
  return Object.fromEntries(items.map((item) => [item.guid, item.rating ?? null]));
}

/** Guids recordados: los del feed actual más los anteriores, con tope. */
export function nextSeenGuids(items, seenGuids = [], limit = 300) {
  return [...new Set([...items.map((item) => item.guid), ...seenGuids])].slice(0, limit);
}

/** Huella corta de una reseña, para notar si se editó. */
export function letterboxdReviewHash(review) {
  const text = `${review?.spoiler ? 1 : 0}|${review?.body || ''}`;
  let hash = 5381;
  for (let index = 0; index < text.length; index += 1) hash = ((hash * 33) ^ text.charCodeAt(index)) >>> 0;
  return hash.toString(36);
}

/**
 * Reseñas del feed que tocan:
 *   create  entradas con reseña que aún no se han importado (nuevas, o ya
 *           vistas a las que se les añadió reseña).
 *   update  reseñas ya importadas cuyo texto o aviso de spoilers cambió.
 * Las que la persona borró aquí ({ id: null }) no se vuelven a crear.
 *
 * @param state  { guid: { id, hash } } de lo importado antes.
 */
export function pendingLetterboxdReviews(items, state = {}) {
  const create = [];
  const update = [];
  for (const item of items) {
    if (!item.review) continue;
    const known = state[item.guid];
    if (!known) create.push(item);
    else if (known.id && known.hash !== letterboxdReviewHash(item.review)) update.push({ item, commentId: known.id });
  }
  return { create, update };
}

/** Entradas con "me gusta" aún no aplicadas (una vez por entrada: si luego la quitas de Favoritas, no vuelve). */
export function pendingLetterboxdLikes(items, likedGuids = []) {
  const done = new Set(likedGuids);
  return items.filter((item) => item.liked && !done.has(item.guid));
}
