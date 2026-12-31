// Cuántas veces ha cambiado «Mis plataformas» en esta visita. Las filas de
// recomendaciones lo escuchan para volver a pedirse: lo que ya tenían (servidor
// o respuesta adelantada) se calculó con la elección anterior.

let revision = 0;
const listeners = new Set();

export const getMyPlatformsRevision = () => revision;

export function subscribeMyPlatformsRevision(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function bumpMyPlatformsRevision() {
  revision += 1;
  listeners.forEach((listener) => listener());
}
