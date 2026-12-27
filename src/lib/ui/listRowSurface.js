// Fondo de las filas de las vistas de lista (páginas de usuario, Social,
// Listas y secciones del perfil): esquinas redondeadas, degradado blanco
// tenue y sombra, sin borde. `LIST_ROW_SURFACE_HOVER` lo aclara al pasar el
// ratón (filas que abren algo).
export const LIST_ROW_SURFACE =
  "rounded-card bg-gradient-to-br from-white/[0.08] to-white/[0.025] shadow-lg";
export const LIST_ROW_SURFACE_HOVER =
  "transition hover:from-white/[0.13] hover:to-white/[0.06]";

// Separación entre las líneas de texto de una fila (título, datos, barra de
// progreso, fecha) junto a su backdrop. Desde `sm` la imagen mide 280 px de
// ancho (157 de alto) y sobra sitio; en el móvil mide 101 px de alto y el hueco
// es menor para que el texto no haga crecer la fila.
export const LIST_ROW_TEXT_GAP = "gap-2 sm:gap-3";
