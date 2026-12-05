# Perfiles sociales — Phase 1 (MVP)

Fecha: 2026-07-24
Estado: aprobado, en implementación

## Objetivo

Añadir la capa social basada en perfiles (estilo Letterboxd) usando el backend y
la BBDD propios: buscar y seguir usuarios, y ver el perfil público de otro
usuario con lo esencial. Es la **Phase 1**; la Phase 2 (spec aparte) añadirá al
perfil el historial de reseñas, watchlist, puntuaciones, historial completo de
visionados y listas propias.

## Decisiones

- **Privacidad:** perfiles públicos para cualquier usuario con sesión. Las listas
  respetan su flag `isPublic` existente. Ver perfiles requiere estar logueado
  (la app ya lo exige para todo).
- **5 favoritos del perfil:** selección **curada** aparte del corazón/favoritos
  (concepto nuevo tipo "Favoritos del perfil" de Letterboxd), editable en Ajustes.
- **Entrega:** por fases. Este spec cubre solo la Phase 1.

## No-goals (Phase 1)

Feed de actividad global, notificaciones, likes/comentarios sobre reseñas ajenas,
cuentas privadas / solicitudes de seguimiento. No se construyen salvo petición.

## Enfoque técnico

Ampliar la ruta `users` existente (`/v1/users/*`) con las funciones sociales, más
un helper compartido `buildUserProfile(userId, viewerId)`. La página
`/u/[username]` es un Server Component que hace **una** llamada al endpoint
agregado (SSR, como la ficha de detalle); seguidores/siguiendo se paginan aparte.

## Modelo de datos (2 tablas nuevas)

### `follows`
- `id` uuid pk
- `followerId` → users.id (cascade)
- `followingId` → users.id (cascade)
- `createdAt` timestamptz
- único `(followerId, followingId)`; índice por `followingId`; check
  `followerId <> followingId` (no auto-seguirse).

### `profile_favorites`
- `id` uuid pk
- `userId` → users.id (cascade)
- `tmdbId` int, `mediaType` ('movie'|'tv'), `title`, `posterPath`
- `position` int (0-4)
- `addedAt` timestamptz
- único `(userId, tmdbId, mediaType)`; índice `(userId, position)`.
- Límite de 5 elementos por usuario, enforcado en el endpoint.

## Backend (`/v1/users/*`)

Todos con `requireAuth`.

| Endpoint | Descripción |
|---|---|
| `GET /search?q=&limit=` | Busca por `username`/`displayName` → `{id, username, displayName, avatarUrl, followerCount, isFollowing}` |
| `GET /:username/profile` | Agregado: `user` + `counts {films, thisYear, followers, following}` + `isFollowing`/`isSelf` + `favorites` (≤5 curados) + `recentWatched` (≤5, con nota) + `followingPreview` (avatares) + `stats` básicas |
| `POST /:username/follow` | Seguir (idempotente) |
| `DELETE /:username/follow` | Dejar de seguir (idempotente) |
| `GET /:username/followers?cursor=&limit=` | Seguidores paginados |
| `GET /:username/following?cursor=&limit=` | Siguiendo paginados |
| `GET /me/profile-favorites` | Leer selección curada |
| `PUT /me/profile-favorites` | Reemplazar selección curada (≤5) |

`buildUserProfile(userId, viewerId)`: función pura sobre `db` que compone el
agregado. Reutilizable por "mi perfil" y por "perfil por username".

## Frontend

- **`/u/[username]`** — Server Component que hace SSR del agregado + `ProfileClient.jsx`
  para la interacción (botón seguir, navegación). Maquetación calcada de la
  referencia de Letterboxd con los estilos propios de las páginas de usuario
  (fondos oscuros, tarjetas poster, acentos). Secciones Phase 1: cabecera
  (avatar, nombre, contadores films/este año/siguiendo/seguidores, botón Seguir
  o Editar perfil si es propio), **Favoritos** (5 curados), **Actividad reciente**
  (5 últimos vistos con estrellas), tira **Siguiendo** (avatares), **Estadísticas
  básicas**.
- **`/members`** — buscador de usuarios con resultados y botón seguir.
- **Ajustes** — selector de "Favoritos del perfil" (hasta 5) en `ProfileSettingsClient`.
- **Proxies Next** en `src/app/api/users/*` que reenvían al backend vía
  `backendFetchJson`.

## Pruebas

- Unit (node:test): `buildUserProfile` (forma del agregado, límites) y lógica de
  follow (no auto-seguirse, idempotencia, contadores) con datos mockeados.
- En vivo (Playwright): página `/u/[username]`, seguir/dejar de seguir, búsqueda.

## Componentes y sus responsabilidades

- `buildUserProfile` (backend/lib): agrega datos de perfil para un userId dado.
- `users` route (backend): expone search/follow/profile/profile-favorites.
- `follows`, `profileFavorites` (schema): persistencia.
- `/api/users/*` (Next): proxy fino a backend.
- `/u/[username]` page + `ProfileClient`: presentación e interacción del perfil.
- `/members` page: descubrimiento (búsqueda + seguir).
- Sección de favoritos en `ProfileSettingsClient`: curación de los 5.
