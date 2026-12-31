import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  bumpMyPlatformsRevision,
  getMyPlatformsRevision,
  subscribeMyPlatformsRevision,
} from "./myPlatformsRevision.js";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("cada cambio guardado avisa a quien escucha y deja de avisar al darse de baja", () => {
  const start = getMyPlatformsRevision();
  let calls = 0;
  const unsubscribe = subscribeMyPlatformsRevision(() => { calls += 1; });
  bumpMyPlatformsRevision();
  assert.equal(getMyPlatformsRevision(), start + 1);
  assert.equal(calls, 1);
  unsubscribe();
  bumpMyPlatformsRevision();
  assert.equal(calls, 1);
});

test("el selector avisa solo después de guardar", async () => {
  const source = await read("../../components/settings/MyPlatformsModal.jsx");
  assert.match(source, /await saveUiSettings\([^;]+;\s+bumpMyPlatformsRevision\(\);/);
});

test("las recomendaciones se vuelven a pedir tras un cambio, sin la respuesta adelantada", async () => {
  const source = await read("../../components/dashboard/useEngineRows.js");
  assert.match(source, /revision\s*\? null\s*: takeEarlyEngineResponse/);
  assert.match(source, /initialMappedRows, revision\]\);/);
  const section = await read("../../app/dashboard/[section]/DashboardSectionClient.jsx");
  assert.match(section, /if \(serverData && !revision\) return undefined;/);
});
