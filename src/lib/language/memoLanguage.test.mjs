import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { parse } from "@babel/parser";

// Un useMemo que llama a tr() (o a algo que la usa) y no depende del idioma se
// queda con el texto en español cuando llegan los textos en inglés.
const SRC = fileURLToPath(new URL("../../", import.meta.url));
const SOURCES = new Set(["tr", "activeLocale", "activeDateFormat", "activeNumberFormat"]);
const LANGUAGE_DEPS = /^(t|tr|lang|language|locale|tmdb)$/;
const COMPONENT = /^[A-Z][a-z]/;

function walk(node, visit) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) return node.forEach((child) => walk(child, visit));
  if (node.type) visit(node);
  for (const key in node) {
    if (!/^(loc|tokens|errors|.*[cC]omments)$/.test(key)) walk(node[key], visit);
  }
}

function identifiers(node) {
  const names = new Set();
  walk(node, (child) => {
    if (child.type === "Identifier" || child.type === "JSXIdentifier") names.add(child.name);
  });
  return names;
}

function resolveImport(file, source) {
  if (!/^(@\/|\.)/.test(source)) return null;
  const base = source.startsWith("@/") ? path.join(SRC, source.slice(2)) : path.join(path.dirname(file), source);
  return [base, `${base}.js`, `${base}.jsx`, path.join(base, "index.js")]
    .find((candidate) => /\.jsx?$/.test(candidate) && fs.existsSync(candidate));
}

function readModule(file) {
  const ast = parse(fs.readFileSync(file, "utf8"), { sourceType: "module", plugins: ["jsx"] }).program;
  const definitions = new Map();
  const imports = new Map();
  for (const statement of ast.body) {
    if (statement.type === "ImportDeclaration") {
      const target = resolveImport(file, statement.source.value);
      if (target) for (const item of statement.specifiers) imports.set(item.local.name, [target, item.imported?.name || "default"]);
      continue;
    }
    const declared = statement.declaration || statement;
    if (declared.type === "FunctionDeclaration" && declared.id) definitions.set(declared.id.name, identifiers(declared));
    if (declared.type === "VariableDeclaration") {
      for (const item of declared.declarations) if (item.id.name) definitions.set(item.id.name, identifiers(item.init));
    }
  }
  return { ast, definitions, imports, translating: new Set() };
}

test("todo useMemo con textos traducidos depende del idioma", () => {
  const modules = new Map(
    fs.readdirSync(SRC, { recursive: true })
      .filter((name) => /\.jsx?$/.test(name) && !name.includes(".test.") && !name.startsWith(path.join("lib", "language")))
      .map((name) => path.join(SRC, name))
      .map((file) => [file, readModule(file)]),
  );
  assert.ok(modules.size > 100);

  const translates = (mod, name) => {
    const [target, exported] = mod.imports.get(name) || [];
    if (SOURCES.has(name) && target?.includes(path.join("lib", "language"))) return true;
    return mod.translating.has(name) || Boolean(modules.get(target)?.translating.has(exported));
  };
  for (let changed = true; changed; ) {
    changed = false;
    for (const mod of modules.values()) {
      for (const [name, used] of mod.definitions) {
        if (mod.translating.has(name) || COMPONENT.test(name)) continue;
        if ([...used].some((other) => other !== name && translates(mod, other))) {
          mod.translating.add(name);
          changed = true;
        }
      }
    }
  }

  const stale = [];
  for (const [file, mod] of modules) {
    walk(mod.ast, (node) => {
      if (node.type !== "CallExpression" || (node.callee.name || node.callee.property?.name) !== "useMemo") return;
      const used = [...identifiers(node.arguments[0])].filter((name) => translates(mod, name));
      if (!used.length || [...identifiers(node.arguments[1])].some((name) => LANGUAGE_DEPS.test(name))) return;
      stale.push(`${path.relative(SRC, file)}:${node.loc.start.line} (${used.join(", ")})`);
    });
  }
  assert.deepEqual(stale, []);
});
