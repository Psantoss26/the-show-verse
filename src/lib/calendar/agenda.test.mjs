import test from "node:test";
import assert from "node:assert/strict";
import { SPANISH } from "../language/spanish.js";
import { setActiveLanguage } from "../language/activeLanguage.js";
import { agendaWindow, buildAgenda, isOwnEpisode } from "./agenda.js";

const at = (y, m, d) => new Date(y, m - 1, d);
const TODAY = at(2026, 12, 31);
const movie = (id, date) => ({
  key: `movie:${id}`,
  kind: "movie",
  title: id,
  date,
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
  subtitle: "episodio",
  href: "/episodio",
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
      ["2026-12-28", "Esta semana · 28 dic – 3 ene"],
      ["2027-01-04", "La próxima semana · 4 – 10 ene"],
      ["2027-02", "Febrero 2027"],
      ["2027-03", "Marzo 2027"],
    ],
  );
});

test("la cabecera lleva las fechas de la semana, también en la de hoy", () => {
  const sections = buildAgenda([movie("a", at(2027, 1, 1)), movie("b", at(2027, 1, 20))], {
    start: at(2026, 12, 28),
    today: TODAY,
  });
  assert.deepEqual(
    sections.map(({ title }) => title),
    ["Esta semana · 28 dic – 3 ene", "18 – 24 ene"],
  );
});

test("en inglés, la semana que cruza de año tampoco lleva los años", () => {
  setActiveLanguage({ ...SPANISH, lang: "en", tmdb: "en-US" });
  try {
    const [section] = buildAgenda([movie("a", at(2027, 1, 1))], { start: at(2026, 12, 28), today: TODAY });
    assert.equal(section.title, "Esta semana · Dec 28 – Jan 3");
  } finally {
    setActiveLanguage(SPANISH);
  }
});

test("películas y series van juntas, en el orden en que llegan", () => {
  const [section] = buildAgenda(
    [
      movie("a", at(2026, 12, 28)),
      episode(9, at(2026, 12, 29), 1, false),
      episode(5, at(2026, 12, 30), 4),
      movie("b", at(2026, 12, 31)),
    ],
    { start: at(2026, 12, 28), today: TODAY },
  );
  assert.deepEqual(section.items.map(({ title }) => title), ["a", "Serie 9", "Serie 5", "b"]);
});

test("cada serie sale una vez por semana y lleva a su temporada", () => {
  const [section] = buildAgenda(
    [
      episode(5, at(2026, 12, 29), 4),
      episode(7, at(2026, 12, 29), 2),
      episode(5, at(2026, 12, 30), 5),
    ],
    { start: at(2026, 12, 28), today: TODAY },
  );
  assert.deepEqual(
    section.items.map(({ showId, subtitle, href }) => [showId, subtitle, href]),
    [
      [5, "T1 · E4-5", "/details/tv/5/season/1"],
      [7, "episodio", "/episodio"],
    ],
  );
});

test("episodios salteados o de dos temporadas se cuentan, no se inventa un tramo", () => {
  const [section] = buildAgenda(
    [episode(5, at(2026, 12, 29), 10), episode(5, at(2026, 12, 30), 1, true, 2)],
    { start: at(2026, 12, 28), today: TODAY },
  );
  assert.equal(section.items[0].subtitle, "2 episodios");
  assert.equal(section.items[0].href, "/details/tv/5");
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
