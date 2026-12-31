import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const history = await readFile(new URL("./HistoryClient.jsx", import.meta.url), "utf8");
const weekView = await readFile(
  new URL("../../components/calendar/WeekCalendarView.jsx", import.meta.url),
  "utf8",
);
const viewSwitch = await readFile(
  new URL("../../components/calendar/CalendarViewSwitch.jsx", import.meta.url),
  "utf8",
);
const calendarPage = await readFile(new URL("../calendar/CalendarClient.jsx", import.meta.url), "utf8");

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
  assert.match(panel, /<CalendarViewSwitch\s+calendar=\{calendarView\}/);
  assert.equal(history.split("<CalendarViewSwitch").length - 1, 1);
});

test("las portadas de cada día van apiladas en la columna de su día", () => {
  assert.match(weekView, /grid grid-cols-7/);
  assert.match(weekView, /grid grid-cols-1 gap-1/);
});

test("las portadas se ven plenas siempre, sin esperar al hover", () => {
  assert.doesNotMatch(weekView, /brightness-|saturate-|grayscale|hover:opacity-/);
  assert.doesNotMatch(calendarPage, /\bdimPast\b/);
});

test("la vista calendario conserva el calendario lateral en escritorio", () => {
  assert.match(history, /auth\.connected \? "sv-history-layout--calendar" : ""/);
  assert.doesNotMatch(history, /auth\.connected && !showCalendarView/);
  const column = history.slice(history.indexOf('`sv-history-calendar '));
  const panel = column.slice(0, column.indexOf("</motion.div>"));
  assert.match(panel, /visibleWeek=\{visibleWeek\}/);
  assert.match(panel, /onSelectYmd=\{showCalendarView \? goToDay : setSelectedDay\}/);
});

test("los meses de la vista calendario usan la cabecera de grupo del listado", () => {
  assert.equal(history.split("<HistoryGroupHeader").length - 1, 2);
  assert.match(history, /renderMonthHeader=\{renderWeekMonthHeader\}/);
  // Sin la prop queda la cabecera fija con flechas.
  assert.match(weekView, /renderMonthHeader \? \(\s*renderMonthHeader\(month\)\s*\) : \(\s*<MonthHeader/);
});

test("el calendario del mes enseña atenuados los días de los meses vecinos", () => {
  const panel = history.slice(
    history.indexOf("function CalendarPanel("),
    history.indexOf("// History Item Component"),
  );
  assert.match(panel, /!inMonth && !selected \? "opacity-40" : ""/);
  assert.doesNotMatch(panel, /opacity-0|disabled=\{!inMonth/);
});

test("los días con visionados tiñen su casilla y el hover no mueve el número", () => {
  const panel = history.slice(
    history.indexOf("function CalendarPanel("),
    history.indexOf("// History Item Component"),
  );
  assert.match(panel, /count > 0\s*\? "bg-emerald-500\/30 /);
  assert.match(panel, /isToday \? "text-emerald-300"/);
  assert.doesNotMatch(panel, /h-1\.5 w-1\.5/);
  assert.doesNotMatch(panel, /scale-1|transition-all/);
});

test("el pie del calendario enseña siempre las dos vistas y marca la activa", () => {
  assert.match(viewSwitch, /aria-pressed=\{active\}/);
  assert.match(viewSwitch, /onClick=\{active \? undefined : onToggle\}/);
  assert.match(calendarPage, /<CalendarViewSwitch[\s\S]*?accent="yellow"/);
});
