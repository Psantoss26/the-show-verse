import test from "node:test";
import assert from "node:assert/strict";
import { ymd } from "../api/calendar.js";
import { monthGridWindow } from "./calendarWindow.js";

test("la rejilla del panel son 42 días de lunes a domingo, con el relleno", () => {
  const { start, end, days } = monthGridWindow(new Date(2026, 9, 19));
  assert.equal(ymd(start), "2026-09-28");
  assert.equal(ymd(end), "2026-11-08");
  assert.equal(days, 42);
});

test("un mes que empieza en lunes no lleva relleno por delante", () => {
  const { start, end } = monthGridWindow(new Date(2027, 1, 10));
  assert.equal(ymd(start), "2027-02-01");
  assert.equal(ymd(end), "2027-03-14");
});
