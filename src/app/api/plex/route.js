// src/app/api/plex/route.js
import { NextResponse } from "next/server";
import { getPlexAccessToken, getActivePlexServer } from "@/lib/plex/auth";
import { getUserPlexToken } from "@/lib/plex/userAuth";
import { findPlexItem } from "@/lib/plex/findByTitle";
import { getDetails } from "@/lib/api/tmdb";
import { readRequestLanguage } from "@/lib/language/language.server";
import { buildPlexWatchUrl } from "@/lib/streaming/plexLinks";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/plex
 *
 * Query params:
 * - title: string (required)
 * - type: 'movie' | 'tv' (required)
 * - year: number (optional)
 * - imdbId: string (optional, e.g. tt1234567)
 * - tmdbId: string|number (optional)
 * - season: number (optional, solo series): enlaza a esa temporada
 * - episode: number (optional, requiere season): enlaza a ese episodio
 *
 * Con season/episode solo hay `available: true` si esa temporada o ese
 * episodio están en el servidor; los enlaces abren su ficha, no la de la serie.
 */
function parseIndex(raw) {
  if (raw == null || raw === "") return null;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 ? n : null;
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);

    const title = searchParams.get("title");
    const type = searchParams.get("type") || "movie";
    const year = searchParams.get("year")
      ? parseInt(searchParams.get("year"), 10)
      : null;

    const imdbId = searchParams.get("imdbId"); // e.g. tt1234567
    const tmdbId = searchParams.get("tmdbId"); // e.g. 550
    const season = type === "tv" ? parseIndex(searchParams.get("season")) : null;
    const episode = season != null ? parseIndex(searchParams.get("episode")) : null;

    if (!title) {
      return NextResponse.json(
        { error: "Title parameter is required" },
        { status: 400 },
      );
    }

    if (!["movie", "tv"].includes(type)) {
      return NextResponse.json(
        { error: 'Type must be either "movie" or "tv"' },
        { status: 400 },
      );
    }

    // Prioriza el token del usuario conectado (flujo PIN por usuario); si no,
    // cae al token global de la app (PLEX_TOKEN), si está configurado.
    const plexToken = getUserPlexToken(request) || (await getPlexAccessToken());

    if (!plexToken) {
      console.warn(
        "Plex no conectado. Conéctalo por usuario (PIN) o define PLEX_TOKEN como fallback.",
      );
      return NextResponse.json({
        available: false,
        plexUrl: null,
        message: "Plex no configurado",
      });
    }

    const activeServer = await getActivePlexServer(plexToken);

    if (!activeServer) {
      console.warn("[Plex] No active Plex server found/reachable");
      return NextResponse.json({
        available: false,
        plexUrl: null,
        message: "No se pudo conectar con el servidor Plex.",
      });
    }

    const activePlexUrl = activeServer.baseUrl;
    const machineIdentifier = activeServer.machineIdentifier;

    // Helper: intenta conseguir slug (para watch.plex.tv) vía metadata.provider.plex.tv
    async function getPlexSlug({ imdbId, tmdbId, type }) {
      const metadataType = type === "movie" ? 1 : 2; // 1 movie, 2 show
      const guid = imdbId
        ? `imdb://${imdbId}`
        : tmdbId
          ? `tmdb://${tmdbId}`
          : null;

      if (!guid) return null;

      const url = `https://metadata.provider.plex.tv/library/metadata/matches?guid=${encodeURIComponent(
        guid,
      )}&type=${metadataType}&X-Plex-Token=${encodeURIComponent(plexToken)}`;

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3000); // 3s timeout

      const res = await fetch(url, {
        headers: { Accept: "application/json" },
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!res.ok) return null;

      const data = await res.json();
      const slug = data?.MediaContainer?.Metadata?.[0]?.slug;
      return typeof slug === "string" && slug.trim() ? slug.trim() : null;
    }

    async function fetchWithTimeout(url, opts = {}, timeoutMs = 3000) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
      try {
        return await fetch(url, {
          ...opts,
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timeoutId);
      }
    }

    function extractMachineIdentifier(raw) {
      if (!raw) return null;
      const text = String(raw);

      // JSON: {"MediaContainer":{"machineIdentifier":"..."}}
      const jsonMatch = text.match(/"machineIdentifier"\s*:\s*"([^"]+)"/i);
      if (jsonMatch?.[1]) return jsonMatch[1];

      // XML: machineIdentifier="..."
      const xmlMatch = text.match(/machineIdentifier="([^"]+)"/i);
      if (xmlMatch?.[1]) return xmlMatch[1];

      return null;
    }

    async function getMachineIdentifier(baseUrl) {
      const paths = ["/identity", "/"];
      try {
        for (const path of paths) {
          const serverInfoUrl = `${baseUrl}${path}?X-Plex-Token=${plexToken}`;
          const serverInfoResponse = await fetchWithTimeout(serverInfoUrl, {
            headers: { Accept: "application/json,application/xml,*/*" },
          });

          if (!serverInfoResponse.ok) continue;

          const bodyText = await serverInfoResponse.text();
          const machineId = extractMachineIdentifier(bodyText);
          if (machineId) return machineId;
        }

        return null;
      } catch {
        return null;
      }
    }

    function pickBestMatch(data, wantedTitle) {
      if (!data?.MediaContainer?.Metadata) return null;

      let bestMatch = null;
      for (const item of data.MediaContainer.Metadata) {
        const itemType =
          item.type === "movie" ? "movie" : item.type === "show" ? "tv" : null;
        if (itemType !== type) continue;

        const itemTitle = item.title?.toLowerCase();
        const searchTitle = wantedTitle.toLowerCase();
        if (itemTitle !== searchTitle && !itemTitle?.includes(searchTitle)) {
          continue;
        }

        if (year && item.year && Math.abs(item.year - year) > 1) continue;

        if (imdbId) {
          const itemGuid = item.guid || "";
          if (
            itemGuid.includes("imdb://") &&
            itemGuid.includes(imdbId.replace("tt", ""))
          ) {
            return item;
          }
        }

        if (!bestMatch) bestMatch = item;
      }

      return bestMatch;
    }

    async function searchPlex(wantedTitle) {
      const searchUrl = `${activePlexUrl}/search?query=${encodeURIComponent(
        wantedTitle,
      )}&X-Plex-Token=${plexToken}`;

      try {
        const response = await fetchWithTimeout(searchUrl, {
          headers: { Accept: "application/json" },
        });
        if (response.ok) return pickBestMatch(await response.json(), wantedTitle);
        console.warn(`[Plex] Search failed on ${activePlexUrl}: ${response.status}`);
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        console.warn(`[Plex] Search error on ${activePlexUrl}: ${msg}`);
      }
      return null;
    }

    const { lang } = await readRequestLanguage();
    const matchedItem = await findPlexItem({
      title,
      lang,
      search: searchPlex,
      spanishTitle: async () => {
        if (!tmdbId) return null;
        const details = await getDetails(type, tmdbId, { language: "es-ES" });
        return details?.title || details?.name || null;
      },
    });

    if (!matchedItem) {
      return NextResponse.json({
        available: false,
        plexUrl: null,
      });
    }

    try {
      const serverMachineId =
        machineIdentifier ||
        matchedItem.machineIdentifier ||
        process.env.PLEX_MACHINE_IDENTIFIER?.trim() ||
        null;

      // metadata key base
      let metadataKey = matchedItem?.ratingKey
        ? `/library/metadata/${matchedItem.ratingKey}`
        : matchedItem?.key || null;

      if (!metadataKey) {
        return NextResponse.json({
          available: false,
          plexUrl: null,
        });
      }

      // Si es serie y viene /children, limpiar para abrir ficha de la serie
      if (type === "tv" && metadataKey.endsWith("/children")) {
        metadataKey = metadataKey.replace("/children", "");
      }

      // Temporada / episodio concretos: se bajan los hijos de la serie y de la
      // temporada buscando su `index`. Si no están en el servidor, no hay Plex.
      let metadataType = type === "movie" ? 1 : 2;
      if (season != null) {
        const findChild = async (parentKey, index) => {
          const res = await fetchWithTimeout(
            `${activePlexUrl}${parentKey}/children?X-Plex-Token=${plexToken}`,
            { headers: { Accept: "application/json" } },
          );
          if (!res.ok) return null;
          const json = await res.json().catch(() => null);
          const child = (json?.MediaContainer?.Metadata || []).find(
            (item) => Number(item?.index) === index,
          );
          return child?.ratingKey ? `/library/metadata/${child.ratingKey}` : null;
        };
        const seasonKey = await findChild(metadataKey, season);
        const targetKey =
          seasonKey && episode != null
            ? await findChild(seasonKey, episode)
            : seasonKey;
        if (!targetKey) {
          return NextResponse.json({ available: false, plexUrl: null });
        }
        metadataKey = targetKey;
        metadataType = episode != null ? 4 : 3;
      }

      const encodedKey = encodeURIComponent(metadataKey);
      const encodedServerMachineId = serverMachineId
        ? encodeURIComponent(serverMachineId)
        : null;
      const serverParam = encodedServerMachineId
        ? `&server=${encodedServerMachineId}`
        : "";

      // Web (desktop)
      const plexWebUrl = serverMachineId
        ? `https://app.plex.tv/desktop/#!/server/${serverMachineId}/details?key=${encodedKey}`
        : `${activePlexUrl}/web/index.html#!/details?key=${encodedKey}`;

      // Raw (unencoded) server param — custom schemes don't always decode %2F
      const serverParamRaw = serverMachineId
        ? `&server=${serverMachineId}`
        : "";

      // Mobile deep links — use RAW metadataKey (with real slashes, not %2F).
      // The Plex app's custom URL-scheme handler may not percent-decode
      // query values, so /library/metadata/... must appear literally.
      const plexMobileUrl = `plex://preplay/?metadataKey=${metadataKey}&metadataType=${metadataType}${serverParamRaw}`;

      const plexMobileAltUrl = `plex://preplay?metadataKey=${metadataKey}&metadataType=${metadataType}${serverParamRaw}`;

      const plexMobileRawUrl = `plex://preplay/?metadataKey=${metadataKey}${serverParamRaw}`;

      const plexPlayUrl = `plex://play/?metadataKey=${metadataKey}${serverParamRaw}`;

      const plexPlayLegacyUrl = `plex://play/?metadataKey=${metadataKey}&metadataType=${metadataType}${serverParamRaw}`;

      const plexPlayRawUrl = `plex://play/?metadataKey=${metadataKey}${serverParamRaw}`;

      // Intent explícito para Android (mejor compatibilidad en algunos navegadores).
      // También usa raw key — el Intent system pasa la URI tal cual a la app.
      const plexAndroidIntentUrl = `intent://preplay?metadataKey=${metadataKey}&metadataType=${metadataType}${serverParamRaw}#Intent;scheme=plex;package=com.plexapp.android;end`;

      const plexAndroidIntentPlayUrl = `intent://play?metadataKey=${metadataKey}&metadataType=${metadataType}${serverParamRaw}#Intent;scheme=plex;package=com.plexapp.android;end`;

      // -------------------------------------------------------------------------
      // Slug-based URLs — EL FORMATO MÁS FIABLE para la ficha de detalles en móvil
      //
      // plex://movie/{slug}  →  Abre la app Plex en la ficha de detalles (igual
      //                          que watch.plex.tv pero en la app nativa).
      // plex://show/{slug}   →  Ídem para series.
      //
      // watch.plex.tv/{type}/{slug} es también un Universal Link:
      //   - En iOS: el SO lo intercepta y abre la app en la ficha correcta.
      //   - En Android: ídem si la app está instalada.
      //   - Si no hay app: carga la web de Plex con los detalles del contenido.
      // -------------------------------------------------------------------------
      let plexUniversalUrl = null;          // https://watch.plex.tv/movie|show/{slug}
      let plexSlugUrl = null;               // plex://movie|show/{slug}  ← deep link nativo
      let plexAndroidSlugIntentUrl = null;  // intent:// para Chrome en Android

      try {
        const slug = await getPlexSlug({ imdbId, tmdbId, type });

        if (slug) {
          const contentType = type === "movie" ? "movie" : "show";

          // Universal Link — web + interceptable por la app en iOS y Android.
          // Con temporada/episodio, la ficha de ese nivel.
          plexUniversalUrl = buildPlexWatchUrl(slug, type, { season, episode });

          // Deep link nativo de la app (formato más moderno y fiable)
          plexSlugUrl = `plex://${contentType}/${slug}`;

          // Android Chrome: intent:// con scheme plex://
          plexAndroidSlugIntentUrl = `intent://${contentType}/${slug}#Intent;scheme=plex;package=com.plexapp.android;end`;
        }
      } catch (e) {
        console.warn("[Plex] Could not resolve watch.plex.tv slug:", e);
      }

      return NextResponse.json(
        {
          available: true,
          plexUrl: plexWebUrl,
          plexMobileUrl,
          plexMobileAltUrl,
          plexMobileRawUrl,
          plexPlayUrl,
          plexPlayLegacyUrl,
          plexPlayRawUrl,
          plexAndroidIntentUrl,
          plexAndroidIntentPlayUrl,
          plexUniversalUrl,
          plexSlugUrl,
          plexAndroidSlugIntentUrl,
          title: matchedItem.title,
          year: matchedItem.year,
          ratingKey: matchedItem.ratingKey,
          thumb: matchedItem.thumb
            ? `${activePlexUrl}${matchedItem.thumb}?X-Plex-Token=${plexToken}`
            : null,
        },
        {
          status: 200,
          headers: {
            "Cache-Control":
              "public, s-maxage=3600, stale-while-revalidate=7200",
          },
        },
      );
    } catch {
      // Silently fail - Plex not available or timeout
      return NextResponse.json({
        available: false,
        plexUrl: null,
      });
    }
  } catch (error) {
    console.error("Error in Plex API:", error);
    return NextResponse.json(
      {
        error: "Failed to check Plex availability",
        available: false,
        plexUrl: null,
      },
      { status: 500 },
    );
  }
}
