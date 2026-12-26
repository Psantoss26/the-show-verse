import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// En inglés las iniciales de los días se repiten (M T W T F S S): si la clave
// de React es la inicial, avisa de claves duplicadas y puede perder columnas.
for (const file of [
  "components/trakt/CalendarPickerModal.jsx",
  "app/calendar/CalendarClient.jsx",
  "app/history/HistoryClient.jsx",
]) {
  test(`weekday header keys are unique per column: ${file}`, async () => {
    const source = await readFile(new URL(`../../${file}`, import.meta.url), "utf8");
    assert.match(source, /\bdow\.map\(\(d, i\) => \(\s*<div\s+key=\{i\}/);
  });
}
