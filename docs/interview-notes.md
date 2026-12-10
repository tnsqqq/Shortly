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
