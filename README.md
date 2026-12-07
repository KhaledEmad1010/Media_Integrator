# A (Social) Media Integrator

A read-only web application that connects **Mastodon** and **Bluesky** accounts. The goal is to bring posts from both platforms into one chronological feed, with filters for date, author, and account.

> **Project status: Phase 6 of 8 — backend complete**
>
> Registration/login, social-account linking, both platform adapters, sync, and the merged feed with cursor pagination and server-side filters are implemented and tested. The frontend pages (Phase 7) and final delivery material (Phase 8) are in progress. See [Current status and scope](#current-status-and-scope).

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
- [Troubleshooting](#troubleshooting)
- [Next phases](#next-phases)

## Project overview

The application is being developed as a university team project. It provides one place to connect supported social accounts. The long-term goal is to retrieve posts from each platform, convert them into a shared model, and present them in a combined feed.

### Supported platforms

| Platform | Connection method | Current status |
|---|---|---|
| Mastodon | OAuth 2.0 authorization-code flow | Account linking implemented |
| Bluesky | Handle + app password | Account linking implemented |

The application is read-only. It does not post, like, reply to, or follow accounts.

### How the application is structured

```mermaid
flowchart TD
    Browser[React + Vite frontend]
    API[Express API]
    Auth[App authentication]
    Connect[Social account connection services]
    DB[(SQLite via Prisma)]
    Mastodon[Mastodon instance]
    Bluesky[Bluesky service]

    Browser -->|/api requests| API
    API --> Auth
    API --> Connect
    Auth --> DB
    Connect --> DB
    Connect -->|OAuth 2.0| Mastodon
    Connect -->|Create / refresh session| Bluesky
```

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

### Implemented (Phases 1–6)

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
- Bluesky access-token refresh helper (end-to-end refresh during feed fetching will be wired into the later adapter/sync phases).
- Linked-account listing and unlinking.
- Account responses omit social access tokens and refresh tokens.
- Input validation, typed API errors, rate limiting, Helmet, restricted CORS, and Mastodon instance host checks.
- Backend tests for authentication, account linking, refresh behavior, encryption, and Mastodon instance validation.
- **Phase 4:** Mastodon and Bluesky adapters that fetch the home timeline and convert it into the shared `Post` model, including images, videos (Bluesky HLS), GIFs, reposts/boosts, and content warnings. Malformed posts are skipped instead of failing the page.
- **Phase 5:** `POST /api/sync` fetches all linked accounts in parallel (`Promise.allSettled`), refreshes expired Bluesky tokens, upserts posts without duplicates, and skips accounts synced less than 60 seconds ago. `GET /api/feed` returns the merged feed newest first with cursor pagination.
- **Phase 6:** server-side filters on `GET /api/feed`: inclusive date range, author (case-insensitive partial match on name or handle), account, and platform, combined with AND.
- Unit tests for both adapters (saved sample payloads) and the feed query logic, plus an integration test of the sync → feed flow on a real SQLite database.

### Not implemented yet

| Planned phase | Features |
|---|---|
| Phase 7 — Frontend | Registration, login, connect-account, and feed pages |
| Phase 8 — Quality and delivery | Full integration coverage, final documentation, deployment setup, architecture report, and demo script |

**Frontend note:** The current React page is still a connectivity/status placeholder. The account-linking flows are exposed through the API, but the finished connect-accounts and feed screens are part of Phase 7. Mastodon OAuth returns to `/connect`; that route is not yet a finished UI page.

## Technology stack

| Area | Technology |
|---|---|
| Runtime | Node.js 26 LTS |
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
| Styling | Plain CSS |

The project uses the dependency versions recorded in the root `package-lock.json`. Use `npm ci` so every teammate installs the same locked dependency versions.

## Repository structure

```text
social-media-integrator/
├── backend/
│   ├── prisma/
│   │   └── schema.prisma
│   ├── src/
│   │   ├── config/          # Environment validation
│   │   ├── lib/             # Prisma, crypto, JWT, cookies, HTTP and SSRF helpers
│   │   ├── middleware/      # Authentication, rate limits and error handling
│   │   ├── routes/          # Health, auth, accounts and connect endpoints
│   │   ├── schemas/         # Zod request schemas
│   │   ├── services/
│   │   │   ├── bluesky/     # Bluesky session and connection logic
│   │   │   └── mastodon/    # Mastodon OAuth and app registration
│   │   └── types/           # Shared domain/API/adapter types
│   ├── tests/               # Backend unit and route tests
│   ├── .env.example
│   ├── package.json
│   └── tsconfig.json
├── frontend/
│   ├── src/
│   │   ├── lib/             # Frontend API client
│   │   ├── App.tsx
│   │   └── main.tsx
│   ├── .env.example
│   ├── package.json
│   └── vite.config.ts
├── package-lock.json
├── package.json
└── README.md
```

## Prerequisites

- **Node.js 26 LTS** and the npm version included with it. See the [official Node.js release schedule](https://github.com/nodejs/Release#release-schedule).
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

At this phase, the page should show that the API is reachable. The finished application pages will be implemented in Phase 7.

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

The account-linking API is implemented, but the finished account connection page is not. For now, use the API endpoints with Postman/curl, or use the browser console for the Mastodon redirect flow.

### Mastodon

1. Sign in to the application first. Since the frontend login page is not built yet, you can create a session from the browser console while `http://localhost:5173` is open:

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

After approval, the callback redirects to the frontend with a status query parameter. The Phase 7 UI will display a friendly result; for now, verify the account using `GET /api/accounts`.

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

The endpoint removes the account belonging to the signed-in user. It also attempts to revoke/end the remote session. Remote revocation is best-effort: an upstream outage does not prevent local unlinking.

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

`status` is `ok`, `skipped` (synced less than 60 seconds ago), or `error`.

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
- Sync and feed end to end: merging, duplicates, the 60-second cooldown, failure isolation, token refresh, pagination, every filter, and user isolation.

The tests use a fake Prisma client and mocked HTTP requests. They do not require real Mastodon or Bluesky credentials. There is no frontend test suite yet.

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

Never commit `.env` files, database files, access tokens, app passwords, or generated secrets. The repository `.gitignore` excludes local `.env` and SQLite database files; always check `git status` before pushing.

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
| A linked account does not appear | Call `GET /api/accounts` using the same signed-in user's session. Check the backend response for an error. |

## Next phases

The planned development sequence is:

1. **Phase 7 — Frontend:** build the authentication, account connection, and feed pages.
2. **Phase 8 — Quality and delivery:** security review, final documentation, architecture write-up, and the demo materials.

Please keep this README updated as features are merged. In particular, move items from the planned section to the implemented section only when the code and tests support them.
