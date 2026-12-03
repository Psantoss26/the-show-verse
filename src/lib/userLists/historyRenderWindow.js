/**
 * Ventana de render del Historial: cuántas entradas se pintan, separado de
 * cuántas hay en memoria/caché.
 *
 * La caché conserva todas las páginas cargadas (para no volver a pedirlas),
 * pero pintarlas todas al entrar costaba segundos cuando se habían cargado
 * varias tandas. Al entrar se pinta siempre la primera tanda; al bajar se
 * revelan las ya cargadas en tandas pequeñas (sin red) y la página siguiente
 * se pide en segundo plano bastante antes de agotarlas, para que al llegar al
 * final ya esté ahí (sin parón ni salto). Al volver atrás se restaura lo que
 * había pintado, para que la altura coincida y el scroll vuelva a su sitio.
 */
export const HISTORY_RENDER_STEP = 200;
// Tanda que se monta al bajar: pequeña para que montarla no frene el scroll.
export const HISTORY_REVEAL_STEP = 60;
// Si quedan menos entradas cargadas sin pintar que esto, se pide ya la
// página siguiente (en segundo plano): siempre una página por delante. Las
// entradas del mismo título se agrupan y ocupan poco alto, así que una tanda
// de entradas se recorre deprisa.
export const HISTORY_PREFETCH_REMAINING = 200;

export function initialHistoryRenderLimit({
  isBackNav,
  savedLimit,
  step = HISTORY_RENDER_STEP,
}) {
  const saved = Number(savedLimit);
  if (isBackNav && Number.isFinite(saved) && saved > step) return saved;
  return step;
}

/**
 * Qué hacer cuando el centinela del final se acerca a la pantalla.
 * - reveal: hay entradas cargadas sin pintar → ampliar la ventana una tanda
 *   (nunca más allá de lo cargado).
 * - fetch: todo lo cargado está pintado y el servidor tiene más → pedir la
 *   página siguiente; al llegar, el centinela vuelve a revelar.
 * - none: no queda nada.
 * `prefetch` dice si además conviene pedir ya la página siguiente.
 */
export function nextHistoryRenderStep({
  renderLimit,
  availableCount,
  hasMoreRemote,
  step = HISTORY_REVEAL_STEP,
  prefetchRemaining = HISTORY_PREFETCH_REMAINING,
}) {
  if (availableCount > renderLimit) {
    const limit = Math.min(availableCount, renderLimit + step);
    return {
      type: "reveal",
      limit,
      prefetch: !!hasMoreRemote && availableCount - limit < prefetchRemaining,
    };
  }
  if (hasMoreRemote) {
    return { type: "fetch", limit: renderLimit, prefetch: true };
  }
  return { type: "none", limit: renderLimit, prefetch: false };
}

/**
 * Precarga anticipada: con el usuario aún lejos del final (el observador
 * amplio), se pide la página siguiente si lo cargado sin pintar ya no da
 * para mucho. Así la primera página (que se pinta entera) también llega con
 * la segunda ya pedida.
 */
export function shouldPrefetchHistory({
  renderLimit,
  availableCount,
  hasMoreRemote,
  prefetchRemaining = HISTORY_PREFETCH_REMAINING,
}) {
  return !!hasMoreRemote && availableCount - renderLimit < prefetchRemaining;
}
