import { cookies, headers } from "next/headers";
import CalendarClient from "./CalendarClient";
import {
  episodeRangesParam,
  episodeWindowChunks,
  mapEpisodeRangeItems,
  mapEpisodeRanges,
  mergeEpisodeChunks,
  ymd,
} from "@/lib/api/calendar";
import {
  backendFetchPublicJson,
  getBackendAccessToken,
  getBackendRefreshToken,
} from "@/lib/backend/server";
import {
  CALENDAR_TZ_COOKIE,
  calendarMode,
  calendarMonthKey,
  calendarWindow,
  calendarWindowKey,
  countItemsByDay,
  dateFromYmd,
  monthGridWindow,
  readCalendarSettings,
  todayYmdInTimeZone,
} from "@/lib/calendar/calendarWindow";
import { getCalendarReleases } from "@/lib/calendar/releases.server";
import { tr } from "@/lib/language/activeLanguage";
import { readRequestLanguage } from "@/lib/language/language.server";

export const metadata = {
  title: "Calendario",
};

// Lo que puede esperar el servidor a los datos antes de responder. Sin
// loading.jsx, la navegación espera al RSC con la página anterior a la vista.
// Si se pasa, la página llega sin ellos y los pide el cliente, como antes.
const SSR_BUDGET_MS = 2500;
function withBudget(promise) {
  let timer = 0;
  return Promise.race([
    promise,
    new Promise((resolve) => {
      timer = setTimeout(() => resolve(null), SSR_BUDGET_MS);
    }),
  ]).finally(() => clearTimeout(timer));
}

// Los datos de la ventana por defecto (la de la agrupación guardada, desde el
// mes de hoy) y de los 42 días del panel lateral, ya en el RSC.
//
// Los episodios van con el token de acceso de la cookie y NUNCA con el de
// refresco: un render no puede escribir cookies, así que refrescar aquí
// rotaría el token del usuario sin guardar el nuevo. Si solo queda el de
// refresco, los episodios serían los anónimos: no se entrega nada y lo pide
// el cliente por la ruta de la API, que sí refresca y guarda.
async function loadInitialCalendar({ today, mode, cookieStore, headerList, language }) {
  const accessCookies = {
    get: (name) => (/refresh/i.test(name) ? undefined : cookieStore.get(name)),
  };
  const request = { cookies: accessCookies, headers: headerList };
  if (
    !getBackendAccessToken(request) &&
    getBackendRefreshToken({ cookies: cookieStore })
  ) {
    return null;
  }

  const selected = dateFromYmd(today);
  const range = calendarWindow(selected, mode);
  const grid = monthGridWindow(selected);

  const getEpisodes = async (path) => {
    const result = await backendFetchPublicJson(request, path, { method: "GET" });
    if (!result?.ok) throw new Error(result?.error || tr("Sin episodios"));
    return result.json;
  };

  // Episodios de la ventana (sus trozos de 62 días) y de los 42 días del panel, en
  // UNA petición (`ranges=`). Si el backend aún no la entiende, trozo a trozo.
  const loadEpisodes = async () => {
    const chunks = episodeWindowChunks(range.start, range.end);
    const all = [...chunks, [grid.start, grid.days]];
    const batched = mapEpisodeRanges(
      await getEpisodes(
        `/v1/calendar/episodes?ranges=${encodeURIComponent(episodeRangesParam(all))}`,
      ),
      all.length,
    );
    const lists =
      batched ||
      (await Promise.all(
        all.map(async ([start, days]) => {
          const json = await getEpisodes(
            `/v1/calendar/episodes?start=${ymd(start)}&days=${days}`,
          );
          if (!Array.isArray(json?.items)) throw new Error(tr("Sin episodios"));
          return mapEpisodeRangeItems(json);
        }),
      ));
    return {
      window: mergeEpisodeChunks(lists.slice(0, chunks.length)),
      grid: lists[chunks.length],
    };
  };

  const fetchBackend = getBackendAccessToken(request)
    ? (path) => backendFetchPublicJson(request, path, { method: "GET" })
    : undefined;
  const loadMovies = (start, end) =>
    getCalendarReleases({ start: ymd(start), end: ymd(end), language, fetchBackend });

  const load = async () => {
    const [movies, episodeData, gridMovies] = await Promise.all([
      loadMovies(range.start, range.end),
      loadEpisodes(),
      loadMovies(grid.start, grid.end).catch(() => []),
    ]);
    const episodes = episodeData.window;
    return {
      today,
      windowKey: calendarWindowKey(range),
      movies,
      episodes: episodes.items,
      monthKey: calendarMonthKey(selected),
      monthCounts: countItemsByDay(gridMovies, episodeData.grid?.items),
    };
  };

  try {
    return await withBudget(load());
  } catch {
    return null;
  }
}

export default async function CalendarPage() {
  const [cookieStore, headerList] = await Promise.all([cookies(), headers()]);
  const language = await readRequestLanguage();
  const settings = readCalendarSettings(cookieStore);
  let timeZone = "";
  try {
    timeZone = decodeURIComponent(cookieStore.get(CALENDAR_TZ_COOKIE)?.value || "");
  } catch {
    // Cookie mal formada: la zona por defecto.
  }
  const today = todayYmdInTimeZone(timeZone);
  const initialCalendar = await loadInitialCalendar({
    today,
    mode: calendarMode(settings),
    cookieStore,
    headerList,
    language: language.tmdb,
  });

  return (
    <CalendarClient
      initialToday={today}
      initialCalendar={initialCalendar}
      initialSettings={settings}
    />
  );
}
