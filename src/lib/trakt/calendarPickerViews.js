// Vistas del selector de fecha (CalendarPickerModal): días → meses → años.

const YEARS_PER_PAGE = 12;

// Los 12 años de la página que contiene `year`. Las páginas son fijas
// (2016-2027, 2028-2039…), así un año no cambia de sitio al volver a ella.
export function yearPage(year) {
  const start = Math.floor(year / YEARS_PER_PAGE) * YEARS_PER_PAGE;
  return Array.from({ length: YEARS_PER_PAGE }, (_, i) => start + i);
}

// Flechas de la cabecera: un mes, un año o una página de años.
export function shiftPickerDate(date, view, direction) {
  const months = view === "years" ? 12 * YEARS_PER_PAGE : view === "months" ? 12 : 1;
  return new Date(date.getFullYear(), date.getMonth() + direction * months, 1);
}

// Vista a la que lleva pulsar el título de la cabecera.
export function nextPickerView(view) {
  if (view === "days") return "months";
  return view === "months" ? "years" : "days";
}

export function monthNames(locale) {
  const long = new Intl.DateTimeFormat(locale, { month: "long" });
  const short = new Intl.DateTimeFormat(locale, { month: "short" });
  return Array.from({ length: 12 }, (_, i) => {
    const date = new Date(2026, i, 1);
    return { long: long.format(date), short: short.format(date) };
  });
}
