// src/lib/pushMessages.js
// Reglas PURAS de las notificaciones push (sin BD ni red): qué alertas se
// avisan en el dispositivo y con qué texto. Las alertas salen de
// getUserNotifications (notifications.js), así que el push y la campana del
// navbar cuentan siempre lo mismo.

// Solo se avisa de lo recién ocurrido: una alerta que ya tenía un rato cuando
// se calcula (p. ej. una suscripción nueva) no debe llegar como si fuera nueva.
export const PUSH_FRESH_MS = 15 * 60 * 1000;

const POSTER_BASE = 'https://image.tmdb.org/t/p/w342';

// Mismos nombres que la campana (src/lib/notifications/alerts.js).
const PLATFORM_LABELS = {
  netflix: 'Netflix',
  primevideo: 'Prime Video',
  prime: 'Prime Video',
  amazon: 'Prime Video',
  max: 'Max',
  hbomax: 'Max',
  disney: 'Disney+',
  disneyplus: 'Disney+',
  crunchyroll: 'Crunchyroll',
  plex: 'Plex',
  appletv: 'Apple TV+',
  movistar: 'Movistar+',
  filmin: 'Filmin',
  skyshowtime: 'SkyShowtime',
};

function platformLabel(platform) {
  const key = String(platform || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return PLATFORM_LABELS[key] || null;
}

function pad(n) {
  return String(n).padStart(2, '0');
}

function episodeCode(item) {
  if (item?.season == null || item?.episode == null) return null;
  return `S${pad(item.season)}E${pad(item.episode)}`;
}

/** Alertas de listas colaborativas: las causa una persona (`actor`) en una lista (`list`). */
function isListAlert(item) {
  return item?.type === 'list_invite' || item?.type === 'list_accepted';
}

/** Ficha a la que lleva la alerta. Mismo criterio que getActivityDetailsHref. */
export function alertUrl(item) {
  if (item?.type === 'new_follower') {
    return item.follower?.username ? `/u/${encodeURIComponent(item.follower.username)}` : '/';
  }
  if (isListAlert(item)) return item.list?.id ? `/lists/${encodeURIComponent(item.list.id)}` : '/';
  const id = Number(item?.tmdbId);
  if (!Number.isInteger(id) || id <= 0) return '/';
  if (item.mediaType === 'tv' && item.season != null && item.episode != null) {
    return `/details/tv/${id}/season/${item.season}/episode/${item.episode}`;
  }
  if (item.mediaType === 'tv' && item.season != null) return `/details/tv/${id}/season/${item.season}`;
  return `/details/${item.mediaType === 'tv' ? 'tv' : 'movie'}/${id}`;
}

const TEXTS = {
  es: {
    review: 'Escribe tu reseña',
    rate: (target, withReview) => `${withReview ? 'Puntúa y reseña' : 'Puntúa'} ${target}`,
    episode: (code) => `el episodio ${code}`,
    season: (n) => `la temporada ${n}`,
    show: 'la serie',
    movie: 'la película',
    added: (code) => `${code ? `${code} se ha añadido` : 'Añadida'} a Continuar viendo`,
    finished: (code) => (code ? `Has terminado ${code}` : 'Has terminado la película'),
    seasonCompleted: (n) => `Has completado la temporada ${n}`,
    showCompleted: 'Has completado la serie',
    nextInSaga: (after) => (after ? `Siguiente de la saga después de ${after}` : 'Siguiente de la saga'),
    newFollower: 'Ha empezado a seguirte',
    listInvite: (name) => `Te invita a colaborar en la lista «${name}»`,
    listAccepted: (name) => `Ya colabora en tu lista «${name}»`,
    test: 'Las notificaciones funcionan en este dispositivo.',
  },
  // Mismas frases que la campana en inglés (src/lib/language/en.js).
  en: {
    review: 'Write your review',
    rate: (target, withReview) => `${withReview ? 'Rate and review' : 'Rate'} ${target}`,
    episode: (code) => `episode ${code}`,
    season: (n) => `season ${n}`,
    show: 'the series',
    movie: 'the movie',
    added: (code) => (code ? `${code} was added to Continue watching` : 'Added to Continue watching'),
    finished: (code) => (code ? `You finished ${code}` : 'You finished the movie'),
    seasonCompleted: (n) => `You completed season ${n}`,
    showCompleted: 'You completed the series',
    nextInSaga: (after) => (after ? `Next in the saga after ${after}` : 'Next in the saga'),
    newFollower: 'Started following you',
    listInvite: (name) => `Invited you to collaborate on the list “${name}”`,
    listAccepted: (name) => `Now collaborates on your list “${name}”`,
    test: 'Notifications are working on this device.',
  },
};

const textsFor = (language) => (language === 'en' ? TEXTS.en : TEXTS.es);

/** Texto de la notificación de prueba. */
export const testPushBody = (language) => textsFor(language).test;

function reminderText(item, texts) {
  if (!item.needsRating) return texts.review;
  let target = item.mediaType === 'tv' ? texts.show : texts.movie;
  if (item.level === 'episode' || (item.season != null && item.episode != null)) {
    target = texts.episode(episodeCode(item));
  } else if (item.level === 'season' || item.season != null) {
    target = texts.season(item.season);
  }
  return texts.rate(target, item.needsReview);
}

function eventText(item, texts) {
  const code = episodeCode(item);
  switch (item.type) {
    case 'cw_added': {
      const platform = platformLabel(item.platform);
      return `${texts.added(code)}${platform ? ` · ${platform}` : ''}`;
    }
    case 'auto_watched':
      return texts.finished(code);
    case 'season_completed':
      return texts.seasonCompleted(item.season);
    case 'show_completed':
      return texts.showCompleted;
    case 'collection_next':
      return texts.nextInSaga(item.afterTitle);
    case 'new_follower':
      return texts.newFollower;
    case 'list_invite':
      return texts.listInvite(item.list?.name);
    case 'list_accepted':
      return texts.listAccepted(item.list?.name);
    default:
      return null;
  }
}

// Solo URLs: un avatar subido llega como `data:` (varios KB) y no cabe en el
// mensaje push, que tiene un límite de tamaño.
function remoteImage(url) {
  return typeof url === 'string' && /^https?:\/\//i.test(url) ? url : null;
}

function time(value) {
  const t = new Date(value).getTime();
  return Number.isFinite(t) ? t : 0;
}

/**
 * Notificaciones a enviar para las alertas RECIENTES. Las del mismo título se
 * juntan en una sola ("Has terminado S01E03. Puntúa el episodio S01E03"), para
 * que terminar algo no dispare dos avisos seguidos. La actividad propia
 * ("Has visto…") no se avisa: ya la cubre el recordatorio de puntuar.
 *
 * `delivered`: ids ya enviados, que no se repiten ni dentro de un grupo.
 *
 * `language`: idioma de los textos ('es' | 'en'); los títulos ya vienen en él.
 *
 * @returns {Array<{ type: string, alertIds: string[], title: string, body: string,
 *   url: string, image: string|null, tag: string }>}
 *   de la más antigua a la más reciente.
 */
export function buildPushMessages(
  notifications,
  { now = Date.now(), freshMs = PUSH_FRESH_MS, delivered = new Set(), language = 'es' } = {},
) {
  const texts = textsFor(language);
  const alerts = [
    ...(notifications?.events || []).map((item) => ({ item, text: eventText(item, texts), reminder: false })),
    ...(notifications?.reminders || []).map((item) => ({ item, text: reminderText(item, texts), reminder: true })),
  ].filter(({ item, text }) =>
    text && item?.id && !delivered.has(item.id) && now - time(item.createdAt) <= freshMs);

  const groups = new Map();
  for (const alert of alerts) {
    // Un seguidor nuevo o una lista no son de ningún título: van solos, con su propio aviso.
    let key = `${alert.item.mediaType}:${Number(alert.item.tmdbId)}`;
    if (alert.item.type === 'new_follower') key = `follower:${alert.item.follower?.username || alert.item.id}`;
    else if (isListAlert(alert.item)) key = alert.item.id;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(alert);
  }

  const messages = [];
  for (const [key, group] of groups) {
    // Lo que pasó primero, primero; el recordatorio (lo que queda por hacer), al final.
    group.sort((a, b) => Number(a.reminder) - Number(b.reminder) || time(a.item.createdAt) - time(b.item.createdAt));
    const target = group.find((alert) => alert.reminder)?.item || group[group.length - 1].item;
    const withPoster = group.find((alert) => alert.item.posterPath)?.item;
    const primary = group[0];
    const person = primary.item.follower || primary.item.actor;
    messages.push({
      // Tipo de la alerta principal: la web elige con él icono y rótulo.
      type: primary.reminder ? (primary.item.needsRating ? 'reminder' : 'reminderReview') : primary.item.type,
      alertIds: group.map((alert) => alert.item.id),
      title: group.find((alert) => alert.item.title)?.item.title
        || person?.displayName
        || 'The Show Verse',
      body: group.map((alert) => alert.text).join('. '),
      url: alertUrl(target),
      image: withPoster ? `${POSTER_BASE}${withPoster.posterPath}` : remoteImage(person?.avatarUrl),
      tag: `tsv:${key}`,
      createdAt: new Date(Math.max(...group.map((alert) => time(alert.item.createdAt)))).toISOString(),
    });
  }
  return messages.sort((a, b) => time(a.createdAt) - time(b.createdAt));
}
