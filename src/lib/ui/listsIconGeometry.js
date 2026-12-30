// Encuadre del icono de «Listas» (`ListVideo` de lucide), común a la app
// (`components/ui/ListsIcon`) y a la imagen y el vídeo de compartir
// (`lib/share/ogKit`). El dibujo solo ocupa 20×14 de su cuadro de 24 y al lado
// de los demás (~20 de alto) parecía mucho más pequeño. Se amplía el dibujo, no
// la caja: el `viewBox` se recorta y el trazo se compensa, así que conserva el
// grosor de sus vecinos.
//
// 7/6 y no más: ocupa 23×16 y, a 24 px, las rayas quedan a 7 px justos y caen en
// píxeles enteros (con 1,25 se emborronan; con 4/3 es más ancho que ninguno).
//
// Va 1/24 a la derecha (1 px a 24 px), como el resto de ajustes ópticos de
// `DetailActionsRow`. Con la caja centrada se ve a la izquierda: las rayas cargan
// ahí la masa (−0,8 px) y sus extremos quedan más cerca del borde del círculo que
// la punta del triángulo. Así la masa cae en el centro y ambos huecos se igualan.
const LISTS_ICON_SCALE = 7 / 6;
const VIEW = 24 / LISTS_ICON_SCALE;
const ORIGIN_Y = 12 - VIEW / 2;
const ORIGIN_X = ORIGIN_Y - VIEW / 24;

export const LISTS_ICON_VIEW_BOX = `${ORIGIN_X} ${ORIGIN_Y} ${VIEW} ${VIEW}`;
export const listsIconStrokeWidth = (strokeWidth = 2) => Number(strokeWidth) / LISTS_ICON_SCALE;
