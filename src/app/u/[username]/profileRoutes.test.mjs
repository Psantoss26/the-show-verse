import assert from "node:assert/strict";
import test from "node:test";
import { PROFILE_MENU_IDS, PROFILE_SECTION_IDS, profileMenuTab } from "./profileRoutes.js";

test("la vista neuronal conserva su ruta pero no sale en el menú", () => {
  assert.ok(PROFILE_SECTION_IDS.has("neuronal"));
  assert.ok(!PROFILE_MENU_IDS.includes("neuronal"));
  assert.deepEqual(PROFILE_MENU_IDS.slice(0, 4), ["profile", "level", "statistics", "activity"]);
});

test("en el menú, la vista neuronal marca Stats y el resto, su pestaña", () => {
  assert.equal(profileMenuTab("neuronal"), "statistics");
  assert.equal(profileMenuTab("ratings"), "ratings");
});
