# A (Social) Media Integrator

A read-only web application that connects **Mastodon** and **Bluesky** accounts. The goal is to bring posts from both platforms into one chronological feed, with filters for date, author, and account.

> **Project status: Phase 7 of 8 — application complete**
>
> Registration/login, social-account linking, both platform adapters, sync, the merged feed with cursor pagination and server-side filters, and the finished web pages are implemented and tested. Final delivery material (Phase 8) is in progress. See [Current status and scope](#current-status-and-scope).

## Contents

- [Project overview](#project-overview)
- [Feed refresh strategy: latest posts](#feed-refresh-strategy-latest-posts)
- [Current status and scope](#current-status-and-scope)
- [Technology stack](#technology-stack)
- [Repository structure](#repository-structure)
- [Prerequisites](#prerequisites)
- [Getting started](#getting-started)
- [Environment variables](#environment-variables)
- [Connecting social accounts](#connecting-social-accounts)
- [API reference](#api-reference)
- [Tests and quality checks](#tests-and-quality-checks)
- [Security notes](#security-notes)
- [Known limitations](#known-limitations)
- [Troubleshooting](#troubleshooting)
- [Next phases](#next-phases)

## Project overview

The application is a university team project (course NETW903). A user creates an account in the app, links their Mastodon and Bluesky accounts, and sees posts from both in **one feed ordered by date and time**, with filters for date, author, account, and platform.

Each platform returns a different JSON format. A platform **adapter** converts it into one shared `Post` model, so the database, the feed, and the user interface only ever deal with one format.

### Supported platforms

| Platform | Connection method | Posts endpoint | Status |
|---|---|---|---|
| Mastodon | OAuth 2.0 authorization-code flow | `GET /api/v1/timelines/home` | Linking, adapter, and sync implemented |
| Bluesky | Handle + app password | `GET /xrpc/app.bsky.feed.getTimeline` | Linking, adapter, sync, and token refresh implemented |

The application is read-only. It does not post, like, reply to, or follow accounts.

### How the application is structured

```mermaid
flowchart TD
    Browser[React + Vite frontend]
    API[Express API]
    Auth[App authentication]
    Connect[Account linking]
    Sync[Sync service]
    Feed[Feed service]
    Registry[Adapter registry]
    MA[Mastodon adapter]
    BA[Bluesky adapter]
    DB[(SQLite via Prisma)]
    Mastodon[Mastodon instance]
    Bluesky[Bluesky service]

    Browser -->|/api requests| API
    API --> Auth
    API --> Connect
    API -->|POST /api/sync| Sync
    API -->|GET /api/feed| Feed
    Auth --> DB
    Connect --> DB
    Connect -->|OAuth 2.0| Mastodon
    Connect -->|Create / refresh session| Bluesky
    Sync --> Registry
    Registry --> MA
    Registry --> BA
    MA -->|home timeline| Mastodon
    BA -->|getTimeline| Bluesky
    Sync -->|upsert posts| DB
    Feed -->|filtered, paginated query| DB
```

**Data flow:**

1. **Linking:** the user connects each social account once. Its tokens are stored encrypted (AES-256-GCM).
2. **Sync (`POST /api/sync`):** the Refresh button. For every linked account in parallel, the backend:
   - decrypts the tokens and refreshes them if they have expired;
   - asks that platform's adapter for the newest posts;
   - saves the posts with an upsert, so there are no duplicates.
3. **Feed (`GET /api/feed`):** reads **only from our database**, with the filters and pagination applied in the SQL query. It does not call the platforms, so it is fast and still works when a platform is down.

The Vite development server proxies `/api` requests to Express. This keeps the browser requests on the frontend origin during development and allows the session cookie to be used without a separate browser CORS configuration.

## Feed refresh strategy: latest posts

**We chose to fetch the *latest* posts, not the most popular ones.**

On both platforms the application reads the signed-in user's **home timeline**: posts from the accounts that user follows, newest first.

| Platform | Endpoint | Order |
|---|---|---|
| Mastodon | `GET /api/v1/timelines/home` | Reverse-chronological (newest first) |
| Bluesky | `GET /xrpc/app.bsky.feed.getTimeline` | Reverse-chronological (newest first) |

Reasons for this choice:

- The project requires one feed from both sources **ordered by date/time**. Both home-timeline endpoints already return posts in that order, so merging them by `createdAt` gives a correct timeline.
- "Popular" is ranked differently on each platform (Mastodon *trends* vs. Bluesky algorithmic feeds) and has no shared meaning, so a merged "popular" feed would not be comparable.
- The user sees their own accounts' feeds, which is what "login with your social accounts" implies.

Pressing **Refresh** calls `POST /api/sync`, which fetches the newest page of each linked account's home timeline. The posts are stored with an upsert on their unique id, so refreshing again never creates duplicate rows.

Posts keep their media (photos, videos, GIFs) as structured `media` items. Each item has a `type`, the file `url`, an optional `previewUrl` thumbnail, and optional `alt` text. Bluesky videos are HLS streams (`.m3u8`) and are played in the browser with hls.js.

## Current status and scope

### Implemented (Phases 1–7)

- Express API and React/Vite frontend scaffold.
- Prisma schema and SQLite development database.
- User registration and login.
- Password hashing with Argon2.
- JWT session cookie and authentication middleware.
- `GET /api/auth/me` for the current session.
- Mastodon per-instance app registration and cached client credentials.
- Mastodon OAuth 2.0 start and callback flow.
- Single-use, expiring OAuth state values tied to the signed-in user.
- Bluesky login using an app password.
- AES-256-GCM encryption for stored social access and refresh tokens.
- Bluesky access-token refresh, used automatically during sync (before fetching if the token has expired, and once more if the platform rejects it).
- Linked-account listing and unlinking.
- Account responses omit social access tokens and refresh tokens.
- Input validation, typed API errors, rate limiting, Helmet, restricted CORS, and Mastodon instance host checks.
- Backend tests for authentication, account linking, refresh behavior, encryption, and Mastodon instance validation.
- **Phase 4:** Mastodon and Bluesky adapters that fetch the home timeline and convert it into the shared `Post` model, including images, videos (Bluesky HLS), GIFs, reposts/boosts, and content warnings. Malformed posts are skipped instead of failing the page.
- **Phase 5:** `POST /api/sync` fetches all linked accounts in parallel (`Promise.allSettled`), refreshes expired Bluesky tokens, upserts posts without duplicates, and skips accounts synced less than 25 seconds ago. `GET /api/feed` returns the merged feed newest first with cursor pagination.
- **Phase 6:** server-side filters on `GET /api/feed`: inclusive date range, author (case-insensitive partial match on name or handle), account, and platform, combined with AND.
- Unit tests for both adapters (saved sample payloads) and the feed query logic, plus an integration test of the sync → feed flow on a real SQLite database.
- **Phase 7:** the web pages, described in [The web app (frontend)](#the-web-app-frontend):
  - sign-in and registration;
  - account connection, with Mastodon OAuth and a Bluesky app-password form;
  - the merged feed, with Refresh, filters kept in the URL, "Load more", and photo, video (HLS) and GIF playback;
  - loading, empty and error states.

### Not implemented yet

| Planned phase | Features |
|---|---|
| Phase 8 — Quality and delivery | Final documentation, architecture write-up for the report, and demo script (Docker is out of scope) |

## The web app (frontend)

| Page | Route | What it does |
|---|---|---|
| Sign in / Register | `/login`, `/register` | Creates the app session, with labelled fields, errors shown under the field they belong to, and a button that stays disabled until both fields are filled. After registering, the user is sent to `/connect`. Signed-out users who open a protected page are sent here and returned afterwards. |
| Accounts | `/connect` | One row per linked account: avatar, display name, handle, platform, status (**Connected** / **Session expired** / **Sync failed**), last sync, **Reconnect** and **Disconnect** (with a confirmation dialog). A Mastodon card (server name with suggestions and format check → the server's own login page) and a Bluesky card (handle + app password). |
| Feed | `/feed` (and `/`) | Story-style row of linked accounts (tap one to filter by it), author search, platform chips (All / Mastodon / Bluesky) and a date range. Newest posts first, loaded 20 at a time as you scroll (with a **Load more** fallback). **Refresh** runs a sync and shows "Updated 2 min ago". |

How it works:

- **Navigation:**
  - desktop (≥ 1024 px): a left sidebar with labels, and the account menu (with **Sign out**) at the bottom;
  - tablet (640–1023 px): the same sidebar as a narrow icon rail;
  - mobile: a floating bottom bar, with the account menu in the header.
- **Signing out** is an action in the account menu, with a confirmation step; it is not a page.
- **Filters live in the URL query string** (for example `/feed?platform=bluesky&author=jane`), so a filtered view survives a reload and can be bookmarked. The author box waits 350 ms after typing before it searches.
- **Every filter is applied by the server** (`GET /api/feed`), so loading more posts continues the same filtered list.
- **New posts:**
  - while the Feed is open it checks for new posts every 30 seconds;
  - near the top they simply appear; further down a **"N new posts ↑"** pill appears, so the list you are reading never jumps.
- **Post cards:**
  - the author, a short time ("3m"), a platform badge, and repost/boost attribution;
  - links, @mentions and #hashtags are clickable;
  - **Show more** for long posts;
  - read-only reply/repost/like counts (plain text, not buttons);
  - an **Open on Mastodon/Bluesky** link.
- **Content warnings and sensitive media:**
  - the text behind a Mastodon content warning stays hidden until **Show** is pressed;
  - media marked sensitive (or Bluesky adult/graphic labels) is blurred until clicked.
- **Media:**
  - photos open in an in-app viewer (arrow keys, Escape, alt text as the caption);
  - GIFs play as silent loops;
  - Bluesky videos (`.m3u8` HLS streams) play with **hls.js**, which is only downloaded when a video is first shown (Safari plays HLS natively).
- **Post text is rendered as text, never as HTML.** Links are turned into safe React `<a>` elements, so a post cannot inject markup.
- **Errors per platform:**
  - if one platform fails during a refresh, a banner for that platform says so ("Couldn’t reach Bluesky · Retry", or "session expired · Reconnect"), while the other platform's posts stay visible;
  - the failure is also saved on the account, so the Accounts page shows it later.
- **Session handling:** `AuthContext` asks `GET /api/auth/me` on start. Any `401` from the API (session expired) signs the user out and sends them to the sign-in page.
- **Toasts:** short messages such as "Bluesky connected".
- **Tab titles:** each page sets its own browser tab title, for example "Feed · Media Integrator".

Design ("Soft Sky"):

- **Colours:**
  - white cards on a pale-blue, dotted background (the same on every page);
  - one blue accent;
  - the platform colours (Mastodon purple, Bluesky blue) are used only for badges, marks and their own buttons.
- **Design tokens** at the top of `frontend/src/index.css`: colours, a type scale (13/14/16/20/24/32/40 px), an 8 px spacing scale, radii, shadows and layout widths. Components use only these variables. From 1024 px wide the root size grows to 18 px, so all text grows by 12.5%, and the sidebar, content widths and control heights grow with it.
- **Readability:**
  - body text is 16 px, and helper text at least 14 px;
  - inputs and main buttons are 44–48 px tall;
  - every text colour meets WCAG AA contrast (4.5:1) on both white and the blue background;
  - every control has a visible keyboard focus ring.
- **Fonts:** Onest for text and Instrument Serif (italic) for page titles, self-hosted through `@fontsource` (no external font requests).
- **Breakpoints:**
  - mobile < 640 px;
  - tablet 640–1023 px;
  - desktop ≥ 1024 px;
  - wide ≥ 1280 px, where the Feed adds a side panel with account health and how the feed works.
- **Motion:** animations turn off when the system asks for reduced motion.

## Technology stack

| Area | Technology |
|---|---|
| Runtime | Node.js 24 or 26 (LTS) |
| Package management | npm workspaces |
| Backend | Express 5 + TypeScript |
| Validation | Zod |
| ORM / database | Prisma 6 + SQLite |
| Password hashing | Argon2 |
| Social-token encryption | Node.js crypto, AES-256-GCM |
| Session | JWT in an httpOnly cookie |
| Backend tests | Vitest + Supertest |
| Frontend | React 19 + Vite 7 + TypeScript |
| Routing | React Router 7 |
| Styling | Plain CSS (custom properties), fonts via `@fontsource` |
| Video playback | hls.js (Bluesky HLS streams), loaded on demand |

The project uses the dependency versions recorded in the root `package-lock.json`. Use `npm ci` so every teammate installs the same locked dependency versions.

## Repository structure

```text
social-media-integrator/
├── backend/
│   ├── prisma/
│   │   ├── migrations/      # Committed migration history (shared by the team)
│   │   └── schema.prisma
│   ├── src/
│   │   ├── adapters/        # One adapter per platform + the registry (index.ts)
│   │   │   ├── index.ts     # platform -> adapter map
│   │   │   ├── mastodon.ts  # home timeline -> Post[]
│   │   │   └── bluesky.ts   # getTimeline -> Post[]
│   │   ├── config/          # Environment validation
│   │   ├── lib/             # Prisma, crypto, JWT, cookies, HTTP, SSRF and HTML-to-text helpers
│   │   ├── middleware/      # Authentication, rate limits and error handling
│   │   ├── routes/          # health, auth, accounts, connect, sync and feed endpoints
│   │   ├── schemas/         # Zod request schemas (auth, connect, feed query)
│   │   ├── services/
│   │   │   ├── bluesky/     # Bluesky session and connection logic
│   │   │   ├── mastodon/    # Mastodon OAuth and app registration
│   │   │   ├── syncService.ts   # POST /api/sync: parallel fetch, refresh, upsert
│   │   │   ├── feedService.ts   # GET /api/feed: filters + cursor pagination
│   │   │   └── postStore.ts     # Post <-> database row, duplicate-free upsert
│   │   └── types/           # Shared domain/API/adapter types
│   ├── tests/
│   │   ├── fixtures/        # Saved sample Mastodon/Bluesky payloads
│   │   ├── integration/     # Sync -> feed tests on a real SQLite database
│   │   └── *.test.ts        # Unit tests
│   ├── .env.example
│   ├── package.json
│   ├── tsconfig.json
│   └── vitest.config.ts     # "unit" and "integration" test projects
├── frontend/
│   ├── public/favicon.svg
│   ├── src/
│   │   ├── auth/            # AuthContext: current user, login/register/logout
│   │   ├── components/      # PostCard, MediaGrid, HlsVideo, FilterBar, AccountRail, Layout, ...
│   │   ├── lib/             # API client, typed endpoints, formatting, debounce hook
│   │   ├── pages/           # AuthPage, ConnectPage, FeedPage, NotFoundPage
│   │   ├── App.tsx          # Routes
│   │   ├── index.css        # The whole design: tokens + component styles
│   │   ├── main.tsx         # Entry: fonts, AuthProvider, router
│   │   └── types.ts         # Types mirroring the API responses
│   ├── .env.example
│   ├── package.json
│   └── vite.config.ts
├── package-lock.json
├── package.json
└── README.md
```

## Prerequisites

- **Node.js 24 or 26 (LTS)** and the npm version included with it. The project is tested on Node.js 24.15. See the [official Node.js release schedule](https://github.com/nodejs/Release#release-schedule).
- On Windows, keep the project in a folder whose path has **no `&` character** (for example `D:\NetwServ`, not `D:\Netw&Serv`). npm scripts break on such paths.
- Git.
- OpenSSL, or another secure way to generate random secrets.
- A Mastodon account for testing Mastodon linking.
- A Bluesky account for testing Bluesky linking.

No paid API access or credit card is required for the supported integrations.

## Getting started

Run these steps from the repository root.

### 1. Clone the repository

```bash
git clone <repository-url>
cd <repository-folder>
```

Replace the placeholders with the repository URL and folder name after the project is pushed.

### 2. Install dependencies

```bash
npm ci
```

This installs the root workspaces and uses the committed lockfile.

### 3. Create local environment files

macOS / Linux:

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

Windows PowerShell:

```powershell
Copy-Item backend/.env.example backend/.env
Copy-Item frontend/.env.example frontend/.env
```

### 4. Configure the backend secrets

Generate a JWT signing secret and a separate encryption key:

```bash
openssl rand -base64 48
openssl rand -hex 32
```

Copy the first output into `JWT_SECRET` and the second output into `TOKEN_ENCRYPTION_KEY` in `backend/.env`.

- `JWT_SECRET` must be at least 32 characters.
- `TOKEN_ENCRYPTION_KEY` must be exactly 64 hexadecimal characters (32 bytes).
- Do not reuse the same value for both variables.
- Do not commit either `.env` file or share its contents.

See [Environment variables](#environment-variables) for the full list.

### 5. Generate Prisma Client and create the database

```bash
npm run prisma:generate --workspace backend
npm run prisma:migrate --workspace backend
```

The migration history is committed in `backend/prisma/migrations/`. The second command creates `backend/prisma/dev.db` and applies those migrations, so every teammate gets the same schema. Do **not** pass `--name` here: that creates a new migration.

If you change `schema.prisma`, create a migration with a descriptive name (for example `npm run prisma:migrate --workspace backend -- --name add_post_language`) and commit the new folder together with the schema change. If you created your database before the `init` migration was regenerated (media support), Prisma will report drift. Delete `backend/prisma/dev.db` and run the command again. This erases local test data only.

### 6. Start the backend

Open a terminal at the repository root:

```bash
npm run dev:backend
```

The API runs at:

```text
http://localhost:4000
```

Check that it is responding:

```bash
curl http://localhost:4000/api/health
```

Expected response shape:

```json
{
  "status": "ok",
  "time": "2026-12-06T12:00:00.000Z"
}
```

The timestamp will be different each time.

### 7. Start the frontend

Open a **second terminal** at the repository root:

```bash
npm run dev:frontend
```

Open:

```text
http://localhost:5173
```

You are sent to the sign-in page. Create an account, then link Mastodon and/or Bluesky on the Accounts page; the feed loads after that.

## Environment variables

### Backend — `backend/.env`

| Variable | Required | Description | Local development value |
|---|---|---|---|
| `NODE_ENV` | No | Runtime mode | `development` |
| `PORT` | No | Express port | `4000` |
| `DATABASE_URL` | Yes | Prisma database connection string | `file:./dev.db` |
| `FRONTEND_ORIGIN` | Yes | Allowed frontend origin for CORS | `http://localhost:5173` |
| `BACKEND_PUBLIC_URL` | Yes | Public base URL used to build the Mastodon OAuth callback | `http://localhost:4000` |
| `JWT_SECRET` | Yes | Secret used to sign app session JWTs; at least 32 characters | Generate with `openssl rand -base64 48` |
| `TOKEN_ENCRYPTION_KEY` | Yes | 32-byte AES-256-GCM key, represented by 64 hex characters | Generate with `openssl rand -hex 32` |

The backend validates these values at startup and exits with a configuration error if a required value is missing or invalid.

**Important for deployment:** `BACKEND_PUBLIC_URL` must be the externally reachable backend URL, and the OAuth callback must be reachable at:

```text
<BACKEND_PUBLIC_URL>/api/connect/mastodon/callback
```

For production, use HTTPS and configure the correct frontend and backend origins.

### Frontend — `frontend/.env`

| Variable | Required | Description | Default |
|---|---|---|---|
| `VITE_API_PROXY_TARGET` | No | Backend target for the Vite `/api` proxy | `http://localhost:4000` |

Do not put secrets in frontend environment variables. Vite variables are exposed to the browser bundle.

## Connecting social accounts

**In the app:** sign in, open **Accounts** (the link icon in the bottom bar), and use the Mastodon or Bluesky form. Each account only needs to be linked once; the feed then syncs it.

The rest of this section shows the same steps through the API (browser console or curl), which is useful for testing and debugging.

### Mastodon

1. Sign in to the application first (in the app, or from the browser console while `http://localhost:5173` is open):

   ```javascript
   await fetch('/api/auth/register', {
     method: 'POST',
     credentials: 'include',
     headers: { 'Content-Type': 'application/json' },
     body: JSON.stringify({
       email: 'your-test-email@example.com',
       password: 'choose-a-password-with-10-or-more-characters'
     })
   }).then(async (response) => {
     if (!response.ok) throw new Error(await response.text());
     return response.json();
   });
   ```

   If you already registered, call `/api/auth/login` with your existing email and password instead. The browser stores the session cookie.
2. Request an authorization URL from `GET /api/connect/mastodon/start?instance=mastodon.social`.
3. The backend validates the instance host and registers the application on that Mastodon instance if it has not already been registered.
4. The backend returns an `authorizeUrl`. Navigate the browser to that URL.
5. Approve the requested read-only access on Mastodon.
6. Mastodon redirects to the backend callback. The callback validates and consumes the one-time OAuth state, exchanges the authorization code, verifies the account, and saves the linked account.
7. Check the result with `GET /api/accounts`.

If the `instance` query parameter is omitted, the backend uses `mastodon.social`. The instance value should be a domain such as `mastodon.social`, not a full URL with a path.

With the browser session established, request the authorization URL and navigate to it from the same browser session:

```javascript
const result = await fetch(
  '/api/connect/mastodon/start?instance=mastodon.social',
  { credentials: 'include' }
).then((response) => response.json());

window.location.assign(result.authorizeUrl);
```

After approval, the callback redirects to `/connect` with a status query parameter (`?linked=mastodon` or `?error=<code>`). The Accounts page shows it as a message and removes it from the address bar.

### Bluesky

1. Open Bluesky settings and create an **app password** under **Privacy and Security → App Passwords**. Do not use your main account password.
2. Sign in to the application first. For API testing, use the registration/login examples in [App authentication examples](#app-authentication-examples) to create `cookies.txt`.
3. Send `POST /api/connect/bluesky` with your handle (or email) and the app password.
4. Check the result with `GET /api/accounts`.

Example request:

```bash
curl -i -b cookies.txt \
  -H "Content-Type: application/json" \
  -X POST http://localhost:4000/api/connect/bluesky \
  -d '{
    "identifier": "your-handle.bsky.social",
    "appPassword": "xxxx-xxxx-xxxx-xxxx"
  }'
```

The password must have the app-password format `xxxx-xxxx-xxxx-xxxx`. The backend refuses other formats so that the main account password is not accepted by this endpoint. The app password is used only to create the Bluesky session; it is not stored.

### Checking linked accounts

```bash
curl -b cookies.txt http://localhost:4000/api/accounts
```

The response contains public account information only. Social access and refresh tokens are never returned.

### Unlinking an account

```bash
curl -i -b cookies.txt \
  -X DELETE http://localhost:4000/api/accounts/<ACCOUNT_ID>
```

The endpoint removes the account belonging to the signed-in user. It also attempts to revoke/end the remote session. Remote revocation is best-effort: an upstream outage does not prevent local unlinking. The account's stored posts are deleted with it.

### Fetching and viewing posts

In the app, the Feed page does this for you (and the **Refresh** button runs a sync). Through the API, in the browser console:

```javascript
// Refresh: fetch and save the newest posts of every linked account.
await fetch('/api/sync', { method: 'POST' }).then((r) => r.json());

// The merged feed, newest first (20 posts per page by default).
const page1 = await fetch('/api/feed').then((r) => r.json());

// The next page, using the cursor from the previous one.
await fetch('/api/feed?cursor=' + encodeURIComponent(page1.nextCursor)).then((r) => r.json());

// Filters can be combined.
await fetch('/api/feed?platform=bluesky&author=jane&from=2026-12-01').then((r) => r.json());
```

Each sync result reports `ok`, `skipped` (synced less than 25 seconds ago), or `error` with a code and message. If a result says `RECONNECT_REQUIRED` or `TOKEN_EXPIRED`, link that account again. See [Sync and feed](#sync-and-feed) for every parameter.

## API reference

All routes are relative to `http://localhost:4000`.

| Method | Endpoint | Authentication | Description |
|---|---|---|---|
| `GET` | `/api/health` | No | API liveness check |
| `POST` | `/api/auth/register` | No | Create a user and sign them in |
| `POST` | `/api/auth/login` | No | Sign in and set the session cookie |
| `POST` | `/api/auth/logout` | No | Clear the session cookie |
| `GET` | `/api/auth/me` | Yes | Return the current user |
| `GET` | `/api/accounts` | Yes | List the current user's linked accounts |
| `DELETE` | `/api/accounts/:id` | Yes | Unlink one of the current user's accounts |
| `GET` | `/api/connect/mastodon/start?instance=` | Yes | Start Mastodon OAuth; returns `{ "authorizeUrl": "..." }` |
| `GET` | `/api/connect/mastodon/callback` | Yes | Complete Mastodon OAuth |
| `POST` | `/api/connect/bluesky` | Yes | Link Bluesky using `{ "identifier": "...", "appPassword": "..." }` |
| `POST` | `/api/sync` | Yes | Fetch the newest posts of every linked account and save them; returns one result per account |
| `GET` | `/api/feed?from=&to=&author=&account=&platform=&cursor=&limit=` | Yes | One page of the merged feed: `{ "posts": [...], "nextCursor": "..." or null }` |

### Sync and feed

`POST /api/sync` always answers `200` with one entry per linked account, because one failing platform is a normal outcome, not a server error:

```json
{
  "results": [
    { "accountId": "...", "platform": "mastodon", "handle": "@jane@mastodon.social", "status": "ok", "fetched": 40 },
    { "accountId": "...", "platform": "bluesky", "handle": "@jane.bsky.social", "status": "error", "fetched": 0,
      "error": { "code": "RECONNECT_REQUIRED", "message": "Bluesky session expired, please reconnect" } }
  ]
}
```

`status` is `ok`, `skipped` (synced less than 25 seconds ago), or `error`.

`GET /api/feed` parameters (all optional, combined with AND):

| Parameter | Meaning |
|---|---|
| `from`, `to` | Inclusive bounds. `YYYY-MM-DD` means the whole day in UTC; a full ISO 8601 timestamp is also accepted |
| `author` | Case-insensitive partial match on author name or handle |
| `account` | A linked account id (from `GET /api/accounts`) |
| `platform` | `mastodon` or `bluesky` |
| `limit` | Page size, 1–50, default 20 |
| `cursor` | The `nextCursor` from the previous page. `nextCursor: null` means there are no more posts |

```bash
curl -b cookies.txt -X POST http://localhost:4000/api/sync
curl -b cookies.txt "http://localhost:4000/api/feed?author=jane&from=2026-12-01&limit=20"
```

Each post in the feed response has these fields (optional ones are left out when empty):

| Field | Meaning |
|---|---|
| `id`, `platform`, `accountId` | Namespaced post id (`mastodon:…`, `bluesky:at://…`), its platform, and the linked account it came from |
| `authorName`, `authorHandle`, `authorAvatarUrl?` | Who wrote the original post |
| `text` | Plain text (HTML removed on the server) |
| `media` | `[{ type: "image" \| "video" \| "gif", url, previewUrl?, alt? }]` |
| `createdAt`, `postUrl` | Publication time (ISO 8601, UTC) and the link to the original |
| `isRepost`, `repostedBy?` | Whether someone you follow reposted/boosted it, and who |
| `contentWarning?` | Mastodon content-warning text; the UI hides the body until "Show" |
| `sensitive?` | `true` when the media should be blurred (Mastodon "sensitive" flag, Bluesky adult/graphic labels) |
| `stats?` | `{ replies, reposts, likes }` as reported by the platform at the last sync (read-only) |
| `link?` | Link preview card `{ url, title, description?, imageUrl? }` (Bluesky "external" embed, Mastodon `card`). Only `http(s)` URLs are kept |
| `quote?` | The quoted post `{ authorName, authorHandle, authorAvatarUrl?, text, postUrl, media }` (Bluesky quote posts, accepted Mastodon quotes) |

`GET /api/accounts` returns, per account: `id`, `platform`, `handle`, `instanceUrl`, `lastSyncedAt`, `displayName`, `avatarUrl`, and `syncError`: the error code of the last failed sync (for example `RECONNECT_REQUIRED`), or `null` when the account is healthy. Tokens are never included.

### App authentication examples

Register a user and save the returned session cookie:

```bash
curl -i -c cookies.txt \
  -H "Content-Type: application/json" \
  -X POST http://localhost:4000/api/auth/register \
  -d '{"email":"teammate@example.com","password":"a-strong-password"}'
```

Password requirements: 10–128 characters. Email addresses are trimmed and converted to lowercase.

Get the current user using the saved cookie:

```bash
curl -i -b cookies.txt http://localhost:4000/api/auth/me
```

Log out:

```bash
curl -i -b cookies.txt -X POST http://localhost:4000/api/auth/logout
```

The logout endpoint returns HTTP `204 No Content` and clears the session cookie.

### Error response format

API errors use one consistent JSON shape:

```json
{
  "error": {
    "code": "INVALID_CREDENTIALS",
    "message": "Invalid email or password"
  }
}
```

Clients should use the `code` for programmatic handling and `message` for user-facing feedback.

## Tests and quality checks

Run commands from the repository root.

### Run backend tests

```bash
npm test
```

The suite has two parts, run one after the other by `npm test`:

- **Unit tests** (`npm run test:unit --workspace backend`) use a fake in-memory Prisma client and mocked HTTP.
- **Integration tests** (`npm run test:integration --workspace backend`) create `backend/prisma/test.db` from the committed migrations and run the real sync → feed flow through HTTP. Only the platform adapters are faked.

The tests cover:

- Registration and login behavior.
- API routing and error handling.
- Account linking and unlinking.
- Bluesky token refresh behavior.
- AES-256-GCM encryption and decryption.
- Mastodon instance validation and SSRF protections.
- Both platform adapters, using saved sample payloads in `backend/tests/fixtures/`.
- Feed query validation, cursor encoding, and filter building.
- Sync and feed end to end: merging, duplicates, the 25-second cooldown, failure isolation, token refresh, pagination, every filter, and user isolation.

No test calls the real Mastodon or Bluesky APIs, so no credentials or network access are needed. Unit tests mock HTTP and use saved sample payloads; the integration tests replace the adapters with fakes. There is no frontend test suite yet.

`backend/prisma/test.db` is recreated on every integration run and is ignored by git.

Run tests in watch mode:

```bash
npm run test:watch --workspace backend
```

### Type-check both workspaces

```bash
npm run typecheck
```

### Build the backend and frontend

```bash
npm run build --workspace backend
npm run build --workspace frontend
```

Run the production backend after building:

```bash
npm run start --workspace backend
```

The backend needs a valid `backend/.env` and a prepared database.

## Security notes

- **Passwords:** hashed with Argon2; plaintext passwords are not stored.
- **Application sessions:** JWTs are placed in an httpOnly, sameSite cookie and expire after seven days. In production the cookie is marked secure. Logout clears the browser cookie; the current stateless session design does not maintain a server-side JWT revocation list, so a separately copied token would remain valid until it expires.
- **Social credentials:** access tokens, refresh tokens, and cached Mastodon client secrets are encrypted at rest using AES-256-GCM.
- **Token exposure:** account API responses are built from an explicit public shape and do not contain token fields.
- **Mastodon OAuth:** state values are random, tied to the signed-in user, expire after 10 minutes, and are single-use.
- **Bluesky password handling:** only app-password format is accepted; the app password is used to create a session and is not saved.
- **Input validation:** incoming request data is validated with Zod.
- **Mastodon instance validation:** instance hosts are checked to reduce server-side request forgery (SSRF) risk.
- **API protection:** Helmet, CORS restrictions, and rate limiting are configured.
- **Post content:** Mastodon HTML is converted to plain text on the server (every tag removed, script and style contents dropped). The frontend must render post text as text, never as HTML.
- **Data isolation:** every feed and sync query is scoped by the signed-in user's id, so nobody can read another user's posts or accounts, even with a valid account id.
- **Upstream data:** platform responses are validated with Zod; malformed posts are skipped. Sync errors show safe messages only; unexpected internal errors are logged on the server and replaced with a generic message.
- **Platform rate limits:** an account synced less than 25 seconds ago is skipped.

Never commit `.env` files, database files, access tokens, app passwords, or generated secrets. The repository `.gitignore` excludes local `.env` and SQLite database files; always check `git status` before pushing.

## Known limitations

- **Bluesky login uses app passwords, not AT Protocol OAuth.** AT Protocol OAuth requires DPoP-bound tokens, which is beyond this project's scope. App passwords are an official Bluesky feature, can be revoked by the user at any time, and are never stored by this app.
- **Single Bluesky host.** Requests go to `https://bsky.social`. Accounts on a self-hosted PDS are not supported.
- **Sync fetches the newest page only.** Each sync stores up to 40 of the newest posts per account. Older posts are not backfilled; the feed pages through the posts already stored.
- **No live updates.** New posts appear after the user presses Refresh (sync); there are no push notifications or websockets.
- **Day filters use UTC.** `from=2026-12-07` starts at 00:00 UTC, not at local midnight. A frontend can send full ISO timestamps for local-time precision.
- **Author search on SQLite** is case-insensitive for ASCII letters only (SQLite `LIKE`). On PostgreSQL the search is fully case-insensitive.
- **Reposts are stored once.** A post reposted by several people appears once, showing one of them in `repostedBy`.
- **DNS rebinding.** Mastodon instance hosts are checked before each request, but DNS could change between the check and the request. A production system would pin the resolved IP.
- **Stateless sessions.** Logout clears the cookie, but a copied JWT stays valid until it expires (7 days).

## Troubleshooting

| Problem | What to check |
|---|---|
| Backend exits during startup | Check that `backend/.env` exists and all required values are set. `TOKEN_ENCRYPTION_KEY` must be 64 hex characters and `JWT_SECRET` at least 32 characters. |
| Frontend cannot reach the API | Confirm the backend is running on port `4000`. If using another port, update `VITE_API_PROXY_TARGET` in `frontend/.env`. |
| Prisma cannot connect or find the database | Check `DATABASE_URL`, then rerun Prisma Client generation and the migration command. |
| Mastodon callback fails | Check that `BACKEND_PUBLIC_URL` matches the URL used to build the registered redirect URI and that the browser still has the application session cookie. |
| Mastodon instance is rejected | Enter a valid public instance domain. Private, local, or unresolved hosts are intentionally blocked. |
| Bluesky login is rejected | Use a Bluesky app password, not the main account password. Check the handle and app-password format. |
| A test run aborts with `Channel closed` / `ERR_IPC_CHANNEL_CLOSED` and no test failed | A known, intermittent Vitest worker problem on Windows (it also happened before Phase 4). Run `npm test` again. The config uses a single worker to make it rare. |
| Sync returns `RECONNECT_REQUIRED` or `TOKEN_EXPIRED` | The platform no longer accepts the stored tokens (expired, revoked, or the app password was deleted). Link the account again. |
| Sync returns `skipped` | That account was synced less than 25 seconds ago. Wait a moment and sync again. |
| The feed is empty after linking | Press **Refresh** (or run `POST /api/sync`); the feed only shows posts already saved by a sync. If an account was synced less than 25 seconds ago it is skipped, so wait a moment. |
| A Bluesky video shows "Video unavailable" | The HLS stream could not be loaded (network, or the video was deleted). The **View on Bluesky** link opens the original. |
| A linked account does not appear | Call `GET /api/accounts` using the same signed-in user's session. Check the backend response for an error. |

## Next phases

The planned development sequence is:

1. **Phase 8 — Quality and delivery:** security review, final documentation, architecture write-up, and the demo materials.

Please keep this README updated as features are merged. In particular, move items from the planned section to the implemented section only when the code and tests support them.
