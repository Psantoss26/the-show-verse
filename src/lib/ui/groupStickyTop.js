// PUNTO DE ACOPLE DE LAS CABECERAS DE AGRUPACIÓN (Favoritos, Pendientes,
// Biblioteca).
//
// La cabecera de un grupo se fija justo debajo de la barra de búsqueda y
// ajustes de la página, que a su vez se fija en `--sv-page-sticky-top` (móvil)
// o en `5rem + --sv-safe-top` (desde `sm`). Esa barra mide 44 px en todos los
// anchos, así que la cabecera queda 12 px por debajo de su borde inferior:
// 44 + 12 = 56 px desde el punto de acople de la barra.
//
// Antes, entre `sm` y `lg` (tablet) la cabecera se fijaba en 108 px fijos: 16
// px por DENTRO de la barra (que acaba en 124 px), detrás de ella por su
// z-index, y parecía más estrecha y metida bajo el menú. Además los valores
// fijos no sumaban la barra de estado de la tablet (`--sv-safe-top`).
//
// Las clases van escritas enteras para que Tailwind las vea al compilar.
// En móvil se mantiene el hueco de siempre (52 px desde la barra).

export const GROUP_STICKY_TOP_CLASS =
  "top-[calc(var(--sv-page-sticky-top)+52px)] sm:top-[calc(5rem+var(--sv-safe-top,0px)+56px)]";
