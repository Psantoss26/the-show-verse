"use client";

import { useEffect, useState } from "react";

// Disponibilidad en el servidor Plex del usuario para las páginas de temporada
// y episodio (la ficha de la serie/película la sigue cargando DetailsClient con
// su propio estado restaurable). Devuelve la plataforma lista para la fila de
// iconos, con el mismo formato que DetailsClient (`isPlex` + `url` objeto), o
// null mientras carga o si no está en el servidor.

const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function plexCacheKey({ tmdbId, season, episode }) {
  const parts = [`plex-v13:tv:${tmdbId}`];
  if (season != null) parts.push(`s${season}`);
  if (season != null && episode != null) parts.push(`e${episode}`);
  return parts.join(":");
}

export function plexQuery({ title, tmdbId, year, imdbId, season, episode }) {
  const params = new URLSearchParams({ title, type: "tv", tmdbId: String(tmdbId) });
  if (Number(year) > 0) params.set("year", String(year));
  if (imdbId) params.set("imdbId", imdbId);
  if (season != null) {
    params.set("season", String(season));
    if (episode != null) params.set("episode", String(episode));
  }
  return params.toString();
}

// Solo la ficha web del servidor y el enlace HTTPS de watch.plex.tv: el campo
// heredado `slug` apunta a la serie, y getPlexLink lo usaría como reserva
// llevando a la serie en vez de a la temporada o el episodio.
export function plexProviderFromResponse(result) {
  if (!result?.available) return null;
  const web = result.plexUrl || null;
  const universal = result.plexUniversalUrl || null;
  if (!web && !universal) return null;
  return {
    provider_id: "plex",
    provider_name: "Plex",
    logo_path: "/logo-Plex.png",
    url: { web, universal },
    isPlex: true,
  };
}

function readCache(key) {
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return undefined;
    const { provider, timestamp } = JSON.parse(raw);
    if (Date.now() - Number(timestamp || 0) >= CACHE_TTL_MS) return undefined;
    return provider || null;
  } catch {
    return undefined;
  }
}

function writeCache(key, provider) {
  try {
    window.sessionStorage.setItem(key, JSON.stringify({ provider, timestamp: Date.now() }));
  } catch {}
}

export default function usePlexProvider({ title, tmdbId, year, imdbId, season, episode }) {
  const [state, setState] = useState({ key: null, provider: null });
  const ready = Boolean(title && tmdbId);
  const key = ready ? plexCacheKey({ tmdbId, season, episode }) : null;
  const query = ready ? plexQuery({ title, tmdbId, year, imdbId, season, episode }) : null;

  useEffect(() => {
    if (!key) return;
    const cached = readCache(key);
    if (cached !== undefined) {
      setState({ key, provider: cached });
      return;
    }
    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch(`/api/plex?${query}`, { signal: controller.signal });
        if (!res.ok) return;
        const provider = plexProviderFromResponse(await res.json().catch(() => null));
        writeCache(key, provider);
        setState({ key, provider });
      } catch (error) {
        if (error?.name !== "AbortError") {
          console.warn("No se pudo comprobar Plex:", error);
        }
      }
    })();
    return () => controller.abort();
  }, [key, query]);

  // Al cambiar de temporada/episodio no se arrastra el Plex del anterior.
  return state.key === key ? state.provider : null;
}
