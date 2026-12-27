function normalizeMediaType(value) {
  if (value === "movie") return "movie";
  if (value === "tv" || value === "show") return "tv";
  return null;
}

export function watchedKey(mediaType, tmdbId) {
  const normalizedType = normalizeMediaType(mediaType);
  const normalizedId = Number(tmdbId);
  if (!normalizedType || !Number.isFinite(normalizedId) || normalizedId <= 0) {
    return null;
  }
  return `${normalizedType}:${normalizedId}`;
}

function watchedAtMs(value) {
  const timestamp = value ? new Date(value).getTime() : 0;
  return Number.isFinite(timestamp) ? timestamp : 0;
}

/**
 * Convierte los eventos canónicos de PostgreSQL en el mismo índice compacto
 * que utiliza el cruce de créditos de TMDb. Una serie puede tener muchas filas
 * (una por episodio), pero para ActorDetails solo necesitamos una entrada por
 * título con el último visionado y el número total de registros.
 */
export function buildBackendWatchedMap(items = []) {
  const watched = new Map();

  for (const item of Array.isArray(items) ? items : []) {
    const mediaType = item?.mediaType ?? item?.media_type;
    const tmdbId = item?.tmdbId ?? item?.tmdb_id;
    const key = watchedKey(mediaType, tmdbId);
    if (!key) continue;

    const watchedAt = item?.watchedAt ?? item?.watched_at ?? null;
    const current = watched.get(key);
    watched.set(key, {
      plays: Number(current?.plays || 0) + 1,
      last_watched_at:
        !current || watchedAtMs(watchedAt) > watchedAtMs(current.last_watched_at)
          ? watchedAt
          : current.last_watched_at,
    });
  }

  return watched;
}

export function buildTraktWatchedMap(items = [], mediaType) {
  const watched = new Map();

  for (const item of Array.isArray(items) ? items : []) {
    const entity = mediaType === "movie" ? item?.movie : item?.show;
    const key = watchedKey(mediaType, entity?.ids?.tmdb);
    if (!key) continue;

    watched.set(key, {
      plays: Number(item?.plays || 0),
      last_watched_at: item?.last_watched_at || null,
      collected_at: item?.collected_at || null,
    });
  }

  return watched;
}

function yearFromDate(value) {
  const year = value ? String(value).slice(0, 4) : "";
  return /^\d{4}$/.test(year) ? Number(year) : null;
}

// Solo datos: el papel («como X») lo redacta creditRole() en el idioma de quien mira.
function normalizeCredit(credit, kind) {
  if (!credit?.id) return null;

  const mediaType = credit.media_type || (credit.first_air_date ? "tv" : "movie");
  if (mediaType !== "movie" && mediaType !== "tv") return null;

  const date = mediaType === "tv" ? credit.first_air_date : credit.release_date;

  return {
    id: credit.id,
    media_type: mediaType,
    title: credit.title || credit.name || "",
    name: credit.name || credit.title || "",
    poster_path: credit.poster_path || null,
    backdrop_path: credit.backdrop_path || null,
    release_date: credit.release_date || null,
    first_air_date: credit.first_air_date || null,
    date,
    year: yearFromDate(date),
    vote_average: credit.vote_average || null,
    vote_count: credit.vote_count || null,
    popularity: credit.popularity || 0,
    order: credit.order ?? null,
    episode_count: credit.episode_count || null,
    kind,
    department: kind === "acting" ? "Acting" : credit.department || "Directing",
    job: credit.job || null,
    character: credit.character || null,
  };
}

function mergeText(a, b) {
  const parts = [a, b]
    .map((value) => String(value || "").trim())
    .filter(Boolean);
  return Array.from(new Set(parts)).join(" · ") || null;
}

/** Reparto y dirección de una persona (combined_credits de TMDb), un crédito por título. */
export function dedupePersonCredits(cast = [], crew = []) {
  const byKey = new Map();
  const relevantCrew = crew.filter((credit) => {
    const department = String(credit?.department || "").toLowerCase();
    const job = String(credit?.job || "").toLowerCase();
    return department === "directing" || /\bdirector\b/.test(job);
  });

  [...cast.map((c) => normalizeCredit(c, "acting")), ...relevantCrew.map((c) => normalizeCredit(c, "crew"))]
    .filter(Boolean)
    .forEach((item) => {
      const key = `${item.media_type}:${item.id}`;
      const current = byKey.get(key);
      if (!current) {
        byKey.set(key, item);
        return;
      }

      byKey.set(key, {
        ...current,
        poster_path: current.poster_path || item.poster_path,
        backdrop_path: current.backdrop_path || item.backdrop_path,
        vote_average: current.vote_average || item.vote_average,
        vote_count: current.vote_count || item.vote_count,
        popularity: Math.max(Number(current.popularity || 0), Number(item.popularity || 0)),
        character: mergeText(current.character, item.character),
        job: mergeText(current.job, item.job),
        kind: current.kind === "acting" && item.kind === "crew" ? "acting" : current.kind,
      });
    });

  return Array.from(byKey.values());
}
