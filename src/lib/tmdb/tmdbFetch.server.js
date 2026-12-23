import "server-only";

// Peticiones a TMDb con límite de simultáneas y reintento cuando frena (429).
// Lo usan las que piden muchos títulos de golpe: portadas y recomendaciones.

const MAX_ATTEMPTS = 4;

/** Cola que deja pasar `max` tareas a la vez, en orden de llegada. */
export function createLimiter(max) {
  let active = 0;
  const waiting = [];
  return async function limit(task) {
    // El hueco se cede ya ocupado: nadie se cuela entre soltarlo y usarlo.
    if (active >= max) await new Promise((resolve) => waiting.push(resolve));
    else active += 1;
    try {
      return await task();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else active -= 1;
    }
  };
}

function sleep(ms, signal) {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal?.addEventListener("abort", done);
  });
}

/**
 * JSON de TMDb, o `null` si no hay respuesta válida. `signal` acota el total:
 * cola, peticiones y esperas entre reintentos.
 */
export async function fetchTmdbJson(url, { limit = (task) => task(), signal, ...init } = {}) {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    if (signal?.aborted) return null;
    const res = await limit(() => (signal?.aborted ? null : fetch(url, { ...init, signal })));
    if (!res) return null;
    if (res.ok) return res.json();
    if (res.status !== 429) return null;
    const header = res.headers.get("retry-after");
    const retryAfter = header === null ? NaN : Number(header);
    await sleep(Number.isFinite(retryAfter) ? retryAfter * 1000 : 300 * 2 ** attempt, signal);
  }
  return null;
}
