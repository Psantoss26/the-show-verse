// Textos de las listas colaborativas. Quién puede hacer qué lo decide el
// backend (`role`, `canAddItems` y `canRemove` de cada título).

/** Nombre visible de un participante. */
export function personName(person) {
  return person?.displayName || person?.username || "Alguien";
}

/**
 * Línea que resume la colaboración en el detalle de la lista: con quién la
 * comparte su dueño o de quién es. Null si no hay nada que enseñar.
 */
export function collaborationSummary(list) {
  if (!list?.isCollaborative) return null;
  if (list.role === "collaborator") return `Lista de ${personName(list.owner)}`;
  if (list.role !== "owner") return null;

  const people = list.collaborators || [];
  const [first, ...rest] = people.filter((person) => person.status === "accepted");
  if (!first) {
    if (!people.length) return "Aún no has invitado a nadie";
    return people.length === 1 ? "Invitación pendiente" : `${people.length} invitaciones pendientes`;
  }
  if (!rest.length) return `Colaboras con ${personName(first)}`;
  return rest.length === 1
    ? `Colaboras con ${personName(first)} y ${personName(rest[0])}`
    : `Colaboras con ${personName(first)} y ${rest.length} personas más`;
}

/** Etiqueta de la tarjeta en /lists: el dueño si es ajena; null si no es colaborativa. */
export function cardCollaborationLabel(list) {
  if (!list?.isCollaborative) return null;
  return list.owner ? `Lista de ${personName(list.owner)}` : "Colaborativa";
}
