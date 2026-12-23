// backend/src/dashboard/taste.js
// Perfil de gustos: funciones puras, sin BD ni red. Las señales salen de la
// biblioteca del usuario y los rasgos (géneros, temas, personas…) de TMDb.

const DAY_MS = 86400000;
const HOUR_MS = 3600000;
const HALF_LIFE_DAYS = 540;
const NEUTRAL_RECENCY = 0.6; // sin fecha fiable: ni reciente ni antiguo
const BULK_ROWS = 3; // filas en el mismo instante = importación
const DISLIKED_MAX = 5;
const STRONG_POSITIVE = 0.6;

const WEIGHTS = { watched: 0.2, watchlist: 0.3, dismissed: -0.6 };
const GROUP_WEIGHTS = { genres: 0.35, keywords: 0.25, people: 0.25, language: 0.08, decade: 0.07 };
const SHRINK = 2; // un rasgo visto una sola vez pesa poco

export const titleKey = (item) => `${item.mediaType}:${item.tmdbId}`;
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

function timeOf(value) {
  if (!value) return null;
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? time : null;
}

/** Fechas compartidas por varios títulos: vienen de una importación. */
function bulkInstants(rows, field) {
  const titles = new Map();
  for (const row of rows) {
    const time = timeOf(row[field]);
    if (time == null) continue;
    if (!titles.has(time)) titles.set(time, new Set());
    titles.get(time).add(titleKey(row));
  }
  return new Set([...titles].filter(([, set]) => set.size >= BULK_ROWS).map(([time]) => time));
}

function recencyReader(rows, field, now) {
  const bulk = bulkInstants(rows, field);
  return (row) => {
    const time = timeOf(row[field]);
    if (time == null || time % HOUR_MS === 0 || bulk.has(time)) return NEUTRAL_RECENCY;
    const days = Math.max(0, now.getTime() - time) / DAY_MS;
    return 0.4 + 0.6 * 0.5 ** (days / HALF_LIFE_DAYS);
  };
}

/**
 * Una señal por título, de -1 (no gustó) a ~1,5 (encantó y es reciente).
 * La nota manda: un 1-5 resta aunque el título sea favorito o esté pendiente.
 */
export function buildSignals(lib, { now = new Date() } = {}) {
  const { history = [], ratings = [], favorites = [], watchlist = [], dismissals = [] } = lib;
  const entries = new Map();
  const entry = (row) => {
    const key = titleKey(row);
    if (!entries.has(key)) {
      entries.set(key, { tmdbId: row.tmdbId, mediaType: row.mediaType, title: row.title ?? null, recency: 0 });
    }
    const current = entries.get(key);
    current.title ??= row.title ?? null;
    return current;
  };
  const collect = (rows, field, apply) => {
    const recency = recencyReader(rows, field, now);
    for (const row of rows) {
      const current = entry(row);
      apply(current, row);
      current.recency = Math.max(current.recency, recency(row));
    }
  };
  collect(history, 'watchedAt', (e) => { e.watched = true; });
  collect(ratings, 'ratedAt', (e, row) => { e.rating = Number(row.rating); });
  collect(favorites, 'addedAt', (e) => { e.favorite = true; });
  collect(watchlist, 'addedAt', (e) => { e.watchlisted = true; });
  for (const row of dismissals) entry(row).dismissed = true;

  const values = [...entries.values()].map((e) => e.rating).filter(Number.isFinite);
  const mean = values.length ? values.reduce((a, b) => a + b, 0) / values.length : 7;
  const variance = values.length ? values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length : 0;
  const spread = Math.max(1, Math.sqrt(variance));

  // Marcar como favorito casi todo lo visto dice poco de cada título.
  const known = [...entries.values()].filter((e) => e.watched || e.favorite || Number.isFinite(e.rating));
  const favoriteShare = known.length ? known.filter((e) => e.favorite).length / known.length : 0;
  const favoriteWeight = 1 - 0.5 * favoriteShare;

  return [...entries.values()].map((e) => {
    let base = 0;
    if (e.watched) base = WEIGHTS.watched;
    else if (e.watchlisted) base = WEIGHTS.watchlist;
    if (e.favorite) base = favoriteWeight;
    const disliked = Number.isFinite(e.rating) && e.rating <= DISLIKED_MAX;
    if (disliked) base = -clamp(0.4 + (DISLIKED_MAX - e.rating) * 0.15, 0.4, 1);
    else if (Number.isFinite(e.rating)) {
      const relative = clamp(0.5 + 0.35 * ((e.rating - mean) / spread), 0.05, 1);
      base = e.favorite ? Math.max(relative, favoriteWeight) + 0.2 : relative;
    }
    if (e.dismissed) base = Math.min(base, WEIGHTS.dismissed);
    // Lo que no gustó no caduca; lo que gustó pesa más si es reciente.
    const value = base > 0 ? base * (e.recency || NEUTRAL_RECENCY) : base;
    return {
      tmdbId: e.tmdbId, mediaType: e.mediaType, title: e.title, value,
      strongPositive: base >= STRONG_POSITIVE,
    };
  });
}

function featuresOf(traits) {
  return {
    genres: traits.genres ?? [],
    keywords: traits.keywords ?? [],
    people: (traits.people ?? []).map((p) => p.id),
    language: traits.language ? [traits.language] : [],
    decade: traits.decade ? [traits.decade] : [],
  };
}

/** Afinidad por rasgo: media encogida de las señales, realzada si es poco común. */
export function buildTasteProfile(signals, traitsByKey) {
  const groups = Object.fromEntries(Object.keys(GROUP_WEIGHTS).map((g) => [g, new Map()]));
  let total = 0;
  for (const signal of signals) {
    const traits = traitsByKey.get(titleKey(signal));
    if (!traits || !signal.value) continue;
    total += 1;
    for (const [group, ids] of Object.entries(featuresOf(traits))) {
      for (const id of new Set(ids)) {
        const stat = groups[group].get(id) ?? { sum: 0, count: 0, liked: 0 };
        stat.sum += signal.value;
        stat.count += 1;
        if (signal.value > 0) stat.liked += 1;
        groups[group].set(id, stat);
      }
    }
  }
  for (const stats of Object.values(groups)) {
    for (const stat of stats.values()) {
      const rarity = Math.log(1 + total / stat.count);
      stat.affinity = (stat.sum / (stat.count + SHRINK)) * rarity;
    }
  }
  return { groups, total };
}

/**
 * Encaje de un título con el perfil y la persona que lo explica. Sin tope a
 * propósito: acotado, con mucha actividad casi todo empataba en el máximo.
 */
export function tasteMatch(profile, traits) {
  if (!traits || !profile?.total) return { score: 0, person: null };
  let sum = 0;
  for (const [group, ids] of Object.entries(featuresOf(traits))) {
    if (!ids.length) continue;
    const affinities = ids.map((id) => profile.groups[group].get(id)?.affinity ?? 0);
    // Raíz del número: varios aciertos suman, pero una lista larga no arrasa.
    sum += GROUP_WEIGHTS[group] * (affinities.reduce((a, b) => a + b, 0) / Math.sqrt(ids.length));
  }
  let person = null;
  let best = 0;
  for (const candidate of traits.people ?? []) {
    const stat = profile.groups.people.get(candidate.id);
    if (!stat || stat.liked < 2 || stat.affinity <= best) continue;
    best = stat.affinity;
    person = { id: candidate.id, name: candidate.name, role: candidate.role };
  }
  return { score: sum, person };
}

function overlap(a = [], b = []) {
  if (!a.length || !b.length) return 0;
  const set = new Set(a);
  const shared = b.filter((id) => set.has(id)).length;
  return shared / (a.length + b.length - shared);
}

function similarity(a, b) {
  if (!a || !b) return 0;
  const people = overlap((a.people ?? []).map((p) => p.id), (b.people ?? []).map((p) => p.id));
  return 0.4 * overlap(a.genres, b.genres) + 0.35 * overlap(a.keywords, b.keywords) + 0.25 * people;
}

/**
 * Reordena para no encadenar títulos casi iguales. El `score` devuelto nunca
 * crece: quien reordene por él conserva este orden.
 */
export function diversify(items, { strength = 0.15 } = {}) {
  const pending = [...items].sort((a, b) => b.score - a.score).map((item) => ({ item, nearest: 0 }));
  const top = pending[0]?.item.score ?? 0;
  const out = [];
  let ceiling = Infinity;
  while (pending.length) {
    let pick = 0;
    let best = -Infinity;
    pending.forEach(({ item, nearest }, i) => {
      const value = item.score - strength * top * nearest;
      if (value > best) { best = value; pick = i; }
    });
    const [{ item }] = pending.splice(pick, 1);
    ceiling = Math.min(ceiling, item.score);
    out.push({ ...item, score: ceiling });
    for (const other of pending) other.nearest = Math.max(other.nearest, similarity(item.traits, other.item.traits));
  }
  return out;
}
