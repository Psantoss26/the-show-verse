// Copias locales con títulos, sinopsis o portadas ya resueltos en un idioma.
// Sesión, ajustes de vista y cambios pendientes de enviar NO van aquí.
const LANGUAGE_CACHE_PREFIXES = [
  "showverse:omdb:",
  "showverse:trakt:comments:",
  "showverse:trakt:lists:",
  "showverse:trakt:status:",
  "showverse:trakt:showWatched:",
  "showverse:jw:",
  "showverse:movie:",
  "showverse:tv:",
  "showverse:lists:preview:",
  "showverse:lists:index:",
  "showverse:lists:featured-collections:",
  "showverse:list-details:",
  "showverse:dashboard:",
  "showverse:watch-providers:",
  "showverse:plex-library-index:",
  "showverse:plex-library:",
  "showverse:favorites:items:",
  "showverse:favorites:image-choices:",
  "showverse:watchlist:items:",
  "showverse:watchlist:image-choices:",
  "showverse:history:items:",
  "showverse:inprogress:items:",
  "showverse:showverse:in-progress:",
  "showverse:showverse:completed:",
  "showverse:continue-watching:page:",
  "showverse:continue-watching:image-choices:",
  "showverse:profile:data:",
  "showverse:profile:stats:",
  "showverse:profile:snapshot:",
  "showverse:profile:section-snapshot:",
  "showverse:profile:neural:",
  "showverse:neural:v1:",
  "showverse:today:last:",
  "showverse:titleNames:",
  "showverse:preview-trailer:",
  "showverse:user-details-sequence:",
  // La copia sin conexión se borra con el idioma: que se vuelva a preparar.
  "showverse:offline:prepared:",
  "showverse:offline:run:",
];

export function clearLanguageCaches(storages) {
  for (const storage of storages) {
    const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i));
    for (const key of keys) {
      if (key && LANGUAGE_CACHE_PREFIXES.some((prefix) => key.startsWith(prefix))) storage.removeItem(key);
    }
  }
}
