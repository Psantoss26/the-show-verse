// Duración en la ficha: película («1h 45m») y episodios («42 min», rangos).
import test from "node:test";
import assert from "node:assert/strict";

import {
  formatRuntimeMinutes,
  getEpisodeRuntimeValues,
  formatEpisodeRuntime,
  formatEpisodeRuntimePerEpisode,
} from "./runtime.js";

test("minutos en horas y minutos, sin partes vacías", () => {
  assert.equal(formatRuntimeMinutes(45), "45m");
  assert.equal(formatRuntimeMinutes(60), "1h");
  assert.equal(formatRuntimeMinutes(105), "1h 45m");
  assert.equal(formatRuntimeMinutes("119.6"), "2h");
  assert.equal(formatRuntimeMinutes(0), null);
  assert.equal(formatRuntimeMinutes(undefined), null);
  assert.equal(formatRuntimeMinutes("abc"), null);
});

test("duraciones de episodio únicas, válidas y ordenadas", () => {
  assert.deepEqual(getEpisodeRuntimeValues({ episode_run_time: [55, "40", 0, 55, null, -3] }), [40, 55]);
  assert.deepEqual(getEpisodeRuntimeValues({}), []);
  assert.deepEqual(getEpisodeRuntimeValues(null), []);
});

test("duración de episodio: una, rango o la del último emitido", () => {
  assert.equal(formatEpisodeRuntime({ episode_run_time: [42] }), "42m");
  assert.equal(formatEpisodeRuntime({ episode_run_time: [55, 40] }), "40m-55m");
  assert.equal(formatEpisodeRuntime({ episode_run_time: [], last_episode_to_air: { runtime: 61 } }), "1h 1m");
  assert.equal(formatEpisodeRuntime({}), null);
});

test("duración por episodio en minutos", () => {
  assert.equal(formatEpisodeRuntimePerEpisode({ episode_run_time: [42] }), "42 min");
  assert.equal(formatEpisodeRuntimePerEpisode({ episode_run_time: [61, 45] }), "45 min-61 min");
  assert.equal(formatEpisodeRuntimePerEpisode({ last_episode_to_air: { runtime: 58.4 } }), "58 min");
  assert.equal(formatEpisodeRuntimePerEpisode({}), null);
});
