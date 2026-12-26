import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createHeroScrollRange } from "./heroScrollRange.js";

function fakeDocument() {
  const children = [];
  return {
    children,
    head: { appendChild: (el) => children.push(el) },
    createElement: () => ({
      textContent: "",
      setAttribute() {},
      remove() {
        children.splice(children.indexOf(this), 1);
      },
    }),
  };
}

test("el recorrido va en una sola regla y se retira al desmontar", () => {
  const doc = fakeDocument();
  const range = createHeroScrollRange(doc);
  range.set(300);
  range.set(464);
  assert.equal(doc.children.length, 1);
  assert.match(doc.children[0].textContent, /--sv-hero-scroll-end: 464px/);
  range.remove();
  range.remove();
  assert.equal(doc.children.length, 0);
});

test("alcanza a todas las capas de globals.css que leen la variable", () => {
  const doc = fakeDocument();
  createHeroScrollRange(doc).set(1);
  const rule = doc.children[0].textContent;
  const css = readFileSync(new URL("../../app/globals.css", import.meta.url), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "");
  const readers = [...css.matchAll(/([^{}]+)\{[^{}]*var\(--sv-hero-scroll-end/g)]
    .flatMap((match) => match[1].split(",").map((selector) => selector.trim()));
  assert.ok(readers.length >= 4);
  for (const selector of readers) assert.ok(rule.includes(selector), selector);
});
