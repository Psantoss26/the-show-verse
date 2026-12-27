// Orden personal de las recomendaciones de una ficha. La lista es pública e
// igual para todos (se cachea 24 h); el backend solo dice en qué orden verla.

const TTL_MS = 10 * 60 * 1000;
const MAX_ENTRIES = 100;
const MAX_KEYS = 60;

const keyOf = (rec, type) => `${rec?.media_type === "tv" || rec?.media_type === "movie" ? rec.media_type : type}:${rec?.id}`;

/** Reordena sin perder ni añadir títulos: los que no estén en `order`, detrás. */
export function applyPersonalOrder(recs, order, type) {
  if (!Array.isArray(recs) || !order?.length) return recs;
  const position = new Map(order.map((key, i) => [key, i]));
  const rank = (rec) => position.get(keyOf(rec, type)) ?? Infinity;
  return recs
    .map((rec, i) => ({ rec, i, rank: rank(rec) }))
    .sort((a, b) => (a.rank === b.rank ? a.i - b.i : a.rank - b.rank))
    .map(({ rec }) => rec);
}

/** Identifica una lista por sus títulos: el mismo contenido en otro array es la misma. */
export function recommendationListKey(recs, type) {
  return Array.isArray(recs) && recs.length ? `${type}|${recs.map((rec) => keyOf(rec, type)).join(",")}` : "";
}

/**
 * Orden con el que se pinta una lista, o `null` si aún no se puede saber.
 * `order: null` es el orden público.
 */
export function decideOrder({ count, hydrated, accountId, known }) {
  if (count < 2) return { order: null };
  if (!accountId) return hydrated ? { order: null } : null;
  return known ? { order: known } : null;
}

export function createPersonalOrderLoader(fetchImpl) {
  const memory = new Map(); // cuenta + lista → { order, at }
  const pending = new Map();
  const listKeys = (recs, type) => recs.filter((rec) => rec?.id).map((rec) => keyOf(rec, type)).slice(0, MAX_KEYS);
  const cacheKey = (account, type, keys) => `${account}|${type}|${keys.join(",")}`;

  function recall(id) {
    const entry = memory.get(id);
    return entry && Date.now() - entry.at < TTL_MS ? entry.order : null;
  }

  async function load(account, type, recs) {
    const keys = listKeys(recs, type);
    if (keys.length < 2) return null;
    const id = cacheKey(account, type, keys);
    const known = recall(id);
    if (known) return known;
    if (!pending.has(id)) {
      pending.set(id, (async () => {
        try {
          const res = await fetchImpl("/api/dashboard/title-order", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ type, keys }),
          });
          const order = res.ok ? (await res.json())?.order : null;
          if (!Array.isArray(order)) return null;
          if (memory.size >= MAX_ENTRIES) memory.delete(memory.keys().next().value);
          memory.set(id, { order, at: Date.now() });
          return order;
        } catch {
          return null;
        } finally {
          pending.delete(id);
        }
      })());
    }
    return pending.get(id);
  }

  /** Lo ya sabido, sin esperar: al volver a una ficha no se ve el cambio. */
  load.peek = (account, type, recs) => recall(cacheKey(account, type, listKeys(recs, type)));
  return load;
}
