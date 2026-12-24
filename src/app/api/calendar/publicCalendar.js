import { clientIpHeaders } from "@/lib/backend/server";
import { LANGUAGE_COOKIE, backendLanguageHeaders, resolveContentLanguage } from "@/lib/language/contentLanguage";

/**
 * Base pública del calendario en el idioma de quien mira. Va siempre sin token:
 * la respuesta en español se guarda en caché pública. La URL es la misma en los
 * dos idiomas, así que la inglesa no se comparte.
 */
export async function fetchPublicCalendar(request, url) {
  const res = await fetch(url, {
    headers: {
      Accept: "application/json",
      ...clientIpHeaders(request),
      ...backendLanguageHeaders(request),
    },
    cache: "no-store",
  });
  const { lang } = resolveContentLanguage({ lang: request.cookies.get(LANGUAGE_COOKIE)?.value });
  return {
    ok: res.ok,
    json: await res.json().catch(() => null),
    cacheControl: lang === "en" ? "private, no-store" : "public, max-age=300",
  };
}
