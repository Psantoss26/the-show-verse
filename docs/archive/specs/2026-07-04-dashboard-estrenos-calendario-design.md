# Diseño — Secciones de estrenos del dashboard: "Estrenos y novedades" + nueva sección "Calendario"

- **Fecha:** 2026-07-04
- **Ámbito:** Home dashboard (`MainDashboardClient`) + backend de dashboards.
- **Estado:** Diseño aprobado (opción inicial). Pendiente de plan de implementación.

## 1. Objetivo

Rehacer las secciones del home enfocadas en estrenos:

1. **"Estrenos y novedades"** (fila existente del engine): pasar de contenido mixto
   ordenado solo por popularidad a **solo películas**, rankeadas por una puntuación
   compuesta de **popularidad + presupuesto + recaudación + fecha de estreno**, para
   que los títulos más importantes aparezcan primero.
2. **Nueva sección "Calendario"** (antes de "Estrenos y novedades"): próximos
   **episodios de series**. Muestra episodios de **series populares** por defecto y,
   cuando el usuario ha iniciado sesión, **prioriza las series que tiene en progreso,
   en favoritos y en pendientes**.

Referencia visual: capturas de Trakt (secciones "Calendario" y "Estrenos") aportadas
por el usuario — tarjetas horizontales con backdrop, cuenta atrás relativa ("Pasado
mañana", "Dentro de 6 días"…), título de la serie y `TX · EY - <episodio>`.

## 2. Restricción dura: sin Trakt

**Ningún código nuevo consulta Trakt.** Las fuentes de datos son exclusivamente:

- **BBDD propia** (backend): tablas `favorites`, `watchlist`, `watch_history`.
- **TMDB**: `discover`, detalles de película (budget/revenue) y de serie
  (`next_episode_to_air`).

> La página `/calendar` existente sigue usando Trakt para sus episodios. Queda
> **fuera de alcance** de este diseño; podrá migrarse a la BBDD en un trabajo aparte.
> La nueva sección "Calendario" del home **enlaza** a `/calendar` (solo navegación),
> pero no reutiliza su fuente de datos.

## 3. Contexto actual (lo que ya existe)

- Las filas del home vienen del backend: `GET /v1/dashboard/home` → pools cacheados
  (`backend/src/dashboard/{surfaces,pools,tmdb,score}.js`). El cliente las pinta en
  `src/components/MainDashboardClient.jsx` con el componente `Row` (Swiper + preview).
- Fila `new_releases` de `home`: `title: 'Estrenos y novedades'`, `mediaType: 'mixed'`,
  pool `new_releases` (próximos estrenos ordenados por popularidad; sin piso de votos;
  sin re-ranking por calidad). Es la **fila destacada** (spotlight ×1,6) del home.
- El pool `new_releases` alimenta también la fila "Estrenos" de las superficies
  `movies` (movie) y `series` (tv).
- `toCard()` (`tmdb.js`) normaliza resultados de TMDB pero **descarta la fecha
  completa** (solo guarda `year`). `tmdbGet()` no está exportado. No hay helper de
  detalles (movie/tv).
- Orden actual del home: Hero → Top valoradas → **Continuar viendo** →
  filas del engine (Tendencias → Populares → **Estrenos y novedades** → …).
- Auth cliente→backend: rutas Next bajo `/api/backend/*` usan
  `backendFetchJson(request, path)` (`src/lib/backend/server.js`), que adjunta el
  access token del usuario desde cookies y refresca si hace falta. El backend expone
  `/v1/favorites`, `/v1/watchlist`, `/v1/history`, `/v1/dashboard/:surface`.
- `ContinueWatchingSection.jsx` es el patrón de referencia para una sección cliente:
  fetch en montaje, caché stale-while-revalidate en `localStorage`, se oculta si vacía.

## 4. Sección A — "Estrenos y novedades" (solo películas, ranking compuesto)

### 4.1 Cambios de configuración

- `backend/src/dashboard/surfaces.js`: fila `new_releases` de `home` pasa a
  `mediaType: 'movie'`. El título "Estrenos y novedades" y su condición de spotlight
  no cambian. Las series dejan de aparecer en esta fila (tendrán su hueco en Calendario).
- Las filas "Estrenos" de `movies` (movie) heredan la mejora; `series` (tv) queda igual.

### 4.2 Enriquecimiento del pool `new_releases:movie`

En `backend/src/dashboard/pools.js`:

- **Ventana temporal:** `primary_release_date.gte = dateOffset(-60)`,
  `primary_release_date.lte = dateOffset(+120)` (recién estrenadas + próximas).
  `sort_by = popularity.desc`, ~4 páginas. Se mantienen las reglas de contenido
  actuales (`excludeKidsReality`, `capAsian`, `dedupeCards`, peso por locale). **Sin
  piso de votos** (los no estrenados no tienen votos).
- **Enriquecimiento:** para los **N=50** candidatos más populares se piden detalles
  TMDB (`GET /movie/{id}`) para leer `budget` y `revenue`. Concurrencia limitada
  (≈8 en paralelo). El resultado se hornea en los items y se guarda en el pool
  (TTL 24 h ya existente), de modo que la lectura no re-enriquece.
- **Fecha completa:** se extiende `toCard()` para incluir
  `releaseDate: raw.release_date || raw.first_air_date || null` (barato e inocuo para
  todos los pools; necesario aquí para la proximidad de estreno).

### 4.3 Puntuación compuesta

Nuevo helper en `backend/src/dashboard/score.js`, p. ej.
`rankNewReleaseMovies(cards, { now })`:

```
normPop      = popularity / maxPopularity            // 0..1
logNormBudget  = log10(1 + budget)  / log10(1 + maxBudget)
logNormRevenue = log10(1 + revenue) / log10(1 + maxRevenue)
recency(releaseDate):
    d = díasDesdeHoy(releaseDate)   // negativo=pasado, positivo=futuro
    recency = exp(-(d / σ)^2)        // campana centrada en hoy, σ ≈ 45 días
score = 0.40*normPop + 0.20*logNormBudget + 0.20*logNormRevenue + 0.20*recency
```

- Escala log en presupuesto/recaudación (colas muy largas).
- `recency` premia por igual lo recién estrenado y lo inminente; decae con la lejanía.
- Película sin estrenar → `revenue = 0` → no aporta ese término, pero sigue rankeando
  por popularidad + presupuesto + proximidad (acordado con el usuario).
- Se ordena por `score` desc y se devuelve la lista.
- **Pesos 40/20/20/20: valores iniciales, ajustables.**

## 5. Sección B — Nueva sección "Calendario"

### 5.1 Forma del dato (episodio próximo)

```jsonc
{
  "id": "tv:{tmdbId}:{season}:{number}",
  "show":    { "tmdbId": 1399, "title": "…", "posterPath": "…", "backdropPath": "…" },
  "episode": { "season": 3, "number": 3, "title": "…" | null, "airDate": "2026-07-06" },
  "sources": ["in_progress" | "favorite" | "watchlist"]   // [] para la base popular
}
```

### 5.2 Pool base (anónimo) — `calendar_episodes:tv`

Nuevo pool en `backend/src/dashboard/pools.js` (TTL 12 h):

1. Series origen: unión de `getPool('popular','tv')`, `getPool('trending','tv')`,
   `getPool('region_top','tv')`, deduplicadas; se toman las ~40 más populares.
2. Para cada serie: `GET /tv/{id}` → `next_episode_to_air`
   (`air_date`, `season_number`, `episode_number`, `name`), concurrencia limitada.
3. Se conservan las que emiten en ventana `[dateOffset(-2), dateOffset(+21)]`.
4. Se construyen entradas de episodio (forma 5.1, `sources: []`), ordenadas por
   `airDate` asc.

> Los items de este pool son **episodios, no "cards"**. `getPool()` re-aplica
> `refine()` a los pools cacheados salvo excepciones (`shouldRefineCachedPool`);
> hay que **excluir `calendar_episodes`** de ese refine (igual que `new_releases`),
> o `refine()` los descartaría.

### 5.3 Endpoint backend `GET /v1/calendar/episodes`

Nuevo router `backend/src/routes/calendar.js` (prefix `/calendar`, registrado en
`server.js`). **Auth opcional**, siguiendo el patrón de `GET /v1/dashboard/:surface`
(personaliza si hay `req.user`, funciona anónimo si no):

- **base** = pool `calendar_episodes:tv`.
- **Si hay usuario:**
  - Series TV del usuario desde la BBDD:
    - `favorites` con `mediaType='tv'` → source `favorite`.
    - `watchlist` con `mediaType='tv'` → source `watchlist`.
    - `watch_history` distinct `tmdbId` con `mediaType='tv'` → source `in_progress`
      (cap ~60 series más recientes).
  - Se enriquecen esas series (las que no estén ya en base) con `next_episode_to_air`
    dentro de la ventana; a las entradas de base que coincidan se les añaden sus
    `sources`.
  - **Merge y prioridad:** primero las series del usuario (por fecha de emisión más
    próxima), luego el resto de la base. Dedupe por `(tmdbId, season, number)`.
- Se limita a ~20 items. Respuesta: `{ items: [...] }`.
- **Caché de detalles TV:** memoria con TTL corta (p. ej. 30–60 min) para
  `next_episode_to_air`, compartida entre peticiones/usuarios y con el build del pool,
  para no repetir `GET /tv/{id}`.
- Errores/TMDB caído → devuelve base disponible o `{ items: [] }` sin romper.

### 5.4 Ruta Next (proxy fino) `GET /api/calendar/upcoming-episodes`

`src/app/api/calendar/upcoming-episodes/route.js` (runtime nodejs, dynamic): proxy vía
`backendFetchJson(request, '/v1/calendar/episodes')`, propaga cookies de auth
(`setBackendAuthCookies`), `no-store`. Sin backend/sesión → devuelve `{ items: [] }`.

### 5.5 Cliente

- `src/lib/api/calendarEpisodes.js`: `fetchUpcomingEpisodes()` →
  `GET /api/calendar/upcoming-episodes`, `{ credentials: 'include' }`.
- `src/components/DashboardCalendarSection.jsx` (patrón `ContinueWatchingSection`):
  - Fetch en montaje + caché SWR en `localStorage`
    (`showverse:dashboard:calendar:v1`, TTL 6 h). **Se oculta si no hay items.**
  - Carrusel horizontal (Swiper) reutilizando estilos del dashboard.
  - **Tarjeta** (backdrop 16:9, referencia Trakt):
    - Fondo backdrop (fallback a poster si falta, como `TmdbBackdrop` en `/calendar`).
    - Overlay inferior: **título de la serie** + `T{season} · E{number} - {título ep. || 'TBA'}`.
    - **Badge de cuenta atrás** relativo en español (`date-fns`): "Hoy", "Mañana",
      "Pasado mañana", "Dentro de N días", "Dentro de N semanas".
    - Badge **"Estreno"** si `season===1 && number===1`.
    - Esquina con icono ❤ / 🔖 si `sources` incluye `favorite` / `watchlist`
      (mismo lenguaje visual que `/calendar`).
    - `href` → `/details/tv/{tmdbId}/season/{season}/episode/{number}`.
  - Título "Calendario" con `ChevronRight` → enlace a `/calendar`.

## 6. Sección C — Ubicación e integración

En `src/components/MainDashboardClient.jsx`, dentro del render de `visibleEngineRows`:
insertar `<DashboardCalendarSection />` **justo antes** de la fila cuyo título es
"Estrenos y novedades". Implementación: al mapear, renderizar la sección una única vez
antes de esa fila (flag de "ya insertada"); si esa fila no está presente, renderizar el
Calendario como primera sección del engine.

**Orden final del home:** Hero → Top valoradas → Continuar viendo → Tendencias →
Populares → **📅 Calendario** → **🎬 Estrenos y novedades (películas)** → resto.

## 7. Archivos afectados

| Acción | Archivo |
|---|---|
| Editar | `backend/src/dashboard/surfaces.js` — home `new_releases` → `mediaType: 'movie'` |
| Editar | `backend/src/dashboard/tmdb.js` — `releaseDate` en `toCard`; exportar `tmdbDetails(mediaType, id)` |
| Editar | `backend/src/dashboard/pools.js` — ventana + enriquecimiento `new_releases:movie`; nuevo pool `calendar_episodes:tv` |
| Editar | `backend/src/dashboard/score.js` — `rankNewReleaseMovies()` |
| Crear | `backend/src/routes/calendar.js` — `GET /v1/calendar/episodes` (auth opcional) |
| Editar | `backend/src/server.js` — registrar `calendarRoutes` (prefix `/calendar`) |
| Crear | `src/app/api/calendar/upcoming-episodes/route.js` — proxy Next |
| Crear | `src/lib/api/calendarEpisodes.js` — cliente fetch |
| Crear | `src/components/DashboardCalendarSection.jsx` — carrusel de la sección |
| Editar | `src/components/MainDashboardClient.jsx` — insertar la sección antes de Estrenos |

## 8. Casos límite y errores

- `next_episode_to_air` nulo (serie terminada o entre temporadas) → se omite.
- Backdrop ausente → fallback a poster; si tampoco hay → placeholder.
- Usuario con historial enorme → cap de series enriquecidas (~60 más recientes).
- TMDB/red caídos → base o `{ items: [] }`; la sección se oculta si queda vacía.
- Dedupe por `(tmdbId, season, number)` para no repetir un episodio entre base y usuario.
- `airDate` es una fecha (sin hora): la cuenta atrás se calcula a medianoche local.
- Presupuesto/recaudación de TMDB pueden ser 0/desconocidos → contribuyen 0 al score.

## 9. Pruebas

- **Backend (unit, patrón `*.test.js` existente):**
  - `score`: orden esperado dado un set sintético (una peli cara y taquillera reciente
    por delante de una barata y lejana con igual popularidad).
  - Pool `calendar_episodes`: filtrado por ventana y orden por fecha.
  - Endpoint calendar: merge/prioridad usuario-sobre-base + dedupe.
- **Manual:** home muestra Calendario antes de Estrenos; con sesión, las series en
  progreso/favoritos/pendientes se priorizan; anónimo muestra base popular; verificar
  que no se realiza ninguna llamada a Trakt (network).

## 10. No-objetivos

- No se modifica la página `/calendar` (sigue con Trakt; migración futura opcional).
- No se añade una sección "Esperados"/anticipadas por marcadores.
- Las series no vuelven a la fila "Estrenos y novedades" del home.

## 11. Decisiones iniciales (ajustables)

- Pesos del score: **0.40 / 0.20 / 0.20 / 0.20** (pop / presupuesto / recaudación / recencia), σ recencia ≈ 45 d.
- Ventanas: Estrenos `[-60, +120]` d; Calendario `[-2, +21]` d.
- Tamaños: enriquecer 50 películas y ~40 series; devolver ~20 episodios.
