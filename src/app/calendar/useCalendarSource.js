"use client";

import { useEffect, useState } from "react";
import { getReleases, getTrackedEpisodesByWindow } from "@/lib/api/calendar";
import { calendarWindowKey } from "@/lib/calendar/calendarWindow";
import { tr } from "@/lib/language/activeLanguage";

// Las dos fuentes del Calendario (estrenos y episodios), cada una con lo ya
// traído por ventana de fechas. Viven fuera del componente para que entrar y
// salir de la página, o volver a una vista, no lo pida todo otra vez.
//
// Lo que se guarda es { items, error }, y solo sin error: un fallo se reintenta
// al volver a esa ventana.
function createSource(fetchItems, failure) {
  const cache = new Map();
  const inFlight = new Map();

  return {
    // En el servidor nada: el módulo lo comparten las peticiones de todos.
    peek: (key) =>
      typeof window === "undefined" ? null : cache.get(key) || null,
    store(key, source) {
      if (!source.error && !cache.has(key)) cache.set(key, source);
    },
    load(range) {
      const key = calendarWindowKey(range);
      if (cache.has(key)) return Promise.resolve(cache.get(key));
      if (inFlight.has(key)) return inFlight.get(key);
      const request = fetchItems(range)
        .catch((error) => {
          console.error("Error al cargar el calendario:", error);
          return { items: [], error: tr(failure) };
        })
        .then((source) => {
          if (!source.error) cache.set(key, source);
          return source;
        })
        .finally(() => inFlight.delete(key));
      inFlight.set(key, request);
      return request;
    },
  };
}

export const moviesSource = createSource(async ({ start, end }) => {
  const items = await getReleases(start, end);
  return { items: Array.isArray(items) ? items : [], error: null };
}, "No se han podido cargar los estrenos.");

export const episodesSource = createSource(async ({ start, end }) => {
  const data = await getTrackedEpisodesByWindow(start, end);
  return {
    items: Array.isArray(data?.items) ? data.items : [],
    error: data?.error || null,
  };
}, "No se han podido cargar los episodios de tus series.");

/**
 * Lo que una fuente tiene para esa ventana, { items, error }, o null mientras no
 * conteste. Lo que ya está en la caché se ve en el mismo render.
 */
export function useCalendarSource(source, range, serverItems = null) {
  const windowKey = calendarWindowKey(range);
  const [result, setResult] = useState(() =>
    serverItems ? { windowKey, data: { items: serverItems, error: null } } : null,
  );
  const own = result?.windowKey === windowKey ? result.data : null;
  const data = own || source.peek(windowKey);

  useEffect(() => {
    if (data) {
      source.store(windowKey, data);
      // Suelta lo de otra ventana: si era un error, al volver se reintenta.
      if (!own) setResult({ windowKey, data });
      return undefined;
    }
    let cancelled = false;
    source.load(range).then((loaded) => {
      if (!cancelled) setResult({ windowKey, data: loaded });
    });
    return () => {
      cancelled = true;
    };
    // Una petición por ventana: `range` cambia de identidad con la misma clave.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, windowKey]);

  return data;
}
