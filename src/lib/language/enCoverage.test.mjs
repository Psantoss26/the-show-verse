import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { parse } from "@babel/parser";
import en from "./en.js";
import enApp from "./enApp.js";
import enSettings from "./enSettings.js";

const SRC = new URL("../../", import.meta.url).pathname;
// Claves del diccionario antiguo (src/lib/i18n.js): la navbar y Ajustes, que a veces reciben t como prop.
const LEGACY_KEY = /^[a-z]+(_[a-z\d]+)*$/;
const legacyFile = (file, code) => file.includes("/components/settings/") || /\buseTranslation\b/.test(code);

// El navegador junta los tres (ClientLanguageProvider).
const ALL = { ...enApp, ...enSettings, ...en };

// `tr` es t() donde ya había otra `t`; `msg` marca textos que se traducen al pintar.
const TRANSLATORS = new Set(["t", "tr", "msg"]);

function sourceFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.jsx?$/.test(entry.name) && !entry.name.includes(".test.") ? [path] : [];
  });
}

function literals(node) {
  if (!node) return [];
  if (node.type === "StringLiteral") return [node.value];
  if (node.type === "ConditionalExpression") return [...literals(node.consequent), ...literals(node.alternate)];
  if (node.type === "LogicalExpression") return [...literals(node.left), ...literals(node.right)];
  if (node.type === "TemplateLiteral" && !node.expressions.length) return [node.quasis[0].value.cooked];
  return [];
}

function translatedTexts(code) {
  const found = [];
  const walk = (node) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) return node.forEach(walk);
    if (node.type === "CallExpression" && (TRANSLATORS.has(node.callee.name) || node.callee.property?.name === "t")) {
      found.push(...literals(node.arguments[0]));
    }
    if (node.type === "CallExpression" && node.callee.name === "trRows" && node.arguments[0].type === "ArrayExpression") {
      const columns = node.arguments.slice(1).map((arg) => arg.value);
      for (const row of node.arguments[0].elements) {
        for (const column of columns.length ? columns : [1]) found.push(...literals(row.elements?.[column]));
      }
    }
    for (const key in node) if (!/^(loc|tokens|.*[cC]omments)$/.test(key)) walk(node[key]);
  };
  walk(parse(code, { sourceType: "module", plugins: ["jsx"] }).program);
  return found;
}

test("todo texto marcado con t() tiene su traducción al inglés", () => {
  const missing = sourceFiles(SRC).flatMap((file) => {
    const code = readFileSync(file, "utf8");
    if (!/[^\w.](t|tr|msg|trRows)\(|\.t\(/.test(code)) return [];
    return translatedTexts(code)
      .filter((text) => !Object.hasOwn(ALL, text) && !(legacyFile(file, code) && LEGACY_KEY.test(text)))
      .map((text) => `${file.slice(SRC.length)}: ${text}`);
  });
  assert.deepEqual([...new Set(missing)], []);
});

test("los avisos emergentes de cada acción tienen su traducción al inglés", () => {
  const code = readFileSync(join(SRC, "lib/notifications/actionFeedback.js"), "utf8").replace(/^\s*\/\/.*$/gm, "");
  const texts = [...code.matchAll(/"([^"\n]*)"/g)].map((match) => match[1]).filter((text) => /^[A-ZÁÉÍÓÚ].*[a-z]{3}/.test(text));
  assert.ok(texts.length > 40);
  assert.deepEqual([...new Set(texts)].filter((text) => !Object.hasOwn(ALL, text)), []);
});

test("las traducciones conservan las variables del original", () => {
  const vars = (text) => (text.match(/\{\w+\}/g) || []).sort();
  const broken = [...Object.entries(en), ...Object.entries(enApp), ...Object.entries(enSettings)].filter(([es, text]) => !text || String(vars(es)) !== String(vars(text)));
  assert.deepEqual(broken, []);
});

// Lo que se abre después o solo sale al fallar algo: para entonces enApp.js ya está.
const NOT_IN_HTML = /\/lib\/(api|android|offline|notifications|billing|hooks|trakt|lists)\/|\/context\/|Modal\.jsx|Sheet|sheet|AwardCard|SubrouteDetailsPanel|DetailPeek|\/soundtrack/;

/** Archivos que alcanzan las páginas por sus import, también los de dynamic(). */
function reachable(entries) {
  const seen = new Map();
  const queue = [...entries];
  while (queue.length) {
    const file = queue.pop();
    if (seen.has(file) || NOT_IN_HTML.test(file)) continue;
    const code = readFileSync(file, "utf8");
    seen.set(file, code);
    for (const [, path] of code.matchAll(/(?:\bfrom\s*|\bimport\(\s*)"([^"]+)"/g)) {
      if (!/^(@\/|\.)/.test(path)) continue;
      const base = path.startsWith("@/") ? join(SRC, path.slice(2)) : join(dirname(file), path);
      const target = [base, `${base}.js`, `${base}.jsx`, `${base}/index.js`, `${base}/index.jsx`].find((name) => /\.jsx?$/.test(name) && existsSync(name));
      if (target) queue.push(target);
    }
  }
  return seen;
}

test("lo que el servidor pinta en inglés tiene su traducción en en.js", () => {
  // Las que llaman a <LanguageProvider messages>: en su HTML no hay más diccionario que ese.
  const pages = sourceFiles(join(SRC, "app")).filter((file) => /messages=\{/.test(readFileSync(file, "utf8")));
  assert.ok(pages.length >= 7);
  const missing = [...reachable(pages)].flatMap(([file, code]) =>
    translatedTexts(code)
      .filter((text) => !Object.hasOwn(en, text) && Object.hasOwn(ALL, text))
      .map((text) => `${file.slice(SRC.length)}: ${text}`),
  );
  assert.deepEqual([...new Set(missing)], []);
});
