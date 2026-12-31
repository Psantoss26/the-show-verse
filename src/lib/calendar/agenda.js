// Agenda del Calendario: un bloque por semana y, a partir de la octava, uno por
// mes. En cada bloque, una película destacada, el resto de las películas y una
// tarjeta por serie. Los títulos llegan ya normalizados, como en weekView.js.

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
  if (activeLocale().startsWith("en")) return ENGLISH_RANGE.formatRange(start, end);
  const from =
    start.getMonth() === end.getMonth()
      ? start.getDate()
      : `${start.getDate()} ${MONTHS[start.getMonth()]}`;
  return `${from} – ${end.getDate()} ${MONTHS[end.getMonth()]}`;
}

function sectionHeading(start, isWeek, today) {
  if (!isWeek) return { title: formatWeekMonth(start), range: null };
  const range = formatShortRange(start);
  const key = weekKey(start);
  if (key === weekKey(today)) return { title: tr("Esta semana"), range };
  if (key === weekKey(addDays(today, 7))) return { title: tr("La próxima semana"), range };
  return { title: range, range: null };
}

// Una tarjeta por serie. Si sus episodios van seguidos, el tramo («E4-5»); si
// no, cuántos son.
function groupSeries(episodes) {
  const byShow = new Map();
  for (const item of episodes) {
    const id = item.showId ?? item.key;
    if (!byShow.has(id)) byShow.set(id, []);
    byShow.get(id).push(item);
  }
  return [...byShow.values()]
    .map((items) => {
      const runs = groupDayEntries(items);
      return {
        key: items[0].key,
        lead: items[0],
        items,
        showId: items[0].showId ?? null,
        own: items.some(({ own }) => own),
        label: runs.length === 1 ? runs[0].label : tr("{n} episodios", { n: items.length }),
      };
    })
    // El orden es estable: dentro de cada grupo se conserva el que traían.
    .sort((a, b) => Number(b.own) - Number(a.own));
}

// La más esperada: la de más popularidad entre las que tienen imagen apaisada.
function pickHero(movies) {
  return movies.reduce((best, item) => {
    if (!item.hasBackdrop) return best;
    return !best || (item.popularity || 0) > (best.popularity || 0) ? item : best;
  }, null);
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
    .map((section) => {
      const movies = section.items.filter(({ kind }) => kind === "movie");
      const hero = pickHero(movies);
      return {
        key: section.key,
        ...sectionHeading(section.start, section.isWeek, today),
        hero,
        movies: movies.filter((item) => item !== hero),
        series: groupSeries(section.items.filter(({ kind }) => kind === "episode")),
        count: section.items.length,
      };
    });
}
