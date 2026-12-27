// backend/src/community/englishSentiment.js
// Completa el inglés de los temas guardados cuando solo se conservaba su
// traducción. Lo pide la primera visita en inglés a cada título.

const RETRY_AFTER_MS = 10 * 60 * 1000;
const MAX_PAUSED = 1000;

/**
 * `needsEnglish(target)` dice si falta y `refresh(target)` lo guarda (devuelve si
 * pudo). Las visitas simultáneas comparten la petición y, si falla, no se
 * reintenta hasta pasado un rato. Quien espera lo hace `timeoutMs` como mucho;
 * lo empezado sigue en segundo plano. Nunca lanza.
 */
export function createEnglishSentiment({ needsEnglish, refresh, now = Date.now, retryAfterMs = RETRY_AFTER_MS }) {
  const inflight = new Map();
  const pausedUntil = new Map();

  async function run(key, target) {
    let ok = false;
    try {
      ok = !(await needsEnglish(target)) || (await refresh(target));
    } catch { /* cuenta como fallo */ }
    if (ok) return;
    if (pausedUntil.size >= MAX_PAUSED) pausedUntil.clear();
    pausedUntil.set(key, now() + retryAfterMs);
  }

  return async function ensureEnglishSentiment(target, timeoutMs) {
    const key = `${target.mediaType}:${target.tmdbId}`;
    if ((pausedUntil.get(key) || 0) > now()) return;
    pausedUntil.delete(key);
    if (!inflight.has(key)) {
      inflight.set(key, run(key, target).finally(() => inflight.delete(key)));
    }
    let timer;
    await Promise.race([
      inflight.get(key),
      new Promise((resolve) => { timer = setTimeout(resolve, timeoutMs); }),
    ]);
    clearTimeout(timer);
  };
}
