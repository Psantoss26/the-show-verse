// ¿HAN TERMINADO LAS ENTRADAS DE ESTOS ELEMENTOS?
// Una página que se queda viva en <Activity> (Listas) conserva sus clases de
// entrada al volver atrás. `data-history-restore` las deja a duración y retardo
// 0 mientras dura la vuelta, pero al quitar la marca recuperan su tiempo y una
// entrada más larga que la vuelta (la barra de filtros: 500 + 400 ms) se
// REANUDA donde iría: la barra fijada se fundía otra vez a mitad. La página
// quita las clases cuando sus entradas acaban, y esto le dice cuándo.
// Se resuelve cuando terminan (o se cancelan: la página se ocultó antes)
// todas las animaciones finitas de los elementos y sus descendientes; las
// infinitas (pulsos de carga) no se esperan.
export function entryAnimationsSettled(elements) {
  const pending = [];
  for (const element of elements) {
    for (const animation of element?.getAnimations?.({ subtree: true }) ?? []) {
      if (!Number.isFinite(animation.effect?.getComputedTiming?.().endTime)) continue;
      pending.push(animation.finished);
    }
  }
  return Promise.allSettled(pending).then(() => undefined);
}
