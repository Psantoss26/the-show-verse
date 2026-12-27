import { tr } from "../language/activeLanguage.js";

// src/lib/letterboxd/export.js
// Lectura de la exportación de datos de Letterboxd (letterboxd.com/data/export):
// un ZIP con diary.csv, watched.csv, ratings.csv, reviews.csv…, o esos CSV
// sueltos. Todo ocurre en el navegador; a /api/letterboxd/import solo viajan
// las películas (nombre, año y enlace a su ficha) y sus visionados, puntuaciones, colecciones y
// reseñas, por tandas.
//
//   - diary.csv    cada visionado registrado, con su fecha real ("Watched Date")
//                  y si fue un rewatch: es el historial.
//   - watched.csv  todas las películas marcadas como vistas. Las que no están en
//                  el diario no tienen fecha de visionado: entran con la fecha
//                  en que se marcaron y solo si no las tienes ya vistas.
//   - ratings.csv  la puntuación actual de cada película (0,5–5 estrellas → 1–10).
//   - likes/films.csv  las películas con "me gusta" (corazón) → Favoritas.
//   - watchlist.csv    la watchlist → Pendientes.
//   - reviews.csv      las reseñas (texto de cada entrada del diario que la
//                      tiene) → reseñas de la ficha, a tu nombre.

// Igual que normalizeText de lib/netflix/resolve (que es de servidor).
export function normalizeText(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[×✕⨯╳]/g, "x")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export const LETTERBOXD_FILES = ["diary.csv", "watched.csv", "ratings.csv", "watchlist.csv", "reviews.csv", "likes/films.csv"];
// Sueltos (sin ZIP), el de likes se llama solo "films.csv".
const LOOSE_FILES = { "diary.csv": "diary.csv", "watched.csv": "watched.csv", "ratings.csv": "ratings.csv", "watchlist.csv": "watchlist.csv", "reviews.csv": "reviews.csv", "films.csv": "likes/films.csv" };
// Mismo máximo que las reseñas que llegan por el RSS (backend letterboxdRss).
export const LETTERBOXD_REVIEW_MAX = 2000;
export const LETTERBOXD_CHUNK_FILMS = 60;

// ---------------------------------------------------------------------------
// ZIP (solo lo necesario: entradas "stored" y "deflate", sin ZIP64). La
// descompresión la hace la plataforma (DecompressionStream, Baseline 2023).

function readUint16(view, offset) {
  return view.getUint16(offset, true);
}

function readUint32(view, offset) {
  return view.getUint32(offset, true);
}

async function inflateRaw(bytes) {
  if (typeof DecompressionStream === "undefined") {
    throw new Error(tr("Este navegador no puede abrir el ZIP. Sube los archivos CSV sueltos."));
  }
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/**
 * Entradas de un ZIP: [{ name, read() → Promise<Uint8Array> }].
 */
export function listZipEntries(buffer) {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const decoder = new TextDecoder();

  // Fin del directorio central: 22 bytes + comentario (hasta 64 KiB).
  let eocd = -1;
  const minOffset = Math.max(0, bytes.length - 22 - 0xffff);
  for (let offset = bytes.length - 22; offset >= minOffset; offset -= 1) {
    if (readUint32(view, offset) === 0x06054b50) {
      eocd = offset;
      break;
    }
  }
  if (eocd < 0) throw new Error(tr("El archivo no es un ZIP válido."));

  const count = readUint16(view, eocd + 10);
  let offset = readUint32(view, eocd + 16);
  const entries = [];

  for (let index = 0; index < count; index += 1) {
    if (readUint32(view, offset) !== 0x02014b50) break;
    const method = readUint16(view, offset + 10);
    const compressedSize = readUint32(view, offset + 20);
    const nameLength = readUint16(view, offset + 28);
    const extraLength = readUint16(view, offset + 30);
    const commentLength = readUint16(view, offset + 32);
    const localOffset = readUint32(view, offset + 42);
    const name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLength));
    offset += 46 + nameLength + extraLength + commentLength;

    entries.push({
      name,
      async read() {
        const localNameLength = readUint16(view, localOffset + 26);
        const localExtraLength = readUint16(view, localOffset + 28);
        const start = localOffset + 30 + localNameLength + localExtraLength;
        const data = bytes.subarray(start, start + compressedSize);
        if (method === 0) return data;
        if (method === 8) return inflateRaw(data);
        throw new Error(tr("Compresión no soportada en {name}.", { name }));
      },
    });
  }

  return entries;
}

// Los CSV del perfil están en la raíz del ZIP (o dentro de una sola carpeta) y
// los "me gusta" en likes/films.csv. Los de deleted/, orphaned/ o lists/ tienen
// los mismos nombres y no valen.
export function exportFileName(path) {
  let parts = String(path || "").split("/").filter(Boolean).map((part) => part.toLowerCase());
  if (parts.some((part) => /^(deleted|orphaned|lists|reviews)$/.test(part))) return null;
  // Carpeta contenedora opcional ("letterboxd-ana-2024-…/diary.csv").
  if (parts.length === 3 || (parts.length === 2 && parts[0] !== "likes")) parts = parts.slice(1);
  const relative = parts.join("/");
  return LETTERBOXD_FILES.includes(relative) ? relative : null;
}

/**
 * Lee los CSV de la exportación a partir de los archivos elegidos (un ZIP o
 * los CSV sueltos). Devuelve { "diary.csv": texto, ... } con los que haya.
 */
export async function readLetterboxdFiles(files) {
  const texts = {};
  for (const file of Array.from(files || [])) {
    const name = String(file?.name || "").toLowerCase();
    if (name.endsWith(".zip")) {
      const entries = listZipEntries(await file.arrayBuffer());
      const decoder = new TextDecoder();
      for (const entry of entries) {
        const key = exportFileName(entry.name);
        if (!key || texts[key]) continue;
        texts[key] = decoder.decode(await entry.read());
      }
    } else if (LOOSE_FILES[name]) {
      texts[LOOSE_FILES[name]] = await file.text();
    }
  }
  return texts;
}

// ---------------------------------------------------------------------------
// CSV

export function parseCsv(text) {
  const source = String(text || "").replace(/^﻿/, "");
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    const next = source[index + 1];

    if (char === '"') {
      if (quoted && next === '"') {
        cell += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
      continue;
    }
    if (char === "," && !quoted) {
      row.push(cell);
      cell = "";
      continue;
    }
    if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && next === "\n") index += 1;
      row.push(cell);
      if (row.some((value) => value.trim())) rows.push(row);
      row = [];
      cell = "";
      continue;
    }
    cell += char;
  }

  row.push(cell);
  if (row.some((value) => value.trim())) rows.push(row);
  if (rows.length < 2) return [];

  const headers = rows[0].map((value) => value.trim().toLowerCase());
  return rows.slice(1).map((values) => {
    const item = {};
    headers.forEach((header, index) => {
      item[header] = values[index]?.trim() || "";
    });
    return item;
  });
}

// ---------------------------------------------------------------------------
// Normalización

/** "2023-05-14" → mediodía UTC de ese día (el mismo día en cualquier huso de Europa/América). */
export function letterboxdDay(value) {
  const match = String(value || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** Estrellas de Letterboxd (0,5–5) → puntuación 1–10. */
export function letterboxdRating(value) {
  const stars = Number(String(value || "").replace(",", "."));
  if (!Number.isFinite(stars) || stars <= 0) return null;
  const rating = Math.round(stars * 2);
  return rating >= 1 && rating <= 10 ? rating : null;
}

const HTML_ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/**
 * Texto de una reseña de la exportación. Letterboxd la guarda con su HTML
 * básico (<i>, <b>, <a>, <blockquote>, <br>, párrafos): aquí queda en texto
 * plano con sus párrafos y saltos de línea, como las reseñas del RSS.
 */
export function letterboxdReviewBody(value) {
  const text = String(value || "")
    .replace(/\r\n?/g, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|blockquote)>\s*/gi, "\n\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, entity) => {
      if (entity[0] === "#") {
        const code = entity[1].toLowerCase() === "x" ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
        return Number.isInteger(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
      }
      return HTML_ENTITIES[entity.toLowerCase()] ?? match;
    })
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (!text) return "";
  return text.length > LETTERBOXD_REVIEW_MAX ? `${text.slice(0, LETTERBOXD_REVIEW_MAX - 1).trimEnd()}…` : text;
}

export function letterboxdFilmKey(name, year) {
  const title = normalizeText(name);
  if (!title) return "";
  const safeYear = /^\d{4}$/.test(String(year || "").trim()) ? String(year).trim() : "";
  return `${title}|${safeYear}`;
}

/**
 * Enlace a una ficha de Letterboxd tal como sale en la exportación
 * (https://boxd.it/23wW), o "" si no lo es: el servidor lo abre, así que no
 * vale ninguna otra dirección.
 */
export function letterboxdFilmUri(value) {
  const match = String(value || "")
    .trim()
    .match(/^https?:\/\/(boxd\.it\/[a-z0-9]+|(?:www\.)?letterboxd\.com\/film\/[a-z0-9-]+)\/?$/i);
  return match ? `https://${match[1].replace(/^www\./i, "")}` : "";
}

/**
 * De los CSV a { films, history, ratings }:
 *   films    [{ key, name, year, uri? }]   (uri: la ficha en Letterboxd)
 *   history  [{ film, watchedAt, rewatch, undated }]
 *   ratings  [{ film, rating, ratedAt }]
 *   favorites [{ film, addedAt }]   (likes/films.csv)
 *   watchlist [{ film, addedAt }]   (watchlist.csv)
 *   reviews   [{ film, body, spoiler, reviewedAt, uri }]   (reviews.csv)
 */
export function buildLetterboxdImport(texts = {}) {
  const films = new Map();
  const keyByUri = new Map();
  // `isFilmLink`: en watched, ratings, likes y watchlist «Letterboxd URI» es la
  // ficha de la película; en diary y reviews, la entrada, que no sirve.
  const addFilm = (row, isFilmLink = false) => {
    const name = String(row?.name || "").trim();
    const year = String(row?.year || "").trim();
    let key = letterboxdFilmKey(name, year);
    if (!key) return "";
    const uri = isFilmLink ? letterboxdFilmUri(row["letterboxd uri"]) : "";
    if (uri && keyByUri.has(uri)) return keyByUri.get(uri);
    // Otra ficha con el mismo nombre y año: es otra película.
    if (uri && films.get(key)?.uri) key = `${key}|${uri}`;
    if (!films.has(key)) films.set(key, { key, name, year: /^\d{4}$/.test(year) ? Number(year) : null });
    if (uri) {
      films.get(key).uri = uri;
      keyByUri.set(uri, key);
    }
    return key;
  };

  const history = [];
  const diaryFilms = new Set();
  const diaryRatings = new Map();
  for (const row of parseCsv(texts["diary.csv"])) {
    const film = addFilm(row);
    const watchedAt = letterboxdDay(row["watched date"]) || letterboxdDay(row.date);
    if (!film || !watchedAt) continue;
    diaryFilms.add(film);
    history.push({ film, watchedAt, rewatch: /^yes$/i.test(row.rewatch || ""), undated: false });
    const rating = letterboxdRating(row.rating);
    // La puntuación del registro más reciente del diario, por si falta ratings.csv.
    const previous = diaryRatings.get(film);
    if (rating && (!previous || previous.ratedAt <= watchedAt)) {
      diaryRatings.set(film, { film, rating, ratedAt: watchedAt });
    }
  }

  for (const row of parseCsv(texts["watched.csv"])) {
    const film = addFilm(row, true);
    if (!film || diaryFilms.has(film)) continue;
    diaryFilms.add(film);
    history.push({ film, watchedAt: letterboxdDay(row.date), rewatch: false, undated: true });
  }

  const ratings = new Map();
  for (const row of parseCsv(texts["ratings.csv"])) {
    const film = addFilm(row, true);
    const rating = letterboxdRating(row.rating);
    if (!film || !rating) continue;
    ratings.set(film, { film, rating, ratedAt: letterboxdDay(row.date) });
  }
  for (const [film, item] of diaryRatings) {
    if (!ratings.has(film)) ratings.set(film, item);
  }

  const collection = (text) => {
    const items = new Map();
    for (const row of parseCsv(text)) {
      const film = addFilm(row, true);
      if (film && !items.has(film)) items.set(film, { film, addedAt: letterboxdDay(row.date) });
    }
    return [...items.values()];
  };
  const favorites = collection(texts["likes/films.csv"]);
  const watchlist = collection(texts["watchlist.csv"]);

  // Una por entrada del diario con reseña (una película puede tener varias,
  // una por visionado). "Letterboxd URI" es el enlace de esa reseña.
  const reviews = [];
  for (const row of parseCsv(texts["reviews.csv"])) {
    const film = addFilm(row);
    const body = letterboxdReviewBody(row.review);
    const reviewedAt = letterboxdDay(row.date) || letterboxdDay(row["watched date"]);
    if (!film || !body || !reviewedAt) continue;
    reviews.push({
      film,
      body,
      spoiler: /^(yes|true|1)$/i.test(row.spoilers || row.spoiler || ""),
      reviewedAt,
      uri: row["letterboxd uri"] || null,
    });
  }

  return { films: [...films.values()], history, ratings: [...ratings.values()], favorites, watchlist, reviews };
}

/** El título de una clave de letterboxdFilmKey, sin el año. */
const filmTitleKey = (key) => String(key).split("|")[0];

/**
 * Películas de la cuenta por cada grupo de palabras seguidas de su título:
 * «paprika» lleva a «Paprika» y a «Paprika: The Dream CG World».
 */
function filmsByPhrase(films) {
  const index = new Map();
  for (const { key } of films) {
    const words = filmTitleKey(key).split(" ");
    for (let from = 0; from < words.length; from += 1) {
      for (let to = from + 1; to <= words.length; to += 1) {
        const phrase = words.slice(from, to).join(" ");
        if (!index.has(phrase)) index.set(phrase, new Set());
        index.get(phrase).add(key);
      }
    }
  }
  return index;
}

/**
 * Reparte la importación en tandas de películas, cada una con sus visionados y
 * puntuaciones. `rivals`: las demás películas de la cuenta cuyo título contiene
 * el de una de la tanda; sus filas son legítimas (backend/src/lib/letterboxdRepair).
 */
export function chunkLetterboxdImport(data, size = LETTERBOXD_CHUNK_FILMS) {
  // Las homónimas, seguidas: van en la misma tanda (ver pendingLetterboxdImport).
  const groups = [...Map.groupBy(Array.isArray(data?.films) ? data.films : [], (film) => filmTitleKey(film.key)).values()];
  const historyByFilm = Map.groupBy(data?.history || [], (item) => item.film);
  const ratingsByFilm = Map.groupBy(data?.ratings || [], (item) => item.film);
  const favoritesByFilm = Map.groupBy(data?.favorites || [], (item) => item.film);
  const watchlistByFilm = Map.groupBy(data?.watchlist || [], (item) => item.film);
  const reviewsByFilm = Map.groupBy(data?.reviews || [], (item) => item.film);
  const similar = filmsByPhrase(data?.library || data?.films || []);
  const chunks = [];
  const batches = [];
  for (const group of groups) {
    const last = batches.at(-1);
    if (last && last.length + group.length <= size) last.push(...group);
    else batches.push([...group]);
  }
  for (const chunkFilms of batches) {
    const rivals = new Set();
    for (const { key } of chunkFilms) {
      for (const other of similar.get(filmTitleKey(key)) || []) if (other !== key) rivals.add(other);
    }
    chunks.push({
      films: chunkFilms,
      rivals: [...rivals],
      history: chunkFilms.flatMap((film) => historyByFilm.get(film.key) || []),
      ratings: chunkFilms.flatMap((film) => ratingsByFilm.get(film.key) || []),
      favorites: chunkFilms.flatMap((film) => favoritesByFilm.get(film.key) || []),
      watchlist: chunkFilms.flatMap((film) => watchlistByFilm.get(film.key) || []),
      reviews: chunkFilms.flatMap((film) => reviewsByFilm.get(film.key) || []),
    });
  }
  return chunks;
}

// ---------------------------------------------------------------------------
// Sincronización incremental (exportación periódica por la extensión): cada
// visionado, puntuación, favorita y pendiente tienen una clave; solo se envía
// lo que no se envió antes. Una nota cambiada tiene otra clave, así que vuelve
// a enviarse. Quitar algo en Letterboxd no lo quita aquí.

export function letterboxdHistoryKey(item) {
  return `h|${item.film}|${item.watchedAt}|${item.undated ? 1 : 0}`;
}

export function letterboxdRatingKey(item) {
  return `r|${item.film}|${item.rating}`;
}

export function letterboxdFavoriteKey(item) {
  return `f|${item.film}`;
}

export function letterboxdWatchlistKey(item) {
  return `w|${item.film}`;
}

// Por reseña (su enlace), no por película: cada visionado puede tener la suya.
export function letterboxdReviewKey(item) {
  return `v|${item.uri || `${item.film}|${item.reviewedAt}`}`;
}

/** Lo que falta por enviar: visionados, notas, favoritas, pendientes y reseñas nuevos, con sus películas. */
export function pendingLetterboxdImport(data, syncedKeys = new Set()) {
  const history = (data?.history || []).filter((item) => !syncedKeys.has(letterboxdHistoryKey(item)));
  const ratings = (data?.ratings || []).filter((item) => !syncedKeys.has(letterboxdRatingKey(item)));
  const favorites = (data?.favorites || []).filter((item) => !syncedKeys.has(letterboxdFavoriteKey(item)));
  const watchlist = (data?.watchlist || []).filter((item) => !syncedKeys.has(letterboxdWatchlistKey(item)));
  const reviews = (data?.reviews || []).filter((item) => !syncedKeys.has(letterboxdReviewKey(item)));
  const used = new Set([...history, ...ratings, ...favorites, ...watchlist, ...reviews].map((item) => item.film));
  // Con sus homónimas, aunque ya se enviaran: así el servidor sabe que también
  // están en la cuenta y no toma sus filas por un emparejamiento equivocado.
  const titles = new Set([...used].map(filmTitleKey));
  const library = data?.films || [];
  const films = library.filter((film) => titles.has(filmTitleKey(film.key)));
  // `library`: toda la cuenta, para saber qué otras películas se parecen a las de una tanda.
  return { films, library, history, ratings, favorites, watchlist, reviews };
}

/**
 * Claves de una tanda ya importada. Sin las de `unconfirmed` (películas que no
 * se pudieron comprobar en su ficha): se vuelven a enviar en la siguiente.
 */
export function letterboxdChunkKeys(chunk, unconfirmed = []) {
  const skip = new Set(unconfirmed);
  const keys = (items, keyOf) => (items || []).filter((item) => !skip.has(item.film)).map(keyOf);
  return [
    ...keys(chunk?.history, letterboxdHistoryKey),
    ...keys(chunk?.ratings, letterboxdRatingKey),
    ...keys(chunk?.favorites, letterboxdFavoriteKey),
    ...keys(chunk?.watchlist, letterboxdWatchlistKey),
    ...keys(chunk?.reviews, letterboxdReviewKey),
  ];
}
