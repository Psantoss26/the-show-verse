// Reglas puras de la sección de alertas del navbar (sin React ni navegador).
//
// "Leído" y "descartado" son estado de ESTE navegador (localStorage): son una
// comodidad de lectura, no datos de la cuenta. Las alertas en sí salen del
// servidor (/api/users/notifications) y se recalculan en cada petición.

import { formatActivityRatingTarget } from "../profile/activityRatingTarget.js";
import { SPANISH } from "../language/spanish.js";
import { tr } from "../language/activeLanguage.js";

const PREFIX = "showverse:alerts";

// Eventos de ventana entre la campana (AlertsMenu) y las ventanas emergentes
// (InAppNotifications): la campana avisa al cargar alertas y atiende peticiones
// de refresco.
export const ALERTS_LOADED_EVENT = "tsv:alerts-loaded";
export const ALERTS_REFRESH_EVENT = "tsv:alerts-refresh";
// La campana abre o cierra su desplegable (`detail.open`): con él abierto no
// se enseñan ventanas emergentes.
export const ALERTS_MENU_EVENT = "tsv:alerts-menu";

export const alertsLastSeenKey = (accountId) => `${PREFIX}:lastSeen:${accountId}`;
export const alertsDismissedKey = (accountId) => `${PREFIX}:dismissed:${accountId}`;
export const alertsUnreadKey = (accountId) => `${PREFIX}:unread:${accountId}`;

// Tope de recordatorios descartados que se recuerdan: los recordatorios caducan
// en el servidor (ventana de días), así que los más antiguos ya no aparecen.
const DISMISSED_MAX = 200;

function time(value) {
  const t = new Date(value).getTime();
  return Number.isFinite(t) ? t : 0;
}

/** Deja la respuesta del servidor con la forma esperada y sin descartados. */
export function normalizeAlerts(json, dismissed = new Set()) {
  const list = (value) => (Array.isArray(value) ? value : []);
  return {
    reminders: list(json?.reminders).filter((item) => !dismissed.has(item.id)),
    events: list(json?.events),
    actions: list(json?.actions),
  };
}

// A igualdad de fecha (p. ej. un visto automático, su "Has visto" y su
// recordatorio llevan la misma hora), primero lo que ha pasado solo, luego lo
// que hiciste y por último lo que te queda por hacer.
const KIND_ORDER = { event: 0, action: 1, reminder: 2 };

/**
 * Todas las alertas en UNA lista, de la más reciente a la más antigua. Antes iban
 * por secciones (novedades, recordatorios, actividad) y algo recién ocurrido
 * podía quedar debajo de alertas más viejas de otra sección.
 * Devuelve `[{ kind, item }]`.
 */
export function alertsTimeline(alerts) {
  const rows = [
    ...(alerts?.events || []).map((item) => ({ kind: "event", item })),
    ...(alerts?.actions || []).map((item) => ({ kind: "action", item })),
    ...(alerts?.reminders || []).map((item) => ({ kind: "reminder", item })),
  ];
  return rows.sort((a, b) => {
    const diff = time(b.item.createdAt) - time(a.item.createdAt);
    return diff !== 0 ? diff : KIND_ORDER[a.kind] - KIND_ORDER[b.kind];
  });
}

/** Nº de alertas posteriores a la última vez que se abrió el desplegable. */
export function countUnread(alerts, lastSeenAt) {
  const since = time(lastSeenAt);
  return [...alerts.reminders, ...alerts.events, ...alerts.actions].filter(
    (item) => time(item.createdAt) > since,
  ).length;
}

/** Añade un descartado conservando solo los más recientes. */
export function addDismissed(list, id) {
  const next = (Array.isArray(list) ? list : []).filter((value) => value !== id);
  next.push(id);
  return next.slice(-DISMISSED_MAX);
}

/** Nombre del seguidor de una alerta `new_follower`. */
export function followerName(item, { t } = SPANISH) {
  return item?.follower?.displayName || item?.follower?.username || t("Alguien");
}

/** Alertas de listas colaborativas: las causa una persona (`actor`) en una lista (`list`). */
export function isListAlert(item) {
  return item?.type === "list_invite" || item?.type === "list_accepted";
}

/** Persona que causa la alerta (seguidor o colaborador), o null si es de un título. */
export function alertPerson(item, language = SPANISH) {
  if (item?.type === "new_follower") return { name: followerName(item, language), avatarUrl: item.follower?.avatarUrl || null };
  if (isListAlert(item)) {
    return { name: item.actor?.displayName || item.actor?.username || language.t("Alguien"), avatarUrl: item.actor?.avatarUrl || null };
  }
  return null;
}

/**
 * Adónde lleva tocar una alerta: el perfil del seguidor en `new_follower`; la
 * lista en las de colaboración; el
 * resto, su ficha (`detailsHref`, normalmente getActivityDetailsHref).
 */
export function alertHref(item, detailsHref) {
  if (item?.type === "new_follower") {
    return item.follower?.username ? `/u/${encodeURIComponent(item.follower.username)}` : null;
  }
  if (isListAlert(item)) return item.list?.id ? `/lists/${encodeURIComponent(item.list.id)}` : null;
  return detailsHref(item);
}

// Grupo de avisos de una alerta: las de un mismo título van juntas; un seguidor
// nuevo o una lista no son de ningún título y van solos.
function alertGroupKey(item) {
  if (item?.type === "new_follower") return `follower:${item.follower?.username || item.id}`;
  if (isListAlert(item)) return item.id;
  return `${item.mediaType}:${Number(item.tmdbId)}`;
}

/** "S01E03 de " para episodios, como en la Actividad del perfil. */
export function episodeCode(item) {
  if (item?.season == null || item?.episode == null) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${tr("S{value}E{value2} de", { value: pad(item.season), value2: pad(item.episode) })} `;
}

// Mismo formato que la Actividad del perfil: relativo la primera semana y fecha
// a partir de ahí.
export function relativeTime(value, now = Date.now(), { t, tmdb } = SPANISH) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const minutes = Math.floor(Math.max(0, now - date.getTime()) / 60_000);
  if (minutes < 1) return t("Ahora");
  if (minutes < 60) return t("hace {n} min", { n: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t("hace {n} h", { n: hours });
  const days = Math.floor(hours / 24);
  if (days < 7) return t("hace {n} d", { n: days });
  return new Intl.DateTimeFormat(tmdb, { day: "numeric", month: "short" }).format(date);
}

// Nombre legible de la plataforma de un progreso sincronizado. Los clientes
// mandan ids cortos (extensión: "netflix", "primevideo"…; Android: el mismo id
// o el paquete). Lo que no se reconoce no se muestra.
const PLATFORM_LABELS = {
  netflix: "Netflix",
  primevideo: "Prime Video",
  prime: "Prime Video",
  amazon: "Prime Video",
  max: "Max",
  hbomax: "Max",
  disney: "Disney+",
  disneyplus: "Disney+",
  crunchyroll: "Crunchyroll",
  plex: "Plex",
  appletv: "Apple TV+",
  movistar: "Movistar+",
  filmin: "Filmin",
  skyshowtime: "SkyShowtime",
};

export function platformLabel(platform) {
  const key = String(platform || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  return PLATFORM_LABELS[key] || null;
}

// Logotipo cuadrado de cada plataforma (mismos ficheros de /public que el
// selector de Continuar viendo), a la derecha de la alerta.
const PLATFORM_ICONS = {
  netflix: "/netflix.png",
  primevideo: "/amazonprimevideo.png",
  prime: "/amazonprimevideo.png",
  amazon: "/amazonprimevideo.png",
  max: "/hbomax.png",
  hbomax: "/hbomax.png",
  disney: "/disney.png",
  disneyplus: "/disney.png",
  crunchyroll: "/crunchyroll.png",
  plex: "/plex.png",
  appletv: "/appletv.png",
  movistar: "/movistar.png",
};

export function platformIcon(platform) {
  const key = String(platform || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  return PLATFORM_ICONS[key] || null;
}

/** Fecha de estreno futura ("12 dic 2027") o null si ya se estrenó. */
export function upcomingRelease(date, now = Date.now(), { tmdb } = SPANISH) {
  const time = Date.parse(date || "");
  if (!Number.isFinite(time) || time <= now) return null;
  return new Intl.DateTimeFormat(tmdb, { day: "numeric", month: "short", year: "numeric" }).format(time);
}

/**
 * Alertas que merecen ventana emergente: novedades, recordatorios y actividad
 * propia (lo hecho desde OTRO dispositivo; lo de este ya se avisó al hacerlo,
 * y `skip` lo descarta) posteriores a `since` y aún no enseñadas. Agrupadas por
 * título, como las notificaciones push, de la más antigua a la más reciente.
 * Devuelve `[{ key, rows: [{ kind, item }] }]`.
 */
export function freshAlertGroups(alerts, { since, shown = new Set(), skip = () => false } = {}) {
  const from = time(since);
  const rows = [
    ...(alerts?.events || []).map((item) => ({ kind: "event", item })),
    ...(alerts?.actions || []).map((item) => ({ kind: "action", item })),
    ...(alerts?.reminders || []).map((item) => ({ kind: "reminder", item })),
  ].filter(({ kind, item }) =>
    item?.id && !shown.has(item.id) && time(item.createdAt) >= from && !(kind === "action" && skip(item)));

  const groups = new Map();
  for (const row of rows) {
    const key = alertGroupKey(row.item);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return [...groups]
    .map(([key, group]) => ({
      key,
      rows: group.sort(
        (a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || time(a.item.createdAt) - time(b.item.createdAt),
      ),
    }))
    .sort((a, b) => latest(a.rows) - latest(b.rows));
}

function shortCode(item) {
  if (item?.season == null || item?.episode == null) return null;
  const pad = (n) => String(n).padStart(2, "0");
  return `S${pad(item.season)}E${pad(item.episode)}`;
}

// Frase de cada alerta SIN el título (el aviso lo pone aparte), con los mismos
// textos que las notificaciones push (backend/src/lib/pushMessages.js).
function alertSentence({ kind, item }, { t }) {
  const code = shortCode(item);
  if (kind === "reminder") {
    if (!item.needsRating) return t("Escribe tu reseña");
    const target = code
      ? t("el episodio {code}", { code })
      : item.season != null
        ? t("la temporada {n}", { n: item.season })
        : t(item.mediaType === "tv" ? "la serie" : "la película");
    return t(item.needsReview ? "Puntúa y reseña {target}" : "Puntúa {target}", { target });
  }
  if (kind === "event") {
    if (item.type === "cw_added") {
      const platform = platformLabel(item.platform);
      const text = code ? t("{code} añadido a Continuar viendo", { code }) : t("Añadida a Continuar viendo");
      return platform ? `${text} · ${platform}` : text;
    }
    if (item.type === "auto_watched") return code ? t("Has terminado {code}", { code }) : t("Has terminado la película");
    if (item.type === "season_completed") return t("Has completado la temporada {n}", { n: item.season });
    if (item.type === "show_completed") return t("Has completado la serie");
    if (item.type === "collection_next") {
      return item.afterTitle ? t("Siguiente de la saga después de {after}", { after: item.afterTitle }) : t("Siguiente de la saga");
    }
    if (item.type === "new_follower") return t("Ha empezado a seguirte");
    if (item.type === "list_invite") return t("Te invita a colaborar en la lista «{name}»", { name: item.list?.name });
    if (item.type === "list_accepted") return t("Ya colabora en tu lista «{name}»", { name: item.list?.name });
    return null;
  }
  // La nota no va en el texto: el aviso la pinta como icono (ver `rating` en
  // describeAlertGroup), igual que la campana.
  if (item.type === "rating") return t("Has puntuado");
  if (item.type === "watchlist") return t("Añadida a Pendientes");
  if (item.type === "favorite") return t("Añadida a Favoritas");
  if (item.completedShow) return t("Has completado la serie");
  return code ? t("Has visto {code}", { code }) : t("Marcado como visto");
}

/**
 * Frase completa de una alerta para la campana, en primera persona. Deja los
 * huecos `{title}`, `{person}` y `{list}`: la campana los pinta en negrita, y
 * cada idioma los pone donde le toca.
 */
export function alertPhrase({ kind, item }, language = SPANISH) {
  const { t } = language;
  const code = shortCode(item);
  if (kind === "reminder") {
    if (!item.needsRating) return t("Escribe tu reseña de {title}");
    const target = formatActivityRatingTarget(item, language);
    return t(item.needsReview ? "Puntúa y reseña {target} {title}" : "Puntúa {target} {title}", { target });
  }
  if (kind === "event") {
    if (item.type === "cw_added") {
      const platform = platformLabel(item.platform);
      const text = code
        ? t("{code} de {title} se ha añadido a Continuar viendo", { code })
        : t("{title} se ha añadido a Continuar viendo");
      return platform ? `${text} · ${platform}` : text;
    }
    if (item.type === "auto_watched") {
      return code
        ? t("Has terminado {code} de {title}: pasa de Continuar viendo a visto", { code })
        : t("Has terminado {title}: pasa de Continuar viendo a visto");
    }
    if (item.type === "season_completed") return t("Has completado la temporada {n} de {title}", { n: item.season });
    if (item.type === "show_completed") return t("Has completado la serie {title}");
    if (item.type === "new_follower") return t("{person} ha empezado a seguirte");
    if (item.type === "list_invite") return t("{person} te invita a colaborar en la lista {list}");
    if (item.type === "list_accepted") return t("{person} ya colabora en tu lista {list}");
    if (item.type === "collection_next") {
      const text = item.afterTitle
        ? t("Después de {after}, sigue con {title}", { after: item.afterTitle })
        : t("Siguiente de la saga: sigue con {title}");
      const date = upcomingRelease(item.releaseDate, Date.now(), language);
      return date ? `${text} · ${t("se estrena el {date}", { date })}` : text;
    }
  }
  if (item.type === "rating") return t("Has puntuado {target} {title}", { target: formatActivityRatingTarget(item, language) });
  if (item.type === "watchlist") return t("Has añadido {title} a Pendientes");
  if (item.type === "favorite") return t("Has añadido {title} a Favoritas");
  if (item.completedShow) return t("Has completado {title}");
  return code ? t("Has visto {code} de {title}", { code }) : t("Has visto {title}");
}

// Icono y rótulo del aviso según la alerta principal del grupo.
const ALERT_LOOK = {
  cw_added: { icon: "progress", get label() { return tr("Continuar viendo"); } },
  auto_watched: { icon: "autoWatched", get label() { return tr("Visto"); } },
  season_completed: { icon: "completed", get label() { return tr("Temporada completada"); } },
  show_completed: { icon: "completed", get label() { return tr("Serie completada"); } },
  collection_next: { icon: "saga", get label() { return tr("Saga"); } },
  new_follower: { icon: "follow", get label() { return tr("Nuevo seguidor"); } },
  list_invite: { icon: "listShared", get label() { return tr("Invitación a una lista"); } },
  list_accepted: { icon: "listShared", get label() { return tr("Lista colaborativa"); } },
  watched: { icon: "watched", get label() { return tr("Visto"); } },
  rating: { icon: "rate", get label() { return tr("Nota"); } },
  watchlist: { icon: "watchlist", get label() { return tr("Pendientes"); } },
  favorite: { icon: "favorite", get label() { return tr("Favoritas"); } },
  reminder: { icon: "reminder", get label() { return tr("Recordatorio"); } },
  reminderReview: { icon: "reminderReview", get label() { return tr("Recordatorio"); } },
};

/** Icono y rótulo para un tipo de alerta (también el `type` de un push). */
export function alertLook(type, { t } = SPANISH) {
  const { icon, label } = ALERT_LOOK[type] || { icon: "bell", label: tr("Aviso") };
  return { icon, label: t(label) };
}

/**
 * Contenido del aviso para un grupo de `freshAlertGroups`:
 * `{ icon, label, title, text, posterPath, rating, target }` (`rating`: la
 * nota, que el aviso pinta en lugar del icono; `target`: la alerta a la
 * que lleva tocarlo; el recordatorio si lo hay, para puntuar directamente).
 */
export function describeAlertGroup(rows, language = SPANISH) {
  const list = Array.isArray(rows) ? rows : [];
  const primary = list[0];
  if (!primary) return null;
  const look = alertLook(
    primary.kind === "reminder" ? (primary.item.needsRating ? "reminder" : "reminderReview") : primary.item.type,
    language,
  );
  return {
    ...look,
    title: list.find((row) => row.item.title)?.item.title
      || alertPerson(primary.item, language)?.name || null,
    text: list.map((row) => alertSentence(row, language)).filter(Boolean).join(". "),
    posterPath: list.find((row) => row.item.posterPath)?.item.posterPath || null,
    // Alerta de una persona: su avatar en lugar del cartel.
    image: alertPerson(primary.item)?.avatarUrl || null,
    // Una puntuación sola: el aviso enseña el título con la nota como icono
    // y, si es de un episodio o una temporada, cuál (`ratingTarget`).
    ...(list.length === 1 && primary.kind !== "reminder" && primary.item.type === "rating" && typeof primary.item.rating === "number"
      ? {
          rating: primary.item.rating,
          ratingTarget: shortCode(primary.item) || (primary.item.season != null ? language.t("Temporada {n}", { n: primary.item.season }) : null),
        }
      : { rating: null }),
    target: list.find((row) => row.kind === "reminder")?.item || list[list.length - 1].item,
  };
}

function latest(rows) {
  return Math.max(...rows.map(({ item }) => time(item.createdAt)));
}
