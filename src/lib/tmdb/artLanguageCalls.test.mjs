// Toda elección de póster o backdrop con idioma pasa por la escalera de la app,
// y la escalera solo respeta el idioma de Ajustes si se le dice cuál es. Una
// llamada que lo olvida no falla: elige inglés siempre. Este test las busca.

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const SELECTORS = [
  "pickLadderPoster",
  "pickLadderBackdrop",
  "pickByLanguageLadder",
  "imageLanguageTiers",
  "pickBestBackdropByLangResVotes",
  "pickListArtwork",
  "pickSeasonArtwork",
  "pickShareBackdrop",
  "pickCollectionCoverBackdrop",
];

// Sin idioma a propósito, con el motivo.
const ALLOWED = new Map([
  ["lib/share/shareMeta.js:pickBestBackdropByLangResVotes", "elige dentro de un escalón ya ordenado"],
  ["lib/tmdb/imageLanguageLadder.js:imageLanguageTiers", "reenvía las opciones tal cual"],
  ["app/api/netflix/extension-sync/route.js:pickLadderPoster", "la extensión no envía cookies: no se sabe el idioma"],
  ["app/api/netflix/extension-sync/route.js:pickLadderBackdrop", "la extensión no envía cookies: no se sabe el idioma"],
]);

function sourceFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.(js|jsx|mjs)$/.test(entry.name) && !/\.test\.mjs$/.test(entry.name) ? [full] : [];
  });
}

// Los argumentos de la llamada que empieza en el paréntesis `open`.
function callArguments(code, open) {
  let depth = 0;
  for (let i = open; i < code.length; i += 1) {
    if ("([{".includes(code[i])) depth += 1;
    else if (")]}".includes(code[i])) {
      depth -= 1;
      if (depth === 0) return code.slice(open + 1, i);
    }
  }
  return code.slice(open + 1);
}

function callsWithoutArtLanguage() {
  const call = new RegExp(`(function\\s+)?\\b(${SELECTORS.join("|")})\\(`, "g");
  const missing = [];
  let total = 0;
  for (const file of sourceFiles(SRC)) {
    const code = readFileSync(file, "utf8").replace(/^\s*(\/\/|\*|\/\*).*$/gm, "");
    const relative = path.relative(SRC, file).split(path.sep).join("/");
    for (const match of code.matchAll(call)) {
      if (match[1]) continue;
      total += 1;
      const args = callArguments(code, match.index + match[0].length - 1);
      if (/\bartLanguage\b/.test(args)) continue;
      if (ALLOWED.has(`${relative}:${match[2]}`)) continue;
      missing.push(`${relative}: ${match[2]}(${args.replace(/\s+/g, " ").slice(0, 70)})`);
    }
  }
  return { missing, total };
}

test("todas las elecciones de póster y backdrop reciben el idioma de portadas", () => {
  const { missing, total } = callsWithoutArtLanguage();
  assert.ok(total > 25, `solo se encontraron ${total} llamadas: revisa los nombres de los selectores`);
  assert.deepEqual(missing, []);
});
