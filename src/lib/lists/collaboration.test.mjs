import assert from "node:assert/strict";
import test from "node:test";

import { cardCollaborationLabel, collaborationSummary, personName } from "./collaboration.js";

const ana = { id: "1", username: "ana", displayName: "Ana" };
const luis = { id: "2", username: "luis", displayName: null, status: "accepted" };
const eva = { id: "3", username: "eva", displayName: "Eva", status: "accepted" };
const leo = { id: "4", username: "leo", displayName: "Leo", status: "pending" };

test("el nombre cae al usuario y, sin persona, a «Alguien»", () => {
  assert.equal(personName(ana), "Ana");
  assert.equal(personName(luis), "luis");
  assert.equal(personName(null), "Alguien");
});

test("al dueño le dice con quién la comparte, sin contar las invitaciones", () => {
  const base = { role: "owner", isCollaborative: true, owner: ana };
  assert.equal(collaborationSummary({ ...base, collaborators: [luis, leo] }), "Colaboras con luis");
  assert.equal(collaborationSummary({ ...base, collaborators: [luis, eva] }), "Colaboras con luis y Eva");
  assert.equal(
    collaborationSummary({ ...base, collaborators: [luis, eva, { ...eva, id: "5" }] }),
    "Colaboras con luis y 2 personas más",
  );
  assert.equal(collaborationSummary({ ...base, collaborators: [leo] }), "Invitación pendiente");
  assert.equal(collaborationSummary({ ...base, collaborators: [] }), "Aún no has invitado a nadie");
});

test("al colaborador le dice de quién es", () => {
  assert.equal(
    collaborationSummary({ role: "collaborator", isCollaborative: true, owner: ana, collaborators: [luis] }),
    "Lista de Ana",
  );
});

test("no enseña nada en una lista normal ni a quien solo la mira", () => {
  assert.equal(collaborationSummary({ role: "owner", isCollaborative: false, collaborators: [] }), null);
  assert.equal(collaborationSummary({ role: "viewer", isCollaborative: true, owner: ana }), null);
  assert.equal(collaborationSummary(null), null);
});

test('la tarjeta dice de quién es una lista ajena y cuál de las propias es colaborativa', () => {
  assert.equal(cardCollaborationLabel({ isCollaborative: true, owner: { username: 'ana' } }), 'Lista de ana');
  assert.equal(cardCollaborationLabel({ isCollaborative: true, owner: null }), 'Colaborativa');
  assert.equal(cardCollaborationLabel({ isCollaborative: false, owner: null }), null);
  assert.equal(cardCollaborationLabel(undefined), null);
});
