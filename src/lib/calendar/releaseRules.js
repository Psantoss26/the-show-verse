// Qué películas salen en el Calendario y con qué fecha.
//
// TMDb da, por país, todas las fechas de una película con su tipo: 1 première,
// 2 cines (limitado), 3 cines, 4 digital, 5 físico, 6 televisión.
const CINEMA_TYPES = new Set([2, 3]);
const PREMIERE = 1;

// Por debajo de esto, `discover` ya solo trae títulos que nadie busca.
export const MIN_POPULARITY = 2;

// Lo que puede tardar en llegar a España una película ya estrenada fuera.
const LATE_RELEASE_DAYS = 365;

/** Entra en la lista general (las pendientes y favoritas entran siempre). */
export function isWorthyRelease(movie) {
  return Boolean(movie?.poster_path) && Number(movie?.popularity) >= MIN_POPULARITY;
}

/**
 * Fecha con la que sale una película en la ventana { start, end } (yyyy-MM-dd),
 * o null si no se estrena en ella. Manda el estreno en cines de España; luego,
 * cualquier otra salida española; y solo si no hay ninguna fecha española, la
 * internacional (`primaryDate`), marcada como tal.
 */
export function releaseInWindow(results, primaryDate, { start, end }) {
  const inWindow = (date) => Boolean(date) && date >= start && date <= end;
  const spain = (Array.isArray(results) ? results : []).find(
    (entry) => entry?.iso_3166_1 === "ES",
  );
  const dates = (spain?.release_dates || [])
    .map(({ release_date, type }) => ({
      date: String(release_date || "").slice(0, 10),
      type: Number(type),
    }))
    .filter(({ date }) => date)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  if (dates.length > 0) {
    const cinema = dates.filter(({ type }) => CINEMA_TYPES.has(type));
    const other = dates.filter(({ type }) => type !== PREMIERE);
    const candidates = cinema.length > 0 ? cinema : other.length > 0 ? other : dates;
    const match = candidates.find(({ date }) => inWindow(date));
    return match ? { date: match.date, international: false } : null;
  }

  const primary = String(primaryDate || "").slice(0, 10);
  return inWindow(primary) ? { date: primary, international: true } : null;
}

/** Junta la lista general con las tuyas (`mine`), sin repetir y por fecha. */
export function mergeReleases(releases, own = []) {
  const byId = new Map();
  for (const movie of releases) {
    if (!byId.has(movie.id)) byId.set(movie.id, movie);
  }
  for (const movie of own) {
    byId.set(movie.id, { ...movie, ...byId.get(movie.id), mine: true });
  }
  return [...byId.values()].sort((a, b) =>
    String(a.release_date).localeCompare(String(b.release_date)),
  );
}

/** ¿Hay que mirar la fecha española de esta pendiente o favorita? */
export function needsReleaseLookup(item, { start, end }) {
  if (item?.media_type !== "movie" || !item?.id) return false;
  const primary = String(item.release_date || "").slice(0, 10);
  if (!primary) return true;
  const oldest = new Date(`${start}T00:00:00Z`);
  oldest.setUTCDate(oldest.getUTCDate() - LATE_RELEASE_DAYS);
  // Una prevista para después de la ventana no se adelanta a ella.
  return primary >= oldest.toISOString().slice(0, 10) && primary <= end;
}
