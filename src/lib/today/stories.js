import { tr } from "../language/activeLanguage.js";

// src/lib/today/stories.js
//
// PÁGINA HOY: del listado plano de acciones que entrega /api/users/today
// (visto · nota · reseña) a todo lo que pinta la página. Es la misma división
// que hace Trakt en su cliente (trakt-lite, sections/today): el servidor no
// agrupa nada y aquí se arman las historias por título, la historia destacada,
// los destacados, la agrupación por persona o por franja horaria y el ranking
// de los más activos. Cambiar de agrupación o de pestaña no vuelve a pedir nada.
//
// Todo es puro (tests en stories.test.mjs).

// Fuerza de los hitos de episodio: un final de serie pesa más que un estreno de
// temporada. La historia destacada y la fusión de maratones se quedan con el
// más fuerte.
export const MILESTONE_RANK = {
  season_premiere: 1,
  season_finale: 2,
  series_premiere: 3,
  series_finale: 4,
};

export const MILESTONE_LABELS = {
  get season_premiere() { return tr("Estreno de temporada"); },
  get season_finale() { return tr("Final de temporada"); },
  get series_premiere() { return tr("Estreno de la serie"); },
  get series_finale() { return tr("Final de la serie"); },
};

export const MOST_ACTIVE_MAX = 5;
export const HIGHLIGHTS_MAX = 2;

const time = (value) => {
  const t = new Date(value).getTime();
  return Number.isFinite(t) ? t : 0;
};

export function strongerMilestone(a, b) {
  return (MILESTONE_RANK[b] || 0) > (MILESTONE_RANK[a] || 0) ? b : a || null;
}

export function mediaKey(media) {
  return media ? `${media.type}:${media.tmdbId}` : "";
}

const byLatest = (a, b) => time(b.activityAt ?? b.latestAt) - time(a.activityAt ?? a.latestAt);

/**
 * Maratones: los episodios que una persona ha visto de la misma serie en la
 * ventana se funden en una sola acción (la más reciente) con `episodeCount`, y
 * conserva el hito más fuerte. Igual con dos visionados de la misma película.
 */
export function mergeWatches(actions) {
  const out = [];
  const merged = new Map();
  for (const action of [...actions].sort(byLatest)) {
    if (action.kind !== "watch") {
      out.push(action);
      continue;
    }
    const key = `${action.user?.id}|${mediaKey(action.media)}`;
    const earlier = merged.get(key);
    if (!earlier) {
      const first = { ...action, episodeCount: action.target === "episode" ? 1 : 0 };
      merged.set(key, first);
      out.push(first);
      continue;
    }
    earlier.episodeCount += action.target === "episode" ? 1 : 0;
    earlier.milestone = strongerMilestone(earlier.milestone, action.milestone);
  }
  return out;
}

/**
 * La nota de un episodio que acaba de ver la misma persona se pega a su
 * visionado (una tarjeta, no dos). Si el visionado es una maratón, la nota se
 * queda suelta: no se sabría a qué episodio corresponde.
 */
export function mergeRatings(actions) {
  const watches = new Map();
  for (const action of actions) {
    if (action.kind === "watch" && action.target === "episode" && action.episodeCount === 1) {
      watches.set(`${action.user?.id}|${mediaKey(action.media)}|${action.season}|${action.episode}`, action);
    }
  }
  return actions.filter((action) => {
    if (action.kind !== "rating" || action.target !== "episode") return true;
    const watch = watches.get(`${action.user?.id}|${mediaKey(action.media)}|${action.season}|${action.episode}`);
    if (!watch) return true;
    watch.rating = action.rating;
    return false;
  });
}

/** Acciones listas para pintar: maratones fundidas y notas pegadas. */
export function prepareActions(actions) {
  return mergeRatings(mergeWatches(Array.isArray(actions) ? actions : []));
}

function uniqueUsers(actions) {
  const users = new Map();
  for (const action of actions) {
    if (action.user?.id && !users.has(action.user.id)) users.set(action.user.id, action.user);
  }
  return [...users.values()];
}

// Media de las notas del título entero (película o serie), una por persona:
// la más reciente. Las de episodios o temporadas no dicen qué opinan de la obra.
function averageRating(actions) {
  const latest = new Map();
  for (const action of [...actions].sort(byLatest)) {
    if (action.kind !== "rating" || !["movie", "show"].includes(action.target)) continue;
    if (!latest.has(action.user?.id)) latest.set(action.user?.id, Number(action.rating));
  }
  const values = [...latest.values()].filter(Number.isFinite);
  if (!values.length) return null;
  return Math.round((values.reduce((sum, v) => sum + v, 0) / values.length) * 10) / 10;
}

const isTitleRating = (a) => a.kind === "rating" && ["movie", "show"].includes(a.target);

/**
 * Todo lo que una persona ha hecho con un título, junto: puntuarlo, verlo y
 * reseñarlo es UNA historia, no tres. Orden, clave y hora, los de lo último que
 * hizo: si después añade algo, la historia cambia de clave y vuelve a salir sin
 * ver.
 */
export function toPersonEntries(actions) {
  const entries = new Map();
  for (const action of [...actions].sort(byLatest)) {
    const id = `${action.user?.id}|${mediaKey(action.media)}`;
    const entry = entries.get(id);
    if (entry) {
      entry.actions.push(action);
      entry.milestone = strongerMilestone(entry.milestone, action.milestone);
      continue;
    }
    entries.set(id, {
      key: action.key,
      user: action.user,
      media: action.media,
      actions: [action],
      milestone: action.milestone || null,
      latestAt: action.activityAt,
    });
  }
  return [...entries.values()];
}

/**
 * La nota que acompaña a lo que hizo UNA persona con un título: la que acaba de
 * poner al título; si no, la de los episodios o temporadas que ha puntuado; y
 * si no ha puntuado nada ahora, la que ya le tenía puesta (`titleRating`).
 */
export function personRating(actions) {
  const isNumber = (value) => typeof value === "number" && Number.isFinite(value);
  const title = actions.find((a) => isTitleRating(a) && isNumber(a.rating));
  if (title) return title.rating;
  const partial = actions
    .map((a) => (a.kind === "rating" || a.kind === "watch" ? a.rating : null))
    .filter(isNumber);
  if (partial.length) return partial.reduce((sum, v) => sum + v, 0) / partial.length;
  return actions.map((a) => a.titleRating).find(isNumber) ?? null;
}

/**
 * Qué tiene una persona con el título (`actions` ya filtradas a ella): visto,
 * en favoritos o en pendientes. La misma regla que el modal «Actividad de
 * amigos» de la ficha (`activityMarks`): cuenta como visto aunque fuera otro día
 * (`titleWatched`) y lo visto ya no está pendiente, siga o no en su lista.
 */
export function personMarks(actions) {
  const list = Array.isArray(actions) ? actions : [];
  const watched = list.some((a) => a.kind === "watch" || a.titleWatched);
  return {
    watched,
    favorite: list.some((a) => a.favorite),
    watchlist: !watched && list.some((a) => a.watchlist),
  };
}

/** Una historia por título, de la más reciente a la más antigua. */
export function toTitleStories(prepared) {
  const groups = new Map();
  for (const action of prepared) {
    const key = mediaKey(action.media);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(action);
  }
  return [...groups.entries()]
    .map(([key, actions]) => {
      const sorted = actions.sort(byLatest);
      return {
        key,
        media: sorted[0].media,
        actions: sorted,
        users: uniqueUsers(sorted),
        averageRating: averageRating(sorted),
        milestone: sorted.reduce((best, a) => strongerMilestone(best, a.milestone), null),
        latestAt: sorted[0].activityAt,
      };
    })
    .sort(byLatest);
}

/**
 * Historia destacada: la más reciente con un hito (un final, un estreno); si no
 * hay, la que ha juntado a más gente.
 */
export function pickHeroStory(stories) {
  if (!stories?.length) return null;
  const milestone = stories.find((story) => story.milestone);
  if (milestone) return milestone;
  return [...stories].sort((a, b) => b.users.length - a.users.length || byLatest(a, b))[0];
}

/**
 * Destacados de la columna lateral: la primera reseña sin spoiler y la primera
 * nota de una película o serie entera, fuera del título destacado (ya se ve
 * arriba).
 */
export function toHighlights(stories, hero) {
  const actions = stories
    .filter((story) => story.key !== hero?.key)
    .flatMap((story) => story.actions)
    .sort(byLatest);
  const comment = actions.find((a) => a.kind === "comment" && a.comment?.body?.trim() && !a.comment.spoiler);
  // La nota de quien firma esa reseña ya va en su misma fila.
  const inComment = (a) => a.user?.id === comment?.user?.id && mediaKey(a.media) === mediaKey(comment?.media);
  const rating = actions.find((a) => isTitleRating(a) && !(comment && inComment(a)));
  return [comment, rating].filter(Boolean).slice(0, HIGHLIGHTS_MAX);
}

/** Lo que hizo quien firma `action` con ese mismo título (para sus iconos). */
export function ownStoryActions(stories, action) {
  const story = stories.find((item) => item.actions.includes(action));
  const own = story?.actions.filter((item) => item.user?.id === action.user?.id);
  return own?.length ? own : [action];
}

/** Una tarjeta por persona, con todo lo suyo de la ventana. */
export function toPersonGroups(prepared) {
  const groups = new Map();
  for (const action of prepared) {
    const id = action.user?.id;
    if (!id) continue;
    if (!groups.has(id)) groups.set(id, { key: id, user: action.user, actions: [] });
    groups.get(id).actions.push(action);
  }
  return [...groups.values()]
    .map((group) => {
      const actions = group.actions.sort(byLatest);
      return {
        ...group,
        actions,
        titles: new Set(actions.map((a) => mediaKey(a.media))).size,
        latestAt: actions[0].activityAt,
      };
    })
    .sort(byLatest);
}

/**
 * Los más activos: por número de historias (títulos distintos: ver, puntuar y
 * reseñar el mismo cuenta como una), y la barra de cada uno en proporción al
 * primero.
 */
export function toMostActive(groups, max = MOST_ACTIVE_MAX) {
  const ranked = [...groups]
    .sort((a, b) => b.titles - a.titles || byLatest(a, b))
    .slice(0, max);
  const leader = ranked[0]?.titles || 1;
  return ranked.map((group, index) => ({
    ...group,
    rank: index + 1,
    count: group.titles,
    share: group.titles / leader,
  }));
}

// Franjas de la línea temporal. La madrugada (23–5) cierra el día.
export const DAY_PARTS = [
  { key: "morning", get label() { return tr("Mañana"); }, from: 5, to: 12 },
  { key: "afternoon", get label() { return tr("Tarde"); }, from: 12, to: 18 },
  { key: "evening", get label() { return tr("Noche"); }, from: 18, to: 23 },
  { key: "night", get label() { return tr("Madrugada"); }, from: 23, to: 29 },
];

const hourFormatters = new Map();
function localParts(value, tz) {
  const key = tz || "local";
  if (!hourFormatters.has(key)) {
    hourFormatters.set(key, new Intl.DateTimeFormat("en-CA", {
      timeZone: tz || undefined,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
    }));
  }
  const parts = {};
  for (const part of hourFormatters.get(key).formatToParts(new Date(value))) parts[part.type] = part.value;
  return { day: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}

function addDays(dayKey, delta) {
  const [y, m, d] = dayKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
}

/**
 * Franja horaria de un instante. La madrugada se cuenta como el final del día
 * anterior: las 2:00 del sábado siguen siendo "la noche del viernes".
 */
export function dayPartOf(value, tz) {
  const { day, hour } = localParts(value, tz);
  if (hour < 5) return { day: addDays(day, -1), part: DAY_PARTS[3] };
  return { day, part: DAY_PARTS.find((p) => hour >= p.from && hour < p.to) || DAY_PARTS[3] };
}

/**
 * Línea temporal: secciones por franja (y por día si la ventana abarca varios),
 * de la más reciente a la más antigua. Cada persona sale una vez por título, en
 * la franja de lo último que hizo.
 */
export function toFeedSections(prepared, tz) {
  const sections = new Map();
  for (const entry of toPersonEntries(prepared)) {
    const { day, part } = dayPartOf(entry.latestAt, tz);
    const key = `${day}|${part.key}`;
    if (!sections.has(key)) sections.set(key, { key, day, part: part.key, label: part.label, entries: [] });
    sections.get(key).entries.push(entry);
  }
  const list = [...sections.values()];
  const multipleDays = new Set(list.map((s) => s.day)).size > 1;
  return list.map((section) => ({ ...section, showDay: multipleDays }));
}

/**
 * Historias del reproductor a pantalla completa: un grupo por título con un
 * fotograma de resumen (si lo han tocado dos o más personas) y uno por
 * persona, con todo lo que ha hecho con él.
 * Lo de «Para ti» abre la secuencia en un grupo propio.
 */
export function toStoryGroups(stories, forYou = []) {
  const groups = [];
  if (forYou?.length) {
    groups.push({
      key: "for-you",
      kind: "for-you",
      media: forYou[0].media,
      frames: forYou.map((item) => ({ key: item.key, type: "for-you", item, media: item.media })),
    });
  }
  for (const story of stories) {
    const frames = [];
    if (story.users.length >= 2) {
      frames.push({ key: `summary:${story.key}`, type: "summary", story, media: story.media });
    }
    for (const entry of toPersonEntries(story.actions)) {
      frames.push({ ...entry, key: `friend:${entry.key}`, type: "friend", media: story.media });
    }
    groups.push({ key: story.key, kind: "title", media: story.media, story, frames });
  }
  return groups;
}

// Qué ha hecho la gente con un título, por tipo de acción. Película y serie
// son femeninas, de ahí el «la». Un visionado con nota cuenta también como
// puntuación (mergeRatings pega la nota al visionado).
const STORY_VERBS = [
  {
    kind: "watch",
    matches: (a) => a.kind === "watch",
    phrase: (acts, many) =>
      acts.every((a) => a.target === "episode")
        ? many ? tr("han visto episodios") : tr("ha visto episodios")
        : many ? tr("la han visto") : tr("la ha visto"),
  },
  {
    kind: "rating",
    matches: (a) => a.kind === "rating" || (a.kind === "watch" && a.rating != null),
    phrase: (acts, many) => {
      if (acts.some((a) => a.target === "movie" || a.target === "show")) {
        return many ? tr("la han puntuado") : tr("la ha puntuado");
      }
      if (acts.every((a) => a.target === "season")) {
        return many ? tr("han puntuado temporadas") : tr("ha puntuado temporadas");
      }
      return many ? tr("han puntuado episodios") : tr("ha puntuado episodios");
    },
  },
  {
    kind: "comment",
    matches: (a) => a.kind === "comment",
    phrase: (_acts, many) => (many ? tr("han escrito reseña") : tr("ha escrito reseña")),
  },
];

/**
 * Pie del fotograma de resumen de una historia con varias personas: qué han
 * hecho con el título, contado por persona. La acción que han hecho TODAS va
 * en el titular («2 personas la han visto»); las demás, debajo
 * («1 la ha puntuado»). Si ninguna la han hecho todas, el titular es solo
 * «2 personas».
 */
export function storySummaryLines(story) {
  const actions = Array.isArray(story?.actions) ? story.actions : [];
  const total = story?.users?.length || new Set(actions.map((a) => a.user?.id)).size;
  const verbs = STORY_VERBS.map((verb) => {
    const acts = actions.filter(verb.matches);
    const people = new Set(acts.map((a) => a.user?.id)).size;
    return { ...verb, acts, people };
  }).filter((verb) => verb.people > 0);
  const lead = verbs.find((verb) => verb.people === total) || null;
  const headline = [tr("{n} personas", { n: total }), lead?.phrase(lead.acts, true)].filter(Boolean).join(" ");
  const details = verbs
    .filter((verb) => verb !== lead)
    .map((verb) => `${verb.people} ${verb.phrase(verb.acts, verb.people > 1)}`);
  return { headline, details };
}

/**
 * Lo que dice la línea de debajo de un título (lista, destacada), como en
 * Trakt pero en el castellano de la app («puntuar», no «calificar»): «Visto
 * T1 · E2», «Vistos 3 episodios», «Visto y puntuado», «Puntuado», «Con
 * reseña», «Visto, puntuado y con reseña». Con varias personas: «3 personas».
 */
export function summarizeActions(actions, { people = 1 } = {}) {
  if (people > 1) return tr("{n} personas", { n: people });
  const list = Array.isArray(actions) ? actions : [];
  const watch = list.find((a) => a.kind === "watch");
  const rated = list.some((a) => a.kind === "rating" || (a.kind === "watch" && a.rating != null));
  const reviewed = list.some((a) => a.kind === "comment");
  const extras = [rated && tr("puntuado"), reviewed && tr("con reseña")].filter(Boolean);
  const count = watch ? watch.episodeCount || (watch.target === "episode" ? 1 : 0) : 0;
  let first = null;
  if (watch) {
    if (count > 1) first = tr("Vistos {n} episodios", { n: count });
    else if (watch.target === "episode" && !extras.length) first = tr("Visto T{season} · E{episode}", { season: watch.season, episode: watch.episode });
    else first = tr("Visto");
  }
  const parts = first ? [first, ...extras] : extras;
  if (!parts.length) return "";
  const text = parts.length === 1 ? parts[0] : tr("{first} y {last}", { first: parts.slice(0, -1).join(", "), last: parts[parts.length - 1] });
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * Lo mismo que `summarizeActions`, en piezas para pintarlas como iconos (pie
 * de los carteles de la rejilla): qué se hizo (visto, puntuado, con reseña) y,
 * si es UN episodio, cuál; si son varios, cuántos. Con varias personas se
 * juntan las acciones de todas.
 */
export function actionBadges(actions) {
  const list = Array.isArray(actions) ? actions : [];
  const watches = list.filter((a) => a.kind === "watch");
  const episodes = watches.reduce((sum, w) => sum + (w.episodeCount || (w.target === "episode" ? 1 : 0)), 0);
  const single = episodes === 1 ? watches.find((w) => w.target === "episode") : null;
  return {
    watched: watches.length > 0,
    rated: list.some((a) => a.kind === "rating" || (a.kind === "watch" && a.rating != null)),
    reviewed: list.some((a) => a.kind === "comment"),
    episode: single ? { season: single.season, episode: single.episode } : null,
    episodes: episodes > 1 ? episodes : 0,
  };
}

/** «N actividades de M personas» de la cabecera. */
export function summarize(actions) {
  const list = Array.isArray(actions) ? actions : [];
  return {
    actions: list.length,
    people: new Set(list.map((a) => a.user?.id).filter(Boolean)).size,
  };
}

/** Pocas cosas hoy: la página propone mirar ayer. */
export function isQuietDay(day, count) {
  return day === "today" && count > 0 && count <= 3;
}
