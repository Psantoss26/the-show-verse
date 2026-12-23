// Busca un título en el servidor Plex. Su biblioteca suele estar en español:
// con la web en inglés, si no aparece por el título inglés se prueba el español.
export async function findPlexItem({ title, lang, search, spanishTitle }) {
  const item = await search(title);
  if (item || lang !== "en") return item;
  const other = await spanishTitle().catch(() => null);
  return other && other.toLowerCase() !== title.toLowerCase() ? search(other) : null;
}
