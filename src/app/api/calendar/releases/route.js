// Estrenos de cine de la página "Calendario" en una ventana de fechas: los de
// España más esperados y, con sesión, las pendientes y favoritas del usuario.
import { NextResponse } from "next/server";
import { backendFetchJson, hasBackendCredentials, setBackendAuthCookies } from "@/lib/backend/server";
import { getCalendarReleases } from "@/lib/calendar/releases.server";
import { LANGUAGE_COOKIE, resolveContentLanguage } from "@/lib/language/contentLanguage";
import { createReleasesHandler } from "./handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const handle = createReleasesHandler({
  getReleases: getCalendarReleases,
  hasCredentials: hasBackendCredentials,
  fetchBackend: backendFetchJson,
  readLanguage: (request) =>
    resolveContentLanguage({ lang: request.cookies.get(LANGUAGE_COOKIE)?.value }).tmdb,
});

export async function GET(request) {
  const { status, body, backend } = await handle(request);
  const response = NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
  if (backend) {
    setBackendAuthCookies(response, backend, { secure: request.nextUrl.protocol === "https:" });
  }
  return response;
}
