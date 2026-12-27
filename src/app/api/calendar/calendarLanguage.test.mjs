import assert from "node:assert/strict";
import test from "node:test";
import "../../../lib/testing/registerPathAlias.mjs";

process.env.BACKEND_API_BASE_URL = "http://backend.test";
const { NextRequest } = await import("next/server.js");

const ROUTES = {
  "episodes-range": (await import("./episodes-range/route.js")).GET,
  "upcoming-episodes": (await import("./upcoming-episodes/route.js")).GET,
};

// Backend simulado: rechaza la sesión y sirve la base pública a quien va sin ella.
async function ask(GET, name, cookie) {
  const calls = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const headers = new Headers(init.headers);
    calls.push({ url: String(url), headers });
    return headers.has("authorization") || String(url).includes("/auth/")
      ? new Response("{}", { status: 401 })
      : Response.json({ items: [{ id: 1 }] });
  };
  try {
    const request = new NextRequest(`https://web.test/api/calendar/${name}?start=2026-12-01&days=7`, {
      headers: { cookie, "x-forwarded-for": "203.0.113.7" },
    });
    const response = await GET(request);
    return { calls, body: await response.json(), cache: response.headers.get("cache-control") };
  } finally {
    globalThis.fetch = original;
  }
}

for (const [name, GET] of Object.entries(ROUTES)) {
  test(`${name}: el visitante sin idioma elegido lo pide en inglés y sin caché pública`, async () => {
    const { calls, body, cache } = await ask(GET, name, "");
    assert.deepEqual(body.items, [{ id: 1 }]);
    assert.equal(calls.at(-1).headers.get("x-showverse-language"), "en");
    assert.equal(calls.at(-1).headers.get("x-forwarded-for"), "203.0.113.7");
    assert.equal(cache, "private, no-store");
  });

  test(`${name}: en español sigue en caché pública`, async () => {
    const { body, cache } = await ask(GET, name, "showverse_lang=es");
    assert.deepEqual(body.items, [{ id: 1 }]);
    assert.equal(cache, "public, max-age=300");
  });

  test(`${name}: con la sesión rechazada, la base pública se pide sin token`, async () => {
    const { calls, body } = await ask(GET, name, "showverse_access_token=caducado");
    assert.deepEqual(body.items, [{ id: 1 }]);
    assert.equal(calls.at(-1).headers.has("authorization"), false);
  });
}
