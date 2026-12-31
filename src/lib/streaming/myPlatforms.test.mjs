import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, statSync } from "node:fs";

import { PLATFORM_PROVIDER_IDS } from "../../../backend/src/dashboard/platforms.js";
import { STREAMING_PLATFORMS, readMyPlatforms } from "./myPlatforms.js";

test("la web y el backend conocen las mismas plataformas", () => {
  assert.deepEqual(
    STREAMING_PLATFORMS.map((platform) => platform.key).sort(),
    Object.keys(PLATFORM_PROVIDER_IDS).sort(),
  );
});

test("lee la elección guardada sin repetidos ni claves desconocidas", () => {
  assert.deepEqual(readMyPlatforms({ streamingPlatforms: ["disney", "netflix", "disney", "otra"] }), ["netflix", "disney"]);
  for (const nothing of [undefined, null, {}, { streamingPlatforms: "netflix" }, { streamingPlatforms: [] }]) {
    assert.deepEqual(readMyPlatforms(nothing), []);
  }
});

test("cada plataforma tiene su logo en public y ninguno pesa de más", () => {
  for (const { key, logo } of STREAMING_PLATFORMS) {
    const file = new URL(`../../../public${logo}`, import.meta.url);
    assert.ok(existsSync(file), `falta el logo de ${key}: ${logo}`);
    assert.ok(statSync(file).size <= 31 * 1024, `${logo} pesa demasiado`);
  }
});
