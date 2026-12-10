# Interview notes

## Phase 1: Foundation

- src/layout: moved the Node Express layer into `src/` (app, server, config, middleware, modules/url, utils) while keeping `connect.js`, `lib/*`, and `functions/` for the Cloudflare path until cutover; avoids duplicate routing since old `index.js`/`controllers/`/`routes/` were removed.
- pg.Pool: single pooled client (max 10) in `src/config/db.js` replaces `withPostgres` (opened/closed per op); module cache guarantees one reused instance.
- Validation: `src/utils/urlCheck.js` restricts to http/https, rejects `user:pass@`, caps at 2048 chars, and optionally blocks the service host; `src/utils/shortId.js` uses rejection sampling (discard bytes >= 248) to remove modulo bias.
- Error handling: `AppError` + central JSON handler for consistent errors; validation failures surface as 400, missing resources as 404 via thrown operational errors caught by Express 5.
- Graceful shutdown: `process.on('SIGTERM/SIGINT')` closes `server` then `pool.end()` before `process.exit(0)`.
- Migration 001: reproduces current schema with `IF NOT EXISTS` via `node-pg-migrate`; not applied to a live DB in this phase (approval gate).
- Tests: Jest + Supertest, 14/14 pass; no live DB required (mocks + validation-only routes); `npm ci` and `npm run lint` clean.

## Phase 2: Data model and URL features

- Migration 002: additive schema — `user_id uuid` (FK to `users` deferred to Phase 3; no `users` table yet), `expires_at`, `is_active DEFAULT true`, `is_custom DEFAULT false` on `short_urls`, plus index `(user_id, created_at DESC)`; new `click_events` table + index `(short_id, clicked_at)`; `url_visits` untouched; down migration reverses all changes. Not applied to a live DB — no disposable Postgres/Docker available in this environment.
- Routes moved from `/url` to `/api/urls`; new `GET /:shortId` redirect returns 302 (`Cache-Control: no-store`), 410 when expired or disabled, 404 unknown.
- Aliases: 3–30 chars `[A-Za-z0-9_-]`, reserved words (`api`, `health`, `login`, `register`, `assets`, `static`, `favicon.ico`, `robots.txt`) rejected with 400; conflicts return 409 via unique `short_id` (`INSERT ... ON CONFLICT DO NOTHING`), so parallel same-alias creates yield exactly one success.
- `GET /api/urls` requires an explicit `ids` list (max 100; 400 otherwise); missing `ids` returns `[]` — never lists all rows.
- Frontend: alias + expiry inputs on the form, expiry hint on the created card, expiry badge on list items, 409 alias-taken message, saved links dropped when the API no longer returns them.
- Tests: 27 pass (5 suites); DB-dependent integration tests skip without a live Postgres; `npm run lint` clean.

## Phase 3: Authentication and authorization

- Auth module: `src/modules/auth/{routes,controller,service,repo,schema}.js`. Register/login/logout/me. Passwords hashed with bcryptjs cost 12; JWT signed with `JWT_SECRET`, 7-day expiry, stored in httpOnly SameSite=Lax (+Secure in prod) cookie named `token`. `password_hash` never returned or logged.
- `requireAuth` middleware gates all `/api/urls*` routes; unauthenticated requests get 401. `/me` also requires auth.
- Ownership enforced in repo layer (`WHERE short_id=$1 AND user_id=$2`); other users' links return 404 (not 403).
- `validate` middleware applies zod schemas to body/params/query. Mutating routes require `Content-Type: application/json` and matching `Origin`.
- In-memory rate limit on auth routes: 10 per 15 min per IP (Redis store deferred to Phase 4).
- `helmet` CSP allows scripts/styles/fonts from self + Google fonts; `object-src 'none'`, `frame-ancestors 'none'`.
- `cookie-parser` parses the JWT cookie; request serializer strips `cookie`/`authorization` headers from logs.
- Frontend rewritten: login/register UI in `index.html`, `app.js` checks `/api/auth/me` on load, persists session in `sessionStorage`, lists links via cursor pagination (`?cursor=&limit=`), drops the localStorage ID list. Mutating/fetch calls send `credentials: 'same-origin'`.
- Migration 003: additive — `users` table + FK `short_urls.user_id -> users(id) ON DELETE CASCADE`. Not applied to a live DB (no disposable Postgres available).
- Tests: 40 pass (6 suites); unit tests cover auth middleware, hash/compare, rate limit; integration tests cover auth validation, 401 on unauthenticated `/api/urls`, ownership 404, cursor pagination; DB-gated tests skip without Postgres. `npm run lint` clean.
- Trade-off: in-memory rate limit is per-process (not shared across workers); replaced by Redis in Phase 4.
- Failure mode: JWT verification failure yields 401 without logging the token; DB down on `/me` is prevented by `requireAuth` short-circuiting before any query.
- How tested: unit + integration suites, 40/40 pass; no live DB so ownership/integration DB tests skip.
