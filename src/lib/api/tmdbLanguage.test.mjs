import "../testing/registerPathAlias.mjs";
import assert from "node:assert/strict";
import test from "node:test";

process.env.NEXT_PUBLIC_TMDB_API_KEY ||= "test";
const { getDetails } = await import("./tmdb.js");

function stubTmdb(overviews) {
  const asked = [];
  globalThis.fetch = async (url) => {
    const language = new URL(url).searchParams.get("language");
    asked.push(language);
    return Response.json({ id: 1, title: `Título ${language}`, overview: overviews[language] ?? "" });
  };
  return asked;
}

test("sin sinopsis en el idioma pedido se usa la del otro, y solo la sinopsis", async () => {
  const asked = stubTmdb({ "es-ES": "Sinopsis" });
  const data = await getDetails("movie", 1, { language: "en-US", overviewFallback: "es-ES" });
  assert.equal(data.overview, "Sinopsis");
  assert.equal(data.title, "Título en-US");
  assert.deepEqual(asked, ["en-US", "es-ES"]);
});

test("con sinopsis no se pide el otro idioma", async () => {
  const asked = stubTmdb({ "en-US": "Overview" });
  const data = await getDetails("movie", 1, { language: "en-US", overviewFallback: "es-ES" });
  assert.equal(data.overview, "Overview");
  assert.deepEqual(asked, ["en-US"]);
});
