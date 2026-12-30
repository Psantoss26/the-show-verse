import assert from "node:assert/strict";
import test from "node:test";

import { linkAndroidWidgets, unlinkAndroidWidgets } from "./widgets.js";

// App de mentira: guarda lo que la web le entrega, como hace el nativo.
function setup(t, { linkedUser = null, status = 200 } = {}) {
  const previous = { window: globalThis.window, fetch: globalThis.fetch };
  t.after(() => Object.assign(globalThis, previous));
  const app = { user: linkedUser, token: linkedUser ? "old" : null, origin: null };
  const requests = [];
  globalThis.window = {
    location: { origin: "https://tsv.test" },
    TSVAndroidBridge: {
      isApp: () => true,
      widgetsState: () => JSON.stringify({ deviceId: "movil-1", user: app.user }),
      linkWidgets: (token, origin, user) => {
        Object.assign(app, { token, origin, user });
        return true;
      },
      unlinkWidgets: () => {
        Object.assign(app, { token: null, user: null });
      },
    },
  };
  globalThis.fetch = async (url, init) => {
    requests.push({ url, method: init.method, body: init.body && JSON.parse(init.body), headers: init.headers });
    return Response.json(status === 200 ? { token: "tsv_widget_new" } : {}, { status });
  };
  return { app, requests };
}

test("links the widgets to the account that signs in", async (t) => {
  const { app, requests } = setup(t);
  assert.equal(await linkAndroidWidgets("u1"), true);
  assert.deepEqual(app, { token: "tsv_widget_new", origin: "https://tsv.test", user: "u1" });
  assert.equal(requests[0].url, "/api/widgets/token");
  assert.deepEqual(requests[0].body, { deviceId: "movil-1" });
});

test("does not ask for another token while the account is the same", async (t) => {
  const { requests } = setup(t, { linkedUser: "u1" });
  assert.equal(await linkAndroidWidgets("u1"), true);
  assert.equal(requests.length, 0);
});

test("changes the token when another account signs in", async (t) => {
  const { app } = setup(t, { linkedUser: "u1" });
  await linkAndroidWidgets("u2");
  assert.equal(app.user, "u2");
  assert.equal(app.token, "tsv_widget_new");
});

test("a rejected request leaves the app unlinked", async (t) => {
  const { app } = setup(t, { status: 401 });
  assert.equal(await linkAndroidWidgets("u1"), false);
  assert.equal(app.token, null);
});

test("signing out while the token is on its way revokes it", async (t) => {
  const { app, requests } = setup(t);
  assert.equal(await linkAndroidWidgets("u1", () => false), false);
  assert.equal(app.token, null);
  assert.equal(requests[1].method, "DELETE");
  assert.equal(requests[1].headers.Authorization, "Bearer tsv_widget_new");
});

test("signing out unlinks the widgets", (t) => {
  const { app } = setup(t, { linkedUser: "u1" });
  unlinkAndroidWidgets();
  assert.equal(app.token, null);
});

test("does nothing outside the app or in one without widgets", async (t) => {
  const { requests } = setup(t);
  delete window.TSVAndroidBridge.widgetsState;
  assert.equal(await linkAndroidWidgets("u1"), false);
  delete window.TSVAndroidBridge;
  assert.equal(await linkAndroidWidgets("u1"), false);
  unlinkAndroidWidgets();
  assert.equal(requests.length, 0);
});
