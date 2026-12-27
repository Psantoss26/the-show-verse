import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { findImageDownload, imageDownloadName, registerImageDownload } from "./imageDownloads.js";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("la misma imagen conserva su identificador y caduca", () => {
  const image = { body: Buffer.from("a"), type: "image/jpeg" };
  const id = registerImageDownload(image, 0);
  assert.equal(registerImageDownload(image, 1000), id);
  assert.equal(findImageDownload(id, 2000), image);
  assert.equal(findImageDownload(id, 11 * 60_000), null);
  assert.equal(findImageDownload("otro", 0), null);
});

test("solo se guardan las últimas imágenes", () => {
  const first = registerImageDownload({ body: Buffer.from("x"), type: "image/png" }, 0);
  for (let i = 0; i < 24; i += 1) registerImageDownload({ body: Buffer.from("y"), type: "image/png" }, 0);
  assert.equal(findImageDownload(first, 1), null);
});

test("el nombre no puede romper la cabecera", () => {
  assert.equal(imageDownloadName("dune-2.jpg", "image/jpeg"), "dune-2.jpg");
  assert.equal(imageDownloadName('a"\r\nX: b/../c', "image/png"), "aXb..c.png");
  assert.equal(imageDownloadName("", "image/jpeg"), "the-show-verse.jpg");
});

test("el service worker no intercepta la descarga", async () => {
  const sw = await read("../../../public/sw.js");
  assert.match(sw, /const excludedApi = .*\|export\|/);
});

test("en la app, «Guardar imagen» no depende de la versión instalada", async () => {
  const sheet = await read("../../components/details/DetailsShareSheet.jsx");
  assert.match(sheet, /const showSave = !inApp \|\| !isVideo;/);
  assert.match(sheet, /\/api\/share\/export\//);
});
