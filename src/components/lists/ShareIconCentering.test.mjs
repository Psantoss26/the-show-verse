import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

// El Share2 de Lucide pesa a la derecha: se corre 1/24 a la izquierda en los
// botones de compartir de listas, colecciones y personas.
test("el Share2 de acciones lleva el desplazamiento óptico", async () => {
  const lists = await read("./ListDetailsActionRow.jsx");
  assert.match(lists, /SHARE_ICON_OPTICAL_CLASS = "-translate-x-\[4\.1667%\]"/);
  assert.match(lists, /<Share2 className=\{SHARE_ICON_OPTICAL_CLASS\} \/>/);
  const actor = await read("../person/ActorDetails.jsx");
  assert.match(actor, /<Share2 aria-hidden="true" className=\{SHARE_ICON_OPTICAL_CLASS\} \/>/);
});
