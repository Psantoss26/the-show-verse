// README.md (castellano) y README.en.md (inglés) son la misma versión del
// documento: mismas secciones, mismas capturas y mismos enlaces, en el mismo
// orden. Si falla, actualiza el otro README en el mismo cambio.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (name) => readFileSync(`${root}/${name}`, "utf8");

// Fuera de los bloques de código, para no contar `#` de comentarios.
const prose = (md) => md.replace(/^```[\s\S]*?^```/gm, "");

const headingLevels = (md) =>
  [...prose(md).matchAll(/^(#{1,6}) /gm)].map((m) => m[1].length);

const imageSources = (md) =>
  [...md.matchAll(/<img[^>]*\ssrc="([^"]+)"/g)].map((m) => m[1]);

// Destinos de los enlaces Markdown, sin anclas internas, sin las insignias de
// shields.io (su texto va traducido) ni el enlace al README del otro idioma.
const linkTargets = (md) =>
  [...md.matchAll(/\]\(([^)\s]+)\)/g)]
    .map((m) => m[1])
    .filter(
      (url) =>
        !url.startsWith("#") &&
        !url.startsWith("https://img.shields.io/") &&
        !/^README(\.en)?\.md$/.test(url),
    );

const codeBlockCount = (md) => (md.match(/^```/gm) || []).length;

const es = read("README.md");
const en = read("README.en.md");

test("los dos README enlazan el uno al otro", () => {
  assert.match(es, /\]\(README\.en\.md\)/);
  assert.match(en, /\]\(README\.md\)/);
});

test("README.en.md tiene los mismos títulos que README.md", () => {
  assert.deepEqual(headingLevels(en), headingLevels(es));
});

test("README.en.md tiene las mismas capturas que README.md", () => {
  assert.deepEqual(imageSources(en), imageSources(es));
});

test("README.en.md tiene los mismos enlaces que README.md", () => {
  assert.deepEqual(linkTargets(en), linkTargets(es));
});

test("README.en.md tiene los mismos bloques de código que README.md", () => {
  assert.equal(codeBlockCount(en), codeBlockCount(es));
});
