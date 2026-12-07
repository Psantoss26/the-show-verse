import assert from "node:assert/strict";
import test from "node:test";

import {
  ARTWORK_KINDS,
  artworkChanges,
  artworkKindFromGallery,
  artworkStorageKey,
  artworkStorageKeys,
  notOwnArtwork,
  recordOwnArtworkVotes,
} from "./artworkSelection.js";

test("claves locales de cada tipo de imagen", () => {
  assert.equal(artworkStorageKey("tv", 1396, "poster"), "showverse:tv:1396:poster");
  const keys = artworkStorageKeys("movie", 693134);
  assert.deepEqual(Object.keys(keys), ARTWORK_KINDS);
  assert.equal(keys.backdrop, "showverse:movie:693134:backdrop");
  assert.equal(keys.cardBackdrop, "showverse:movie:693134:cardBackdrop");
  assert.equal(keys.mobilePoster, "showverse:movie:693134:mobilePoster");
});

test("cambios: todos los tipos, null donde no hay selección", () => {
  const changes = artworkChanges({ poster: "/a.jpg", logo: "" });
  assert.equal(changes.length, ARTWORK_KINDS.length);
  assert.deepEqual(changes[0], { kind: "poster", filePath: "/a.jpg" });
  assert.deepEqual(changes.find((c) => c.kind === "logo"), { kind: "logo", filePath: null });
  assert.ok(artworkChanges(null).every((c) => c.filePath === null));
});

test("la vista previa de la galería se guarda como backdrop", () => {
  assert.equal(artworkKindFromGallery("preview"), "backdrop");
  assert.equal(artworkKindFromGallery("cardBackdrop"), "cardBackdrop");
  assert.equal(artworkKindFromGallery("logo"), "logo");
});

test("votos propios de la visita y base al restablecer", () => {
  const votes = {};
  recordOwnArtworkVotes(votes, { poster: "/a.jpg", background: null });
  recordOwnArtworkVotes(votes, { poster: "/b.jpg", logo: "/l.png" });
  assert.deepEqual([...votes.poster], ["/a.jpg", "/b.jpg"]);
  assert.equal(votes.background, undefined);
  assert.equal(notOwnArtwork(votes, "poster", "/a.jpg"), null);
  assert.equal(notOwnArtwork(votes, "poster", "/c.jpg"), "/c.jpg");
  assert.equal(notOwnArtwork(votes, "background", "/c.jpg"), "/c.jpg");
  assert.equal(notOwnArtwork(votes, "poster", null), null);
});
