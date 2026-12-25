# CampusConnect

Version 3.0

React and Vite campus program portal with a Worker API and D1 storage.

## Build and test

Use Node.js 24 and npm.

```sh
npm ci
npm run build
npm test
node check.mjs
```

Build before running the Worker integration tests. They use an in-memory SQLite database.

## Turso database

The Worker backend supports Turso (libSQL) over HTTP (`/v2/pipeline`) with no extra dependencies. When `TURSO_DATABASE_URL` is set in the Worker environment, it takes precedence over the D1 `DB` binding.

1. Set the environment variables:
   - `TURSO_DATABASE_URL` (`libsql://...`, `turso://...`, `https://...`, or `http://localhost:...` for local `sqld`)
   - `TURSO_AUTH_TOKEN` (required for remote Turso URLs)
2. Apply the Drizzle SQL migrations:

```sh
TURSO_DATABASE_URL="libsql://your-db-org.turso.io" \
TURSO_AUTH_TOKEN="your-token" \
npm run db:migrate:turso
```

When `TURSO_DATABASE_URL` is not set, the backend falls back to `env.DB` (D1 or local SQLite).

## Google Gemini AI assistant

The `/api/campus/ask` endpoint supports Google Gemini when users check the consent box:

- `GEMINI_API_KEY` (or `GOOGLE_API_KEY`): Google AI Studio API key, sent via the `x-goog-api-key` header.
- `GEMINI_MODEL` (optional): defaults to `gemini-3.5-flash-lite`.

If neither key is set or consent is unchecked, `/api/campus/ask` falls back to local program search.

## Vercel deployment

This repository includes [vercel.json](vercel.json) and a Node serverless adapter at [api/index.js](api/index.js) that runs the API in standalone auth mode (`STANDALONE_AUTH=1`) without requiring ChatGPT proxy headers.

1. Import the GitHub repository into Vercel (Build Command: `npm run build:vercel`, Output Directory: `dist-public`).
2. Add Environment Variables in Vercel → Project Settings:
   - `TURSO_DATABASE_URL`
   - `TURSO_AUTH_TOKEN`
   - `GEMINI_API_KEY` (optional, for `/api/campus/ask`)
   - `GEMINI_MODEL` (optional, defaults to `gemini-3.5-flash-lite`)
   - `GOOGLE_CLIENT_ID` / `VITE_GOOGLE_CLIENT_ID` (optional override; defaults to the configured CampusConnect OAuth Client ID)
   - `OWNER_EMAIL` (optional, restricts approving additional admin accounts to this email)
3. In Google Cloud Console → APIs & Services → Credentials → your OAuth 2.0 Client ID, add your Vercel domain (`https://your-app.vercel.app`) under **Authorized JavaScript origins** so Google Sign-In works in production.
4. Deploy — `/api/*` routes automatically to `api/index.js` and SPA routes fall back to `index.html`.

## Hosting

The hosted app uses ChatGPT Sites authentication headers, the DB binding (or Turso env vars) and Drizzle migrations. The site manifest identifies the original project. Use your own hosting configuration and owner identity for a separate deployment. Only trusted hosting infrastructure should supply identity headers.

For frontend development, npm run dev proxies /api to port 5000. Vite alone does not run the API. GitHub Pages cannot run the Worker or D1 database. This repository contains no production database export.
