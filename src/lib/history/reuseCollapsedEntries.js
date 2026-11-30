// Las entradas colapsadas del Historial ({ ...primera, _group: [...] }) se crean
// de nuevo en cada cálculo. Si se pasaran así a las tarjetas memoizadas, cargar
// la tanda siguiente al deslizar volvería a renderizar TODAS las ya pintadas.
// Esta función devuelve la entrada del cálculo anterior cuando agrupa
// exactamente los mismos objetos, y anota en `next` las de este cálculo.
export function reuseCollapsedEntries(collapsed, previous, next, idOf) {
  return collapsed.map((entry) => {
    const group = Array.isArray(entry?._group) ? entry._group : [entry];
    const key = group.map((item) => idOf(item) ?? "").join(",");
    const cached = previous.get(key);
    const reusable =
      cached &&
      cached._group.length === group.length &&
      cached._group.every((item, i) => item === group[i]);
    const kept = reusable ? cached : entry;
    next.set(key, kept);
    return kept;
  });
}
