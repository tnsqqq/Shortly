# Progress

Current phase: 3 | Last completed: 2 | Branch: upgrade

## Done

- Created branch `upgrade` from `main`
- Added AGENTS.md (section 6 template)
- Added PROGRESS.md (section 9 template)
- Added docs/ARCHITECTURE.md (current vs target + failure table)
- Moved `nodemon` to devDependencies
- Removed unused `@neon/config` and `@neon/env` from dependencies
- Deleted unrelated `DESIGN.md` and `PROJECT_EXPLANATION.txt`
- Added `docker-compose.yml` (postgres:16, redis:7 noeviction)
- Added `.env.example`
- Ran `npm install` to sync node_modules
- Baseline tests: 10/10 pass (`npm test`)
- Hotfix applied (user approved): `isValidUrl` restricted to http/https; `GET /url` returns `[]` when `ids` missing — committed on `main` and cherry-picked to `upgrade`
- Tests after hotfix: 12/12 pass
- Committed Phase 0 on `upgrade` and pushed to origin

## Phase 1: Foundation

- Installed `zod pino pino-http node-pg-migrate`; dev `jest supertest eslint`
- Created `src/config/env.js` (zod, fail fast), `src/config/db.js` (single `pg.Pool` max 10), `src/config/logger.js` (pino)
- Created `src/middleware/error.js` (`AppError` + central JSON error handler)
- Created `src/app.js` (pino-http, `/url`, `/health`, static) and `src/server.js` (listen + SIGTERM/SIGINT graceful shutdown)
- Moved Express layer into `src/modules/url/{routes,controller,service,repo}.js`; kept `/url` mount and frontend working
- Created `src/utils/urlCheck.js` (http/https, no user:pass, max 2048, no self-host) and `src/utils/shortId.js` (rejection sampling, discard >= 248)
- Added migration `001_initial_schema.js` (IF NOT EXISTS, matches `schema.sql`) + `migrate`/`migrate:down` scripts
- Ported tests to Jest + Supertest (14 tests: urlCheck, shortId distribution, pool singleton, createApp routes without DB)
- Removed old `index.js`, `controllers/`, `routes/`; updated `package.json` scripts/main; kept Cloudflare files untouched
- Verified: `npm ci` clean, `npm run lint` clean, `npm test` 14/14 pass

## Phase 2: Data model and URL features

- Migration `002_url_features.js` (additive): `user_id uuid` (FK to `users` deferred to Phase 3), `expires_at`, `is_active DEFAULT true`, `is_custom DEFAULT false` on `short_urls`; index `(user_id, created_at DESC)`; new `click_events` table + index `(short_id, clicked_at)`; `url_visits` untouched; down migration reverses all changes
- `isValidShortId` widened to `^[A-Za-z0-9_-]{3,30}$` so generated codes and aliases both route
- Routes moved to `/api/urls` (list, create, PATCH `:code`, delete, analytics); `GET /api/urls` requires explicit `ids` list (max 100), missing `ids` returns `[]`
- Alias create with 409 on conflict; reserved words rejected; expiry in future enforced
- `GET /:shortId` redirect: 302 + `Cache-Control: no-store` for active links; 410 when expired or `is_active = false`; 404 unknown
- Frontend: alias + expiry inputs, expiry hint on created card, expiry badge on list items, 409 message, gone saved links removed from localStorage
- Tests: existing 5 ported to `/api/urls`; new shortId alias unit tests; DB-guarded integration tests (create/alias/409-concurrency/reserved/410/PATCH/max-100/DELETE)
- Verified: `npm run lint` clean; `npm test` 27/27 pass (integration tests skip without a live Postgres — none available in this environment)
- Migration 002 not applied to a live DB (no Docker/Postgres available; approval gate); reviewed for additive correctness

## Phase 3: Authentication and authorization

- Installed `jsonwebtoken bcryptjs cookie-parser helmet` (Phase 3 deps from plan section 5)
- Created `src/config/env.js` `JWT_SECRET` min 32 chars; `tests/setup.js` sets a test `JWT_SECRET`
- Created middleware: `src/middleware/auth.js` (`requireAuth`, `optionalAuth`, `COOKIE_NAME='token'`), `src/middleware/rateLimit.js` (in-memory, 10/15min/IP), `src/middleware/validate.js` (zod body/params/query), `src/middleware/origin.js` (Content-Type + Origin checks)
- Created `src/modules/auth/{routes,controller,service,repo,schema}.js`: register/login/logout/me, bcrypt cost 12, JWT 7-day httpOnly SameSite=Lax cookie, `password_hash` never returned/logged
- Updated `src/modules/url/{routes,controller,service,repo}.js`: `requireAuth` on all `/api/urls*`, `user_id` ownership in repo (others get 404), cursor pagination (`?cursor=&limit=`, default 20, max 100)
- Updated `src/app.js`: helmet CSP (self + Google fonts; `object-src 'none'`, `frame-ancestors 'none'`), cookie-parser, request serializer strips cookies/headers from logs, mounted `/api/auth` and `/api/urls`
- Added migration `003_auth.js` (additive): `users` table + FK `short_urls.user_id -> users(id) ON DELETE CASCADE`
- Rewrote frontend `public/index.html` + `public/app.js`: login/register UI, `/api/auth/me` session check on load, `sessionStorage` session, cursor-paginated link list, `credentials: 'same-origin'`, dropped localStorage ID list; added auth styles to `public/styles.css`
- Added security checklist to `docs/ARCHITECTURE.md`
- Tests: 40/40 pass (6 suites); unit tests cover auth middleware, hash/compare, rate limit; integration tests cover auth validation, 401 on unauthenticated `/api/urls`, ownership 404, cursor pagination; DB-gated tests skip without Postgres
- Verified: `npm run lint` clean; `npm test` 40/40 pass

## Decisions

- `@neon/*` removed: only referenced in package.json/package-lock.json/neon.ts, not imported by app code
- `DESIGN.md` deleted: unrelated wise.com design language (449 lines), not part of URL shortener
- Kept `functions/`, `wrangler.toml`, `lib/pages-utils.mjs` untouched per plan (remove at cutover only)
- Hotfix done on `main` first, then cherry-picked to `upgrade`
- `user_id` column added without a FK to `users` in migration 002 because the `users` table does not exist yet (FK added in Phase 3 auth migration); `user_id` stays NULL for legacy rows
- Click counting stays synchronous in the redirect handler (increment `click_count`); BullMQ async click tracking deferred to Phase 5
- Redirect route added at root `GET /:shortId` in the Node layer (Cloudflare `functions/` path untouched until cutover)
- Redirect returns JSON 410 (no HTML page) — consistent with the JSON API style; frontend handles expiry via badges and link removal
- In-memory rate limit used in Phase 3 (per-process); Redis store replaces it in Phase 4
- `/me` uses `requireAuth` to short-circuit before any DB query, preventing 500 when DB is unavailable

## Known issues

- Migration `002` and `003` could not be executed against a disposable Postgres (no Docker/Postgres in this environment); additive and reviewed, but `npm run migrate up/down` and DB-dependent integration tests run only when a live Postgres is available
- DB-gated integration tests skip silently when `DATABASE_URL` is unreachable
- Worker exit warning from Jest (supertest open handles); tests still pass

## Run commands

install: npm ci | services: docker compose up -d | migrate: npm run migrate up
app: npm run dev | worker: npm run worker | tests: npm test | lint: npm run lint

## Next

- Phase 4: Redis cache and shared rate limits (ioredis, cache-aside on redirect, rate-limit-redis, /health Redis check, autocannon benchmarks)
