// Fecha en hora LOCAL para las consultas.
//
// `toISOString()` pasa a UTC, y en horario de verano español eso retrocede un
// día: el 1 de agosto a las 00:00 locales se envía como "2026-07-31". La ventana
// arrancaba un día antes de la cuenta y colaba el mes anterior como primer grupo
// del listado.
export function ymd(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

// Estrenos de cine de la ventana, ya filtrados y con su fecha en España (o la
// internacional, marcada). Lanza si falla: vacío significa «no hay estrenos».
export async function getReleases(startDate, endDate) {
  const params = new URLSearchParams({ start: ymd(startDate), end: ymd(endDate) });
  const res = await fetch(`/api/calendar/releases?${params.toString()}`, {
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Estrenos no disponibles (${res.status})`);
  const json = await res.json();
  return Array.isArray(json?.items) ? json.items : [];
}

// El backend acota `days` a 62 (ver backend/src/dashboard/calendarRange.js), así
// que una ventana larga se pide a trozos y se junta. Sin esto, agrupar por mes o
// por año enseñaría episodios solo de los dos primeros meses, en silencio.
const MAX_DAYS_PER_REQUEST = 62;
const MAX_CHUNKS = 12;

// Trozos de la ventana [startDate, endDate]: [inicio, días] de hasta 62 días.
export function episodeWindowChunks(startDate, endDate) {
  const dayMs = 24 * 60 * 60 * 1000;
  const totalDays =
    Math.max(0, Math.round((endDate.getTime() - startDate.getTime()) / dayMs)) +
    1;
  const chunkCount = Math.min(
    MAX_CHUNKS,
    Math.ceil(totalDays / MAX_DAYS_PER_REQUEST),
  );

  return Array.from({ length: chunkCount }, (_, index) => {
    const chunkStart = new Date(
      startDate.getTime() + index * MAX_DAYS_PER_REQUEST * dayMs,
    );
    const remaining = totalDays - index * MAX_DAYS_PER_REQUEST;
    return [chunkStart, Math.min(MAX_DAYS_PER_REQUEST, remaining)];
  });
}

// Episodios de los trozos que ya han llegado ([{ items }], en orden), juntos.
export function mergeEpisodeChunks(results) {
  // Un episodio puede repetirse si dos trozos se rozan: gana el primero.
  const byId = new Map();
  for (const result of results) {
    for (const item of result?.items || []) {
      const key = String(item?.id ?? `${item?.show?.tmdbId}-${item?.first_aired}`);
      if (!byId.has(key)) byId.set(key, item);
    }
  }
  return { connected: true, items: [...byId.values()] };
}

// `ranges=AAAA-MM-DD:días,…`: varios trozos en UNA petición. El backend lee
// cada serie una vez para todos (antes, una por trozo, y atendía los trozos en
// fila: ~0,6-1,9 s la ventana de 12 meses frente a ~0,2 s).
export function episodeRangesParam(chunks) {
  return chunks.map(([start, days]) => `${ymd(start)}:${days}`).join(",");
}

// Todos los trozos por la ruta de la API en una petición. `null` si el backend
// no entiende `ranges` (aún sin desplegar): el que llama los pide uno a uno.
export async function getTrackedEpisodesByRanges(chunks) {
  const params = new URLSearchParams({ ranges: episodeRangesParam(chunks) });
  const res = await fetch(`/api/calendar/episodes-range?${params.toString()}`, {
    cache: "no-store",
  });
  if (!res.ok) return null;
  return mapEpisodeRanges(await res.json(), chunks.length);
}

// `{ ranges: [{ items }] }` → [{ items }] con la forma de la página (o null).
export function mapEpisodeRanges(json, expected) {
  const ranges = Array.isArray(json?.ranges) ? json.ranges : null;
  if (!ranges || ranges.length !== expected) return null;
  return ranges.map((range) => mapEpisodeRangeItems(range));
}

// `fetchRanges(chunks)` pide todos los trozos de una vez; por defecto, la ruta
// de la API desde el navegador. La página del Calendario pasa la suya para
// pedirlo en el servidor directamente al backend. Si no puede (null), se
// piden uno a uno con `fetchRange(start, days)`.
export async function getTrackedEpisodesByWindow(
  startDate,
  endDate,
  {
    fetchRanges = getTrackedEpisodesByRanges,
    fetchRange = getTrackedEpisodesByDateRange,
  } = {},
) {
  const chunks = episodeWindowChunks(startDate, endDate);
  const batched = await fetchRanges(chunks).catch(() => null);
  if (batched) return mergeEpisodeChunks(batched);
  return mergeEpisodeChunks(
    await Promise.all(chunks.map(([start, days]) => fetchRange(start, days))),
  );
}

export async function getTrackedEpisodesByDateRange(startDate, days) {
  const formattedStart = ymd(startDate);
  const params = new URLSearchParams({
    start: formattedStart,
    days: String(days),
  });

  const res = await fetch(`/api/calendar/episodes-range?${params.toString()}`, {
    cache: "no-store",
  });

  if (!res.ok) return { connected: true, items: [] };

  return mapEpisodeRangeItems(await res.json());
}

// Respuesta de /v1/calendar/episodes (o de su ruta proxy) → forma de la página.
export function mapEpisodeRangeItems(json) {
  const items = (json?.items || []).map((e) => ({
    id: e.id,
    type: "episode",
    source: e.sources || [],
    first_aired: e.episode?.airDate || null,
    show: {
      tmdbId: e.show?.tmdbId,
      title: e.show?.title,
      poster_path: e.show?.posterPath,
      backdrop_path: e.show?.backdropPath,
    },
    episode: {
      season: e.episode?.season,
      number: e.episode?.number,
      title: e.episode?.title,
    },
  }));

  return { connected: true, items };
}

// Fecha de emisión → Date. El backend la da como día sin hora ("2026-10-01"):
// `new Date("2026-10-01")` es la medianoche UTC, que al oeste de Greenwich cae
// el día anterior y, además, cambia según la zona horaria de quien la pinta
// (servidor y navegador no coincidirían al hidratar). Como día que es, se toma
// a medianoche LOCAL, igual que las fechas de estreno.
export function parseAirDate(value) {
  if (!value) return null;
  const raw = String(value);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(raw)
    ? new Date(`${raw}T00:00:00`)
    : new Date(raw);
  return Number.isFinite(date.getTime()) ? date : null;
}
