// Agenda del Calendario: un bloque por semana y, a partir de la octava, uno por
// mes. En cada bloque, las películas y una tarjeta por serie, en el orden en que
// llegan. Los títulos llegan ya normalizados, como en weekView.js.

import { addDays, addMonths, endOfMonth, format, startOfMonth } from "date-fns";
import { activeLocale, tr } from "../language/activeLanguage.js";
import { MONTHS, formatWeekMonth, groupDayEntries, weekKey, weekStart } from "./weekView.js";

const AGENDA_WEEKS = 8;
const AGENDA_MONTHS = 12;
const ENGLISH_RANGE = new Intl.DateTimeFormat("en-US", { day: "numeric", month: "short" });

/** Desde el lunes de la semana de `date` hasta el final del duodécimo mes. */
export function agendaWindow(date) {
  return {
    start: weekStart(date),
    end: startOfDay(endOfMonth(addMonths(startOfMonth(date), AGENDA_MONTHS - 1))),
  };
}

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

// Las demás fuentes (en progreso, favoritas, pendientes…) son del usuario.
const PUBLIC_SOURCES = new Set(["popular", "recommended"]);

/** ¿Este episodio es de una serie que sigue el usuario? */
export function isOwnEpisode(item) {
  return (item?.source || []).some((source) => !PUBLIC_SOURCES.has(source));
}

/** «28 dic – 3 ene» o «18 – 24 ene». */
function formatShortRange(start) {
  const end = addDays(start, 6);
  if (activeLocale().startsWith("en")) {
    // Entre dos años, formatRange añade los años y la cabecera no cabe en el móvil.
    return start.getFullYear() === end.getFullYear()
      ? ENGLISH_RANGE.formatRange(start, end)
      : `${ENGLISH_RANGE.format(start)} – ${ENGLISH_RANGE.format(end)}`;
  }
  const from =
    start.getMonth() === end.getMonth()
      ? start.getDate()
      : `${start.getDate()} ${MONTHS[start.getMonth()]}`;
  return `${from} – ${end.getDate()} ${MONTHS[end.getMonth()]}`;
}

function sectionTitle(start, isWeek, today) {
  if (!isWeek) return formatWeekMonth(start);
  const range = formatShortRange(start);
  const key = weekKey(start);
  if (key === weekKey(today)) return `${tr("Esta semana")} · ${range}`;
  if (key === weekKey(addDays(today, 7))) return `${tr("La próxima semana")} · ${range}`;
  return range;
}

// Varios episodios de una serie en una tarjeta que lleva a su temporada. Si van
// seguidos, el tramo («E4-5»); si no, cuántos son.
function seriesItem(items) {
  const [lead] = items;
  if (items.length === 1) return lead;
  const runs = groupDayEntries(items);
  const sameSeason = items.every(({ season }) => season === lead.season);
  return {
    ...lead,
    subtitle: runs.length === 1 ? runs[0].label : tr("{n} episodios", { n: items.length }),
    href:
      sameSeason && lead.season > 0
        ? `/details/tv/${lead.showId}/season/${lead.season}`
        : `/details/tv/${lead.showId}`,
  };
}

// Una tarjeta por serie, en el sitio de su primer episodio.
function groupSeries(items) {
  const cards = new Map();
  for (const item of items) {
    const id = item.kind === "episode" && item.showId != null ? `show:${item.showId}` : item.key;
    if (!cards.has(id)) cards.set(id, []);
    cards.get(id).push(item);
  }
  return [...cards.values()].map(seriesItem);
}

/** Bloques de la agenda con algún título, en orden. */
export function buildAgenda(items, { start, today, order = "asc" }) {
  const firstMonthDay = addDays(weekStart(start), AGENDA_WEEKS * 7);
  const sections = new Map();

  for (const item of items) {
    if (!item.date) continue;
    const isWeek = item.date < firstMonthDay;
    const sectionStart = isWeek ? weekStart(item.date) : startOfMonth(item.date);
    const key = isWeek ? weekKey(item.date) : format(item.date, "yyyy-MM");
    if (!sections.has(key)) sections.set(key, { key, start: sectionStart, isWeek, items: [] });
    sections.get(key).items.push(item);
  }

  const direction = order === "desc" ? -1 : 1;
  return [...sections.values()]
    // Las semanas van antes que los meses: el resto de febrero, tras sus semanas.
    .sort((a, b) => direction * (Number(b.isWeek) - Number(a.isWeek) || a.start - b.start))
    .map(({ key, start: sectionStart, isWeek, items: sectionItems }) => ({
      key,
      title: sectionTitle(sectionStart, isWeek, today),
      items: groupSeries(sectionItems),
    }));
}
