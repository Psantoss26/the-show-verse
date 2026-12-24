import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const history = await readFile(new URL("./HistoryClient.jsx", import.meta.url), "utf8");
const weekView = await readFile(
  new URL("../../components/calendar/WeekCalendarView.jsx", import.meta.url),
  "utf8",
);

test("la vista calendario no dibuja bordes en sus secciones", () => {
  assert.doesNotMatch(weekView, /\bborder(?:-|["\s])/);
  assert.doesNotMatch(weekView, /\bring-inset\b/);
});

test("la vista calendario del Historial va en la página, sin modal", () => {
  assert.match(history, /<WeekCalendarView/);
  assert.doesNotMatch(history, /CalendarWithPosters|Modal de Vista de Calendario/);
});

test("a la vista calendario solo se entra desde el componente del calendario", () => {
  const panel = history.slice(
    history.indexOf("function CalendarPanel("),
    history.indexOf("// History Item Component"),
  );
  assert.match(panel, /Vista calendario/);
  assert.equal(history.split('t("Vista calendario")').length - 1, 1);
});

test("las portadas de cada día van apiladas en la columna de su día", () => {
  assert.match(weekView, /grid grid-cols-7/);
  assert.match(weekView, /grid grid-cols-1 gap-1/);
});
