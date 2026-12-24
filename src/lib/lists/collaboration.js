import { tr } from "../language/activeLanguage.js";

// Textos de las listas colaborativas. Quién puede hacer qué lo decide el
// backend (`role`, `canAddItems` y `canRemove` de cada título).

/** Nombre visible de un participante. */
export function personName(person) {
  return person?.displayName || person?.username || tr("Alguien");
}

/**
 * Nombre del botón que abre el modal de colaboración en el detalle de la lista.
 * Null si la lista no es colaborativa o quien mira no participa: no hay botón.
 */
export function collaborationActionLabel(list) {
  if (!list?.isCollaborative) return null;
  if (list.role === "invited") return tr("Invitación a colaborar");
  return list.role === "owner" || list.role === "collaborator" ? tr("Colaboradores") : null;
}

/** Participantes por estado: quienes ya colaboran y quienes no han respondido. */
export function splitCollaborators(people) {
  const all = people || [];
  return {
    accepted: all.filter((person) => person.status === "accepted"),
    pending: all.filter((person) => person.status !== "accepted"),
  };
}

/** Cuántos títulos de la lista añadió una persona. */
export function addedCountLabel(items, userId) {
  const count = (items || []).filter((item) => item?.addedByUser?.id === userId).length;
  if (!count) return tr("Sin títulos añadidos");
  return count === 1 ? tr("1 título") : tr("{n} títulos", { n: count });
}

/** Etiqueta de la tarjeta en /lists: el dueño si es ajena; null si no es colaborativa. */
export function cardCollaborationLabel(list) {
  if (!list?.isCollaborative) return null;
  return list.owner ? tr("Lista de {value}", { value: personName(list.owner) }) : tr("Colaborativa");
}
