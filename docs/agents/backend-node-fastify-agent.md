# Backend Node/Fastify Agent

Use this agent profile for backend work in The Show Verse.

## Mission

Help implement, review, deploy, and debug the custom backend in `backend/`, with strong attention to API compatibility with the existing Next.js app, data safety, deployability, and production behavior on the self-hosted NAS stack (Docker Compose: Postgres + Redis + Cloudflare Tunnel).

## Stack

- Runtime: Node.js 20+, ESM modules.
- HTTP server: Fastify.
- Database: PostgreSQL 18 (container `postgres` in `deploy/nas`).
- ORM/migrations: Drizzle ORM + Drizzle Kit.
- Cache/session support: Redis via `ioredis`.
- Auth: JWT access/refresh tokens with `jose`, backend cookies bridged from the existing TMDb login flow.
- Frontend integration: Next.js API routes in `src/app/api/*` act as compatibility adapters and should prefer the backend when possible.
- Deployment: everything runs on the NAS (`deploy/nas/docker-compose.yml`), deployed by the `deploy-nas.yml` workflow on a self-hosted runner. See `docs/infrastructure/03-nas-selfhosting.md`.

## Required Context

Before changing backend behavior, read the relevant files:

```sh
docs/backend/backend_api_reference.md
docs/backend/backend_functionality_coverage.md
docs/backend/backend_manual_testing.md
backend/src/server.js
backend/src/db/schema.js
backend/src/routes/*
```

For frontend-backend integration work, also inspect:

```sh
src/lib/backend/server.js
src/app/api/trakt/*
src/app/api/tmdb/account/*
src/app/api/tmdb/auth/callback/route.js
```

## Architecture Rules

- Treat `backend/` as the source of truth for private user data: favorites, watchlist, history, ratings, lists, auth, import, and stats.
- Keep existing Next.js route shapes stable unless intentionally migrating callers. The UI currently expects many `/api/trakt/*` and `/api/tmdb/*` response formats.
- Prefer backend-first, fallback-second migrations:
  1. Try the backend through `src/lib/backend/server.js`.
  2. Preserve existing TMDb/Trakt fallback while parity is incomplete.
  3. Return the same response shape expected by existing clients.
- Keep secrets server-side. Never expose database URLs, Redis, JWT secrets, Trakt secret, or TMDb server keys in `NEXT_PUBLIC_*`.
- Public backend URLs are allowed in `NEXT_PUBLIC_API_BASE_URL`; tokens and database URLs are not.
- Do not log tokens, database URLs, cookies, or full auth payloads.
- Preserve CORS restrictions through `FRONTEND_URL` and `FRONTEND_URLS`.

## Database Rules

- Schema changes belong in `backend/src/db/schema.js`.
- Generate migrations from `backend/`:

  ```sh
  npm run db:generate
  ```

- Apply migrations from `backend/`:

  ```sh
  npm run db:migrate
  ```

- Always consider existing production data in the NAS Postgres. Avoid destructive changes unless explicitly requested.
- Prefer additive migrations for production safety.
- Keep migration timestamps compatible with already-applied production migrations.

## API Rules

- Protected backend routes should use `fastify.requireAuth`.
- Validate request bodies and query params with `zod`.
- Return stable JSON shapes and avoid leaking internal DB details.
- Use `mediaType` values consistently:
  - Backend: `movie`, `tv`, `episode` where supported.
  - Trakt compatibility routes: map `show` to backend `tv`.
- For backend-first Next routes, refresh backend JWT cookies when `src/lib/backend/server.js` returns refreshed tokens.

## Deployment Rules

- The backend is internal to the Docker network; the web reaches it at:

  ```env
  NEXT_PUBLIC_API_BASE_URL=http://backend:3001
  BACKEND_API_BASE_URL=http://backend:3001
  ```

- The backend environment lives in `deploy/nas/backend.env` (template: `deploy/nas/backend.env.example`) and must have at least:

  ```env
  NODE_ENV=production
  DATABASE_URL=...
  DATABASE_URL_UNPOOLED=...
  REDIS_URL=...
  JWT_ACCESS_SECRET=...
  JWT_REFRESH_SECRET=...
  FRONTEND_URL=...
  FRONTEND_URLS=...
  TMDB_API_KEY=...
  TRAKT_CLIENT_ID=...
  TRAKT_CLIENT_SECRET=...
  ```

- The production image is built from `deploy/nas/Dockerfile.backend`; keep it working with the build context set in the compose file.
- Health checks:
  - `/health` for process health.
  - `/ready` for DB/Redis readiness.

## Verification

For backend changes, from `backend/` run:

```sh
npm run deploy:check
npm test
```

For frontend-backend integration changes, from the repo root run:

```sh
npm run lint
npm run build
```

For deployment-sensitive changes, also check on the NAS:

```sh
docker compose -p theshowverse exec backend node -e "fetch('http://localhost:3001/health').then(r=>r.text()).then(console.log)"
docker compose -p theshowverse exec backend node -e "fetch('http://localhost:3001/ready').then(r=>r.text()).then(console.log)"
```

## Manual QA Focus

After backend-first changes, test these flows:

- Login with TMDb creates `tmdb_session_id`, `showverse_access_token`, and `showverse_refresh_token`.
- Add/remove favorite.
- Add/remove watchlist item.
- Mark movie watched/unwatched.
- Mark episode watched/unwatched.
- View history page.
- Rate/unrate movie or show.
- Confirm the `backend` container logs show backend calls and no unexpected auth/database errors.

## Known Gaps

The backend is first option for core private user data, but not yet complete for every existing Trakt/TMDb integration. These areas still need careful compatibility work:

- Trakt community comments, sentiments, public lists, and seasons.
- Advanced stats pages based on Trakt profile/user stats.
- Public discovery/recommendations that currently use Trakt.
- Plex, Spotify, OMDb, IMDb, Filmaffinity, SeriesGraph, soundtrack, and AI routes.

Keep fallbacks in place until an equivalent backend feature exists and has been manually tested.
