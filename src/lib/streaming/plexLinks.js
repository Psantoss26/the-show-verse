// Plex accepts watch.plex.tv App Links. Changing their scheme to plex://
// launches the app but does not preserve a supported title destination.
// https://forums.plex.tv/t/android-universal-linking-watch-plex-tv-links/932340
//
// Series admit además la temporada y el episodio en la misma ficha:
// /show/{slug}/season/{n} y /show/{slug}/season/{n}/episode/{m}. El
// assetlinks.json de watch.plex.tv delega "/*" en com.plexapp.android, así que
// la app también abre esas rutas.
function plexIndex(value) {
  const n = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return Number.isInteger(n) && n >= 0 ? n : null;
}

export function buildPlexWatchUrl(slug, type, { season, episode } = {}) {
  if (typeof slug !== "string" || !slug.trim()) return null;
  const isMovie = type === "movie";
  let url = `https://watch.plex.tv/${isMovie ? "movie" : "show"}/${encodeURIComponent(slug.trim())}`;
  const seasonIndex = isMovie ? null : plexIndex(season);
  if (seasonIndex == null) return url;
  url += `/season/${seasonIndex}`;
  const episodeIndex = plexIndex(episode);
  return episodeIndex == null ? url : `${url}/episode/${episodeIndex}`;
}

const WATCH_PATH = /^\/(?:movie\/[^/]+|show\/[^/]+(?:\/season\/\d+(?:\/episode\/\d+)?)?)\/?$/;

function watchUrlFromLinks(links) {
  try {
    const url = new URL(links.universal);
    if (
      url.origin === "https://watch.plex.tv" &&
      WATCH_PATH.test(url.pathname)
    ) return `${url.origin}${url.pathname}`;
  } catch {}

  // Older DetailsClient snapshots contain the slug under this legacy field.
  const match = /^plex:\/\/(movie|show)\/([^/?#]+)$/.exec(links.slug || "");
  if (match) return `https://watch.plex.tv/${match[1]}/${match[2]}`;
  return null;
}

export function getPlexLink(links) {
  if (!links) return "#";
  if (typeof links === "string") return links;
  const web = links.web || "";
  const watch = watchUrlFromLinks(links);
  // The Android app (phone or tablet, even with a mouse) opens the HTTPS title
  // page in the native Plex app: WebAppActivity targets com.plexapp.android.
  const nativeWrapper = typeof window !== "undefined" &&
    typeof window.TSVAndroidBridge?.isApp === "function";
  if (nativeWrapper) return watch || web || "#";
  const desktop = typeof window === "undefined" ||
    (typeof window.matchMedia === "function" && window.matchMedia(
      "(min-width: 64rem) and (hover: hover) and (pointer: fine)",
    ).matches);

  if (desktop) return web || watch || "#";
  // Unmatched personal media may have no public Plex title. Keep its exact
  // server details URL rather than sending an unsupported command to the app.
  if (!watch) return web || "#";

  const android = typeof navigator !== "undefined" &&
    /Android/i.test(navigator.userAgent || "");
  if (android) {
    return `intent://${watch.slice("https://".length)}#Intent;scheme=https;package=com.plexapp.android;S.browser_fallback_url=${encodeURIComponent(watch)};end`;
  }
  return watch;
}
