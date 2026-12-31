import assert from "node:assert/strict";
import test from "node:test";
import { calendarEntryMode, resolveCalendarView, siblingCalendarMode } from "./calendarView.js";

const source = (...items) => ({ items, error: null });
const list = { windowKey: "a", cardView: "compact" };
const weeks = { windowKey: "b", cardView: "week" };

test("al abrir, cada fuente entra en cuanto llega", () => {
  const movies = source(1);
  const empty = resolveCalendarView(null, list, { movies: null, episodes: null });
  assert.equal(empty.complete, false);
  const half = resolveCalendarView(empty, list, { movies, episodes: null });
  assert.equal(half.movies, movies);
  assert.equal(half.complete, false);
});

test("la vista anterior se queda hasta que la nueva está completa", () => {
  const shown = resolveCalendarView(null, list, { movies: source(1), episodes: source(2) });
  const movies = source(3);
  assert.equal(resolveCalendarView(shown, weeks, { movies: null, episodes: null }), shown);
  assert.equal(resolveCalendarView(shown, weeks, { movies, episodes: null }), shown);
  const next = resolveCalendarView(shown, weeks, { movies, episodes: source(4) });
  assert.equal(next.cardView, "week");
  assert.equal(next.movies, movies);
});

test("un error también cuenta como respuesta: no deja la vista anterior para siempre", () => {
  const shown = resolveCalendarView(null, list, { movies: source(1), episodes: source(2) });
  const failed = { items: [], error: "x" };
  assert.equal(
    resolveCalendarView(shown, weeks, { movies: failed, episodes: source() }).movies,
    failed,
  );
});

test("sin cambios devuelve el mismo objeto; con la misma ventana cambia al momento", () => {
  const data = { movies: source(1), episodes: source(2) };
  const shown = resolveCalendarView(null, list, data);
  assert.equal(resolveCalendarView(shown, { ...list }, data), shown);
  assert.equal(resolveCalendarView(shown, { ...list, cardView: "grid" }, data).cardView, "grid");
});

test("se precarga la ventana de la otra vista", () => {
  assert.equal(siblingCalendarMode("week", "month"), "month");
  assert.equal(siblingCalendarMode("agenda", "agenda"), "week");
});

test("cambiar de agrupación repite la entrada en cascada de la página", () => {
  assert.equal(calendarEntryMode({ ...list, groupBy: "agenda" }, { ...list, groupBy: "month" }), "css");
});

test("otra vista o periodo se ve entero, y filtrar anima solo lo nuevo", () => {
  const view = { windowKey: "a", groupBy: "month", cardView: "grid", dayFilter: null };
  assert.equal(calendarEntryMode(view, { ...view, windowKey: "b" }), "none");
  assert.equal(calendarEntryMode(view, { ...view, cardView: "list" }), "none");
  assert.equal(calendarEntryMode(view, { ...view, dayFilter: "2026-12-31" }), "none");
  assert.equal(calendarEntryMode(view, { ...view }), "motion");
});
