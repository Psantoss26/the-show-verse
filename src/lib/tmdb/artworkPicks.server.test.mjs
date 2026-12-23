import "../testing/registerPathAlias.mjs";
import assert from "node:assert/strict";
import test from "node:test";

process.env.NEXT_PUBLIC_TMDB_API_KEY ||= "test";

const poster = (iso, path) => ({ iso_639_1: iso, file_path: path, vote_average: 5, vote_count: 5, width: 2000, height: 3000 });
const images = { posters: [poster("en", "/en.jpg"), poster("es", "/es.jpg")], backdrops: [] };

test("la elección se guarda por idioma: un usuario no recibe la portada de otro", async () => {
  globalThis.fetch = async (url) =>
    Response.json(String(url).includes("/images") ? images : { original_language: "en" });
  const { resolveArtworkPicks } = await import("./artworkPicks.server.js");

  const usual = await resolveArtworkPicks("movie:1");
  const spanish = await resolveArtworkPicks("movie:1", { lang: "es", art: "es" });
  const english = await resolveArtworkPicks("movie:1", { lang: "es", art: "en" });

  assert.equal(usual.poster, "/en.jpg");
  assert.equal(spanish.poster, "/es.jpg");
  assert.equal(english.poster, "/en.jpg");
});
