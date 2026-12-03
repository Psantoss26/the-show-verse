/**
 * Ventana de render de las secciones del Perfil (Actividad, Diario…): cuántas
 * tarjetas se pintan, separado de cuántas hay cargadas.
 *
 * La carga inicial trae de golpe las tarjetas que llenan ~1,25 pantallas y la
 * caché puede guardar muchas más; montarlas todas en el cambio de pestaña era
 * una tarea larga (con layout forzado) que congelaba la entrada del menú y del
 * contenido. Se pinta primero lo que entra con animación (`entranceCount`) y
 * el resto se revela al bajar. Al volver atrás se pinta todo, para que la
 * altura coincida y el scroll vuelva a su sitio.
 */
export const PROFILE_RENDER_MIN = 12;
export const PROFILE_RENDER_STEP = 24;

export function initialProfileRenderLimit({ isBackNav, entranceCount }) {
  if (isBackNav) return Infinity;
  const count = Math.ceil(Number(entranceCount) || 0);
  return Math.max(PROFILE_RENDER_MIN, count);
}

export function nextProfileRenderLimit(limit, step = PROFILE_RENDER_STEP) {
  return limit + Math.max(1, step);
}

/**
 * Recorta grupos (y subgrupos) a las primeras `limit` tarjetas, en orden.
 * Devuelve los grupos visibles y cuántas tarjetas quedan sin pintar. Los grupos
 * que quedan vacíos no se devuelven (su cabecera aparecería sin tarjetas).
 */
/**
 * Las secciones del Perfil llegan de la API por páginas. Buscar o agrupar
 * sobre solo lo cargado deja resultados y grupos a medias hasta desplazarse,
 * así que en esos casos la sección pide todas sus páginas de una vez.
 */
export function profileSectionNeedsAllItems({ menuEnabled, query, group } = {}) {
  if (!menuEnabled) return false;
  if (String(query || "").trim()) return true;
  return Boolean(group) && group !== "none";
}

export function windowProfileGroups(groups, limit) {
  if (!Array.isArray(groups)) return { groups: [], hidden: 0 };
  let remaining = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : Infinity;
  let hidden = 0;
  const visible = [];
  const take = (items) => {
    const list = Array.isArray(items) ? items : [];
    if (remaining >= list.length) {
      remaining -= list.length;
      return list;
    }
    const shown = list.slice(0, remaining);
    hidden += list.length - shown.length;
    remaining = 0;
    return shown;
  };

  for (const group of groups) {
    if (group.subgroups) {
      const subgroups = [];
      for (const subgroup of group.subgroups) {
        const items = take(subgroup.items);
        if (items.length) {
          // `count`: la cabecera del subgrupo muestra su total, no las pintadas.
          subgroups.push(items === subgroup.items ? subgroup : { ...subgroup, items, count: subgroup.items.length });
        }
      }
      if (subgroups.length) {
        const unchanged = subgroups.length === group.subgroups.length &&
          subgroups.every((subgroup, index) => subgroup === group.subgroups[index]);
        visible.push(unchanged ? group : { ...group, subgroups });
      }
      continue;
    }
    const items = take(group.items);
    if (items.length) visible.push(items === group.items ? group : { ...group, items });
  }
  return { groups: visible, hidden };
}

/**
 * Tamaño de la siguiente página de una cuadrícula del Perfil para que lo
 * cargado termine en fila completa. Con páginas fijas de 60 y 8 columnas cada
 * página dejaba 4 tarjetas sueltas y se encadenaba una segunda petición solo
 * para rellenar la fila (60 + 4 por bajada, el doble de esperas). Pidiendo ya
 * el múltiplo justo, cada bajada es una sola petición.
 */
export function alignedProfilePageLimit({ loaded, columns, pageSize }) {
  const size = Math.max(1, Math.floor(Number(pageSize) || 1));
  const cols = Math.floor(Number(columns) || 0);
  if (cols <= 0 || cols > size) return size;
  const count = Math.max(0, Math.floor(Number(loaded) || 0));
  return size - ((count + size) % cols);
}
