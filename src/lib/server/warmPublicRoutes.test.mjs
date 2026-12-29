import assert from "node:assert/strict";
import test from "node:test";

import { warmPublicRoutes } from "./warmPublicRoutes.js";

const reply = (cacheControl) => new Response("{}", { headers: { "Cache-Control": cacheControl } });

test("repite cada ruta hasta que la respuesta es completa", async () => {
  const answers = [new Error("no escucha"), reply("no-store"), reply("public, max-age=600"), reply("public")];
  const asked = [];
  await warmPublicRoutes({
    origin: "http://x",
    paths: ["/a", "/b"],
    sleep: async () => {},
    fetchImpl: async (url) => {
      asked.push(url);
      const answer = answers.shift();
      if (answer instanceof Error) throw answer;
      return answer;
    },
  });
  assert.deepEqual(asked, ["http://x/a", "http://x/a", "http://x/a", "http://x/b"]);
});

test("se rinde tras varios intentos", async () => {
  let calls = 0;
  await warmPublicRoutes({
    paths: ["/a"],
    sleep: async () => {},
    fetchImpl: async () => {
      calls += 1;
      return reply("no-store");
    },
  });
  assert.equal(calls, 6);
});
