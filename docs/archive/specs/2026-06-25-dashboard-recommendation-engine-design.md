# Dashboard recommendation & rotating-generic engine — Design

**Date:** 2026-06-25
**Status:** Approved (initial version; iterate later as needed)
**Surfaces:** Home (`/`), Movies (`/movies`), Series (`/series`)

## Goal

Replace the repetitive "generic" rows on the three dashboards (which pull from
overlapping TMDB/Trakt trending/popular pools and repeat the same titles across
many rows) with a single coordinated engine that produces:

1. **Personalized recommendations** from the user's own backend data (history,
   favorites, watchlist, ratings).
2. **Generic default content** that everyone sees and that **rotates over time**.

All rows are **cross-deduplicated** (a title appears in at most one row per
surface). The engine uses **TMDB + our own backend DB only — never Trakt**.

Kept untouched: the Featured hero and the "Continue watching" row.

## Decisions (from brainstorming)

- **Unified feed:** replace the repetitive generic rows with engine-built rows.
- **Hybrid rec engine:** TMDB `/recommendations` + `/similar` seeded from the
  user's library, scored & aggregated, plus a genre-affinity `/discover` fill.
- **Refresh:** TTL on-read + daily rotation (no separate cron worker).
- **Sources:** TMDB + backend DB only. **All Trakt-powered rows removed.**
- **Cold start:** logged-out / low-history users see rotating generic rows plus
  a "Popular para empezar" onboarding row.
- **Defaults:** (a) for logged-in users, generic rows also exclude already-watched
  titles; (b) "new releases" uses TMDB `/upcoming` + `/on_the_air` (not Trakt).

## Architecture (option A — engine in the backend)

The Fastify backend already owns the user library and can call TMDB. It hosts the
two tables, the engine, and one assembly endpoint per surface. Next.js fetches and
renders with existing row components.

```
Next.js dashboard page (SSR + client)
        │  GET /api/dashboard/:surface   (Next proxy → backend, forwards auth cookies)
        ▼
Fastify  GET /v1/dashboard/:surface  (home|movies|series)
        ├─ ensure generic pools fresh (lazy refresh; serve stale while rebuilding)
        ├─ if authed: ensure user_recommendations fresh (recompute if expired or basisHash changed)
        ├─ assemble rows (fixed order: personalized first when authed, then generic)
        ├─ apply daily rotation window (date-seed) to generic rows
        └─ cross-dedup with used-id Set (personalized rows pick first), ~20/row
        ▼
{ surface, rows: [{ key, title, reason?, mediaType, items:[…cards] }], generatedAt }
```

## Data model (new Drizzle tables, `backend/src/db/schema.js`)

### `dashboard_pools` (generic content, shared)
| column | type | notes |
|---|---|---|
| id | uuid pk | |
| poolKey | text | `trending`,`popular`,`top_rated`,`acclaimed`,`blockbusters`,`hidden_gems`,`new_releases`,`region_top`,`genre:<id>`,`decade:<year>` |
| mediaType | text | `movie` \| `tv` |
| items | jsonb | ranked list of 100–200 card objects (see Item shape) |
| builtAt | timestamptz | |
| expiresAt | timestamptz | TTL by pool type (12h–30d) |

Unique(`poolKey`,`mediaType`). Index on `expiresAt`.

### `user_recommendations` (per user)
| column | type | notes |
|---|---|---|
| id | uuid pk | |
| userId | uuid fk users(cascade) | |
| mediaType | text | `movie` \| `tv` |
| items | jsonb | scored candidates: `{…card, score, reasons:[{type,seedTmdbId,seedTitle}]}` |
| basisHash | text | fingerprint of the user's library state |
| builtAt | timestamptz | |
| expiresAt | timestamptz | TTL ~24h |

Unique(`userId`,`mediaType`). Index on `userId`.

**Item (card) shape (jsonb):** `{ tmdbId, mediaType, title, posterPath,
backdropPath, voteAverage, year, genreIds, popularity }` — everything the row /
preview card components need, so no extra TMDB calls at render time.

Tables created via existing flow: define in `schema.js` → `npm run db:generate`
→ `npm run db:migrate` (migrate runs on startup).

## Recommendation algorithm (hybrid)

1. **Load library** from DB: favorites, ratings (≥7 = liked), recent watch_history
   (distinct titles), watchlist (intent signal).
2. **Seed set** = top ~25 titles weighted: rating≥8 > favorite > recently watched
   > watchlist.
3. **Aggregate candidates:** for each seed call TMDB `/{type}/{id}/recommendations`
   and `/{type}/{id}/similar` (cached in `tmdb_cache`). Each candidate score +=
   Σ over seeds of `seedWeight × sourceWeight(recommendation 1.0 / similar 0.6) ×
   positionDecay`. Record contributing seeds (→ "Porque viste {seedTitle}").
4. **Genre-affinity fill:** compute top genres weighted by the library; TMDB
   `/discover` (high vote_count) for them; add as lower-weighted candidates with
   reason `based_on_genres` (→ "Más {género} para ti").
5. **Exclude** anything already in watch_history / favorites / watchlist and the
   seeds themselves. Filter by `mediaType` (movies/series surfaces; home uses both).
6. Sort by score, cap ~80 per mediaType. Persist to `user_recommendations` with a
   `basisHash` of the library so we recompute when it changes.

Rows derived from recs: **Para ti** (top mixed), **Porque viste {X}** (1–2 strongest
seeds), **Más {género} para ti**.

## Generic pools + rotation

Pools built from **TMDB only**, large and TTL-cached:
`trending` (12–24h), `popular` (24h), `top_rated`/`acclaimed` (7d),
`blockbusters` (high vote_count, 7d), `hidden_gems` (high rating + lower
popularity, 7d), `new_releases` (`/upcoming`+`/on_the_air`, 24h), `region_top`
(Top-10 ES, 24h), `genre:<id>` (3–7d), `decade:<year>` (30d).

**Rotation:** a daily date-seed (epoch-day number) drives a deterministic
seeded-shuffle/offset over each pool, so the visible ~20 items change each day but
remain within the curated pool. The seed also rotates **which** genre/decade rows
appear (pick 3-of-N per day) for extra variety.

## Assembly endpoint `GET /v1/dashboard/:surface`

1. Resolve user (authed or anon).
2. Lazy-refresh stale pools (and, if authed, recs) — serve stale while rebuilding.
3. Assemble the surface's rows in fixed order — personalized first (authed), then
   generic.
4. Apply the daily rotation window to generic rows.
5. **Cross-dedup:** a `usedIds` Set; each row takes its top items skipping used ones,
   ~20/row; personalized rows get first pick.
6. For authed users, also exclude already-watched from generic rows.
7. Return `{ surface, rows, generatedAt }`. Works unauthenticated (generic-only).

## Row taxonomy

- **Kept:** Featured hero, Continue watching.
- **Home (mixed movie+tv):** [authed] Para ti · Porque viste {X} (×1–2) · Más
  {género} para ti — then Tendencias · Populares · Mejor valoradas · Estrenos ·
  {género rotativo} · Joyas ocultas · Imprescindibles de los {década}. [cold start]
  + "Popular para empezar".
- **Movies (movie only):** type-scoped equivalents + Top 10 hoy en España,
  Taquillazos (blockbusters), Aclamadas, decades, genre rows (Acción, Sci-fi,
  Thriller, Romance, …).
- **Series (tv only):** type-scoped + Top 10 hoy, Aclamadas, drama/crime/
  sci-fi-fantasy/animation/k-drama, decades.

Row definitions are code-defined per surface; the daily seed also rotates which
genre/decade rows are shown.

## Frontend integration

- New Next.js proxy `GET /api/dashboard/:surface` → backend `/v1/dashboard/:surface`,
  forwarding auth cookies via the existing backend helper (`src/lib/backend/server.js`).
- The three dashboard `page.jsx` server components fetch this **instead of** the many
  TMDB/Trakt calls; **remove all Trakt-based fetches and rows**. Keep Featured +
  Continue watching.
- Client components render `dashboardData.rows` generically with the existing
  row/preview card components (already TMDB-shaped and wired to the backend status
  buttons). SSR fetch for first paint (DB-cached → fast) + client revalidate.

## Build order

1. Backend: schema + migration for `dashboard_pools` and `user_recommendations`.
2. Backend: TMDB fetch helpers + generic pool builder + daily rotation utility.
3. Backend: hybrid recommendation engine.
4. Backend: `GET /v1/dashboard/:surface` assembly endpoint (dedup + rotation).
5. Next.js: `/api/dashboard/:surface` proxy + rewire the 3 dashboards; remove Trakt rows.
6. Verify (browser + endpoint checks).

## Out of scope (for now)

- Cron/scheduled precompute (using TTL on-read instead).
- ML / collaborative-filtering beyond TMDB's own recommendation signals.
- Changing Featured hero or Continue watching behavior.
