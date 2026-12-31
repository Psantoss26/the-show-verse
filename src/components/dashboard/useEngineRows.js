"use client";
// Hook + conversor compartidos para las filas de la engine de dashboards.
// Cada dashboard (Inicio/Películas/Series) obtiene aquí sus filas genéricas +
// recomendaciones (ya deduplicadas y rotadas por el backend) y las pinta con
// SU propio componente de fila nativo.
import { useAuth } from "@/context/AuthContext";
import {
  engineRowsLanguage,
  engineRowsPath,
  takeEarlyEngineResponse,
} from "@/lib/dashboard/earlyEngineRows";
import { readClientLanguage } from "@/lib/language/languageCookiesClient";
import {
  getMyPlatformsRevision,
  subscribeMyPlatformsRevision,
} from "@/lib/streaming/myPlatformsRevision";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";

const ENGINE_ROWS_CACHE_TTL_MS = 5 * 60 * 1000; // "fresco" en memoria (dedup en sesión)
// Caducidad larga del cache PERSISTENTE: sirve de fallback OFFLINE (NAS apagado). Se
// revalida siempre en segundo plano, así que servir algo viejo es stale-while-
// revalidate correcto; si hay red, se reemplaza al instante.
const ENGINE_ROWS_HARD_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const ENGINE_ROWS_CACHE_PREFIX = "showverse:dashboard:engine:v5:";
const memoryCache = new Map();
const inFlight = new Map();

// Convierte el "card" de la engine a la forma TMDb que esperan las tarjetas de
// los dashboards (id, media_type, poster_path, etc.).
export function toTmdbShape(card) {
  if (!card || card.tmdbId == null) return null;
  const year = card.year || null;
  const dateStr = year ? `${year}-01-01` : undefined;
  const isTv = card.mediaType === "tv";
  return {
    id: card.tmdbId,
    media_type: card.mediaType,
    title: card.title,
    name: card.title,
    original_title: card.title,
    original_name: card.title,
    logo_path: card.logoPath || card.logo_path || null,
    poster_path: card.posterPath || null,
    backdrop_path: card.backdropPath || null,
    vote_average: typeof card.voteAverage === "number" ? card.voteAverage : 0,
    vote_count: Number(card.voteCount) || 0,
    original_language: card.originalLanguage || null,
    origin_country: Array.isArray(card.originCountry) ? card.originCountry : [],
    genre_ids: Array.isArray(card.genreIds) ? card.genreIds : [],
    popularity: card.popularity || 0,
    release_date: isTv ? undefined : card.releaseDate || dateStr,
    first_air_date: isTv ? card.releaseDate || dateStr : undefined,
  };
}

export function mapRows(json) {
  if (!json || !Array.isArray(json.rows)) return [];
  return json.rows
    .map((row) => {
      const seen = new Set();
      const items = (Array.isArray(row.items) ? row.items : [])
        .map(toTmdbShape)
        .filter((item) => {
          if (!item?.id) return false;
          const key = `${item.media_type}:${item.id}`;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });

      return {
        key: row.key,
        title: row.title,
        reason: row.reason || null,
        mediaType: row.mediaType,
        items,
      };
    })
    .filter((row) => row.items.length > 0);
}

function cacheKey(surface, scope, language) {
  // En español, la clave de siempre: no se pierden las copias ya guardadas.
  return language === "en" ? `${surface}:${scope}:en` : `${surface}:${scope}`;
}

function readMemoryCache(key) {
  const cached = memoryCache.get(key);
  if (!cached) return null;
  if (Date.now() - cached.t > ENGINE_ROWS_CACHE_TTL_MS) {
    memoryCache.delete(key);
    return null;
  }
  return cached;
}

// Cache PERSISTENTE en localStorage (sobrevive a cerrar la app), para que los
// dashboards muestren su última versión con el NAS apagado. Antes era sessionStorage
// + TTL 5 min → se perdía al cerrar la app y no había nada offline.
function readPersistentCache(key) {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(`${ENGINE_ROWS_CACHE_PREFIX}${key}`);
    if (!raw) return null;
    const cached = JSON.parse(raw);
    if (
      !cached ||
      Date.now() - Number(cached.t || 0) > ENGINE_ROWS_HARD_MAX_AGE_MS
    ) {
      window.localStorage.removeItem(`${ENGINE_ROWS_CACHE_PREFIX}${key}`);
      return null;
    }
    return cached;
  } catch {
    return null;
  }
}

function writeCache(key, value) {
  const cached = { ...value, t: Date.now() };
  memoryCache.set(key, cached);

  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      `${ENGINE_ROWS_CACHE_PREFIX}${key}`,
      JSON.stringify(cached),
    );
  } catch {
    // ignore storage quota/private mode
  }
}

function itemIdentity(item) {
  if (!item?.id) return "";
  return `${item.media_type || ""}:${item.id}`;
}

function rowIdentity(row) {
  const ids = (Array.isArray(row?.items) ? row.items : [])
    .map(itemIdentity)
    .join(",");
  return `${row?.key || ""}:${row?.title || ""}:${ids}`;
}

function rowsIdentity(rows) {
  return (Array.isArray(rows) ? rows : []).map(rowIdentity).join("|");
}

function stabilizeRows(currentRows, nextRows) {
  const current = Array.isArray(currentRows) ? currentRows : [];
  const next = Array.isArray(nextRows) ? nextRows : [];

  if (rowsIdentity(current) === rowsIdentity(next)) return current;

  const currentByIdentity = new Map(
    current.map((row) => [rowIdentity(row), row]),
  );
  let changed = current.length !== next.length;

  const stableRows = next.map((row, index) => {
    const stable = currentByIdentity.get(rowIdentity(row));
    if (stable) return stable;
    if (current[index] !== row) changed = true;
    return row;
  });

  return changed ? stableRows : current;
}

function setRowsStable(setRows, nextRows) {
  setRows((current) => stabilizeRows(current, nextRows));
}

function requestEngineRows(surface, language) {
  return fetch(engineRowsPath(surface, language), {
    cache: "no-store",
    credentials: "include",
    priority: "high",
  });
}

async function fetchEngineRows(surface, scope, key, language, revision) {
  // Una petición lanzada antes de cambiar «Mis plataformas» no vale después.
  const requestKey = `${key}:${revision}`;
  if (inFlight.has(requestKey)) return inFlight.get(requestKey);

  // En la primera carga de Inicio, la que lanzó el script del <head>. Si falló,
  // se pide como siempre.
  const early = revision ? null : takeEarlyEngineResponse(surface, scope, language);
  const response = early
    ? early
        .then((r) => (r.ok ? r : requestEngineRows(surface, language)))
        .catch(() => requestEngineRows(surface, language))
    : requestEngineRows(surface, language);

  const promise = response
    .then((r) => {
      // SERVIDOR CAÍDO (5xx del túnel con el NAS apagado): tratar como FALLO, no
      // como "sin filas". Si devolviéramos [] aquí, el `.then` de abajo
      // sobrescribiría la caché offline con vacío y dejaría el inicio en blanco;
      // al lanzar, el `.catch` del consumidor conserva las filas cacheadas.
      if (!r.ok) {
        const err = new Error(`dashboard ${r.status}`);
        err.status = r.status;
        throw err;
      }
      return r.json();
    })
    .then((json) => {
      const rows = mapRows(json);
      // Empty catalog responses also indicate an unavailable upstream. Keep
      // the previous useful result instead of persisting a blank dashboard.
      if (!rows.length) throw new Error("dashboard catalog unavailable");
      return { rows, personalized: !!json?.personalized };
    })
    .finally(() => {
      inFlight.delete(requestKey);
    });

  inFlight.set(requestKey, promise);
  return promise;
}

// Obtiene las filas de la engine para una superficie ('home'|'movies'|'series').
// Hace fetch en cliente al proxy /api/dashboard/:surface (que reenvía la auth
// para personalizar, o sirve genérico si el usuario es anónimo).
export function useEngineRows(
  surface,
  { initialRows = [], deferInitialRowsUntilHydrated = false } = {},
) {
  const { account, hydrated } = useAuth();
  // Cambia al guardar «Mis plataformas»: las filas se piden otra vez.
  const revision = useSyncExternalStore(
    subscribeMyPlatformsRevision,
    getMyPlatformsRevision,
    () => 0,
  );
  const scope = hydrated ? (account?.id ? `user:${account.id}` : "anon") : null;
  const initialMappedRows = useMemo(
    () => mapRows({ rows: initialRows }),
    [initialRows],
  );
  const shouldHoldInitialRows = deferInitialRowsUntilHydrated && !scope;
  const [rows, setRows] = useState(() =>
    shouldHoldInitialRows ? [] : initialMappedRows,
  );
  const [loading, setLoading] = useState(
    shouldHoldInitialRows || initialMappedRows.length === 0,
  );
  const [personalized, setPersonalized] = useState(false);

  useEffect(() => {
    if (deferInitialRowsUntilHydrated && scope !== "anon") return;
    if (initialMappedRows.length === 0) return;
    // Con SESIÓN, las filas del servidor (anónimas) solo rellenan el hueco
    // mientras no haya otras. Antes sustituían también a las personalizadas, y
    // el efecto de abajo volvía a ponerlas: cada vez que llegaban filas
    // iniciales nuevas, los dos efectos se pisaban y las filas cambiaban de
    // lista a lista. Sin sesión (o sin saberlo aún), se mantienen al día.
    const isUserScope = Boolean(scope) && scope !== "anon";
    setRows((current) => {
      if (!current.length) return initialMappedRows;
      if (isUserScope) return current;
      return stabilizeRows(current, initialMappedRows);
    });
    setLoading(false);
  }, [deferInitialRowsUntilHydrated, initialMappedRows, scope]);

  useEffect(() => {
    if (!surface || !scope) return;
    let cancel = false;
    const language = engineRowsLanguage(readClientLanguage().lang);
    const key = cacheKey(surface, scope, language);
    const cached = readMemoryCache(key) || readPersistentCache(key);

    if (cached?.rows?.length) {
      setRowsStable(setRows, cached.rows);
      setPersonalized(!!cached.personalized);
      setLoading(false);
    } else if (initialMappedRows.length) {
      if (deferInitialRowsUntilHydrated && scope !== "anon") {
        setRows([]);
        setLoading(true);
      } else {
        setRowsStable(setRows, initialMappedRows);
        setLoading(false);
      }
    } else {
      setLoading(true);
    }

    if (scope === "anon" && initialMappedRows.length && !cached?.rows?.length) {
      writeCache(key, {
        rows: initialMappedRows,
        personalized: false,
      });
      setPersonalized(false);
      return () => {
        cancel = true;
      };
    }

    fetchEngineRows(surface, scope, key, language, revision)
      .then((payload) => {
        if (cancel) return;
        writeCache(key, payload);
        setRowsStable(setRows, payload.rows);
        setPersonalized(payload.personalized);
      })
      .catch(() => {
        if (!cancel && !cached?.rows?.length && !initialMappedRows.length) {
          setRows([]);
        }
      })
      .finally(() => {
        if (!cancel) setLoading(false);
      });

    return () => {
      cancel = true;
    };
  }, [deferInitialRowsUntilHydrated, surface, scope, initialMappedRows, revision]);

  return { rows, loading, personalized };
}
