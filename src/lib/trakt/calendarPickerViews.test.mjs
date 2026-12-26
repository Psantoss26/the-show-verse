import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  monthNames,
  nextPickerView,
  shiftPickerDate,
  yearPage,
} from "./calendarPickerViews.js";

const ym = (d) => [d.getFullYear(), d.getMonth() + 1, d.getDate()];

test("la página de años tiene 12 seguidos e incluye el año pedido", () => {
  assert.deepEqual(yearPage(2026), [
    2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026, 2027,
  ]);
  assert.equal(yearPage(2016)[0], 2016);
  assert.equal(yearPage(2015).at(-1), 2015);
});

test("en la vista de días las flechas pasan un mes, también al cambiar de año", () => {
  assert.deepEqual(ym(shiftPickerDate(new Date(2026, 0, 1), "days", -1)), [2025, 12, 1]);
  assert.deepEqual(ym(shiftPickerDate(new Date(2026, 11, 1), "days", 1)), [2027, 1, 1]);
});

test("en la vista de meses las flechas pasan un año sin cambiar de mes", () => {
  assert.deepEqual(ym(shiftPickerDate(new Date(2026, 4, 1), "months", -1)), [2025, 5, 1]);
});

test("en la vista de años las flechas pasan a la página contigua", () => {
  const next = shiftPickerDate(new Date(2026, 4, 1), "years", 1);
  assert.equal(yearPage(next.getFullYear())[0], 2028);
});

test("el título recorre días, meses y años, y vuelve a los días", () => {
  assert.equal(nextPickerView("days"), "months");
  assert.equal(nextPickerView("months"), "years");
  assert.equal(nextPickerView("years"), "days");
});

test("los meses salen en orden y en el idioma elegido", () => {
  const es = monthNames("es-ES");
  const en = monthNames("en-US");
  assert.equal(es.length, 12);
  assert.deepEqual([es[0].long, es[11].long], ["enero", "diciembre"]);
  assert.deepEqual([en[0].long, en[11].long], ["January", "December"]);
  assert.equal(en[0].short, "Jan");
});

test("los días siguen ocupando su sitio, ocultos, para que la ventana no cambie de alto", async () => {
  const source = await readFile(
    new URL("../../components/trakt/CalendarPickerModal.jsx", import.meta.url),
    "utf8",
  );
  assert.match(source, /view === "days" \? "" : "invisible"/);
});
