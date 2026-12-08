# A (Social) Media Integrator

Course: NETW903

Media Integrator is a read-only web application that brings posts from Mastodon and Bluesky into one feed. A user creates an account in the app, links a Mastodon account and a Bluesky account, and then sees the posts of both platforms together in one list ordered by date and time. The feed can be filtered by date, by author, by linked account and by platform. The application never posts, likes, replies or follows on behalf of the user.

## Project overview

Each platform returns its posts in a different JSON format, so the main design decision was to convert both formats into one shared Post model as early as possible. For this reason every platform has its own adapter, which takes the raw response of that platform and turns it into a list of Post objects. As a result, the database, the feed and the user interface only ever deal with one format, and adding a third platform later would only require writing one more adapter.

Mastodon accounts are linked with the OAuth 2.0 authorization code flow, so the user signs in on their own Mastodon server and only grants read access. Bluesky accounts are linked with a handle and an app password, which is an official Bluesky feature that the user can revoke at any time. In both cases the tokens we receive are encrypted with AES-256-GCM before they are saved.

The data flow has three stages. Firstly, the user links each social account once. Secondly, a sync (the Refresh button, or POST /api/sync) fetches the newest posts of every linked account in parallel, refreshes expired Bluesky tokens when needed and saves the posts with an upsert, so the same post is never stored twice. Finally, the feed (GET /api/feed) reads only from our own database with the filters and pagination applied in the SQL query. Since the feed never calls the platforms directly, it stays fast and keeps working even when one platform is down.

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
    Connect -->|Create or refresh session| Bluesky
    Sync --> Registry
    Registry --> MA
    Registry --> BA
    MA -->|home timeline| Mastodon
    BA -->|getTimeline| Bluesky
    Sync -->|upsert posts| DB
    Feed -->|filtered, paginated query| DB
```

## Why we fetch the latest posts

We chose to show the latest posts and not the most popular ones. On both platforms the application reads the home timeline of the signed-in user, which contains the posts of the accounts that user follows, newest first (GET /api/v1/timelines/home on Mastodon and GET /xrpc/app.bsky.feed.getTimeline on Bluesky). The project asks for one feed ordered by date and time, and since both endpoints already return posts in that order, merging them by their creation time gives a correct timeline. Moreover, "popular" is ranked differently on each platform (Mastodon trends against Bluesky's algorithmic feeds), so a merged popular feed would not be comparable. Finally, the user expects to see the feeds of their own accounts, which is exactly what the home timeline provides.

## What the application does

The application is complete and tested. On the backend, users can register and log in, and their passwords are hashed with Argon2. The session is a JWT stored in an httpOnly cookie. Mastodon linking registers our app on each Mastodon server the first time it is used, and the OAuth state values are random, tied to the signed-in user, single-use and valid for 10 minutes. Bluesky linking creates a session from the app password without saving the password itself, and expired Bluesky tokens are refreshed automatically during a sync.

Both adapters keep the full content of a post. This includes the text, photos, videos, GIFs, link previews, quoted posts, reposts and boosts, content warnings, sensitive media flags and the reply, repost and like counts. A malformed or deleted post is skipped instead of failing the whole page. In addition, every remote URL that reaches the browser must start with http or https, so a hostile server cannot send a harmful link.

The sync fetches all linked accounts in parallel with Promise.allSettled, so if Bluesky fails the Mastodon posts are still saved, and the response says exactly which account failed and why. An account that was synced less than 25 seconds ago is skipped to protect the platforms' rate limits. Furthermore, a read request that cannot connect is retried once, because connections to a platform sometimes hang for a moment. The feed supports an inclusive date range, a case-insensitive author search on name or handle, an account filter and a platform filter, all combined together, and it uses cursor pagination, so new posts arriving while the user scrolls never shift the next page.

## The web application

The frontend has three main pages. The sign-in and registration page has labelled fields, shows each error under the field it belongs to and keeps the button disabled until both fields are filled. Switching between Sign in and Create account always starts with empty fields. After creating an account, the user is sent to the login page with a confirmation message and an empty form, so both the email and the password are typed again. Every login then opens the Feed, and when no account is linked yet the Feed shows a button that leads to the Accounts page. On this page every linked account appears as a row with its avatar, name, handle, platform, status (Connected, Session expired or Sync failed) and the time of its last sync, together with Reconnect and Disconnect buttons. Disconnecting asks for confirmation first. Below the list, the Mastodon card suggests popular servers and checks the server name, while the Bluesky card asks for the handle and an app password.

The Feed page shows a row of the linked accounts at the top, and tapping one filters the feed by it. It also has an author search, platform chips (All, Mastodon and Bluesky) and a date range. The date boxes do not allow days after today, since there are no posts there yet, and a date is only applied once its year is fully typed. The filters are kept in the address bar, so a filtered view survives a reload and can be bookmarked. Posts load 20 at a time as the user scrolls, with a Load more button as a fallback. Pressing the refresh button or reloading the page always goes back to the top, where the newest posts are. While the page is open, it checks for new posts every 30 seconds. If the user is near the top, the new posts simply appear. Otherwise, a "new posts" button appears, so the list being read never jumps.

Each post card shows the author, a short time such as "3m", a platform badge with the platform name and, for reposts, who reposted it. Links, mentions and hashtags are clickable, long posts start collapsed with a Show more button and photos open in a full-screen viewer. The text behind a Mastodon content warning stays hidden until the user presses Show, and sensitive media is blurred until it is clicked. Bluesky videos are HLS streams, so they are played with hls.js, which is downloaded only when the first video appears. Post text is always rendered as text and never as HTML, so a post cannot inject markup into the page. If one platform fails during a refresh, a banner for that platform explains the problem and offers Retry or Reconnect, while the posts of the other platform stay visible.

The layout adapts to the screen. On a desktop (1024 px and wider) there is a sidebar with labels and an account menu that contains Sign out. On a tablet (640 to 1023 px) the sidebar becomes a narrow icon rail, and on a phone it becomes a bottom bar. On wide screens (1280 px and wider) the feed also shows a side panel with the health of each account. The design uses white cards on a pale blue background with one blue accent, while purple and blue are reserved for Mastodon and Bluesky. All colours, sizes and spacing come from design tokens at the top of frontend/src/index.css. Every text colour meets the WCAG AA contrast ratio, every control has a visible keyboard focus ring and animations turn off when the system asks for reduced motion.

## Technology

The backend is written in TypeScript with Express 5. It uses Zod for validation, Prisma 6 with SQLite for the database, Argon2 for passwords and the built-in Node.js crypto module for AES-256-GCM encryption. Its tests use Vitest and Supertest. The frontend uses React 19, Vite 7, React Router 7 and plain CSS, with the Onest and Instrument Serif fonts served locally through @fontsource. The project needs Node.js 24 or 26 (LTS) and uses npm workspaces, and the exact dependency versions are recorded in package-lock.json, so every teammate installs the same versions with npm ci.

The repository has two workspaces. The backend folder contains the Prisma schema and the committed migration history in prisma, while the source code in src is split into adapters (one per platform plus the registry), config (environment checks), lib (helpers for crypto, JWT, cookies, HTTP, SSRF checks, URLs and HTML to text), middleware, routes, schemas, services (sync, feed, the post store and the linking logic of each platform) and types. Its tests folder holds the unit tests, saved sample responses from both platforms in fixtures and the integration tests. The frontend folder contains auth (the current user), components (post card, media grid, filter bar, layout and the rest), lib (the API client and formatting helpers), pages and index.css, which holds the whole design.

## Getting started

Before starting, install Node.js 24 or 26 and Git. On Windows, keep the project in a folder whose path has no "&" character (for example D:\NetwServ), because npm scripts break on such paths. To test the app with real data, a Mastodon account and a Bluesky account are also needed, but no paid API access is required.

Firstly, clone the repository and install the dependencies from the repository root.

```bash
git clone <repository-url>
cd <repository-folder>
npm ci
```

Secondly, create the local environment files.

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

On Windows PowerShell, use these commands instead.

```powershell
Copy-Item backend/.env.example backend/.env
Copy-Item frontend/.env.example frontend/.env
```

Thirdly, generate the two secrets and paste them into backend/.env. The first output goes into JWT_SECRET, which must be at least 32 characters, and the second goes into TOKEN_ENCRYPTION_KEY, which must be exactly 64 hexadecimal characters. The two values must be different, and neither .env file should ever be committed or shared.

```bash
openssl rand -base64 48
openssl rand -hex 32
```

Next, generate the Prisma client and create the database. The second command creates backend/prisma/dev.db and applies the committed migrations, so every teammate gets the same schema. It should be run without --name, because that option creates a new migration.

```bash
npm run prisma:generate --workspace backend
npm run prisma:migrate --workspace backend
```

After that, start the backend in one terminal and the frontend in a second terminal, both from the repository root.

```bash
npm run dev:backend
npm run dev:frontend
```

The API runs at http://localhost:4000 and answers GET /api/health with a status of "ok". The app itself opens at http://localhost:5173, where the user is sent to the sign-in page. From there, create an account, log in with it, link Mastodon or Bluesky on the Accounts page and the feed loads after that. During development, the Vite server forwards every /api request to Express, so the browser only talks to one origin and the session cookie works without any extra CORS setup.

## Environment variables

The backend reads its settings from backend/.env and checks them at startup, so it stops with a clear error if a required value is missing or invalid. DATABASE_URL is the Prisma connection string (file:./dev.db for local development). FRONTEND_ORIGIN is the frontend origin allowed by CORS (http://localhost:5173), and BACKEND_PUBLIC_URL is the public address of the backend, which is used to build the Mastodon OAuth callback (http://localhost:4000). JWT_SECRET signs the app sessions, and TOKEN_ENCRYPTION_KEY is the AES-256-GCM key for the stored social tokens. NODE_ENV and PORT are optional and default to development and 4000.

When the app is deployed, BACKEND_PUBLIC_URL must be the address the outside world can reach, and the Mastodon callback must be available at BACKEND_PUBLIC_URL/api/connect/mastodon/callback over HTTPS. The frontend has one optional variable, VITE_API_PROXY_TARGET, which tells the Vite proxy where the backend runs (http://localhost:4000 by default). No secrets should ever be placed in frontend variables, because Vite includes them in the browser bundle.

## Connecting social accounts

In the app, sign in, open Accounts and use the Mastodon or Bluesky card. Each account only needs to be linked once, and the feed then keeps it in sync.

For Mastodon, the user enters the name of their server (for example mastodon.social, without https or a path). The backend checks that the server is a real public host, registers our app on that server if this is the first time, and returns an authorization address. The browser then opens the login page of that server, the user approves read-only access and the server sends the user back to our callback. The callback checks and uses up the one-time state value, exchanges the code for a token, verifies the account and saves it. Finally, the user returns to the Accounts page, which shows either a success message or the reason for the failure.

For Bluesky, the user first creates an app password in the Bluesky settings under Privacy and Security, then App Passwords, and enters it together with their handle. The backend only accepts the app password format (xxxx-xxxx-xxxx-xxxx), so the main account password can never be used here. The app password is used once to create a session and is not stored.

The same steps can also be done through the API for testing. The commands below register a user and save the session cookie, link a Bluesky account, list the linked accounts, run a sync and read the feed.

```bash
curl -i -c cookies.txt -H "Content-Type: application/json" \
  -X POST http://localhost:4000/api/auth/register \
  -d '{"email":"teammate@example.com","password":"a-strong-password"}'

curl -i -b cookies.txt -H "Content-Type: application/json" \
  -X POST http://localhost:4000/api/connect/bluesky \
  -d '{"identifier":"your-handle.bsky.social","appPassword":"xxxx-xxxx-xxxx-xxxx"}'

curl -b cookies.txt http://localhost:4000/api/accounts
curl -b cookies.txt -X POST http://localhost:4000/api/sync
curl -b cookies.txt "http://localhost:4000/api/feed?author=jane&from=2026-12-01&limit=20"
```

To link Mastodon through the API, call GET /api/connect/mastodon/start?instance=mastodon.social from a signed-in browser session and open the authorizeUrl it returns in the same browser. To unlink an account, send DELETE /api/accounts/ACCOUNT_ID. This also tries to end the session on the platform, but if the platform is down the account is still removed locally, together with its stored posts.

## API reference

All routes are relative to http://localhost:4000. GET /api/health is a public liveness check. POST /api/auth/register creates a user without signing them in, POST /api/auth/login signs a user in and POST /api/auth/logout clears the session cookie (it returns 204 No Content). Passwords must be between 10 and 128 characters, and email addresses are trimmed and lower-cased. Every other route needs a signed-in session. GET /api/auth/me returns the current user, GET /api/accounts lists the linked accounts and DELETE /api/accounts/:id unlinks one of them. GET /api/connect/mastodon/start and GET /api/connect/mastodon/callback run the Mastodon OAuth flow, while POST /api/connect/bluesky links a Bluesky account. Finally, POST /api/sync fetches and saves the newest posts of every linked account, and GET /api/feed returns one page of the merged feed.

POST /api/sync always answers 200 with one result per linked account, because one failing platform is a normal outcome and not a server error. Each result has the status ok, skipped (synced less than 25 seconds ago) or error, together with the number of posts fetched. An error result also carries a code and a message, and if the code is RECONNECT_REQUIRED or TOKEN_EXPIRED the account has to be linked again.

```json
{
  "results": [
    { "accountId": "...", "platform": "mastodon", "handle": "@jane@mastodon.social", "status": "ok", "fetched": 40 },
    { "accountId": "...", "platform": "bluesky", "handle": "@jane.bsky.social", "status": "error", "fetched": 0,
      "error": { "code": "RECONNECT_REQUIRED", "message": "Bluesky session expired, please reconnect" } }
  ]
}
```

GET /api/feed accepts optional parameters that are combined together. The from and to parameters are inclusive bounds, where a plain date such as 2026-12-07 means the whole day in UTC and a full ISO 8601 timestamp is also accepted. The author parameter is a case-insensitive partial match on the author's name or handle, account is the id of a linked account and platform is either mastodon or bluesky. The limit parameter sets the page size (between 1 and 50, 20 by default), and cursor is the nextCursor value of the previous page. The response contains the posts and a nextCursor, which is null when there are no more posts.

Each post has a namespaced id (for example mastodon:123 or bluesky:at://...), its platform, the id of the linked account it came from, the author's name, handle and avatar, the plain text (with all HTML removed on the server), its media and its creation time in UTC. It also has the link to the original post and whether it is a repost, and if so who reposted it. Optional fields are left out when they are empty. These are contentWarning (the Mastodon content warning), sensitive (true when the media should be blurred), stats (the reply, repost and like counts at the last sync), link (a link preview with its address, title, description and image) and quote (the quoted post with its author, text, link and media). Each media item has a type (image, video or gif), the file address, an optional preview image and optional alt text. On the other hand, GET /api/accounts returns, for each account, its id, platform, handle, server address, last sync time, display name, avatar and syncError, which is the code of the last failed sync or null when the account is healthy. Tokens are never included in any response.

All API errors share one JSON shape, so a client can use the code for its own logic and show the message to the user.

```json
{
  "error": {
    "code": "INVALID_CREDENTIALS",
    "message": "Invalid email or password"
  }
}
```

## Tests and quality checks

All commands are run from the repository root. The test suite has two parts, which npm test runs one after the other. Firstly, the unit tests use a fake in-memory database and mocked HTTP, together with saved sample responses from both platforms. Secondly, the integration tests create a separate test database from the committed migrations and run the real sync and feed flow over HTTP, with only the platform adapters faked. As a result, no test calls the real Mastodon or Bluesky APIs, so no accounts or network access are needed.

```bash
npm test
npm run typecheck
npm run build --workspace backend
npm run build --workspace frontend
```

The tests cover registration and login, routing and error handling, linking and unlinking accounts, Bluesky token refresh, encryption, Mastodon server checks and SSRF protection. They also cover both adapters (including link previews, quoted posts and the http or https check on links), the retry of dropped connections and the feed query logic. Finally, they cover the whole sync and feed flow, which includes merging, duplicates, the 25-second cooldown, failure isolation, pagination, every filter and the separation between users. There is no frontend test suite yet. After building, the production backend is started with npm run start --workspace backend, and it needs a valid backend/.env and a prepared database.

## Security

Passwords are hashed with Argon2 and are never stored in plain text. The app session is a JWT in an httpOnly, sameSite cookie that expires after seven days and is marked secure in production. Access tokens, refresh tokens and the cached Mastodon client secrets are encrypted at rest with AES-256-GCM, and the account responses are built from an explicit public shape, so tokens never leave the server.

Every request body and every platform response is validated with Zod, and Mastodon server names are checked so that the backend cannot be pointed at a private or local address (SSRF). In addition, the API uses Helmet, a restricted CORS policy and rate limiting. Mastodon HTML is converted to plain text on the server, and the frontend renders post text as text only. Every feed and sync query is limited to the signed-in user, so nobody can read another user's posts or accounts, even with a valid account id. Errors from the platforms are shown with safe messages only, while unexpected internal errors are logged on the server and replaced with a generic message. The .gitignore file excludes the .env files and the SQLite databases, and git status should always be checked before pushing.

## Known limitations

There are a few limitations that we accepted for the scope of this project. Firstly, Bluesky is linked with app passwords and not with AT Protocol OAuth, because that flow requires DPoP-bound tokens, which is beyond the scope of the project. App passwords are still an official feature, can be revoked at any time and are never stored by us. Secondly, all Bluesky requests go to bsky.social, so accounts on a self-hosted server are not supported. Thirdly, each sync stores up to 40 of the newest posts per account, and older posts are not fetched backwards. Moreover, new posts arrive through a check every 30 seconds and not through live push updates. The date filters use UTC, so a plain date starts at midnight UTC and not at local midnight. On SQLite the author search ignores case for English letters only, while on PostgreSQL it ignores case fully. Furthermore, a post that several people reposted is stored once and names one of them as the reposter. Mastodon server names are checked before each request, but the DNS answer could change between the check and the request, which a production system would solve by pinning the resolved address. Finally, since the sessions are stateless, logging out clears the cookie, but a copied token stays valid until it expires after seven days.

## Troubleshooting

If the backend stops right after starting, check that backend/.env exists and that every required value is set, especially TOKEN_ENCRYPTION_KEY (64 hexadecimal characters) and JWT_SECRET (at least 32 characters). If the frontend cannot reach the API, make sure the backend is running on port 4000, or update VITE_API_PROXY_TARGET in frontend/.env if another port is used. If Prisma cannot find the database, check DATABASE_URL and run the generate and migrate commands again.

If the Mastodon callback fails, check that BACKEND_PUBLIC_URL matches the address used to register the app and that the browser still has the app session cookie. A Mastodon server is rejected when it is private, local or does not exist. If Bluesky rejects the login, use an app password and not the main password, and check the handle. When a sync returns RECONNECT_REQUIRED or TOKEN_EXPIRED, the platform no longer accepts the stored tokens, so the account has to be linked again. When it returns skipped, the account was synced less than 25 seconds ago, so wait a moment and try again. If the feed is empty after linking, press Refresh, because the feed only shows posts that a sync has already saved. If a Bluesky video says "Video unavailable", the stream could not be loaded, and the "Open on Bluesky" link opens the original post. Finally, if a test run stops with "Channel closed" while no test has failed, this is a known Vitest worker problem on Windows, and running npm test again solves it.
