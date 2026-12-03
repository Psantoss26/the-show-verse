// letterboxd-push.js - Envío a Letterboxd de lo que la persona hace en The Show Verse.
//
// Letterboxd no tiene API pública de escritura. Su web usa una API interna
// (letterboxd.com/api/v0) con la cookie de sesión y una cabecera X-CSRF-TOKEN
// que lleva el valor `supermodelCSRF` de cualquier página. La extensión hace
// lo mismo con la sesión de letterboxd.com de este navegador:
//
//   1. Pide la cola a The Show Verse (GET /api/letterboxd/outbox, token de la
//      extensión). Solo trae algo si la opción está activada en Ajustes.
//   2. Resuelve cada película con letterboxd.com/tmdb/<id>/ (redirige a su
//      ficha, que trae su identificador, el CSRF y si hay sesión).
//   3. Registra cada acción y confirma el resultado (POST …/outbox/ack).
//
// La app Android usa este mismo archivo (copiado a sus assets por
// android-companion/app/build.gradle.kts) en un WebView sobre letterboxd.com:
// allí Kotlin pide la cola y confirma, y llama a sendLetterboxdPushItems.
//
// Un visionado o una reseña son entradas nuevas: enviarlas dos veces las
// duplica. Antes de enviarlas se apuntan en storage y, si la confirmación a
// The Show Verse se pierde, la siguiente pasada la da por hecha sin repetir.

const LETTERBOXD_PUSH_ORIGIN = "https://letterboxd.com";
const LETTERBOXD_PUSH_TIMEOUT_MS = 30000;
const LETTERBOXD_PUSH_SENT_KEY = "letterboxdPushSent";
const LETTERBOXD_PUSH_SENT_MAX = 500;
const LETTERBOXD_PUSH_ENTRY_ACTIONS = new Set(["watch", "review"]);

function decodeHtmlEntities(value) {
  return String(value || "")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/**
 * Datos de la ficha de una película: { lid, uid, csrf, loggedIn }. Lo que
 * falte queda en null.
 */
function parseLetterboxdFilmPage(html) {
  const text = String(html || "");
  let lid = null;
  let uid = null;
  const meta = text.match(/<meta\s+name="production:identifier"\s+content="([^"]*)"/i);
  if (meta) {
    try {
      const identifier = JSON.parse(decodeHtmlEntities(meta[1]));
      lid = identifier.lid || null;
      uid = identifier.uid || null;
    } catch (_) {}
  }
  if (!uid) uid = (text.match(/viewingable\.uid\s*=\s*'(film:\d+)'/) || [])[1] || null;
  const csrf = (text.match(/supermodelCSRF\s*=\s*['"]([^'"]+)['"]/) || [])[1] || null;
  // La ficha declara `person = { loggedIn: false, ... }` y, más abajo, con
  // sesión, `person.loggedIn = true`: vale la última asignación.
  const assignments = [...text.matchAll(/\bloggedIn\s*[:=]\s*(true|false)/g)];
  const loggedIn = assignments.length ? assignments[assignments.length - 1][1] : undefined;
  return { lid, uid, csrf, loggedIn: loggedIn === "true" ? true : loggedIn === "false" ? false : null };
}

/** Nota de la cola (1-10, medias estrellas) → estrellas de Letterboxd (0,5-5). */
function letterboxdStars(value) {
  const number = Number(value);
  if (value == null || !Number.isFinite(number) || number <= 0) return null;
  return Math.min(10, Math.max(1, Math.round(number))) / 2;
}

function letterboxdPushFetch(url, init = {}) {
  return fetch(url, {
    credentials: "include",
    redirect: "follow",
    cache: "no-store",
    signal: AbortSignal.timeout(LETTERBOXD_PUSH_TIMEOUT_MS),
    ...init,
  });
}

class LetterboxdPushError extends Error {
  constructor(message, { retry = true, code = null } = {}) {
    super(message);
    this.retry = retry;
    this.code = code;
  }
}

async function resolveLetterboxdFilm(tmdbId) {
  let res;
  try {
    res = await letterboxdPushFetch(`${LETTERBOXD_PUSH_ORIGIN}/tmdb/${Number(tmdbId)}/`);
  } catch (err) {
    throw new LetterboxdPushError(`Letterboxd no responde (${err.message})`);
  }
  if (res.status === 404) throw new LetterboxdPushError("La película no está en Letterboxd", { retry: false });
  if (!res.ok) throw new LetterboxdPushError(`Letterboxd respondió HTTP ${res.status}`);
  const film = parseLetterboxdFilmPage(await res.text());
  if (film.loggedIn === false) throw new LetterboxdPushError("No has iniciado sesión en letterboxd.com", { code: "not_logged_in" });
  if (!film.lid || !film.uid) {
    // Sin identificador: o no es la ficha de una película (p. ej. un reto de
    // Cloudflare) o Letterboxd cambió su HTML. Se reintenta.
    throw new LetterboxdPushError("No se pudo leer la ficha de Letterboxd");
  }
  if (!film.csrf) throw new LetterboxdPushError("No se encontró el token CSRF de Letterboxd");
  return film;
}

async function letterboxdApi(film, method, path, body) {
  let res;
  try {
    res = await letterboxdPushFetch(`${LETTERBOXD_PUSH_ORIGIN}/api/v0${path}`, {
      method,
      headers: { "Content-Type": "application/json", Accept: "application/json", "X-CSRF-TOKEN": film.csrf },
      body: JSON.stringify(body),
    });
  } catch (err) {
    throw new LetterboxdPushError(`Letterboxd no responde (${err.message})`);
  }
  if (res.ok) return;
  const detail = (await res.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 160);
  if (res.status === 401) throw new LetterboxdPushError("No has iniciado sesión en letterboxd.com", { code: "not_logged_in" });
  // 400/404/422: Letterboxd rechaza esa petición en concreto; repetirla no
  // cambiará nada. 403 puede ser el CSRF caducado y 429/5xx, pasajeros.
  const retry = !(res.status === 400 || res.status === 404 || res.status === 422);
  throw new LetterboxdPushError(`Letterboxd respondió HTTP ${res.status}${detail ? `: ${detail}` : ""}`, { retry });
}

async function setLetterboxdLike(film, liked) {
  let res;
  try {
    res = await letterboxdPushFetch(`${LETTERBOXD_PUSH_ORIGIN}/s/${film.uid}/like/`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8", "X-Requested-With": "XMLHttpRequest" },
      body: new URLSearchParams({ liked: liked ? "true" : "false", __csrf: film.csrf }).toString(),
    });
  } catch (err) {
    throw new LetterboxdPushError(`Letterboxd no responde (${err.message})`);
  }
  if (!res.ok) throw new LetterboxdPushError(`Letterboxd respondió HTTP ${res.status} al «me gusta»`);
  const json = await res.json().catch(() => null);
  if (json && json.result === false) {
    throw new LetterboxdPushError(`Letterboxd no guardó el «me gusta»${json.messages ? `: ${String(json.messages).slice(0, 120)}` : ""}`);
  }
}

/** Registra en Letterboxd una acción de la cola. Lanza LetterboxdPushError si falla. */
async function sendLetterboxdPushItem(item, film) {
  switch (item.action) {
    case "watch": {
      const body = {
        productionId: film.lid,
        diaryDetails: { diaryDate: item.date, rewatch: Boolean(item.rewatch) },
        tags: [],
        like: Boolean(item.liked),
      };
      const stars = letterboxdStars(item.rating);
      if (stars != null) body.rating = stars;
      // La reseña pendiente de la película va en la misma entrada del diario.
      const reviewText = String(item.review?.body || "").trim();
      if (reviewText) body.review = { text: reviewText, containsSpoilers: Boolean(item.review.spoiler) };
      return letterboxdApi(film, "POST", "/production-log-entries", body);
    }
    case "review": {
      const text = String(item.body || "").trim();
      if (!text) throw new LetterboxdPushError("Reseña vacía", { retry: false });
      const body = {
        productionId: film.lid,
        review: { text, containsSpoilers: Boolean(item.spoiler) },
        tags: [],
      };
      // Reseña sin visionado: la nota y el me gusta actuales van con ella.
      // El me gusta solo se manda si lo hay: una entrada no debe quitarlo.
      const stars = letterboxdStars(item.rating);
      if (stars != null) body.rating = stars;
      if (item.liked) body.like = true;
      return letterboxdApi(film, "POST", "/production-log-entries", body);
    }
    case "rate":
      return letterboxdApi(film, "PATCH", `/me/rate/${encodeURIComponent(film.lid)}`, { rating: letterboxdStars(item.rating) });
    case "watchlist":
      return letterboxdApi(film, "PATCH", `/me/watchlist/${encodeURIComponent(film.lid)}`, { inWatchlist: Boolean(item.inWatchlist) });
    case "like":
      return setLetterboxdLike(film, Boolean(item.liked));
    default:
      throw new LetterboxdPushError(`Acción desconocida: ${item.action}`, { retry: false });
  }
}

async function readSentIds(storage) {
  const stored = await storage.get(LETTERBOXD_PUSH_SENT_KEY);
  return Array.isArray(stored?.[LETTERBOXD_PUSH_SENT_KEY]) ? stored[LETTERBOXD_PUSH_SENT_KEY] : [];
}

async function writeSentIds(storage, ids) {
  await storage.set({ [LETTERBOXD_PUSH_SENT_KEY]: ids.slice(-LETTERBOXD_PUSH_SENT_MAX) });
}

/**
 * Envía a Letterboxd una tanda de la cola (lo que devuelve /api/letterboxd/outbox)
 * desde un contexto con la sesión de letterboxd.com: la extensión o el WebView
 * de la app Android (que carga este mismo archivo). Devuelve
 *   { results: [{ id, ok, error?, retry? }], skipped: [id], stopped: null | { code, error } }
 *
 * `storage` guarda los visionados y reseñas ya enviados (get/set al estilo de
 * chrome.storage.local).
 */
async function sendLetterboxdPushItems(items, storage) {
  const sentIds = await readSentIds(storage);
  const films = new Map();
  const results = [];
  let stopped = null;

  // Una entrada enviada confirma también las filas que lleva dentro (la
  // reseña que fue con el visionado).
  const pushOk = (item) => {
    results.push({ id: item.id, ok: true });
    for (const id of Array.isArray(item.mergedIds) ? item.mergedIds : []) results.push({ id, ok: true });
  };

  for (const item of items) {
    if (LETTERBOXD_PUSH_ENTRY_ACTIONS.has(item.action) && sentIds.includes(item.id)) {
      // Ya se registró en una pasada anterior cuya confirmación no llegó.
      pushOk(item);
      continue;
    }
    try {
      if (!films.has(item.tmdbId)) films.set(item.tmdbId, await resolveLetterboxdFilm(item.tmdbId));
      const film = films.get(item.tmdbId);
      if (LETTERBOXD_PUSH_ENTRY_ACTIONS.has(item.action)) {
        // Se apunta ANTES: si la respuesta se pierde con la entrada ya creada,
        // es mejor no repetirla que duplicarla en el diario.
        sentIds.push(item.id);
        await writeSentIds(storage, sentIds);
      }
      try {
        await sendLetterboxdPushItem(item, film);
      } catch (err) {
        if (LETTERBOXD_PUSH_ENTRY_ACTIONS.has(item.action)) {
          sentIds.splice(sentIds.indexOf(item.id), 1);
          await writeSentIds(storage, sentIds);
        }
        throw err;
      }
      pushOk(item);
    } catch (err) {
      if (err?.code === "not_logged_in") {
        // Sin sesión no se gasta un intento: todo sigue pendiente.
        stopped = { code: "not_logged_in", error: err.message };
        break;
      }
      results.push({ id: item.id, ok: false, error: String(err?.message || err), retry: err?.retry !== false });
    }
  }

  // Lo que no llegó a intentarse suelta su reserva en The Show Verse: otro
  // dispositivo (el ordenador o el móvil) puede enviarlo ya.
  const handled = new Set(results.map((result) => result.id));
  const skipped = items
    .filter((item) => !handled.has(item.id))
    .flatMap((item) => [item.id, ...(Array.isArray(item.mergedIds) ? item.mergedIds : [])]);
  return { results, skipped, stopped };
}

/** Tras confirmar a The Show Verse, olvida lo apuntado de esas filas. */
async function forgetLetterboxdSentIds(storage, ids) {
  const acked = new Set(ids);
  await writeSentIds(storage, (await readSentIds(storage)).filter((id) => !acked.has(id)));
}

/**
 * Una pasada: pide la cola, envía y confirma. Devuelve
 *   { success: true, enabled, sent, failed, skipped }
 *   { success: false, code: "not_logged_in" | "unauthorized" | "network", error }
 *
 * `storage` es chrome.storage.local (o un doble en los tests).
 */
async function pushLetterboxdOutbox({ origin, syncToken, storage }) {
  const auth = { Authorization: `Bearer ${syncToken}` };
  let outbox;
  try {
    const res = await fetch(`${origin}/api/letterboxd/outbox`, {
      credentials: "omit", cache: "no-store", headers: auth, signal: AbortSignal.timeout(LETTERBOXD_PUSH_TIMEOUT_MS),
    });
    if (res.status === 401) return { success: false, code: "unauthorized", error: "Token de sincronización no válido" };
    if (!res.ok) return { success: false, code: "network", error: `The Show Verse respondió HTTP ${res.status}` };
    outbox = await res.json();
  } catch (err) {
    return { success: false, code: "network", error: err.message };
  }

  const items = Array.isArray(outbox?.items) ? outbox.items : [];
  if (!outbox?.enabled || !items.length) return { success: true, enabled: Boolean(outbox?.enabled), sent: 0, failed: 0, skipped: 0 };

  const { results, skipped, stopped } = await sendLetterboxdPushItems(items, storage);

  if (results.length || skipped.length) {
    try {
      const res = await fetch(`${origin}/api/letterboxd/outbox/ack`, {
        method: "POST",
        credentials: "omit",
        headers: { ...auth, "Content-Type": "application/json" },
        body: JSON.stringify({ results, skipped }),
        signal: AbortSignal.timeout(LETTERBOXD_PUSH_TIMEOUT_MS),
      });
      if (res.ok) await forgetLetterboxdSentIds(storage, results.map((result) => result.id));
    } catch (_) {
      // Lo enviado sigue apuntado: la próxima pasada lo confirma sin repetirlo.
    }
  }

  const sent = results.filter((result) => result.ok).length;
  const failed = results.length - sent;
  if (stopped) return { success: false, ...stopped, sent, failed };
  const handled = new Set(results.map((result) => result.id));
  return { success: true, enabled: true, sent, failed, skipped: items.filter((item) => !handled.has(item.id)).length };
}
