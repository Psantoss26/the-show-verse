// Imágenes de compartir descargables por URL.
//
// El WebView de Android no descarga URLs `blob:`; su gestor de descargas solo
// entiende una dirección http, que pide él mismo con un GET. Cada imagen
// generada queda aquí un rato con un identificador aleatorio y
// /api/share/export/[id] la sirve como adjunto.
//
// En `globalThis`: Next empaqueta cada ruta por separado y la que genera la
// imagen no compartiría el Map con la que la sirve.
const MAX = 24;
const TTL = 10 * 60_000;

function store() {
  globalThis.__tsvShareDownloads ??= new Map();
  return globalThis.__tsvShareDownloads;
}

/** Guarda `{ body, type }` y devuelve su identificador (el mismo si ya estaba). */
export function registerImageDownload(result, now = Date.now()) {
  const map = store();
  let id = null;
  for (const [key, entry] of map) {
    if (entry.result === result) id = key;
    if (entry.result === result || entry.expires <= now) map.delete(key);
  }
  id ||= crypto.randomUUID();
  map.set(id, { result, expires: now + TTL });
  while (map.size > MAX) map.delete(map.keys().next().value);
  return id;
}

export function findImageDownload(id, now = Date.now()) {
  const entry = store().get(id);
  return entry && entry.expires > now ? entry.result : null;
}

/** Nombre seguro para `Content-Disposition`, con la extensión del tipo real. */
export function imageDownloadName(name, type) {
  const base = String(name || "")
    .replace(/\.[A-Za-z0-9]+$/, "")
    .replace(/[^A-Za-z0-9._-]/g, "")
    .slice(0, 80);
  return `${base || "the-show-verse"}.${type === "image/jpeg" ? "jpg" : "png"}`;
}
