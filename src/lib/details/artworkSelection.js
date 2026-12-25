import { localArtworkKey } from "../language/artworkLanguage.js";

// Imágenes elegidas por el usuario en «Portadas y fondos» de la ficha: una por
// tipo, guardadas en este dispositivo y en su cuenta. Cálculos puros que usa
// `useArtworkSelection`.

// Tipos de imagen elegibles, con el nombre que usan la API y la caché de
// preferencias: `backdrop` es la vista previa de DetailModal; `cardBackdrop`,
// el fondo con idioma de la portada en modo backdrop y de las tarjetas;
// `background`, el fondo de la ficha.
export const ARTWORK_KINDS = ["poster", "mobilePoster", "backdrop", "cardBackdrop", "background", "logo"];

// Clave de la copia local, única por tipo de contenido, título e imagen (y por
// idioma de portadas si la imagen lleva texto).
export const artworkStorageKey = (endpointType, id, kind) => localArtworkKey(endpointType, id, kind);

export const artworkStorageKeys = (endpointType, id) =>
  Object.fromEntries(ARTWORK_KINDS.map((kind) => [kind, artworkStorageKey(endpointType, id, kind)]));

// Cambios para la caché de preferencias y la API: todos los tipos, con `null`
// donde no hay selección.
export const artworkChanges = (selection) =>
  ARTWORK_KINDS.map((kind) => ({ kind, filePath: selection?.[kind] || null }));

// La galería llama `preview` a la vista previa, que se guarda como `backdrop`.
export const artworkKindFromGallery = (kind) => (kind === "preview" ? "backdrop" : kind);

// Apunta en `votes` (un Set por tipo) las rutas elegidas: cada una pudo ser el
// voto propio que trae la más votada leída al entrar.
export const recordOwnArtworkVotes = (votes, selection) => {
  for (const kind of ARTWORK_KINDS) {
    const path = selection?.[kind];
    if (path) (votes[kind] ??= new Set()).add(path);
  }
  return votes;
};

// Ruta que vuelve a la base al restablecer: la que ya había, salvo que fuera
// una elegida en esta visita.
export const notOwnArtwork = (votes, kind, path) => (path && !votes?.[kind]?.has(path) ? path : null);
