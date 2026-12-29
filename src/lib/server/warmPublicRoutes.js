// Rutas públicas caras de montar en frío. El catálogo de colecciones son más de
// doscientas peticiones a TMDb: sin esto, la primera visita a /lists tras cada
// despliegue las esperaba. Las URL son las que pide el cliente (ListsClient).
export const WARM_PATHS = [
  "/api/tmdb/collections/featured?v=6&lang=es",
  "/api/tmdb/collections/featured?v=6&lang=en",
];

const RETRY_MS = 5_000;
const MAX_ATTEMPTS = 6;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Pide cada ruta al propio servidor, de una en una y sin bloquear el arranque.
 * Se repite mientras no responda (aún no escucha) o la respuesta salga
 * incompleta (`no-store`: faltaba algo de TMDb).
 */
export async function warmPublicRoutes({
  origin = `http://127.0.0.1:${process.env.PORT || 3000}`,
  paths = WARM_PATHS,
  fetchImpl = fetch,
  sleep = wait,
} = {}) {
  for (const path of paths) {
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      await sleep(RETRY_MS);
      try {
        const res = await fetchImpl(`${origin}${path}`, {
          cache: "no-store",
          signal: AbortSignal.timeout(120_000),
        });
        await res.arrayBuffer();
        if (res.ok && !/no-store/.test(res.headers.get("cache-control") || "")) break;
      } catch {
        // El servidor aún no escucha o TMDb no responde: siguiente intento.
      }
    }
  }
}
