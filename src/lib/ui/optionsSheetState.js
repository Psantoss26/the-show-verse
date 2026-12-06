// ¿Hay una hoja de opciones (MobileOptionsSheet) abierta? Es una variable de
// módulo y no estado de React: lo consultan en el momento de actualizarse
// piezas de la página de debajo (FlipReorder, GroupSurface) para no animar
// bajo el velo, y abrir o cerrar la hoja no debe repintar la página
// (ver `createSheetController`).
let openCount = 0;

export function isOptionsSheetOpen() {
  return openCount > 0;
}

// Marca una hoja como abierta; devuelve la función que la marca cerrada.
export function markOptionsSheetOpen() {
  openCount += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    openCount -= 1;
  };
}
