import assert from "node:assert/strict";
import test from "node:test";

import {
  activityActionKey,
  isLikeActivity,
  likeAuthor,
  likeTargetHref,
  likeTargetName,
  likeVerb,
  targetActivitySummary,
} from "./activityLikes.js";

test("los cuatro me gusta son una sola acción para filtrar y agrupar", () => {
  assert.equal(activityActionKey({ type: "like_review" }), "like");
  assert.equal(activityActionKey({ type: "like_list" }), "like");
  assert.equal(activityActionKey({ type: "like_collection" }), "like");
  assert.equal(activityActionKey({ type: "like_actor" }), "like");
  assert.equal(activityActionKey({ type: "list_item" }), "list");
  assert.equal(activityActionKey({ type: "rating" }), "rating");
  assert.equal(isLikeActivity({ type: "favorite" }), false);
});

test("enlaces, nombres y autores", () => {
  assert.equal(likeTargetHref({ type: "like_list", listId: "a b" }), "/lists/community/a%20b");
  assert.equal(likeTargetHref({ type: "like_collection", collectionId: 10 }), "/lists/collection/10");
  assert.equal(likeTargetHref({ type: "like_collection", collectionId: "x" }), null);
  assert.equal(likeTargetHref({ type: "like_actor", personId: 287 }), "/details/person/287");
  assert.equal(likeTargetHref({ type: "like_actor", personId: "x" }), null);
  assert.equal(likeTargetHref({ type: "like_review", tmdbId: 603 }), null);

  assert.equal(likeTargetName({ type: "like_collection", name: null }), "Colección");
  assert.equal(likeTargetName({ type: "like_collection", name: "Dune - Colección" }), "Dune - Colección");
  assert.equal(likeTargetName({ type: "like_collection", name: "Saga Crepúsculo" }), "Saga Crepúsculo - Colección");
  assert.equal(likeTargetName({ type: "like_collection", name: "The Matrix Collection" }), "The Matrix Collection");
  assert.equal(likeTargetName({ type: "like_actor", name: "Brad Pitt" }), "Brad Pitt");
  assert.equal(likeTargetName({ type: "like_actor", name: null }), "una persona");
  assert.equal(likeTargetName({ type: "like_review", title: "Matrix" }), "Matrix");

  assert.deepEqual(likeAuthor({ type: "like_review", reviewAuthor: { name: "Ana", username: "ana" } }), { name: "Ana", href: "/u/ana" });
  assert.deepEqual(likeAuthor({ type: "like_list", listOwner: { name: "Trakt user", username: null } }), { name: "Trakt user", href: null });
  assert.equal(likeAuthor({ type: "like_collection" }), null);
  assert.equal(likeAuthor({ type: "like_actor" }), null);
});

test("verbos en tercera y primera persona", () => {
  assert.equal(likeVerb({ type: "like_list" }), "ha dado me gusta a la lista");
  assert.equal(likeVerb({ type: "like_actor" }), "ha dado me gusta a");
  assert.equal(likeVerb({ type: "like_actor" }, { firstPerson: true }), "Has dado me gusta a");
  assert.equal(likeVerb({ type: "like_review" }, { firstPerson: true }), "Has dado me gusta a una reseña de");
  assert.equal(likeVerb({ type: "watched" }), null);
});

test("seguimientos: acción, enlace, nombre y verbos", async () => {
  const { isFollowActivity, hasTargetActivity } = await import("./activityLikes.js");
  const follow = { type: "follow", targetUser: { username: "ana b", displayName: "Ana" } };
  const follower = { type: "follower", targetUser: { username: "luis", displayName: null } };
  assert.equal(isFollowActivity(follow), true);
  assert.equal(isLikeActivity(follow), false);
  assert.equal(hasTargetActivity(follower), true);
  assert.equal(activityActionKey(follow), "follow");
  assert.equal(activityActionKey(follower), "follow");
  assert.equal(likeTargetHref(follow), "/u/ana%20b");
  assert.equal(likeTargetName(follow), "Ana");
  assert.equal(likeTargetName(follower), "luis");
  assert.equal(likeVerb(follow), "ha empezado a seguir a");
  assert.equal(likeVerb(follow, { firstPerson: true }), "Has empezado a seguir a");
  assert.equal(likeVerb(follower), "tiene un nuevo seguidor:");
  assert.equal(likeVerb(follower, { firstPerson: true }), "Tienes un nuevo seguidor:");
});

test("me gusta y añadidos a una lista se resumen como las filas de títulos", () => {
  assert.equal(targetActivitySummary({ type: "follow" }), null);
  assert.equal(targetActivitySummary({ type: "watched" }), null);

  const list = targetActivitySummary({ type: "list_item", title: "Interstellar", listName: "Títulos favoritos" });
  assert.deepEqual(list.marks.map((m) => m.id), ["list"]);
  assert.equal(list.detail, "Títulos favoritos");
  assert.equal(list.author, null);
  assert.equal(list.quote, null);

  const review = targetActivitySummary({ type: "like_review", excerpt: "Muy buena", reviewAuthor: { name: "Fran", username: "fran" } });
  assert.deepEqual(review.marks.map((m) => m.id), ["like_review"]);
  assert.equal(review.detail, "Reseña de");
  assert.deepEqual(review.author, { name: "Fran", href: "/u/fran" });
  assert.deepEqual(review.quote, { body: "Muy buena", spoiler: false });

  const likedList = targetActivitySummary({ type: "like_list", name: "Top", listOwner: { name: "Justin" } });
  assert.deepEqual(likedList.marks.map((m) => m.id), ["like"]);
  assert.equal(likedList.detail, "Lista de");
  assert.deepEqual(likedList.author, { name: "Justin", href: null });

  const actor = targetActivitySummary({ type: "like_actor", name: "Paul Walker", personId: 1 });
  assert.equal(actor.detail, null);
  assert.equal(actor.author, null);
  assert.equal(actor.quote, null);
});
