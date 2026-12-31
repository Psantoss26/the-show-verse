const DAY = /^\d{4}-\d{2}-\d{2}$/;
// La vista por años pide 24 meses: lo que pase de ahí no viene del Calendario.
const MAX_DAYS = 740;

function readWindow(searchParams) {
  const start = searchParams.get("start") || "";
  const end = searchParams.get("end") || "";
  if (!DAY.test(start) || !DAY.test(end)) return null;
  const days = (Date.parse(end) - Date.parse(start)) / 86_400_000;
  return days >= 0 && days <= MAX_DAYS ? { start, end } : null;
}

/** Lógica de la ruta sin Next: `{ status, body, backend }`. */
export function createReleasesHandler({ getReleases, hasCredentials, fetchBackend, readLanguage }) {
  return async function handle(request) {
    const range = readWindow(request.nextUrl.searchParams);
    if (!range) return { status: 400, body: { error: "Rango de fechas no válido" }, backend: null };

    let backend = null;
    try {
      const items = await getReleases({
        ...range,
        language: readLanguage(request),
        fetchBackend: hasCredentials(request)
          ? async (path) => {
              const result = await fetchBackend(request, path);
              // Si ha renovado la sesión, hay que devolver las cookies nuevas.
              if (result?.refreshedTokens) backend = result;
              return result;
            }
          : undefined,
      });
      return { status: 200, body: { items }, backend };
    } catch {
      return { status: 502, body: { error: "Estrenos no disponibles" }, backend };
    }
  };
}
