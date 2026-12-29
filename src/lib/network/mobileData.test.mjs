import test from "node:test";
import assert from "node:assert/strict";
import { afterVisibleImages, isMobileData, isSlowNetwork, shouldAbortCopy } from "./mobileData.js";

test("mobile data is cellular or data saver, never wifi or an unknown network", () => {
  assert.equal(isMobileData({ type: "cellular" }), true);
  assert.equal(isMobileData({ type: "wifi", saveData: true }), true);
  assert.equal(isMobileData({ type: "wifi", downlink: 0.5, effectiveType: "3g" }), false);
  assert.equal(isMobileData({ effectiveType: "4g" }), false);
  assert.equal(isMobileData(null), false);
});

test("downlink only counts on cellular: wifi and desktop keep their behaviour", () => {
  assert.equal(isSlowNetwork({ type: "cellular", effectiveType: "4g", downlink: 1.6 }), true);
  assert.equal(isSlowNetwork({ type: "cellular", effectiveType: "4g", downlink: 10 }), false);
  assert.equal(isSlowNetwork({ type: "wifi", effectiveType: "4g", downlink: 1.6 }), false);
  assert.equal(isSlowNetwork({ effectiveType: "4g", downlink: 1.6 }), false);
  assert.equal(isSlowNetwork({ type: "wifi", effectiveType: "3g" }), true);
  assert.equal(isSlowNetwork({ type: "wifi", saveData: true }), true);
  assert.equal(isSlowNetwork(null), false);
});

test("only an automatic copy stops when the phone leaves wifi", () => {
  assert.equal(shouldAbortCopy({ manual: false }, { type: "cellular" }), true);
  assert.equal(shouldAbortCopy({ manual: true }, { type: "cellular" }), false);
  assert.equal(shouldAbortCopy({ manual: false }, { type: "wifi" }), false);
  assert.equal(shouldAbortCopy(null, { type: "cellular" }), false);
});

test("secondary work waits for the visible images, with a limit", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let pending = true;
  let runs = 0;
  afterVisibleImages(() => { runs += 1; }, { pending: () => pending, timeout: 10_000 });
  t.mock.timers.tick(3000);
  assert.equal(runs, 0);
  pending = false;
  t.mock.timers.tick(1000);
  assert.equal(runs, 1);
  t.mock.timers.tick(20_000);
  assert.equal(runs, 1);

  afterVisibleImages(() => { runs += 1; }, { pending: () => true, timeout: 10_000 });
  for (let i = 0; i < 30; i += 1) t.mock.timers.tick(500);
  assert.equal(runs, 2);

  const cancel = afterVisibleImages(() => { runs += 1; }, { pending: () => false });
  cancel();
  t.mock.timers.tick(20_000);
  assert.equal(runs, 2);
});
