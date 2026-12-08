import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Sin capa fija, Chrome repinta la imagen al acabar la transición del zoom y se
// ve recolocarse. Con ratón tiene que ir siempre en su propia capa.
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("sv-crisp-zoom mantiene su capa con ratón", () => {
  assert.match(
    read("../../app/globals.css"),
    /@media \(hover: hover\) and \(pointer: fine\) \{\s*\.sv-crisp-zoom \{\s*will-change: transform;/,
  );
});
