import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

// «T1 · E3» es «S1 · E3» en inglés: la T de temporada no puede ir escrita a mano.
const SRC = fileURLToPath(new URL("../../", import.meta.url));
const SKIPPED = /\.test\.|^lib\/language\/|extension-sync/;
// T${temporada} o T{temporada}, salvo claves de t(), comentarios «T{n}» y fechas ISO.
const HAND_WRITTEN = /(?<![\w"}])T(?:\$\{|\{(?!season\}|n\}))/;

test("ningún código de temporada va escrito a mano", () => {
  const found = fs.readdirSync(SRC, { recursive: true })
    .filter((file) => /\.jsx?$/.test(file) && !SKIPPED.test(file))
    .flatMap((file) => fs.readFileSync(path.join(SRC, file), "utf8").split("\n")
      .map((line, index) => `${file}:${index + 1} ${line.trim()}`)
      .filter((line) => HAND_WRITTEN.test(line.slice(line.indexOf(" ")))));
  assert.deepEqual(found, []);
});
