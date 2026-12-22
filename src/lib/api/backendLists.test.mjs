import assert from "node:assert/strict";
import test, { afterEach } from "node:test";

import {
  acceptListInvitation,
  addMovieToList,
  fetchListCandidates,
  fetchUserLists,
  getListDetails,
  inviteListCollaborator,
  removeListCollaborator,
  updateUserList,
} from "./backendLists.js";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

// Responde con `body` y guarda la última petición.
function respond(body, status = 200) {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url, method: init.method || "GET", body: init.body ? JSON.parse(init.body) : null });
    return new Response(JSON.stringify(body), { status });
  };
  return calls;
}

const ana = { id: "u1", username: "ana", displayName: "Ana", avatarUrl: null };

test("separa las listas propias, las compartidas y las invitaciones", async () => {
  respond({
    results: [{ id: "a", name: "Mía", isPublic: false, isCollaborative: true, itemCount: 2 }],
    shared: [{ id: "b", name: "De Ana", itemCount: 5, isCollaborative: true, owner: ana }],
    invitations: [{ id: "c", name: "Invitada", owner: ana }],
  });
  const data = await fetchUserLists();
  assert.equal(data.results.length, 1);
  assert.equal(data.results[0].isCollaborative, true);
  assert.equal(data.results[0].owner, null);
  assert.deepEqual(data.shared.map((l) => [l.id, l.item_count, l.owner.username]), [["b", 5, "ana"]]);
  assert.deepEqual(data.invitations.map((l) => l.id), ["c"]);
});

test("sin compartidas ni invitaciones devuelve arrays vacíos", async () => {
  respond({ results: [] });
  const data = await fetchUserLists();
  assert.deepEqual([data.shared, data.invitations], [[], []]);
});

test("el detalle trae el papel, los participantes y qué se puede quitar", async () => {
  respond({
    list: { id: "b", name: "De Ana", isCollaborative: true },
    role: "collaborator",
    canEdit: false,
    canAddItems: true,
    owner: ana,
    collaborators: [{ id: "u2", username: "luis", status: "accepted" }],
    items: [
      { tmdbId: 1, mediaType: "movie", canRemove: true, addedByUser: { id: "u2" } },
      { tmdbId: 2, mediaType: "tv", canRemove: false, addedByUser: ana },
    ],
  });
  const detail = await getListDetails({ listId: "b" });
  assert.equal(detail.role, "collaborator");
  assert.equal(detail.canEdit, false);
  assert.equal(detail.canAddItems, true);
  assert.equal(detail.isCollaborative, true);
  assert.equal(detail.owner.username, "ana");
  assert.equal(detail.collaborators.length, 1);
  assert.deepEqual(detail.items.map((i) => i.canRemove), [true, false]);
  assert.equal(detail.items[1].addedByUser.username, "ana");
});

test("activar la colaboración solo se envía si se pide", async () => {
  const calls = respond({ list: {} });
  await updateUserList({ listId: "a", name: "Mía" });
  await updateUserList({ listId: "a", name: "Mía", isCollaborative: false });
  assert.equal("isCollaborative" in calls[0].body, false);
  assert.equal(calls[1].body.isCollaborative, false);
});

test("invitar, buscar, aceptar y retirar llaman a su ruta", async () => {
  const calls = respond({ users: [ana], collaborator: { ...ana, status: "pending" } });
  assert.deepEqual(await fetchListCandidates({ listId: "a", query: "a&b" }), [ana]);
  assert.equal((await inviteListCollaborator({ listId: "a", userId: "u1" })).status, "pending");
  await acceptListInvitation({ listId: "a" });
  await removeListCollaborator({ listId: "a", userId: "u1" });
  assert.deepEqual(calls.map((c) => `${c.method} ${c.url}`), [
    "GET /api/lists/a/collaborators/candidates?q=a%26b",
    "POST /api/lists/a/collaborators",
    "POST /api/lists/a/collaborators/accept",
    "DELETE /api/lists/a/collaborators/u1",
  ]);
  assert.deepEqual(calls[1].body, { userId: "u1" });
});

test("los fallos de colaboración llegan en español y con su código", async () => {
  respond({ error: "You can only invite your followers", code: "not_follower" }, 403);
  await assert.rejects(inviteListCollaborator({ listId: "a", userId: "u1" }), (error) => {
    assert.equal(error.code, "not_follower");
    assert.match(error.message, /te sigue/);
    return true;
  });
  respond({ error: "x", code: "plan_limit", limit: 3 }, 402);
  await assert.rejects(addMovieToList({ listId: "a", movieId: 1 }), { code: "plan_limit" });
});
