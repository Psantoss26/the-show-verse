// Datos que MEJORAN la página pero no la definen (vistos, plataformas,
// imágenes de más): si no llegan en `ms`, la página sale sin ellos con
// `fallback` y el cliente usa su respaldo. Un fallo cuenta como no llegar.
// El trabajo no se cancela: al terminar queda en la caché de peticiones.
export function withinBudget(promise, ms, fallback) {
  let timer;
  return Promise.race([
    Promise.resolve(promise).catch(() => fallback),
    new Promise((resolve) => {
      timer = setTimeout(() => resolve(fallback), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

/**
 * Igual, pero el plazo empieza cuando termina `main`: mientras la página
 * espera sus datos principales, lo secundario tiene ese tiempo gratis.
 */
export async function withinBudgetAfter(main, promise, ms, fallback) {
  const settled = Promise.resolve(promise).catch(() => fallback);
  await Promise.resolve(main).catch(() => {});
  return withinBudget(settled, ms, fallback);
}
