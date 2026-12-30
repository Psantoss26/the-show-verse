import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { parse } = require("@babel/parser");

const SRC = fileURLToPath(new URL("../../", import.meta.url));
const css = readFileSync(`${SRC}app/globals.css`, "utf8");

// Iconos de lucide con corrección en la tabla de globals.css.
const CORRECTED = {
  Play: "play", Music2: "music-2", LogOut: "log-out", ArrowLeft: "arrow-left",
  Share2: "share-2", ArrowRight: "arrow-right", UserPlus: "user-plus", UserCheck: "user-check",
  LayoutList: "layout-list", VolumeX: "volume-x", SkipForward: "skip-forward",
  List: "list", UsersRound: "users-round", SkipBack: "skip-back",
  Heart: "heart", Filter: "funnel", Pin: "pin", Eraser: "eraser", Tv: "tv",
  MessageSquare: "message-square", BarChart3: "chart-column", RotateCcw: "rotate-ccw",
};

// Fuera de las páginas de usuario, las fichas y los dashboards.
const EXCLUDED = /^(components\/(navigation|notifications|assistant|profile\/neural|recap|today|settings|discover|auth)|app\/(demo|assistant))\//;
const BUTTONS = /^(button|a|Link|motion\.button|motion\.a)$/;

const files = readdirSync(SRC, { recursive: true })
  .map((file) => file.replaceAll("\\", "/"))
  .filter((file) => file.endsWith(".jsx") && !EXCLUDED.test(file));

function walk(node, visit) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) return node.forEach((child) => walk(child, visit));
  if (node.type) visit(node);
  for (const key in node) if (key !== "loc") walk(node[key], visit);
}

const childElements = (node) =>
  node.children.filter((child) => child.type !== "JSXText" || child.value.trim());

test("cada icono con corrección está en la tabla de globals.css", () => {
  const start = css.indexOf("CENTRADO ÓPTICO DE ICONOS");
  assert.ok(start > 0);
  const table = css.slice(start, css.indexOf("\n}\n", start));
  assert.match(table, /@layer components \{/);
  assert.match(table, /:is\(\.sv-optical, \[data-liquid-button\]\)/);
  for (const name of Object.values(CORRECTED)) {
    assert.match(table, new RegExp(`\\.lucide-${name}(?![\\w-])`), name);
  }
});

test("los botones de solo icono usan el centrado óptico común", () => {
  const missing = [];
  for (const file of files) {
    const src = readFileSync(SRC + file, "utf8");
    walk(parse(src, { sourceType: "module", plugins: ["jsx"] }).program, (node) => {
      if (node.type !== "JSXElement") return;
      const { name, attributes } = node.openingElement;
      if (!BUTTONS.test(src.slice(name.start, name.end))) return;
      const children = childElements(node);
      if (children.length !== 1 || children[0].type !== "JSXElement") return;
      if (!CORRECTED[children[0].openingElement.name.name]) return;
      const attrs = attributes.map((attr) => src.slice(attr.start, attr.end)).join(" ");
      if (!/sv-optical|data-liquid-button/.test(attrs)) missing.push(`${file}:${node.loc.start.line}`);
    });
  }
  assert.deepEqual(missing, []);
});

test("los iconos no llevan correcciones sueltas de centrado", () => {
  const loose = [];
  for (const file of files) {
    const src = readFileSync(SRC + file, "utf8");
    walk(parse(src, { sourceType: "module", plugins: ["jsx"] }).program, (node) => {
      if (node.type !== "JSXOpeningElement" || !CORRECTED[node.name.name]) return;
      if (/[\s"`]-?(ml-(0\.5|px|\[)|translate-[xy]-\[?(0\.5\]|px|[\d.]+%\]|1px\]))/.test(src.slice(node.start, node.end))) {
        loose.push(`${file}:${node.loc.start.line}`);
      }
    });
  }
  assert.deepEqual(loose, []);
});
