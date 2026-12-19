# Progress

Current phase: 7 | Last completed: 6 | Branch: upgrade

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

## Phase 4: Caching and limits (complete)

- Installed `ioredis express-rate-limit rate-limit-redis`; dev `autocannon`
- Created `src/config/redis.js` (ioredis client, `maxRetriesPerRequest: 0`, `lazyConnect: true`, fail-open logging)
- Rewrote `src/middleware/rateLimit.js` with Redis store (each limiter its own `RedisStore` instance): auth 10/15min/IP, API global 100/min/IP, create-link 30/hour (user id or IP), redirect 300/min/IP; `passOnStoreError: true` (fail open), `Retry-After`/`RateLimit-*` headers, `ipKeyGenerator` for IPv6-safe IP keys
- `src/modules/url/service.js` `getRedirectTarget`: cache-aside `url:{code}` JSON `{url,expiresAt,isActive}`, TTL `min(CACHE_TTL_SECONDS, seconds-to-expiry)`, `__nf__` negative cache 60s; `click_count` `UPDATE` stays synchronous (no BullMQ); Redis get/set/del guarded by `redis.status === 'ready'` with fail-open to DB; cache invalidated (`DEL`) on PATCH and DELETE
- `src/app.js`: `/health` reports `db` and `redis`; `redirectRateLimit` on `GET /:shortId`; `createLinkRateLimit` on `POST /api/urls`
- `src/server.js`: close redis on shutdown alongside pg.Pool
- Tests: `tests/unit/redirectCache.test.js` (cache hit/miss, TTL, negative cache, inactive/expired cached links, fail-open, PATCH/DELETE invalidation) and `tests/unit/rateLimit.test.js` (within-max, 429+Retry-After, fail-open, middleware exports); all DB-gated integration tests still pass
- Docs: `docs/ARCHITECTURE.md` updated (no BullMQ, synchronous click, Redis cache TTL/staleness, Redis-backed rate limits); `docs/benchmarks.md` added (autocannon methodology; no live Redis available so no numbers reported)
- Verified: `npm run lint` clean; `npm test` 52/52 pass (8 suites)

## Decisions (Phase 4)

- `maxRetriesPerRequest: 0` + `redis.status === 'ready'` guards so commands fail fast instead of hanging when Redis is down; all Redis calls fail open.
- Each `express-rate-limit` instance gets its own `RedisStore` (library forbids store sharing).
- `createLinkRateLimit` keys on `user:{id}` when authenticated, falling back to IP.
- Click tracking deliberately stays synchronous (`UPDATE click_count`); BullMQ deferred to Phase 5 per plan.

## Phase 5: Asynchronous click analytics (complete)

- Installed `bullmq ua-parser-js`.
- Added `src/queues/clickQueue.js` with a lazy BullMQ Redis connection, `attempts: 5`, exponential backoff, and job retention limits.
- Redirects now enqueue unique click events; enqueue failures write the same event ID directly to `click_events` and increment `click_count` with an idempotent SQL insert.
- Added `src/worker.js` with concurrency 10, UA parsing, 90-day retention, and SIGTERM/SIGINT shutdown.
- Replaced legacy `url_visits` analytics reads with bounded `click_events` queries for totals, daily clicks, top referrers, devices, and last 24 hours.
- Added range validation (`7d`, `30d`, `90d`) and a plain frontend analytics panel.
- `/health` reports queue depth alongside DB and Redis when available.
- Verified: `npm run lint` clean; `npm test -- --runInBand --forceExit` 55/55 pass (9 suites); live Postgres/Redis integrations remain unavailable.

## Phase 6: Test hardening and CI (complete)

- Added `tests/helpers/db.js` for disposable-Postgres connectivity and reset checks.
- Hardened existing integration tests with a DB reset helper and Redis cache outage coverage.
- Fixed Zod v4 request validation in `src/middleware/validate.js`; body and auth validation now reaches Zod schemas correctly.
- Fixed Redis fail-open initialization in `src/middleware/rateLimit.js`; Redis outage no longer turns Redis-store initialization into a 500.
- Fixed `PATCH /api/urls/:code` ownership parameter placement in `src/modules/url/repo.js` (`user_id = $4`).
- Added mutating-route Origin/Content-Type enforcement and added a matching unit assertion.
- Added `.github/workflows/ci.yml` with Node 22, Postgres 16, Redis 7, `npm ci`, migrations, lint, and coverage.
- Added `npm run test:coverage`.
- Verified: `npm run lint` clean; `npm run test:coverage -- --runInBand --forceExit` 58/58 pass (10 suites); coverage 62.02% statements, 39.91% branches, 48.10% functions, 62.06% lines.
- Docker CLI unavailable locally, so local disposable-service startup and live migration execution could not be run here.

## Phase 7: Staging integration (verified; deployment pending)

- Neon staging branch `staging` was created from `production` with a seven-day expiry; migrations `001`-`003` were applied using the direct/unpooled URL. Production was not modified.
- Connected the app to Neon Postgres and the existing Upstash Redis database `Shortly` (Mumbai, `ap-south-1`); the worker uses the same Redis TCP URL for BullMQ.
- Updated Render configuration to consume externally supplied Neon and Upstash secrets; no Render or Cloudflare deployment has been performed.
- Fixed Express 5 validation to avoid assigning to its getter-only `req.query`; list and analytics handlers now use parsed values from `req.validated`.
- Corrected the Redis rate-limit command adapter and smoke-test redirect/expiry handling. Updated the DB-gated expiry test to use a future timestamp, matching the API contract.
- Verified: `npm run lint` passed; `npm test -- --runInBand --forceExit` passed (11 suites, 60 tests); `npm run build` compiled the Worker; `npm run smoke` passed with health 200 (Postgres/Redis healthy, queue depth 0), registration 201, login 200, create 201, redirect 302, analytics 200, expiry 410, rate limit 429, and delete 200.
- Smoke tests created staging test users; the successful run deleted its test URL. Earlier partial smoke-test records remain only on the expiring staging branch.

## Known issues

- Render service secrets/configuration and Cloudflare DNS/domain access remain unconfigured; staging is not deployed. Production remains untouched.
- DB-gated integration tests require a reachable test database; they skip when unavailable.
- Worker exit warning from Jest (supertest open handles); tests still pass.
- Live `autocannon` benchmarks not run; see `docs/benchmarks.md` for the procedure.

## Run commands

install: npm ci | services: docker compose up -d | migrate: npm run migrate | Neon staging: npm run migrate:unpooled
app: npm run dev | worker: npm run worker | tests: npm test | lint: npm run lint

## Next

- Configure Render staging secrets/services and Cloudflare DNS/CDN when the required account access and domain details are available; do not touch production without approval.
