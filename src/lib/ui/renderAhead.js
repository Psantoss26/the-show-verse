// Pantallas que deben quedar pintadas por delante mientras se hace scroll.
const SCREENS_AHEAD = 3;

// ¿Hay que montar ya otra tanda? Las páginas que pintan su lista por tandas
// esperan a que acabe la entrada y a los huecos libres del navegador; bajando
// rápido eso no llega a tiempo y el scroll hacía tope al final de la primera.
// Sin haber hecho scroll no se adelanta nada.
//   - `endTop`: posición, respecto a la ventana, del final de lo pintado.
export function shouldRenderAhead({ scrollY, viewportHeight, endTop }) {
  return scrollY > 0 && endTop < viewportHeight * SCREENS_AHEAD;
}
