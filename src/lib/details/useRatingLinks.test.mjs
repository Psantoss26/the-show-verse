import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { prefetchRatingScores, useRatingScores } from "./useRatingLinks.js";

// La hidratación compara el primer render del cliente con el HTML del servidor,
// que no conoce ninguna nota. `renderToString` usa la misma lectura
// (`getServerSnapshot`) que React al hidratar, así que con la caché del módulo
// ya llena tiene que salir lo mismo que mandó el servidor.
test("al hidratar no se usa una nota ya leída: el servidor no la tenía", async (t) => {
  const { window: previousWindow, fetch: previousFetch } = globalThis;
  t.after(() => {
    globalThis.fetch = previousFetch;
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  });
  globalThis.window = {};
  globalThis.fetch = async (url) => {
    const source = new URL(url, "http://localhost").searchParams.get("source");
    return Response.json({ [source]: { audienceScore: 90, audienceCount: 1200 } });
  };

  prefetchRatingScores({ type: "tv", tmdbId: 1396 });
  await new Promise((resolve) => setTimeout(resolve, 20));

  let scores;
  function Probe() {
    scores = useRatingScores({ type: "tv", tmdbId: 1396 });
    return null;
  }
  renderToString(createElement(Probe));

  assert.equal(scores.rt, null);
  assert.equal(scores.mc, null);
  assert.deepEqual(scores.settled, { rt: false, mc: false });
  assert.equal(scores.ready, false);
});
