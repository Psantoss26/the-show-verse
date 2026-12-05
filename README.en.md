<div align="center">

<a href="https://theshowverse.com">
  <img src="docs/assets/readme/banner.jpg" alt="The Show Verse: your personal universe of movies and TV" width="100%">
</a>

<br>
<br>

**English** · [Español](README.md)

<br>

**Discover, track and share everything you watch.**<br>
Movies, shows, seasons and episodes in one place, with your lists, your history, your community and your streaming services kept in sync.

<br>

[![Web](https://img.shields.io/badge/🌐_theshowverse.com-Open_the_app-e8b64a?style=for-the-badge&labelColor=111111)](https://theshowverse.com)
[![Docs](https://img.shields.io/badge/📚_Docs-docs/-1f6feb?style=for-the-badge&labelColor=111111)](docs/README.md)
[![Changelog](https://img.shields.io/badge/📝_Changelog-what's_new-2ea043?style=for-the-badge&labelColor=111111)](CHANGELOG.md)
[![License](https://img.shields.io/badge/License-AGPL--3.0-a855f7?style=for-the-badge&labelColor=111111)](LICENSE)

<br>

![Next.js](https://img.shields.io/badge/Next.js_16-000000?style=flat-square&logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React_19-20232a?style=flat-square&logo=react&logoColor=61dafb)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_4-0b1120?style=flat-square&logo=tailwindcss&logoColor=38bdf8)
![Framer Motion](https://img.shields.io/badge/Framer_Motion-111111?style=flat-square&logo=framer&logoColor=white)
![Fastify](https://img.shields.io/badge/Fastify_5-000000?style=flat-square&logo=fastify&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-336791?style=flat-square&logo=postgresql&logoColor=white)
![Drizzle](https://img.shields.io/badge/Drizzle_ORM-1a1a1a?style=flat-square&logo=drizzle&logoColor=c5f74f)
![Redis](https://img.shields.io/badge/Redis-dc382d?style=flat-square&logo=redis&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-5a0fc8?style=flat-square&logo=pwa&logoColor=white)
![Android](https://img.shields.io/badge/Android-3ddc84?style=flat-square&logo=android&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ed?style=flat-square&logo=docker&logoColor=white)
![Vercel](https://img.shields.io/badge/Vercel-000000?style=flat-square&logo=vercel&logoColor=white)

<br>

[Visual tour](#-visual-tour) ·
[Features](#-features) ·
[Ecosystem](#-ecosystem) ·
[Architecture](#%EF%B8%8F-architecture) ·
[Getting started](#-getting-started) ·
[Documentation](#-documentation) ·
[Roadmap](#%EF%B8%8F-roadmap)

</div>

---

## 🎯 What The Show Verse is

In the age of streaming, what you watch is scattered across Netflix, Max, Disney+, Prime Video, Crunchyroll… **The Show Verse** brings it all together in one carefully crafted experience:

<table>
<tr>
<td width="25%" align="center">🔍<br><b>Discover</b><br><sub>Curated dashboards, our own recommendations and search with filters</sub></td>
<td width="25%" align="center">📺<br><b>Track</b><br><sub>History, per-episode progress, "continue watching" and calendar</sub></td>
<td width="25%" align="center">🗂️<br><b>Organize</b><br><sub>Favorites, watchlist, your own lists and collections</sub></td>
<td width="25%" align="center">💬<br><b>Share</b><br><sub>Public profiles, reviews, daily stories and yearly recap</sub></td>
</tr>
</table>

---

## 🎬 Visual tour

> Real screenshots of the app with my account signed in: my ratings, favorites, lists and the view I've chosen on each page. They're regenerated with [`scripts/capture-readme-screenshots.mjs`](scripts/capture-readme-screenshots.mjs). The app is in Spanish.

### 🏠 Home

A full-screen hero with trailer, title logo and quick actions, followed by your personal rows ("Continue watching", recommendations…) and curated content.

<img src="docs/assets/readme/home.jpg" alt="Home with full-screen hero" width="100%">

<img src="docs/assets/readme/home-rows.jpg" alt="Dashboard rows with Continue watching" width="100%">
<p align="center"><sub><b>Dashboard rows</b>: top rated, continue watching, popular, upcoming episodes…</sub></p>

### 🎞️ Movie and show pages

Everything about a title on a single page: poster and backdrop of your choice, awards, where to watch it (including Plex), the row of **action buttons**, the **scoreboard** of ratings (TMDb, Trakt, IMDb, Rotten Tomatoes, Letterboxd…) with community stats, and below it a sticky section menu: cast, seasons, recommendations, awards, media, sentiment, comments and lists that include it.

<table>
<tr>
<td width="50%">
<img src="docs/assets/readme/details-movie.jpg" alt="Inception movie page on desktop">
<p align="center"><sub><b>Movie</b>: your rating, watched and favorite already marked on the buttons</sub></p>
</td>
<td width="50%">
<img src="docs/assets/readme/details-tv.jpg" alt="Breaking Bad show page on desktop">
<p align="center"><sub><b>Show</b>: watched-episode progress on the Trakt button</sub></p>
</td>
</tr>
<tr>
<td width="50%">
<img src="docs/assets/readme/details-movie-scroll.jpg" alt="Movie page scrolled, with the section menu">
<p align="center"><sub><b>When scrolling</b>: sticky section menu and arrows to the previous and next title</sub></p>
</td>
<td width="50%">
<img src="docs/assets/readme/details-tv-scroll.jpg" alt="Show page scrolled, with seasons">
<p align="center"><sub><b>Seasons and cast</b> of the show</sub></p>
</td>
</tr>
</table>

<img src="docs/assets/readme/movie-scroll2.jpg" alt="Collection, awards and artwork gallery" width="100%">
<p align="center"><sub><b>Collection, awards and artwork gallery</b>: pick poster, backdrop and logo by language</sub></p>

#### On mobile

The mobile page isn't the desktop one shrunk down: an immersive header with the full-screen poster and the title logo, action buttons in one row, a compact scoreboard with the ratings you choose in Settings, and a bottom bar with your pages.

<img src="docs/assets/readme/mobile-details.jpg" alt="Inception, Breaking Bad and Interstellar pages on mobile, and the page scrolled" width="100%">
<p align="center"><sub><b>Inception</b>, <b>Breaking Bad</b>, <b>Interstellar</b> and the Inception page scrolled</sub></p>

### 🎛️ Action buttons and their modals

Each button on the page opens its own glass modal, which grows out of the button and shrinks back into it when closed. Favorite and watchlist are toggled with a tap, no modal.

| Button | What it does |
| --- | --- |
| ▶️ **Trailer** | Plays the official trailer (or pick another video of the title) |
| 🎵 **Soundtrack** | Listen to the soundtrack, with optional autoplay and 👍 / 👎 per song |
| 👁️ **Watched (Trakt)** | Watch history; for shows, progress by season and episode |
| ⭐ **Rating** | Your 1–10 rating and the community's vote breakdown |
| ❤️ / 🔖 **Favorite and watchlist** | Add or remove with a tap |
| 📃 **Lists** | Add the title to your lists or create a new one |
| 💬 **Reviews** | Community reviews and yours |
| 👥 **Activity** | What the people you follow have done with the title |
| 🔗 **Links** | TMDb, Trakt, IMDb, Rotten Tomatoes, Letterboxd, JustWatch, Wikipedia… |
| 📤 **Share** | A card of the title ready to share, as an image or video |

<table>
<tr>
<td width="33%">
<img src="docs/assets/readme/action-trailer.jpg" alt="Trailer modal">
<p align="center"><sub><b>Trailer</b></sub></p>
</td>
<td width="33%">
<img src="docs/assets/readme/action-soundtrack.jpg" alt="Soundtrack modal">
<p align="center"><sub><b>Soundtrack</b></sub></p>
</td>
<td width="33%">
<img src="docs/assets/readme/action-rating.jpg" alt="Rating modal">
<p align="center"><sub><b>Rating</b></sub></p>
</td>
</tr>
<tr>
<td width="33%">
<img src="docs/assets/readme/action-trakt.jpg" alt="Trakt watch history modal for a movie">
<p align="center"><sub><b>Watched</b> for a movie</sub></p>
</td>
<td width="33%">
<img src="docs/assets/readme/action-trakt-tv.jpg" alt="Watched episodes modal for a show">
<p align="center"><sub><b>Watched</b> for a show, by episode</sub></p>
</td>
<td width="33%">
<img src="docs/assets/readme/action-lists.jpg" alt="Lists modal">
<p align="center"><sub><b>Lists</b></sub></p>
</td>
</tr>
<tr>
<td width="33%">
<img src="docs/assets/readme/action-reviews.jpg" alt="Reviews modal">
<p align="center"><sub><b>Reviews</b></sub></p>
</td>
<td width="33%">
<img src="docs/assets/readme/action-activity.jpg" alt="Activity modal of the people you follow">
<p align="center"><sub><b>Activity</b> of the people you follow</sub></p>
</td>
<td width="33%">
<img src="docs/assets/readme/action-links.jpg" alt="External links modal">
<p align="center"><sub>External <b>links</b></sub></p>
</td>
</tr>
<tr>
<td width="33%" colspan="3" align="center">
<img src="docs/assets/readme/action-share.jpg" alt="Share modal" width="66%">
<p align="center"><sub><b>Share</b></sub></p>
</td>
</tr>
</table>

### 📺 Seasons and episodes

Every season and every episode has its own page, with the same design as the show's: rating and watched per episode, cast and guest stars, images, and previous/next with arrows (or by swiping on mobile).

<table>
<tr>
<td width="50%">
<img src="docs/assets/readme/season.jpg" alt="Breaking Bad season 5 page">
<p align="center"><sub><b>Season</b>: episodes with rating and watched</sub></p>
</td>
<td width="50%">
<img src="docs/assets/readme/episode.jpg" alt="Breaking Bad episode Ozymandias page">
<p align="center"><sub><b>Episode</b>: ratings, guest cast and stills</sub></p>
</td>
</tr>
</table>

<p align="center">
<img src="docs/assets/readme/mobile-season-episode.jpg" alt="Season and episode on mobile" width="60%">
<br>
<sub><b>On mobile</b>: the season with its poster and the episode with two stacked stills</sub>
</p>

### 📚 Your library

Every personal page in the view you've chosen, with search, filters, sorting, grouping and counters.

<table>
<tr>
<td width="50%">
<img src="docs/assets/readme/favorites.jpg" alt="Favorites">
<p align="center"><sub><b>Favorites</b></sub></p>
</td>
<td width="50%">
<img src="docs/assets/readme/watchlist.jpg" alt="Watchlist">
<p align="center"><sub><b>Watchlist</b></sub></p>
</td>
</tr>
<tr>
<td width="50%">
<img src="docs/assets/readme/history.jpg" alt="History">
<p align="center"><sub><b>History</b> grouped by month, with calendar</sub></p>
</td>
<td width="50%">
<img src="docs/assets/readme/continue.jpg" alt="Continue watching">
<p align="center"><sub><b>Continue watching</b>: what was detected on your services and what you added by hand</sub></p>
</td>
</tr>
<tr>
<td width="50%">
<img src="docs/assets/readme/inprogress.jpg" alt="In progress">
<p align="center"><sub><b>In progress</b>: progress by season and episode</sub></p>
</td>
<td width="50%">
<img src="docs/assets/readme/completed.jpg" alt="Completed">
<p align="center"><sub><b>Completed</b></sub></p>
</td>
</tr>
<tr>
<td width="50%" colspan="2">
<img src="docs/assets/readme/biblio.jpg" alt="Plex library">
<p align="center"><sub><b>Library</b>: your Plex server</sub></p>
</td>
</tr>
</table>

### 📲 Quick side panel in phone view

From any personal page, tapping a title opens its page in a **docked side panel** without leaving the page: the grid rearranges next to it. In **phone view** the panel reproduces the mobile page (poster with logo, buttons, scoreboard and every section as you scroll), and you can move from one title to another without closing it. How title pages open (centered or side panel, overlaid or docked, desktop or phone view, or full page) is chosen in Settings.

<img src="docs/assets/readme/drawer-favorites.jpg" alt="Favorites with the Inception page open in the side panel" width="100%">
<p align="center"><sub><b>Opened from Favorites</b></sub></p>

<table>
<tr>
<td width="50%">
<img src="docs/assets/readme/drawer-watchlist.jpg" alt="Watchlist with the Breaking Bad page in the side panel">
<p align="center"><sub><b>Opened from Watchlist</b></sub></p>
</td>
<td width="50%">
<img src="docs/assets/readme/drawer-watchlist-scroll.jpg" alt="Side panel scrolled, with scoreboard and details">
<p align="center"><sub><b>When scrolling</b>: scoreboard, stats and sections</sub></p>
</td>
</tr>
</table>

### 👤 Profile

Public profile at `/u/[username]` with tabs for level, stats, neural view, activity, diary, reviews, favorites, watchlist, ratings, lists and social.

<img src="docs/assets/readme/profile.jpg" alt="Profile with favorite movies and shows, level and activity" width="100%">
<p align="center"><sub><b>Profile</b>: favorite movies and shows, level, year summary and activity</sub></p>

<table>
<tr>
<td width="50%">
<img src="docs/assets/readme/stats.jpg" alt="Stats">
<p align="center"><sub><b>Stats</b>: monthly activity, hours watched, streaks, favorite time and day</sub></p>
</td>
<td width="50%">
<img src="docs/assets/readme/level.jpg" alt="Level">
<p align="center"><sub><b>Level</b>: rank, XP, achievements and where your experience comes from</sub></p>
</td>
</tr>
</table>

<img src="docs/assets/readme/neuronal.jpg" alt="Neural view" width="100%">
<p align="center"><sub><b>Neural view</b>: a graph of everything you've watched, linked by genres and franchises</sub></p>

### 💬 Social · Today

The highlights of what the people you follow (or the whole community) have watched, rated and reviewed today, yesterday or this week.

<img src="docs/assets/readme/social.jpg" alt="Social, Today view" width="100%">
<p align="center"><sub><b>Today</b>: featured story, what the people you follow have watched and the most active members</sub></p>

<p align="center">
<img src="docs/assets/readme/stories-hover.jpg" alt="Today stories with the title card" width="60%">
<br>
<sub><b>Stories</b> by title; on hover, the poster flips and shows the title card</sub>
</p>

### 🧭 Explore

<table>
<tr>
<td width="50%">
<img src="docs/assets/readme/movies.jpg" alt="Movies">
<p align="center"><sub><b>Movies</b></sub></p>
</td>
<td width="50%">
<img src="docs/assets/readme/series.jpg" alt="Shows">
<p align="center"><sub><b>Shows</b></sub></p>
</td>
</tr>
<tr>
<td width="50%">
<img src="docs/assets/readme/discover.jpg" alt="Discover">
<p align="center"><sub><b>Discover</b>: search, type, sorting, advanced filters and several views</sub></p>
</td>
<td width="50%">
<img src="docs/assets/readme/calendar.jpg" alt="Calendar">
<p align="center"><sub><b>Calendar</b> of releases and of your episodes</sub></p>
</td>
</tr>
<tr>
<td width="50%">
<img src="docs/assets/readme/lists.jpg" alt="Community lists">
<p align="center"><sub>Community <b>lists and collections</b></sub></p>
</td>
<td width="50%">
<img src="docs/assets/readme/person.jpg" alt="Person page">
<p align="center"><sub><b>People</b>: biography, filmography, awards and photos</sub></p>
</td>
</tr>
</table>

### 📱 On mobile

A design of its own for mobile (not a shrunk-down version): immersive headers, a configurable bottom bar, gestures to move between titles, a preview when you long-press a card, and an installable PWA.

<img src="docs/assets/readme/mobile-showcase.jpg" alt="Home, title page, Favorites, In progress, Profile and Social on mobile" width="100%">

---

## ✨ Features

<table>
<tr>
<td width="33%" valign="top">

### 🎬 Catalog
- Curated dashboards and our own recommendations
- Pages for movies, shows, seasons, episodes and people
- Scoreboard with ratings from 8+ sources
- Trailers, soundtracks and where to watch
- Artwork by language (en → es → original)

</td>
<td width="33%" valign="top">

### 📊 Tracking
- History and per-episode progress
- Continue watching, completed and ongoing
- Your own ratings from 0 to 10
- Personal release calendar
- Viewing stats

</td>
<td width="33%" valign="top">

### 🗂️ Library
- Favorites and watchlist with several views
- Your own lists and collections
- Import from Trakt, TMDb, IMDb and Letterboxd
- Export your data
- Plex integration

</td>
</tr>
<tr>
<td width="33%" valign="top">

### 👥 Social
- Public profiles and followers
- **Today** view with daily stories
- Reviews, sentiment and likes
- "Your friends" on every title page
- Share title pages and lists as images

</td>
<td width="33%" valign="top">

### 🏆 Gamification
- Levels, XP and 8 ranks
- Watching streaks
- 38 achievements
- Shareable yearly recap

</td>
<td width="33%" valign="top">

### ⚡ Experience
- PWA with offline mode
- Push notifications (web and Android)
- Transitions and liquid glass
- Instant back navigation with live screens
- Automatic streaming sync

</td>
</tr>
</table>

<details>
<summary><b>📖 See the details of each area</b></summary>
<br>

| Area | What it includes | Document (Spanish) |
|---|---|---|
| Today | Full-screen stories, featured, "For you", feed by title/person/time and most active | [hoy.md](docs/features/hoy.md) |
| Social and profiles | `/u/[username]`, following, Members, neural view | [social-y-perfiles.md](docs/features/social-y-perfiles.md) |
| Community | Comments, reviews, sentiment, community lists | [comunidad.md](docs/features/comunidad.md) |
| Levels and achievements | XP, ranks, streaks and achievements | [niveles-y-logros.md](docs/features/niveles-y-logros.md) |
| Yearly recap | "Your year in The Show Verse" | [recap-anual.md](docs/features/recap-anual.md) |
| User pages | Continue watching, completed, recommendations, imports | [paginas-de-usuario.md](docs/features/paginas-de-usuario.md) |
| Mobile preview | Long-pressing a card opens its preview | [vista-previa-movil.md](docs/features/vista-previa-movil.md) |
| Streaming detections | Extension and Android app: what is detected and how it's corrected | [detecciones-streaming.md](docs/features/detecciones-streaming.md) |
| Notifications | Push and in-app alerts | [push-notifications.md](docs/integrations/push-notifications.md) |

</details>

---

## 🔌 Integrations

<img src="docs/assets/readme/integrations.jpg" alt="Integrated services" width="100%">

| Service | What for |
|---|---|
| **TMDb** | Metadata, images, cast and search |
| **Trakt** | Stats, lists and history import |
| **IMDb · Rotten Tomatoes · Metacritic · FilmAffinity** | Ratings scoreboard (via OMDb and our own sources) |
| **Letterboxd · IMDb** | Import via export files and RSS |
| **Plex** | Your library and playback |
| **JustWatch** | Where to watch each title |
| **Spotify** | Soundtrack of each title |
| **Wikipedia · SeriesGraph** | Links and episode charts |

---

## 🌌 Ecosystem

```mermaid
flowchart LR
    subgraph Clients
        W["🌐 Web / PWA<br/>Next.js 16"]
        E["🧩 Browser extension<br/>netflix-extension/"]
        A["🤖 Android app<br/>android-companion/"]
    end
    subgraph Server
        API["⚡ API /v1<br/>Fastify 5"]
        DB[("🐘 PostgreSQL<br/>Drizzle ORM")]
        R[("🟥 Redis<br/>cache")]
    end
    X["🎬 TMDb · Trakt · OMDb<br/>Plex · Spotify · JustWatch"]

    W -- "/api routes (BFF)" --> API
    E -- "streaming detections" --> API
    A -- "detections + FCM push" --> API
    W --> X
    API --> DB
    API --> R
    API --> X
```

| Piece | What it does | Where |
|---|---|---|
| 🌐 **Web and PWA** | The full app, installable and with offline mode | [`src/`](src) |
| ⚡ **Backend** | Our own API: accounts, library, community, levels, recap, push | [`backend/`](backend) · [reference](docs/backend/backend_api_reference.md) |
| 🧩 **Extension** | Detects what you watch on Netflix, Prime Video, Max, Disney+, Crunchyroll… | [`netflix-extension/`](netflix-extension) |
| 🤖 **Android app** | Playback detection on your phone and notifications | [`android-companion/`](android-companion) · [guide](docs/apps/Companion-Apps.md) |

---

## 🏗️ Architecture

<table>
<tr>
<td width="50%" valign="top">

#### Frontend
| | |
|---|---|
| Framework | **Next.js 16** (App Router, RSC) |
| UI | **React 19**, Tailwind CSS 4 |
| Animation | Framer Motion 12, WAAPI, scroll-driven animations |
| Carousels | Swiper |
| Charts | Recharts, d3-force |
| Icons | Lucide |
| Offline | Custom service worker + action queue |

</td>
<td width="50%" valign="top">

#### Backend and infrastructure
| | |
|---|---|
| API | **Fastify 5** + Zod + Swagger |
| Data | **PostgreSQL** + Drizzle ORM |
| Cache | Redis (ioredis) |
| Auth | Own JWTs (jose), Google OAuth |
| Push | web-push + FCM |
| Deployment | Vercel · Docker on a NAS + Cloudflare Tunnel |
| CI/CD | GitHub Actions |

</td>
</tr>
</table>

More detail in [`docs/architecture/`](docs/architecture/Architecture.md) and [`docs/infrastructure/`](docs/infrastructure/README.md) (in Spanish).

---

## 🚀 Getting started

### Requirements

- **Node.js 22+**
- **Docker Engine** and **Docker Compose v2** (PostgreSQL 18 and Redis 7 run in containers)
- A **TMDb** key (required) and, optionally, Google, Trakt, OMDb and Spotify keys

### Installation

```bash
git clone https://github.com/Psantoss26/the-show-verse.git
cd the-show-verse
npm ci
npm --prefix backend ci
cp .env.example .env
cp backend/.env.example backend/.env
npm run local:setup
```

Fill in the keys in `.env` and `backend/.env`. `local:setup` generates the local configuration (`.env.development.local` and `backend/.env.local`) without touching your `.env` files.

### Daily start

In two terminals:

```bash
npm run dev
```

```bash
npm --prefix backend run dev
```

| Service | URL |
|---|---|
| Web | http://localhost:3000 |
| API | http://localhost:3001 |

The backend starts the containers, waits until they're healthy and applies the migrations. Full guide (in Spanish): [ARRANQUE-LOCAL.md](docs/getting-started/ARRANQUE-LOCAL.md).

<details>
<summary><b>🧰 Useful scripts</b></summary>
<br>

| Script | What it does |
|---|---|
| `npm run dev` | Web in development mode |
| `npm run backend:dev` | API in development mode |
| `npm run db:up` / `db:down` | Starts or stops PostgreSQL and Redis |
| `npm run db:reset` | Drops and recreates the local database |
| `npm run db:sync-prod` | Copies the production database to local |
| `npm run backend:migrate` | Applies the migrations |
| `npm run build` | Production build |
| `npm run lint` | ESLint |

</details>

<details>
<summary><b>🔑 Set up Trakt and Spotify (optional)</b></summary>
<br>

**Trakt**
1. Create an application at [trakt.tv/oauth/applications](https://trakt.tv/oauth/applications/new).
2. Add `http://localhost:3000/api/trakt/auth/callback` as a Redirect URI (and your domain in production).
3. Copy `TRAKT_CLIENT_ID` and `TRAKT_CLIENT_SECRET` into `.env`.

**Spotify** (improves the soundtrack modal)
1. Create an app at [Spotify for Developers](https://developer.spotify.com/dashboard) with **Web API** and the Redirect URI `https://<your-domain>/api/spotify/callback`.
2. Copy `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET` and `SPOTIFY_REDIRECT_URI` into `.env`.
3. Open `/api/spotify/login`, authorize and save the `SPOTIFY_REFRESH_TOKEN` that is shown.

**Google**: authorize `http://localhost:3000/api/auth/google/callback` ([guide](docs/backend/google_auth_setup.md)).

</details>

<details>
<summary><b>📸 Regenerate the README screenshots</b></summary>
<br>

With the web and the API running against the local database, the script signs in as a real user of that database (`pablosantos` by default, change it with `README_USERNAME`) using a signed token in an isolated browser: it doesn't touch your browser session or write anything to the account. It fails if the session isn't signed in.

```bash
PLAYWRIGHT_MODULE=/path/to/playwright-core/index.mjs CHROME_PATH=/usr/bin/google-chrome node scripts/capture-readme-screenshots.mjs
```

Pass screenshot names (`details-movie action-share …`) to redo only those, and `README_STORAGE=views.json` to set the view of each page (the `showverse:*` keys in `localStorage`).

</details>

---

## 📁 Structure

```
the-show-verse/
├── src/
│   ├── app/               # Pages (App Router) and /api routes (BFF to the backend)
│   ├── components/        # UI components (title pages, dashboards, social, profile…)
│   └── context/           # Global state (session, preferences)
├── backend/               # Fastify API + Drizzle + migrations
├── netflix-extension/     # Browser extension that detects what you watch
├── android-companion/     # Companion Android app
├── deploy/                # Local Docker, NAS and Postgres
├── scripts/               # Local setup, data sync, recordings
├── docs/                  # Documentation (Obsidian vault)
└── public/                # Logos, PWA icons and static assets
```

---

## 📚 Documentation

The [`docs/`](docs/README.md) folder is an Obsidian vault, written in Spanish; start with [Home.md](docs/Home.md).

| | |
|---|---|
| ✨ [Features](docs/features/Features.md) | What the user sees in each area |
| 🖥️ [Frontend](docs/frontend/Frontend.md) | Next pages, components and API routes |
| ⚡ [Backend](docs/backend/Backend.md) | Endpoints, deployment and testing |
| 🏗️ [Architecture](docs/architecture/Architecture.md) | Technical overview of the system |
| 🐳 [Infrastructure](docs/infrastructure/README.md) | Local, Docker, NAS, Cloudflare and CI/CD |
| 📘 [Guides](docs/integrations/Integrations.md) | Cache, Plex, JustWatch, glass buttons… |
| 📝 [Changelog](CHANGELOG.md) | Recent changes |

---

## 🗺️ Roadmap

The up-to-date status is in [`docs/ROADMAP.md`](docs/ROADMAP.md).

<table>
<tr>
<td width="50%" valign="top">

#### ✅ Done
- Our own backend (Fastify + PostgreSQL + Redis)
- Own accounts, TMDb and Google sign-in
- Ratings for movies, shows, seasons and episodes
- PWA with offline mode and push
- Data import and export
- Social, community and Today view
- Streaming sync (extension + Android)
- Levels, ranks and achievements
- Recommendation engine and yearly recap

</td>
<td width="50%" valign="top">

#### ⏳ To do
- Finish removing Trakt from the frontend
- Publish the app on Google Play
- More E2E tests and accessibility (WCAG 2.1)
- Customizable themes
- Watch together

</td>
</tr>
</table>

---

## 🤝 Contributing

Contributions are welcome, in Spanish or English. The full guide (setup, checks and what to document) is in [CONTRIBUTING.md](CONTRIBUTING.md). In short:

1. Fork the repo and create a branch from `develop`: `git checkout -b feature/my-improvement`.
2. Follow ESLint and the style of the code you touch.
3. If you change something visible, add a line to [`CHANGELOG.md`](CHANGELOG.md) and update its document in `docs/` in the same PR (see [`AGENTS.md`](AGENTS.md)).
4. Open a Pull Request against `develop`, with screenshots if there are visual changes.

Found a bug or have an idea? Open an [issue](../../issues/new/choose). To get started, look for the ones labeled [`good first issue`](../../issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22). Everyone who takes part follows the [code of conduct](CODE_OF_CONDUCT.md), and security issues are reported privately as described in [SECURITY.md](SECURITY.md).

---

## 📄 License

The code is released under the [GNU Affero General Public License v3.0 or later](LICENSE). You can use, study, modify and share it; if you offer a modified version as a public service, you must publish your changes under the same license.

Logos, names and data of third-party services (TMDb, Trakt, IMDb, streaming services…) belong to their owners and are not covered by this license.

---

## 🙏 Acknowledgements

Movie and TV data by [TMDb](https://www.themoviedb.org/) (this product uses the TMDb API but is not endorsed or certified by TMDb) and [Trakt](https://trakt.tv/). Thanks also to the whole open source ecosystem it's built on.

---

<div align="center">

<img src="public/logo-final-titulo-sinFondo.png" alt="The Show Verse" width="260">

**Made with ❤️ and lots of ☕ by [Psantoss26](https://github.com/Psantoss26)**

⭐ If you like the project, give it a star ⭐

[⬆️ Back to top](#)

</div>
