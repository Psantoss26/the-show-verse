import assert from "node:assert/strict";
import test from "node:test";
import { findPlexItem } from "./findByTitle.js";

const library = { origen: { title: "Origen" } };
const search = async (title) => library[title.toLowerCase()] ?? null;

test("Plex: con la web en inglés también busca por el título en español", async () => {
  const item = await findPlexItem({ title: "Inception", lang: "en", search, spanishTitle: async () => "Origen" });
  assert.equal(item?.title, "Origen");
});

test("Plex: si aparece a la primera, o en español, no pide el otro título", async () => {
  const spanishTitle = async () => assert.fail("no debe pedirse");
  assert.equal((await findPlexItem({ title: "Origen", lang: "en", search, spanishTitle })).title, "Origen");
  assert.equal(await findPlexItem({ title: "Inception", lang: "es", search, spanishTitle }), null);
});

test("Plex: sin título en español no hay resultado", async () => {
  const spanishTitle = async () => {
    throw new Error("TMDb no responde");
  };
  assert.equal(await findPlexItem({ title: "Inception", lang: "en", search, spanishTitle }), null);
});
