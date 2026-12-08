// Cuándo pintar la muestra de AndroidGlassWarmup. Puro, con pruebas.

// Tiempo tras montar la web: deja pasar la carga de la primera página.
export const GLASS_WARMUP_DELAY_MS = 2500;
// Tiempo en pantalla: la GPU compila en los primeros fotogramas.
export const GLASS_WARMUP_VISIBLE_MS = 700;

/**
 * Llama a `setShown(true)` en un hueco libre y a `setShown(false)` al rato.
 * Con la página oculta no se pinta nada, así que espera a que se vea.
 * Devuelve la función que lo cancela.
 */
export function scheduleGlassWarmup(win, setShown) {
  const doc = win.document;
  let timer = null;
  let idle = null;

  const show = () => {
    idle = null;
    setShown(true);
    timer = win.setTimeout(() => setShown(false), GLASS_WARMUP_VISIBLE_MS);
  };

  const start = () => {
    if (doc.visibilityState !== "visible") return;
    doc.removeEventListener("visibilitychange", start);
    timer = win.setTimeout(() => {
      if (win.requestIdleCallback) {
        idle = win.requestIdleCallback(show, { timeout: GLASS_WARMUP_DELAY_MS });
      } else {
        show();
      }
    }, GLASS_WARMUP_DELAY_MS);
  };

  doc.addEventListener("visibilitychange", start);
  start();

  return () => {
    doc.removeEventListener("visibilitychange", start);
    if (timer !== null) win.clearTimeout(timer);
    if (idle !== null) win.cancelIdleCallback(idle);
  };
}
