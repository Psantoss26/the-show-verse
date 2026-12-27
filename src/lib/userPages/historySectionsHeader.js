// Medidas de la cabecera de Historial y Continuar viendo. Son dos pestañas de
// la misma sección, así que la cabecera debe medir LO MISMO en las dos: si no,
// el contenido salta al cambiar de una a otra.
//
// Título y tarjetas van en una fila solo cuando cabe el título más largo de los
// dos («Continue watching», ~440px, más sus botones y las cuatro tarjetas:
// ~1110px). El corte mira el ancho de la página (container query) y no el de la
// ventana, porque el panel lateral acoplado la estrecha; tampoco se usa
// `flex-wrap`, que lo decidiría según el título de cada página.
export const HEADER_CONTAINER = "@container/history-header mb-6 lg:mb-10";

export const HEADER_LAYOUT =
  "flex flex-col gap-6 @min-[70rem]/history-header:flex-row @min-[70rem]/history-header:items-center @min-[70rem]/history-header:justify-between";

export const HEADER_STATS =
  "grid w-full shrink-0 grid-cols-4 gap-2 md:gap-4 @min-[70rem]/history-header:flex @min-[70rem]/history-header:w-auto @min-[70rem]/history-header:justify-end";

export const HEADER_STAT_CARD =
  "md:min-h-[112px] lg:min-h-[120px] @min-[70rem]/history-header:w-[132px] @min-[70rem]/history-header:flex-none";
