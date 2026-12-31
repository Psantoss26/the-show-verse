// Semanas de la vista de calendario semanal, que comparten Calendario e
// Historial: qué título cae en qué día y qué episodios van en una sola tarjeta.
//
// Cada título llega ya normalizado: { key, date, kind, showId, season, number }
// más lo que quiera pintar cada página. Los días van en hora LOCAL y se suman por
// calendario, no por milisegundos: el cambio de hora no descoloca ninguno.

import { addDays, format, startOfWeek } from "date-fns";
import { activeLocale, tr } from "../language/activeLanguage.js";

const DAY_FORMAT = "yyyy-MM-dd";
// A mano y no con el locale de date-fns: node no resuelve `date-fns/locale` en
// los tests y aquí solo hacen falta doce abreviaturas.
export const MONTHS = "ene feb mar abr may jun jul ago sep oct nov dic".split(" ");

const FULL_MONTHS =
  "Enero Febrero Marzo Abril Mayo Junio Julio Agosto Septiembre Octubre Noviembre Diciembre".split(" ");

const isEnglish = () => activeLocale().startsWith("en");
const ENGLISH_MONTH = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" });
const ENGLISH_RANGE = new Intl.DateTimeFormat("en-US", { day: "numeric", month: "short", year: "numeric" });

const isValidDate = (date) =>
  date instanceof Date && Number.isFinite(date.getTime());

/** Lunes de la semana de `date`. */
export function weekStart(date) {
  return startOfWeek(date, { weekStartsOn: 1 });
}

export function weekKey(date) {
  return format(weekStart(date), DAY_FORMAT);
}

/** Semanas que enseña Calendario de una vez. */
export const WEEKS_PER_WINDOW = 5;

/** Semanas enteras, de lunes a domingo, desde la de `date`. */
export function weeksWindow(date) {
  const start = weekStart(date);
  return { start, end: addDays(start, WEEKS_PER_WINDOW * 7 - 1) };
}

function followsInSeries(a, b) {
  return (
    a.kind === "episode" &&
    b.kind === "episode" &&
    a.showId != null &&
    a.showId === b.showId &&
    a.season === b.season &&
    // En Calendario llegan del primero al último; en Historial, al revés.
    Math.abs(a.number - b.number) === 1
  );
}

function toEntry(items) {
  const [lead] = items;
  let label = null;
  if (lead.kind === "episode") {
    const numbers = items.map((item) => item.number);
    const from = Math.min(...numbers);
    const to = Math.max(...numbers);
    const known = lead.season >= 0 && from > 0;
    if (known) label = tr("T{season} · E{episode}", { season: lead.season, episode: from === to ? from : `${from}-${to}` });
  }
  return { key: lead.key, lead, items, label };
}

/** Tarjetas de un día: los episodios seguidos de una serie, en una sola. */
export function groupDayEntries(items) {
  const runs = [];
  for (const item of items) {
    const run = runs[runs.length - 1];
    const previous = run?.[run.length - 1];
    const step = run?.length > 1 ? run[1].number - run[0].number : null;
    if (
      previous &&
      followsInSeries(previous, item) &&
      // Siempre en el mismo sentido: 4, 5, 4 son dos tandas, no una.
      (step === null || item.number - previous.number === step)
    ) {
      run.push(item);
    } else {
      runs.push([item]);
    }
  }
  return runs.map(toEntry);
}

/**
 * Semanas con sus siete días. Con `range` salen todas las del rango, vacías
 * incluidas; sin él, solo las que tienen algún título.
 */
export function buildWeeks(items, { range = null, order = "asc" } = {}) {
  const byDay = new Map();
  const starts = new Map();

  if (range) {
    for (let day = weekStart(range.start); day <= range.end; day = addDays(day, 7)) {
      starts.set(weekKey(day), day);
    }
  }
  for (const item of items) {
    if (!isValidDate(item.date)) continue;
    const week = weekKey(item.date);
    if (!starts.has(week)) {
      if (range) continue;
      starts.set(week, weekStart(item.date));
    }
    const day = format(item.date, DAY_FORMAT);
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day).push(item);
  }

  const direction = order === "desc" ? -1 : 1;
  return [...starts]
    .sort(([a], [b]) => (a < b ? -direction : direction))
    .map(([key, start]) => {
      const days = Array.from({ length: 7 }, (_, index) => {
        const date = addDays(start, index);
        const dayKey = format(date, DAY_FORMAT);
        const dayItems = byDay.get(dayKey) || [];
        return {
          key: dayKey,
          date,
          count: dayItems.length,
          entries: groupDayEntries(dayItems),
        };
      });
      return {
        key,
        start,
        days,
        count: days.reduce((total, day) => total + day.count, 0),
      };
    });
}

const MAX_DAY_ENTRIES = 3;

/** Lo que enseña un día y cuántas tarjetas esconde tras «+N» (nunca «+1»). */
export function splitDayEntries(entries, expanded) {
  if (expanded || entries.length <= MAX_DAY_ENTRIES + 1) {
    return { shown: entries, hidden: 0 };
  }
  return {
    shown: entries.slice(0, MAX_DAY_ENTRIES),
    hidden: entries.length - MAX_DAY_ENTRIES,
  };
}

/** «Diciembre 2026». La semana entre dos meses es del que tiene más días en ella. */
export function formatWeekMonth(start) {
  const middle = addDays(start, 3);
  if (isEnglish()) return ENGLISH_MONTH.format(middle);
  return `${FULL_MONTHS[middle.getMonth()]} ${middle.getFullYear()}`;
}

/** Semanas seguidas del mismo mes, bajo un solo título. */
export function groupWeeksByMonth(weeks) {
  const months = [];
  for (const week of weeks) {
    const title = formatWeekMonth(week.start);
    let month = months[months.length - 1];
    if (month?.title !== title) {
      month = { key: format(addDays(week.start, 3), "yyyy-MM"), title, weeks: [], count: 0 };
      months.push(month);
    }
    month.weeks.push(week);
    month.count += week.count;
  }
  return months;
}

/** «21 – 27 dic 2026», «30 nov – 6 dic 2026» o «28 dic 2026 – 3 ene 2027». */
export function formatWeekRange(start, end = addDays(start, 6)) {
  if (isEnglish()) return ENGLISH_RANGE.formatRange(start, end);
  const parts = [start.getDate()];
  if (start.getMonth() !== end.getMonth()) parts.push(MONTHS[start.getMonth()]);
  // Una sola semana se entiende con el año del final, y así cabe en el móvil.
  if (start.getFullYear() !== end.getFullYear() && end > addDays(start, 6)) {
    parts.push(start.getFullYear());
  }
  return `${parts.join(" ")} – ${end.getDate()} ${MONTHS[end.getMonth()]} ${end.getFullYear()}`;
}
