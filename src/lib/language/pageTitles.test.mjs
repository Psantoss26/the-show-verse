import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import vm from "node:vm";
import { englishPageTitle, PAGE_TITLES, PAGE_TITLE_SCRIPT } from "./pageTitles.js";

const APP = new URL("../../app/", import.meta.url).pathname;

test("cada título fijo de página tiene su versión en inglés", () => {
  const missing = readdirSync(APP, { recursive: true })
    .filter((file) => /(^|\/)page\.jsx$/.test(file) && !file.startsWith("i18n/"))
    .flatMap((file) => {
      const metadata = readFileSync(join(APP, file), "utf8").match(/export const metadata = \{[\s\S]*?\n?\};?\n/)?.[0];
      const title = metadata?.match(/\btitle: (["'])(.*?)\1/)?.[2];
      return title && !Object.hasOwn(PAGE_TITLES, title) ? [`${file}: ${title}`] : [];
    });
  assert.deepEqual(missing, []);
});

test("traduce el título y conserva el sufijo", () => {
  assert.equal(englishPageTitle("Inicio • TSV", "/", PAGE_TITLES), "Home • TSV");
  assert.equal(englishPageTitle("ratings · Perfil • TSV", "/profile/ratings", PAGE_TITLES), "ratings · Profile • TSV");
  assert.equal(englishPageTitle("Tu 2026 en The Show Verse • TSV", "/recap/2026", PAGE_TITLES), "Your 2026 on The Show Verse • TSV");
  assert.equal(englishPageTitle("Seguidores de @ana • TSV", "/u/ana/followers", PAGE_TITLES), "@ana's followers • TSV");
  assert.equal(englishPageTitle("@ana sigue a • TSV", "/u/ana/following", PAGE_TITLES), "@ana is following • TSV");
});

test("no toca los títulos de obras y espera al de una sección del dashboard", () => {
  assert.equal(englishPageTitle("Inicio • TSV", "/details/movie/1", PAGE_TITLES), null);
  assert.equal(englishPageTitle("Heat • TSV", "/details/movie/2", PAGE_TITLES), null);
  assert.equal(englishPageTitle("Romance de época • TSV", "/dashboard/romance", PAGE_TITLES), "TSV");
});

function run({ cookie, path, titles }) {
  const attrs = (node) => Object.assign(node, {
    setAttribute(name) { this.attrs[name] = true; },
    hasAttribute(name) { return !!this.attrs[name]; },
    remove() { head.nodes = head.nodes.filter((n) => n !== this); },
  });
  const title = (textContent, own) => attrs({ textContent, attrs: own ? { "data-sv-page-title": true } : {} });
  const head = {
    nodes: titles.map(([text, own]) => title(text, own)),
    querySelectorAll() { return [...this.nodes]; },
    insertBefore(node, ref) {
      this.nodes = this.nodes.filter((n) => n !== node);
      this.nodes.splice(this.nodes.indexOf(ref), 0, node);
    },
  };
  let notify;
  const window = {};
  vm.runInNewContext(PAGE_TITLE_SCRIPT, {
    window,
    document: { cookie, head, documentElement: {}, createElement: () => title("") },
    location: { pathname: path },
    MutationObserver: class { constructor(fn) { notify = fn; } observe() {} },
  });
  notify?.();
  return { head, notify, first: () => head.nodes[0]?.textContent };
}

test("en inglés el primer <title> es el traducido, sin tocar el de Next", () => {
  const page = run({ cookie: "a=1; showverse_lang=en", path: "/", titles: [["Inicio • TSV"]] });
  assert.deepEqual(page.head.nodes.map((n) => n.textContent), ["Home • TSV", "Inicio • TSV"]);
  page.notify();
  assert.equal(page.head.nodes.length, 2);
  page.head.nodes[1].textContent = "Heat • TSV";
  page.notify();
  assert.deepEqual(page.head.nodes.map((n) => n.textContent), ["Heat • TSV"]);
});

test("el título puesto por una pantalla sigue mandando", () => {
  const page = run({ cookie: "showverse_lang=en", path: "/", titles: [["Heat • TSV", true], ["Inicio • TSV"]] });
  assert.equal(page.first(), "Heat • TSV");
});

test("sin cookie, el título sale en inglés", () => {
  assert.equal(run({ cookie: "", path: "/", titles: [["Inicio • TSV"]] }).first(), "Home • TSV");
});

test("en español no hace nada", () => {
  const page = run({ cookie: "a=1; showverse_lang=es", path: "/", titles: [["Inicio • TSV"]] });
  assert.equal(page.head.nodes.length, 1);
});
