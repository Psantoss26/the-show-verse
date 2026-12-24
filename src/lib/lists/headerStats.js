import { activeNumberFormat, tr } from "../language/activeLanguage.js";

// Tarjetas de información de la cabecera de /lists (como las de Historial,
// Favoritos o En progreso), TRES por pestaña, calculadas con las listas que se
// están mostrando:
//   - Mis listas:  Listas · Títulos · Públicas
//   - Comunidad:   Listas · Títulos · Me gusta
//   - Colecciones: Sagas · Películas · Me gusta
// Cada tarjeta: { key, label, value (texto ya formateado), icon, tone }.

const grouped = activeNumberFormat();
const oneDecimal = activeNumberFormat({ maximumFractionDigits: 1 });

/** 1523 → «1523»; 12_340 → «12,3k»; 2_400_000 → «2,4M» (caben en la tarjeta). */
export function formatStatNumber(value) {
  const n = Number(value) || 0;
  if (n >= 1_000_000) return `${oneDecimal.format(n / 1_000_000)}M`;
  if (n >= 10_000) return `${oneDecimal.format(n / 1000)}k`;
  return grouped.format(n);
}

const sum = (lists, field) => lists.reduce((total, list) => total + (Number(list?.[field]) || 0), 0);

// `totals` (solo comunidad): las cifras de TODAS las listas guardadas, que el
// índice trae del servidor; las cargadas son solo las páginas ya recorridas.
export function listsHeaderStats(source, lists, totals = null) {
  const rows = Array.isArray(lists) ? lists : [];
  const count = rows.length;
  const items = sum(rows, "item_count");

  if (source === "collections") {
    return [
      { key: "count", label: tr("Sagas"), value: formatStatNumber(count), icon: "layers", tone: "purple" },
      { key: "items", label: tr("Películas"), value: formatStatNumber(items), icon: "film", tone: "sky" },
      { key: "likes", label: tr("Me gusta"), value: formatStatNumber(sum(rows, "likes")), icon: "heart", tone: "rose" },
    ];
  }
  if (source === "trakt") {
    return [
      { key: "count", label: tr("Listas"), value: formatStatNumber(totals?.lists ?? count), icon: "list", tone: "purple" },
      { key: "items", label: tr("Títulos"), value: formatStatNumber(totals?.items ?? items), icon: "film", tone: "sky" },
      { key: "likes", label: tr("Me gusta"), value: formatStatNumber(totals?.likes ?? sum(rows, "likes")), icon: "heart", tone: "rose" },
    ];
  }
  return [
    { key: "count", label: tr("Listas"), value: formatStatNumber(count), icon: "list", tone: "purple" },
    { key: "items", label: tr("Títulos"), value: formatStatNumber(items), icon: "film", tone: "sky" },
    {
      key: "public",
      label: tr("Públicas"),
      value: formatStatNumber(rows.filter((list) => list?.public).length),
      icon: "globe",
      tone: "emerald",
    },
  ];
}
