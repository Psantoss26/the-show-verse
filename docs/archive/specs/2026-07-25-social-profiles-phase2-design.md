# Perfiles sociales — Phase 2 (secciones completas del perfil)

Fecha: 2026-07-25
Estado: aprobado (continuación de Phase 1), en implementación

## Objetivo

Completar el perfil público de Letterboxd añadiendo, sobre la base de la Phase 1,
las secciones navegables por pestañas: **Reseñas, Visionados, Watchlist,
Favoritos, Puntuaciones y Listas propias**. Cada sección lee los datos públicos
de OTRO usuario por username, paginados.

## Decisiones (heredadas de Phase 1)

- **Privacidad:** todo público para usuarios con sesión. Las **listas** solo
  muestran las públicas (`user_lists.is_public = true`).
- **Enfoque:** mismos patrones que Phase 1 (endpoints `/v1/users/:username/*` con
  `requireAuth`, proxies Next finos, componentes en `components/social`).

## Backend (`/v1/users/:username/*`, paginado con `limit`/`offset`)

| Endpoint | Fuente | Devuelve |
|---|---|---|
| `GET /:username/reviews` | `title_comments` (source=native) + `user_ratings` | body, spoiler, likes, createdAt, tmdbId/mediaType, título/póster best-effort, nota del autor |
| `GET /:username/watched` | `watch_history` (títulos distintos, recientes) | tmdbId, mediaType, title, posterPath, watchedAt, nota |
| `GET /:username/watchlist` | `watchlist` | tmdbId, mediaType, title, posterPath, addedAt |
| `GET /:username/favorites` | `favorites` (el corazón) | tmdbId, mediaType, title, posterPath, addedAt |
| `GET /:username/ratings` | `user_ratings` (nivel título) | tmdbId, mediaType, title, posterPath, rating, ratedAt |
| `GET /:username/lists` | `user_lists` (públicas) + `user_list_items` | id, name, description, itemCount, previewPosters (≤5) |

Cada respuesta: `{ items: [...], hasMore, offset }`.

El agregado `GET /:username/profile` se amplía con **`sections`**: conteos de
`{ reviews, watched, watchlist, favorites, ratings, lists }` para la barra de
pestañas (sin llamadas extra).

Reseñas: `title_comments` no cachea título/póster, así que se resuelve
best-effort desde las tablas del usuario que sí lo cachean (`favorites`,
`watch_history`, `user_ratings`, `watchlist`) para el mismo `tmdb_id`; si no hay,
`null` (la tarjeta cae a placeholder / enlace a la ficha).

## Frontend

- **`/u/[username]`** gana una **barra de pestañas**: Perfil · Reseñas ·
  Visionados · Watchlist · Favoritos · Puntuaciones · Listas (con sus conteos).
  "Perfil" es la vista de resumen de la Phase 1. El resto **carga bajo demanda**
  su sección (paginada, con "Cargar más").
- Componentes reutilizables en `components/social`:
  - `PosterGridSection` — rejilla de pósters (watched/watchlist/favorites), con
    estrellas para puntuaciones.
  - `ReviewList` — tarjetas de reseña (póster + nota + texto + spoiler colapsable).
  - `ProfileListCard` — tarjeta de lista (nombre, nº, pósters de preview).
- Proxies Next en `src/app/api/users/[username]/{reviews,watched,watchlist,favorites,ratings,lists}`.

## Pruebas

- Unit (node:test) de los helpers puros nuevos (shaping de reseñas/listas).
- e2e en vivo (backend con datos efímeros) + Playwright de cada pestaña.
