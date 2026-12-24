import { tr } from "../language/activeLanguage.js";

// Me gusta en la actividad (perfil, resumen lateral y feed social). El backend
// (getUserActivity) los entrega como tres tipos:
//   - like_review      reseña de una ficha (tmdbId/mediaType del título, autor y fragmento)
//   - like_list        lista de la comunidad (listId, name, listOwner)
//   - like_collection  colección de TMDb (collectionId, name)
//   - like_actor       persona de TMDb: actor, actriz, dirección… (personId, name)
// Para filtrar y agrupar, los cuatro son una sola acción: "like".
//
// Los seguimientos comparten estas mismas piezas (enlace, nombre y verbo),
// porque también apuntan a algo que no es un título: otra cuenta.
//   - follow    la cuenta empezó a seguir a `targetUser`
//   - follower  `targetUser` empezó a seguir a la cuenta
// Para filtrar y agrupar son la acción "follow".

export const LIKE_ACTIVITY_TYPES = Object.freeze(["like_review", "like_list", "like_collection", "like_actor"]);
export const FOLLOW_ACTIVITY_TYPES = Object.freeze(["follow", "follower"]);

export function isLikeActivity(item) {
  return LIKE_ACTIVITY_TYPES.includes(item?.type);
}

export function isFollowActivity(item) {
  return FOLLOW_ACTIVITY_TYPES.includes(item?.type);
}

/** ¿Se pinta con likeTargetHref/likeTargetName/likeVerb? Me gusta y seguimientos. */
export function hasTargetActivity(item) {
  return isLikeActivity(item) || isFollowActivity(item);
}

/**
 * Acción de un evento para filtrar y agrupar: los elementos añadidos a una
 * lista cuentan como "list" y todos los me gusta como "like".
 */
export function activityActionKey(item) {
  if (item?.type === "list_item") return "list";
  if (isLikeActivity(item)) return "like";
  if (isFollowActivity(item)) return "follow";
  return item?.type;
}

/** Página de la lista o colección con me gusta (las reseñas van a su ficha). */
export function likeTargetHref(item) {
  if (isFollowActivity(item)) {
    return item.targetUser?.username ? `/u/${encodeURIComponent(item.targetUser.username)}` : null;
  }
  if (item?.type === "like_list" && item.listId) {
    return `/lists/community/${encodeURIComponent(String(item.listId))}`;
  }
  const collectionId = Number(item?.collectionId);
  if (item?.type === "like_collection" && Number.isInteger(collectionId) && collectionId > 0) {
    return `/lists/collection/${collectionId}`;
  }
  const personId = Number(item?.personId);
  if (item?.type === "like_actor" && Number.isInteger(personId) && personId > 0) {
    return `/details/person/${personId}`;
  }
  return null;
}

/** Nombre de lo que tiene el me gusta, para mostrarlo y buscarlo. */
export function likeTargetName(item) {
  if (item?.type === "like_list") return item.name || tr("Lista sin título");
  // Título completo, como lo da TMDb ("Dune - Colección"); si el nombre no
  // lo dice, se añade "Colección" detrás para que se sepa qué es.
  if (item?.type === "like_collection") {
    const name = String(item.name || "").trim();
    if (!name) return tr("Colección");
    return /(colecci[oó]n|collection)\s*$/i.test(name) ? name : tr("{name} - Colección", { name });
  }
  if (item?.type === "like_actor") return item.name || tr("una persona");
  if (isFollowActivity(item)) return item.targetUser?.displayName || item.targetUser?.username || tr("un usuario");
  return item?.title || "";
}

/** Autor de la reseña o de la lista: { name, href } o null. */
export function likeAuthor(item) {
  const person = item?.type === "like_review" ? item.reviewAuthor : item?.type === "like_list" ? item.listOwner : null;
  const name = person?.name || person?.username;
  if (!name) return null;
  return { name, href: person?.username ? `/u/${encodeURIComponent(person.username)}` : null };
}

const LIKE_VERBS = {
  third: {
    get like_review() { return tr("ha dado me gusta a una reseña de"); },
    get like_list() { return tr("ha dado me gusta a la lista"); },
    get like_collection() { return tr("ha dado me gusta a"); },
    // Neutro: vale para actores, actrices, directores… («a Brad Pitt»).
    get like_actor() { return tr("ha dado me gusta a"); },
    get follow() { return tr("ha empezado a seguir a"); },
    get follower() { return tr("tiene un nuevo seguidor:"); },
  },
  first: {
    get like_review() { return tr("Has dado me gusta a una reseña de"); },
    get like_list() { return tr("Has dado me gusta a la lista"); },
    get like_collection() { return tr("Has dado me gusta a"); },
    get like_actor() { return tr("Has dado me gusta a"); },
    get follow() { return tr("Has empezado a seguir a"); },
    get follower() { return tr("Tienes un nuevo seguidor:"); },
  },
};

/** Verbo del me gusta o del seguimiento: en tercera persona ("ha dado…") o en primera ("Has dado…"). */
export function likeVerb(item, { firstPerson = false } = {}) {
  return LIKE_VERBS[firstPerson ? "first" : "third"][item?.type] || null;
}

/**
 * Me gusta y títulos añadidos a una lista, pintados como las filas de títulos
 * (visto, nota, favorito…): arriba el nombre de lo que se tocó y debajo el
 * icono de la acción con un detalle corto. Devuelve null para el resto.
 *   - marks   marcas de `ActivityMarksLine` (icono de la acción)
 *   - detail  texto tras el icono: la lista en la que se añadió, o «Lista de» /
 *             «Reseña de» delante de `author`
 *   - author  { name, href } del dueño de la lista o reseña, o null
 *   - quote   el fragmento de la reseña con me gusta, para `ReviewQuote`
 */
export function targetActivitySummary(item) {
  if (item?.type === "list_item") {
    return {
      marks: [{ id: "list", label: tr("Añadido a una lista") }],
      detail: item.listName || null,
      author: null,
      quote: null,
    };
  }
  if (!isLikeActivity(item)) return null;
  const isReview = item.type === "like_review";
  const author = likeAuthor(item);
  return {
    marks: [{ id: isReview ? "like_review" : "like", label: tr("Me gusta") }],
    detail: author ? (isReview ? tr("Reseña de") : tr("Lista de")) : null,
    author,
    quote: isReview && item.excerpt ? { body: item.excerpt, spoiler: false } : null,
  };
}
