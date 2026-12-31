import test from "node:test";
import assert from "node:assert/strict";
import { agendaWindow, buildAgenda, isOwnEpisode } from "./agenda.js";

const at = (y, m, d) => new Date(y, m - 1, d);
const TODAY = at(2026, 12, 31);
const movie = (id, date, popularity = 10, extra = {}) => ({
  key: `movie:${id}`,
  kind: "movie",
  title: id,
  date,
  popularity,
  hasBackdrop: true,
  ...extra,
});
const episode = (showId, date, number, own = true, season = 1) => ({
  key: `episode:${showId}-${season}-${number}`,
  kind: "episode",
  title: `Serie ${showId}`,
  date,
  showId,
  season,
  number,
  own,
});

test("la ventana va del lunes de la semana al final del duodécimo mes", () => {
  const { start, end } = agendaWindow(TODAY);
  assert.deepEqual([start, end], [at(2026, 12, 28), at(2027, 11, 30)]);
});

test("primero semanas y, pasadas ocho, meses", () => {
  const sections = buildAgenda(
    [movie("a", at(2027, 1, 1)), movie("b", at(2027, 1, 8)), movie("c", at(2027, 2, 26)), movie("d", at(2027, 3, 5))],
    { start: at(2026, 12, 28), today: TODAY },
  );
  assert.deepEqual(
    sections.map(({ key, title }) => [key, title]),
    [
      ["2026-12-28", "Esta semana"],
      ["2027-01-04", "La próxima semana"],
      ["2027-02", "Febrero 2027"],
      ["2027-03", "Marzo 2027"],
    ],
  );
  assert.equal(sections[0].range, "28 dic – 3 ene");
  assert.equal(sections[2].range, null);
});

test("una semana cualquiera se titula con sus fechas", () => {
  const [section] = buildAgenda([movie("a", at(2027, 1, 20))], {
    start: at(2026, 12, 28),
    today: TODAY,
  });
  assert.deepEqual([section.title, section.range], ["18 – 24 ene", null]);
});

test("destaca la más esperada con imagen apaisada y no la repite en la fila", () => {
  const [section] = buildAgenda(
    [
      movie("a", at(2027, 1, 1), 5),
      movie("b", at(2027, 1, 2), 80),
      movie("c", at(2027, 1, 3), 200, { hasBackdrop: false }),
    ],
    { start: at(2026, 12, 28), today: TODAY },
  );
  assert.equal(section.hero.title, "b");
  assert.deepEqual(section.movies.map(({ title }) => title), ["a", "c"]);
  assert.equal(section.count, 3);
});

test("cada serie sale una vez por semana, las tuyas primero", () => {
  const [section] = buildAgenda(
    [
      episode(9, at(2026, 12, 28), 1, false),
      episode(5, at(2026, 12, 29), 4),
      episode(5, at(2026, 12, 30), 5),
      episode(7, at(2026, 12, 31), 2),
    ],
    { start: at(2026, 12, 28), today: TODAY },
  );
  assert.equal(section.hero, null);
  assert.deepEqual(
    section.series.map(({ showId, label, items }) => [showId, label, items.length]),
    [[5, "T1 · E4-5", 2], [7, "T1 · E2", 1], [9, "T1 · E1", 1]],
  );
  assert.equal(section.count, 4);
});

test("episodios salteados o de dos temporadas se cuentan, no se inventa un tramo", () => {
  const [section] = buildAgenda(
    [episode(5, at(2026, 12, 29), 10), episode(5, at(2026, 12, 30), 1, true, 2)],
    { start: at(2026, 12, 28), today: TODAY },
  );
  assert.equal(section.series[0].label, "2 episodios");
});

test("del más lejano al más próximo las secciones se invierten", () => {
  const sections = buildAgenda([movie("b", at(2027, 1, 8)), movie("a", at(2027, 1, 1))], {
    start: at(2026, 12, 28),
    today: TODAY,
    order: "desc",
  });
  assert.deepEqual(sections.map(({ key }) => key), ["2027-01-04", "2026-12-28"]);
});

test("una serie es tuya si alguna fuente no es popular ni recomendada", () => {
  assert.equal(isOwnEpisode({ source: [] }), false);
  assert.equal(isOwnEpisode({ source: ["recommended"] }), false);
  assert.equal(isOwnEpisode({ source: ["recommended", "favorite"] }), true);
  assert.equal(isOwnEpisode({}), false);
});

test("el resto de un mes va detrás de sus semanas, y delante al invertir", () => {
  const items = [movie("a", at(2027, 2, 16)), movie("b", at(2027, 2, 26))];
  const keys = (order) =>
    buildAgenda(items, { start: at(2026, 12, 28), today: TODAY, order }).map(({ key }) => key);
  assert.deepEqual(keys("asc"), ["2027-02-15", "2027-02"]);
  assert.deepEqual(keys("desc"), ["2027-02", "2027-02-15"]);
});
