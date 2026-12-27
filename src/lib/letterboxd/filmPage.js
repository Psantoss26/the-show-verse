// src/lib/letterboxd/filmPage.js
// Ficha de Letterboxd («Letterboxd URI» de la exportación) → su id de TMDb.
// Cada ficha lo lleva en <body data-tmdb-type="movie" data-tmdb-id="4977">: es
// la única forma de saber qué película es sin adivinar por nombre y año.
// Solo servidor.

import { letterboxdFilmUri } from "./export.js";

const USER_AGENT = "TheShowVerse/1.0";
const TIMEOUT_MS = 8000;
const MAX_CONCURRENT = 4;
const MAX_CACHED = 5000;
// El <body> va tras la cabecera; lo que queda de página no se descarga.
const MAX_HEAD_CHARS = 400000;
// Si Letterboxd limita o bloquea, no se insiste: se empareja por nombre y año.
const PAUSE_MS = 5 * 60 * 1000;
// Tampoco si no responde: esperar a cada ficha dejaría la tanda parada.
const MAX_FAILURES = 3;

class LetterboxdUnavailableError extends Error {
  constructor() {
    super("Letterboxd no deja leer la ficha ahora.");
  }
}

/** `<body … data-tmdb-type data-tmdb-id>` → { tmdbId, mediaType } o null. */
export function parseLetterboxdTmdb(html) {
  const body = String(html || "").match(/<body\b[^>]*>/i)?.[0];
  const tmdbId = Number(body?.match(/\bdata-tmdb-id="(\d+)"/i)?.[1]);
  const type = body?.match(/\bdata-tmdb-type="(movie|tv)"/i)?.[1]?.toLowerCase();
  return type && Number.isInteger(tmdbId) && tmdbId > 0 ? { tmdbId, mediaType: type } : null;
}

async function readUntilBody(res) {
  const reader = res.body?.getReader();
  if (!reader) return res.text();
  const decoder = new TextDecoder();
  let html = "";
  while (html.length < MAX_HEAD_CHARS && !/<body\b[^>]*>/i.test(html)) {
    const { done, value } = await reader.read();
    if (done) break;
    html += decoder.decode(value, { stream: true });
  }
  await reader.cancel().catch(() => {});
  return html;
}

/**
 * Lector de fichas: `read(uri)` → { tmdbId, mediaType }, o null si no lo dice
 * (no es una ficha, sin id). Rechaza si ahora no se puede leer (Letterboxd
 * bloquea o no responde): conviene repetirlo otro día. Recuerda lo leído.
 */
export function createLetterboxdFilmReader({ fetchPage = fetch, now = Date.now } = {}) {
  const cache = new Map();
  const queue = [];
  let active = 0;
  let pausedUntil = 0;
  let failures = 0;

  const load = async (uri) => {
    if (now() < pausedUntil) throw new LetterboxdUnavailableError();
    const res = await fetchPage(uri, {
      headers: { "User-Agent": USER_AGENT, Accept: "text/html" },
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.status === 403 || res.status === 429 || res.status >= 500) {
      if (res.status < 500) pausedUntil = now() + PAUSE_MS;
      await res.body?.cancel().catch(() => {});
      throw new LetterboxdUnavailableError();
    }
    failures = 0;
    // El enlace de una entrada del diario acaba en /usuario/film/…: no es la ficha.
    const isFilm = /^https:\/\/letterboxd\.com\/film\/[^/]+\/?$/.test(res.url || "");
    if (!res.ok || !isFilm) {
      await res.body?.cancel().catch(() => {});
      return null;
    }
    return parseLetterboxdTmdb(await readUntilBody(res));
  };

  const next = () => {
    while (active < MAX_CONCURRENT && queue.length) {
      const { uri, done, fail } = queue.shift();
      active += 1;
      load(uri)
        .then(
          (found) => {
            if (found) {
              if (cache.size >= MAX_CACHED) cache.delete(cache.keys().next().value);
              cache.set(uri, found);
            }
            done(found);
          },
          (error) => {
            if (now() >= pausedUntil) {
              failures += 1;
              if (failures >= MAX_FAILURES) {
                failures = 0;
                pausedUntil = now() + PAUSE_MS;
              }
            }
            fail(error);
          },
        )
        .finally(() => {
          active -= 1;
          next();
        });
    }
  };

  return (value) => {
    const uri = letterboxdFilmUri(value);
    if (!uri) return Promise.resolve(null);
    if (cache.has(uri)) return Promise.resolve(cache.get(uri));
    return new Promise((done, fail) => {
      queue.push({ uri, done, fail });
      next();
    });
  };
}

export const readLetterboxdFilm = createLetterboxdFilmReader();
