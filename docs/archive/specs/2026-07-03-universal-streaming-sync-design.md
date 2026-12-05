# Universal Streaming Sync — Design Spec

**Status:** Approved (design) — 2026-07-03
**Sub-project A of 2** (A: extension + backend matching overhaul — this doc; B: mobile companion — separate future spec)

## Goal

Make the browser-extension streaming-activity sync work on **any** streaming
website (not just 5 hard-coded ones) and **reliably add what's playing to the
user's watch history**, including when the exact episode can't be determined.

## Background / Current State

- Extension `netflix-extension/` (Manifest V3): `content.js` polls every 2s,
  detects the playing title via **per-platform DOM selectors → Media Session
  API → tab title**, sends it through `POST /api/netflix/extension-sync`
  (Next proxy) → TMDb matching → `POST /v1/auth/netflix/sync` (Fastify) →
  `watch_history` (Drizzle/Postgres). Auth = revocable `tsv_netflix_*` token in
  `connected_accounts`.
- Supported today: Netflix, Prime Video, Max/HBO, Disney+, Plex. **Not**
  supported: Movistar+, Crunchyroll, Apple TV+, etc. — no adapter *and* not in
  the manifest match patterns, so the content script never loads there.
- **Constraint (project-wide):** never use Trakt for dashboards/history data.
  History is the local `watch_history` table only.

### Root causes of the current failures

1. **Coverage gap** — any platform not in the manifest match list gets zero
   detection.
2. **Selector fragility** — detection depends on per-platform CSS selectors
   that break on every platform UI change.
3. **Entries dropped** — backend does a *normalized exact* TMDb title match and
   **skips** any series where it can't pin an episode number
   (`series_without_episode`); `netflixSyncSchema` also *requires* season+episode
   for `tv`. Many real views are silently never recorded.

## Decisions (locked)

- **Coverage:** curated wide built-in domain list **+ user-add** (optional host
  permission per site). Not `<all_urls>`.
- **Uncertain episode:** best-effort resolve, then **show-level fallback** flagged
  low-confidence so it still lands in history. Requires allowing episode-less
  `tv` rows.
- **Scope:** detection + recording only. **No** review/correction UI in this spec
  (low-confidence rows appear in normal history; correctable via existing delete).
  A dedicated review surface is a possible follow-up spec.
- **Architecture:** **Approach A** — Media-Session-first generic engine + optional
  per-platform enhancers + rich raw signals to a hardened backend resolver.

## Architecture

Two halves connected by a single stable contract, the `PlaybackSignal`.

### Data contract — `PlaybackSignal`

The content script's only responsibility is to emit this shape. Nothing
downstream depends on any platform's DOM.

```
PlaybackSignal {
  host            // location.hostname (platform key)
  url             // location.href (for contentId parsing)
  contentId?      // parsed platform content id (best-effort)
  showName?       // series name (Media Session artist/album or enhancer)
  episodeName?    // episode title (Media Session title or enhancer)
  movieTitle?     // when it's a film, not a series
  season?         // int, only if confidently parsed
  episode?        // int, only if confidently parsed
  seasonEpisodeText?  // raw badge/subtitle string for backend re-parsing
  tabTitle?       // document.title (platform-prefix stripped)
  artworkUrl?     // largest Media Session artwork
  durationSec?    // main video duration
  positionSec?    // main video currentTime
  detectedAt      // ISO timestamp
}
```

### Client (extension)

- **`detectionEngine.js`** (pure, testable): builds a `PlaybackSignal` using the
  priority ladder:
  1. `navigator.mediaSession.metadata` → `showName`/`episodeName`/`movieTitle`/
     `artworkUrl`.
  2. Generic season/episode **badge scan** (existing multi-language
     `findSeasonEpisodeBadge`) → `season`/`episode` + `seasonEpisodeText`.
  3. `document.title` (platform-prefix stripped) → fallback title.
  4. **Optional enhancers** (`platformEnhancers.js`): registry of tiny per-host
     refiners that only *sharpen* specific fields (Prime `gti`, Plex S/E,
     Netflix `/watch/<id>`). Each wrapped in try/catch — a rotted selector never
     breaks detection; the engine still returns a Media-Session-based signal.
- **Gating (unchanged):** largest playing `<video>` ≥ 320×180, `currentTime ≥ 15s`,
  2s poll, dedup by content key.
- **Coverage / injection:** `manifest.json` ships a broad curated `content_scripts`
  match list (Netflix, Prime, Max/HBO, Disney+, Movistar+, Crunchyroll, Apple
  TV+, Filmin, SkyShowtime, Plex, Pluto, Rakuten, Atresplayer, RTVE, …). An **"Add
  this site"** popup action requests `optional_host_permissions` for the current
  origin and uses `chrome.scripting.registerContentScripts` to inject the same
  engine there permanently (stored in `chrome.storage`).
- **Privacy:** the engine self-activates only when a qualifying video plays; only
  structured signals + tab title are sent (no page-DOM dump).

### Backend

- **`src/lib/netflix/streamingResolve.js` — resolver v2.** Input `PlaybackSignal`,
  output `Resolution | null`:
  ```
  Resolution {
    tmdbId, mediaType('movie'|'tv'),
    season?, episode?,          // null for show-level tv
    title, posterPath,
    confidence('high'|'medium'|'low')
  }
  ```
  - **Search:** TMDb backend proxy → direct fallback; movie+tv in parallel;
    language variants es-ES, en-US, original. `preferTv` when show/episode signal
    present.
  - **Title ladder:** exact normalized match → token/fuzzy → original-title match.
  - **Episode ladder (when S/E numbers absent):**
    1. `episodeName` exact-match vs TMDb season episode lists (es-ES+en-US) → pin
       S/E (high/medium).
    2. currently-airing / next-unwatched heuristic from the user's `watch_history`
       for that show → medium.
    3. else show-level: `episode = null` (low).
  - **Confidence:** high (exact title + episode by number/name), medium (title
    match + inferred episode), low (show-level). `null` only when neither movie
    nor show matches TMDb at all (nothing to record).
- **`src/app/api/netflix/extension-sync/route.js`:** accept richer payload; stop
  hard-skipping `series_without_episode` → record show-level/low; thread
  `confidence` through to the backend.
- **`backend/src/routes/auth.js` `POST /v1/auth/netflix/sync`:** relax
  `netflixSyncSchema` to allow episode-less `tv` + accept `confidence`; dedup
  episode-level by `(tmdbId,type,season,episode)` within 12h and show-level by
  `(tmdbId,type,day)`.

### Schema

- `backend/src/db/schema.js` `watch_history`: add `confidence text default 'high'`;
  `season`/`episode` already nullable — allow null for `tv` show-level rows.
  Additive Drizzle migration (safe, no backfill needed).

## Components (isolation & interfaces)

| Unit | Responsibility | Depends on |
|------|----------------|-----------|
| `detectionEngine.js` | DOM/MediaSession → `PlaybackSignal` | browser APIs only |
| `platformEnhancers.js` | optional per-host field refiners | DOM (fail-safe) |
| `siteRegistry` (bg + storage) | curated + user-added domains, dynamic injection | `chrome.scripting`, storage |
| `streamingResolve` v2 | `PlaybackSignal` → `Resolution` | TMDb search |
| schema migration | `confidence` column + nullable tv episode | Drizzle |

Each is understandable and testable on its own; the `PlaybackSignal` and
`Resolution` shapes are the only cross-unit contracts.

## Error Handling

- Resolver failure → `null` + logged reason; never breaks the sync request.
- TMDb rate limit → existing proxy + direct fallback path.
- Orphaned content script (extension reload) → existing `extensionAlive()` /
  `safeSendMessage` recovery kept.
- User-add injection failure (permission denied) → surfaced in popup; no crash.

## Testing

- **Pure client functions** extracted & unit-tested: `parseSeasonEpisode`, title
  cleaning/prefix-strip, `PlaybackSignal` assembly from mock MediaSession/DOM.
- **Backend resolver** unit-tested with mocked TMDb: exact match, fuzzy, episode
  by name, show-level fallback, each confidence level, movie-vs-tv.
- **Manual e2e:** load the extension, play on ≥4 platforms incl. one user-added
  site; verify correct `watch_history` rows + confidence.

## Rollout

- Additive migration (safe). Bump extension version. Same revocable sync token.
  No breaking change to existing Netflix backfill path.

## Out of Scope (this spec)

- Mobile companion (sub-project B — separate spec; Android via MediaSession
  companion app, iOS limited/manual).
- Dedicated review/correction UI for synced entries.
- Per-platform authenticated history backfill beyond the existing Netflix path.
