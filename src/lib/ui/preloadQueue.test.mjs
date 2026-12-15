import assert from "node:assert/strict";
import test from "node:test";

import { runPreloadQueue } from "./preloadQueue.js";

const tick = () => new Promise((resolve) => setTimeout(resolve, 1));

test("respeta el orden y el máximo a la vez", async () => {
  const started = [];
  let running = 0;
  let peak = 0;
  const tasks = [0, 1, 2, 3, 4].map((id) => async () => {
    started.push(id);
    running += 1;
    peak = Math.max(peak, running);
    await tick();
    running -= 1;
  });
  assert.equal(await runPreloadQueue(tasks, 2), 0);
  assert.deepEqual(started, [0, 1, 2, 3, 4]);
  assert.equal(peak, 2);
});

test("un fallo no corta la cola y se cuenta", async () => {
  const done = [];
  const tasks = [
    async () => done.push("a"),
    async () => {
      throw new Error("sin red");
    },
    () => {
      throw new Error("síncrono");
    },
    async () => done.push("b"),
  ];
  assert.equal(await runPreloadQueue(tasks, 2), 2);
  assert.deepEqual(done, ["a", "b"]);
});

test("sin tareas acaba al momento", async () => {
  assert.equal(await runPreloadQueue([]), 0);
});
