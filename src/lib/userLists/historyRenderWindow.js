/**
 * Ventana de render del Historial: cuántas entradas se pintan, separado de
 * cuántas hay en memoria/caché.
 *
 * La caché conserva todas las páginas cargadas (para no volver a pedirlas),
 * pero pintarlas todas al entrar costaba segundos cuando se habían cargado
 * varias tandas. Al entrar se pinta siempre la primera tanda; al bajar se
 * revelan primero las ya cacheadas (sin red) y solo después se pide la página
 * siguiente. Al volver atrás se restaura lo que había pintado, para que la
 * altura coincida y el scroll vuelva a su sitio.
 */
export const HISTORY_RENDER_STEP = 200;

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
 * Qué hacer cuando el centinela del final entra en pantalla.
 * - reveal: hay entradas cargadas sin pintar → ampliar la ventana.
 * - fetch: todo lo cargado está pintado y el servidor tiene más → pedir la
 *   página siguiente con la ventana ya ampliada para que se vea al llegar.
 * - none: no queda nada.
 */
export function nextHistoryRenderStep({
  renderLimit,
  availableCount,
  hasMoreRemote,
  step = HISTORY_RENDER_STEP,
}) {
  if (availableCount > renderLimit) {
    return { type: "reveal", limit: renderLimit + step };
  }
  if (hasMoreRemote) {
    return { type: "fetch", limit: Math.max(renderLimit, availableCount) + step };
  }
  return { type: "none", limit: renderLimit };
}
