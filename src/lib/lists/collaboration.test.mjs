import assert from "node:assert/strict";
import test from "node:test";

import {
  addedCountLabel,
  cardCollaborationLabel,
  collaborationActionLabel,
  personName,
  splitCollaborators,
} from "./collaboration.js";

const ana = { id: "1", username: "ana", displayName: "Ana" };
const luis = { id: "2", username: "luis", displayName: null, status: "accepted" };
const eva = { id: "3", username: "eva", displayName: "Eva", status: "accepted" };
const leo = { id: "4", username: "leo", displayName: "Leo", status: "pending" };

test("el nombre cae al usuario y, sin persona, a «Alguien»", () => {
  assert.equal(personName(ana), "Ana");
  assert.equal(personName(luis), "luis");
  assert.equal(personName(null), "Alguien");
});

test("el botón de colaboradores solo sale a quien participa en una lista colaborativa", () => {
  assert.equal(collaborationActionLabel({ role: "owner", isCollaborative: true }), "Colaboradores");
  assert.equal(collaborationActionLabel({ role: "collaborator", isCollaborative: true }), "Colaboradores");
  assert.equal(collaborationActionLabel({ role: "owner", isCollaborative: false }), null);
  assert.equal(collaborationActionLabel({ role: "viewer", isCollaborative: true }), null);
  assert.equal(collaborationActionLabel(null), null);
});

test("a quien está invitado el botón le lleva a su invitación", () => {
  assert.equal(collaborationActionLabel({ role: "invited", isCollaborative: true }), "Invitación a colaborar");
});

test("separa los colaboradores aceptados de las invitaciones pendientes", () => {
  assert.deepEqual(splitCollaborators([leo, luis, eva]), { accepted: [luis, eva], pending: [leo] });
  assert.deepEqual(splitCollaborators(undefined), { accepted: [], pending: [] });
});

test("cuenta los títulos que añadió cada persona", () => {
  const items = [{ addedByUser: ana }, { addedByUser: luis }, { addedByUser: ana }, { addedByUser: null }];
  assert.equal(addedCountLabel(items, "1"), "2 títulos");
  assert.equal(addedCountLabel(items, "2"), "1 título");
  assert.equal(addedCountLabel(items, "3"), "Sin títulos añadidos");
  assert.equal(addedCountLabel(undefined, "3"), "Sin títulos añadidos");
});

test('la tarjeta dice de quién es una lista ajena y cuál de las propias es colaborativa', () => {
  assert.equal(cardCollaborationLabel({ isCollaborative: true, owner: { username: 'ana' } }), 'Lista de ana');
  assert.equal(cardCollaborationLabel({ isCollaborative: true, owner: null }), 'Colaborativa');
  assert.equal(cardCollaborationLabel({ isCollaborative: false, owner: null }), null);
  assert.equal(cardCollaborationLabel(undefined), null);
});
