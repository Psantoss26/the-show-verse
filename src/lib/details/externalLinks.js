// src/lib/details/externalLinks.js
// Enlaces externos de la ficha (web oficial, JustWatch, Letterboxd,
// SeriesGraph, FilmAffinity, Instagram): cálculos puros. El hook que los
// resuelve contra la API vive en src/components/details/hooks/useExternalLinks.js.

import { slugifyForSeriesGraph } from "./formatters.js";
import { withTitleExternalLinks } from "./titleExternalLinks.js";
import { tr } from "../language/activeLanguage.js";

// Añade https:// a una URL sin protocolo; vacía → null.
export function normalizeUrl(u) {
  if (!u) return null;
  const s = String(u).trim();
  if (!s) return null;
  return s.startsWith("http://") || s.startsWith("https://") ? s : `https://${s}`;
}

export function seriesGraphUrl(type, data) {
  if (type !== "tv" || !data?.id || !(data.name || data.original_name)) return null;
  return `https://seriesgraph.com/show/${data.id}-${slugifyForSeriesGraph(
    data.original_name || data.name,
  )}`;
}

// Letterboxd solo para películas: por IMDb si lo hay, si no búsqueda.
export function letterboxdUrl({ isMovie, title, imdbId }) {
  if (!isMovie || !title) return null;
  return imdbId
    ? `https://letterboxd.com/imdb/${encodeURIComponent(imdbId)}/`
    : `https://letterboxd.com/search/${encodeURIComponent(title)}/`;
}

export function justwatchCacheKey(endpointType, id, yearIso) {
  return `showverse:jw:${endpointType}:${id}:${(yearIso || "").trim()}`;
}

// Consulta para /api/links/justwatch: el enlace "ver ahora" (si no es de
// TMDb) es más fiable que buscar por título.
export function justwatchQuery({ title, yearIso, watchLink, country = "es" }) {
  const qs = new URLSearchParams();
  qs.set("country", country);
  if (yearIso) qs.set("year", yearIso);
  const watchnow =
    watchLink && typeof watchLink === "string" && !watchLink.includes("themoviedb.org")
      ? watchLink
      : null;
  if (watchnow) qs.set("watchnow", watchnow);
  else qs.set("title", title);
  return qs.toString();
}

export function letterboxdQuery({ imdbId, title }) {
  const qs = new URLSearchParams();
  if (imdbId) qs.set("imdb", imdbId);
  else if (title) qs.set("title", title);
  return qs.toString();
}

// Lista de enlaces en el orden en que se enseñan. Las fuentes de puntuación
// (IMDb, TMDb, Trakt, RT, Metacritic, Letterboxd) se ajustan después a lo que
// enseña el marcador; Wikipedia la añaden quienes pintan los enlaces.
export function buildExternalLinks({
  officialSiteUrl,
  justwatchHref,
  isMovie,
  letterboxdHref,
  type,
  seriesGraphHref,
  filmAffinitySearchUrl,
  instagramId,
}) {
  const items = [];
  if (officialSiteUrl)
    items.push({ id: "web", label: tr("Web oficial"), icon: "/logo-Web.png", href: officialSiteUrl });
  if (justwatchHref)
    items.push({ id: "jw", label: "JustWatch", icon: "/logo-JustWatch.png", href: justwatchHref });
  if (isMovie && letterboxdHref)
    items.push({ id: "lb", label: "Letterboxd", icon: "/logo-Letterboxd.png", href: letterboxdHref });
  if (type === "tv" && seriesGraphHref)
    items.push({ id: "sg", label: tr("SeriesGraph"), icon: "/logoseriesgraph.png", href: seriesGraphHref });
  items.push({
    id: "fa",
    label: "FilmAffinity",
    icon: "/logoFilmaffinity.png",
    href: filmAffinitySearchUrl,
  });
  return withTitleExternalLinks(items, { instagramId });
}
