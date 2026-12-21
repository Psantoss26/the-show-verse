import assert from "node:assert/strict";
import test from "node:test";

import { LAST_TODAY_MAX_AGE_MS, usableLastToday } from "./lastTodayFeed.js";

const now = new Date(2026, 11, 21, 18, 0).getTime();
const saved = (t, id = "a") => ({ t, id, data: { actions: [] } });

test("lo guardado hace un rato por la misma cuenta sirve", () => {
  const entry = saved(now - 60_000);
  assert.equal(usableLastToday(entry, "a", now), entry.data);
});

test("no sirve de otra cuenta, sin cuenta ni con datos rotos", () => {
  assert.equal(usableLastToday(saved(now), "b", now), null);
  assert.equal(usableLastToday(saved(now), null, now), null);
  assert.equal(usableLastToday({ t: now, id: "a", data: {} }, "a", now), null);
  assert.equal(usableLastToday(null, "a", now), null);
});

test("no sirve si es viejo, del futuro o de otro día", () => {
  assert.equal(usableLastToday(saved(now - LAST_TODAY_MAX_AGE_MS), "a", now), null);
  assert.equal(usableLastToday(saved(now + 1000), "a", now), null);
  const justAfterMidnight = new Date(2026, 11, 21, 0, 5).getTime();
  assert.equal(usableLastToday(saved(justAfterMidnight - 10 * 60_000), "a", justAfterMidnight), null);
});
