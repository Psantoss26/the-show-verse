import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const profile = readFileSync(new URL("../../app/u/[username]/ProfileClient.jsx", import.meta.url), "utf8");
const start = profile.indexOf("function ActivitySidebarPreview");
const preview = profile.slice(start, profile.indexOf("<SectionHeader", start));

test("al volver atrás, la actividad del lateral se refresca sin volver al esqueleto", () => {
  assert.match(preview, /useState\(\(\) => sidebarActivityCache\.get\(username\) \|\| \[\]\)/);
  assert.match(preview, /setStatus\(cached \? "ready" : "loading"\);/);
  assert.match(preview, /sidebarActivityCache\.set\(username, next\);/);
});
