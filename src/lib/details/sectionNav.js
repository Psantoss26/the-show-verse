// Menú de secciones de la ficha: cálculos del desplazamiento a una sección y
// del scroll-spy, sin DOM.

// Distancia desde arriba a la que queda el título de una sección al llegar:
// debajo de la barra superior (`stickyTop`) y del propio menú fijado.
export function sectionScrollOffset(stickyTop, menuH) {
  return stickyTop + (menuH || 0) + 10;
}

// Sección activa del scroll-spy: la última cuyo inicio (coordenada de
// documento) ya pasó la línea de sondeo. Por encima de la primera, la primera.
export function activeSectionFromPositions(positions, scrollY, offset) {
  if (!positions?.length) return null;
  const probeY = scrollY + offset + 16;
  let next = positions[0].id;
  for (const { id, top } of positions) {
    if (top <= probeY) next = id;
    else break;
  }
  return next;
}

// Tras un desplazamiento suave, ¿se corrige otra vez? Las secciones de encima
// pueden terminar de pintarse y empujar el destino. Como mucho dos
// correcciones, solo si se desvió más de 24 px, y nunca hacia abajo cuando ya
// se está al final de la página.
export function shouldCorrectSectionScroll({ attempt, drift, atBottom }) {
  return attempt < 2 && Math.abs(drift) > 24 && !(drift > 0 && atBottom);
}
