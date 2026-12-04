// Identidad y orden de las tarjetas de las secciones del Perfil, para que se
// animen como en las páginas de usuario (Favoritos, Pendientes, Historial):
// la entrada se juega una sola vez al montar y la recolocación al ordenar o
// agrupar la anima <FlipReorder>.

// Claves de React estables: dependen del registro, no de su posición. Con la
// posición dentro de la clave, reordenar remontaba todas las tarjetas y su
// entrada se repetía en vez de moverse. Las repeticiones (duplicados de cargas
// consecutivas, o el mismo título dos veces en un grupo) llevan `#n`.
export function uniqueCardKeys(items, keyOf) {
  const seen = new Map();
  return items.map((item) => {
    const base = String(keyOf(item));
    const n = seen.get(base) || 0;
    seen.set(base, n + 1);
    return n ? `${base}#${n}` : base;
  });
}

// Firma del ORDEN visible, con el grupo y subgrupo de cada tarjeta: cuando
// cambia, <FlipReorder> recoloca las tarjetas (mismo criterio que Favoritos).
export function profileFlipOrderKey(groups, keyOf) {
  const keysOf = (items) => items.map(keyOf).join(",");
  return groups
    .map((group) =>
      group.subgroups?.length
        ? `${group.key}:${group.subgroups.map((subgroup) => `${subgroup.key}=${keysOf(subgroup.items)}`).join(";")}`
        : `${group.key}:${keysOf(group.items)}`,
    )
    .join("|");
}

// Cargar la página siguiente solo AÑADE al final: si la firma nueva es la
// anterior más tarjetas al final se conserva la anterior, para no medir todas
// las tarjetas en cada tanda (nada se recoloca). Como en el Historial.
export function settledFlipOrderKey(previous, next) {
  if (!previous || next === previous) return next;
  // `,` tarjeta nueva; `;` subgrupo nuevo; `|` grupo nuevo.
  if ([",", ";", "|"].some((sep) => next.startsWith(`${previous}${sep}`))) return previous;
  return next;
}
