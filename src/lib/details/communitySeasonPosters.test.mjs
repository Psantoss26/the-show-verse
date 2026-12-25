import assert from "node:assert/strict";
import test from "node:test";
import { setArtworkLanguageForTests } from "../language/artworkLanguage.js";
import { requestCommunitySeasonPoster } from "./communitySeasonPosters.js";

test("la portada más votada de una temporada se pide en el idioma de portadas", async (t) => {
  const urls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    urls.push(String(url));
    return { ok: true, json: async () => ({ posters: { 11: "/a.jpg", 12: "/b.jpg" } }) };
  };
  t.after(() => {
    globalThis.fetch = realFetch;
    setArtworkLanguageForTests(null);
  });

  setArtworkLanguageForTests("es");
  assert.equal(await requestCommunitySeasonPoster(11), "/a.jpg");
  setArtworkLanguageForTests("en");
  assert.equal(await requestCommunitySeasonPoster(12), "/b.jpg");

  assert.deepEqual(urls, [
    "/api/community/seasons/artwork?ids=11",
    "/api/community/seasons/artwork?ids=12&art=en",
  ]);
});
