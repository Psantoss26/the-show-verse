// De dónde nace (y adónde vuelve) la vista previa de pulsación larga.
//
// Suele ser la tarjeta pulsada. Si es una FILA ancha con la portada a un lado
// (el panel lateral de Temporadas), es su portada: la fila mide casi lo mismo
// que la vista previa, así que nacía a tamaño completo y desplazada, y su
// imagen cruzaba la pantalla como un destello en vez de crecer.
const MIN_POSTER_HEIGHT = 0.6; // de la altura de la fila
const MAX_POSTER_WIDTH = 0.6; // de la anchura de la fila

const toRect = ({ left, top, width, height }) => ({ left, top, width, height });

export function peekOriginRect(target) {
  const rect = toRect(target.getBoundingClientRect());
  if (rect.width <= rect.height) return rect;
  for (const image of target.querySelectorAll("img")) {
    const poster = toRect(image.getBoundingClientRect());
    if (
      poster.width > 0 &&
      poster.height > poster.width &&
      poster.height >= rect.height * MIN_POSTER_HEIGHT &&
      poster.width <= rect.width * MAX_POSTER_WIDTH
    ) {
      return poster;
    }
  }
  return rect;
}
