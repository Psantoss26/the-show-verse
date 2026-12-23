import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { parse } from "@babel/parser";
import en from "./en.js";

const SRC = new URL("../../", import.meta.url).pathname;
// Claves del diccionario antiguo (src/lib/i18n.js): la navbar y Ajustes, que a veces reciben t como prop.
const LEGACY_KEY = /^[a-z]+(_[a-z\d]+)*$/;
const legacyFile = (file, code) => file.includes("/components/settings/") || /\buseTranslation\b/.test(code);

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
    if (node.type === "CallExpression" && (node.callee.name === "t" || node.callee.property?.name === "t")) {
      found.push(...literals(node.arguments[0]));
    }
    for (const key in node) if (!/^(loc|tokens|.*[cC]omments)$/.test(key)) walk(node[key]);
  };
  walk(parse(code, { sourceType: "module", plugins: ["jsx"] }).program);
  return found;
}

test("todo texto marcado con t() tiene su traducción al inglés", () => {
  const missing = sourceFiles(SRC).flatMap((file) => {
    const code = readFileSync(file, "utf8");
    if (!/[^\w.]t\(|\.t\(/.test(code)) return [];
    return translatedTexts(code)
      .filter((text) => !(text in en) && !(legacyFile(file, code) && LEGACY_KEY.test(text)))
      .map((text) => `${file.slice(SRC.length)}: ${text}`);
  });
  assert.deepEqual([...new Set(missing)], []);
});

test("las traducciones conservan las variables del original", () => {
  const vars = (text) => (text.match(/\{\w+\}/g) || []).sort();
  const broken = Object.entries(en).filter(([es, text]) => !text || String(vars(es)) !== String(vars(text)));
  assert.deepEqual(broken, []);
});
