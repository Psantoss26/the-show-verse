import assert from "node:assert/strict";
import test from "node:test";

import * as calendar from "./calendar.js";

const withFetch = async (response, run) => {
  const original = globalThis.fetch;
  const urls = [];
  globalThis.fetch = async (url) => {
    urls.push(String(url));
    return response;
  };
  try {
    await run(urls);
  } finally {
    globalThis.fetch = original;
  }
};

test("los estrenos se piden por día local y devuelven la lista de la ruta", async () => {
  await withFetch(Response.json({ items: [{ id: 7 }] }), async (urls) => {
    const items = await calendar.getReleases(
      new Date(2026, 7, 1),
      new Date(2026, 7, 31, 23, 59, 59, 999),
    );
    assert.deepEqual(items, [{ id: 7 }]);
    assert.deepEqual(urls, ["/api/calendar/releases?start=2026-08-01&end=2026-08-31"]);
  });
});

test("un fallo de la ruta no se confunde con una ventana sin estrenos", async () => {
  await withFetch(Response.json({ error: "x" }, { status: 502 }), async () => {
    await assert.rejects(
      calendar.getReleases(new Date(2026, 7, 1), new Date(2026, 7, 31)),
      /502/,
    );
  });
});
