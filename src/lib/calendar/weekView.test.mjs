import test from "node:test";
import assert from "node:assert/strict";
import {
  buildWeeks,
  formatWeekMonth,
  formatWeekRange,
  groupWeeksByMonth,
  splitDayEntries,
  groupDayEntries,
  weeksWindow,
  weekKey,
} from "./weekView.js";

const at = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min);
const episode = (key, date, season, number, showId = 1) => ({
  key,
  date,
  kind: "episode",
  showId,
  season,
  number,
});
const movie = (key, date) => ({ key, date, kind: "movie" });

test("la semana empieza en lunes, también para un domingo", () => {
  assert.equal(weekKey(at(2026, 12, 27, 23, 59)), "2026-12-21");
  assert.equal(weekKey(at(2026, 12, 21)), "2026-12-21");
});

test("la ventana son cinco semanas enteras desde la de la fecha, aunque crucen de mes", () => {
  const { start, end } = weeksWindow(new Date(2026, 11, 23, 18));
  assert.deepEqual(start, new Date(2026, 11, 21));
  assert.deepEqual(end, new Date(2027, 0, 24));
});

test("cada título cae en la columna de su día", () => {
  const [week] = buildWeeks([movie("a", at(2026, 12, 23, 21, 30))]);
  assert.equal(week.key, "2026-12-21");
  assert.equal(week.days.length, 7);
  assert.deepEqual(
    week.days.map((d) => d.entries.length),
    [0, 0, 1, 0, 0, 0, 0],
  );
});

test("con rango salen también las semanas vacías; sin rango, solo las que tienen algo", () => {
  const items = [movie("a", at(2026, 12, 2)), movie("b", at(2026, 12, 23))];
  assert.deepEqual(
    buildWeeks(items).map((w) => w.key),
    ["2026-11-30", "2026-12-21"],
  );
  assert.equal(
    buildWeeks(items, { range: weeksWindow(at(2026, 12, 1)) }).length,
    5,
  );
});

test("en orden descendente la semana más reciente va primero y los días siguen de lunes a domingo", () => {
  const weeks = buildWeeks(
    [movie("a", at(2026, 12, 2)), movie("b", at(2026, 12, 23))],
    { order: "desc" },
  );
  assert.deepEqual(
    weeks.map((w) => w.key),
    ["2026-12-21", "2026-11-30"],
  );
  assert.equal(weeks[0].days[0].key, "2026-12-21");
});

test("el cambio de hora no descoloca los días de la semana", () => {
  const [week] = buildWeeks([movie("a", at(2026, 10, 25, 12))]);
  assert.equal(new Set(week.days.map((d) => d.key)).size, 7);
  assert.equal(week.days[6].key, "2026-10-25");
  assert.equal(week.days[6].entries.length, 1);
});

test("un título sin fecha válida se descarta", () => {
  assert.deepEqual(buildWeeks([movie("a", null), movie("b", new Date(NaN))]), []);
});

test("los episodios seguidos de una serie se juntan aunque lleguen en orden inverso", () => {
  const day = at(2026, 12, 23);
  const entries = groupDayEntries([
    episode("c", day, 2, 6),
    episode("b", day, 2, 5),
    episode("a", day, 2, 4),
  ]);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].label, "T2 · E4-6");
  assert.equal(entries[0].items.length, 3);
});

test("no se juntan episodios salteados, de otra temporada o de otra serie", () => {
  const day = at(2026, 12, 23);
  const count = (...items) => groupDayEntries(items).length;
  assert.equal(count(episode("a", day, 1, 1), episode("b", day, 1, 3)), 2);
  assert.equal(count(episode("a", day, 1, 1), episode("b", day, 2, 2)), 2);
  assert.equal(count(episode("a", day, 1, 1, 1), episode("b", day, 1, 2, 2)), 2);
});

test("ver dos veces el mismo episodio son dos tarjetas", () => {
  const day = at(2026, 12, 23);
  assert.equal(
    groupDayEntries([episode("a", day, 1, 1), episode("b", day, 1, 1)]).length,
    2,
  );
});

test("una película va suelta y sin etiqueta de episodio", () => {
  const [entry] = groupDayEntries([movie("a", at(2026, 12, 23))]);
  assert.equal(entry.label, null);
  assert.equal(entry.lead.key, "a");
});

test("el rango de la semana nombra los dos meses solo si cambia de mes", () => {
  assert.equal(formatWeekRange(at(2026, 12, 21)), "21 – 27 dic 2026");
  assert.equal(formatWeekRange(at(2026, 11, 30)), "30 nov – 6 dic 2026");
  assert.equal(formatWeekRange(at(2026, 12, 28)), "28 dic – 3 ene 2027");
});

test("el título de la semana es el mes que más días tiene en ella", () => {
  assert.equal(formatWeekMonth(at(2026, 12, 21)), "Diciembre 2026");
  assert.equal(formatWeekMonth(at(2026, 11, 30)), "Diciembre 2026");
  assert.equal(formatWeekMonth(at(2026, 12, 28)), "Diciembre 2026");
  assert.equal(formatWeekMonth(at(2025, 12, 29)), "Enero 2026");
});

test("las semanas de un mismo mes van bajo un solo título", () => {
  const range = { start: at(2026, 12, 21), end: at(2027, 1, 17) };
  const items = [
    episode("a", at(2026, 12, 23), 1, 1),
    episode("b", at(2027, 1, 1), 1, 2),
    episode("c", at(2027, 1, 5), 1, 3),
  ];
  const summary = (order) =>
    groupWeeksByMonth(buildWeeks(items, { range, order })).map((month) => [
      month.key,
      month.title,
      month.weeks.length,
      month.count,
    ]);
  const december = ["2026-12", "Diciembre 2026", 2, 2];
  const january = ["2027-01", "Enero 2027", 2, 1];
  assert.deepEqual(summary("asc"), [december, january]);
  assert.deepEqual(summary("desc"), [january, december]);
});

test("el rango puede abarcar varias semanas", () => {
  assert.equal(
    formatWeekRange(new Date(2026, 11, 21), new Date(2027, 0, 24)),
    "21 dic 2026 – 24 ene 2027",
  );
});

test("un día cargado enseña tres tarjetas y cuenta las que esconde", () => {
  assert.deepEqual(splitDayEntries([1, 2, 3, 4, 5], false), {
    shown: [1, 2, 3],
    hidden: 2,
  });
  assert.deepEqual(splitDayEntries([1, 2, 3, 4, 5], true), {
    shown: [1, 2, 3, 4, 5],
    hidden: 0,
  });
});

test("un «+1» no ahorra sitio: la cuarta tarjeta se enseña", () => {
  assert.deepEqual(splitDayEntries([1, 2, 3, 4], false), {
    shown: [1, 2, 3, 4],
    hidden: 0,
  });
});
