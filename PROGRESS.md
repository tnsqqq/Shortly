# Progress

Current phase: 1 | Last completed: 1 | Branch: upgrade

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

## Decisions

- `@neon/*` removed: only referenced in package.json/package-lock.json/neon.ts, not imported by app code
- `DESIGN.md` deleted: unrelated wise.com design language (449 lines), not part of URL shortener
- Kept `functions/`, `wrangler.toml`, `lib/pages-utils.mjs` untouched per plan (remove at cutover only)
- Hotfix done on `main` first, then cherry-picked to `upgrade`

## Phase 1 decisions

- Kept `connect.js`, `lib/url-service.js`, `lib/pages-utils.mjs`, `functions/` for the Cloudflare path; only the Node Express layer moved to `src/`
- `DATABASE_URL` validated as a URL; tests set a dummy value via `tests/setup.js` (no live DB required in Phase 1)
- Migration `001` reproduces the existing schema exactly with `IF NOT EXISTS`; not run against a live DB in this phase (approval gate)
- Graceful shutdown closes `server` then `pool.end()` before `process.exit(0)`

## Known issues

- None yet

## Run commands

install: npm ci | services: docker compose up -d | migrate: npm run migrate up
app: npm run dev | worker: npm run worker | tests: npm test | lint: npm run lint

## Next

- Phase 2: Data model and URL features (migration 002 additive incl. click_events, `/api/urls` routes, aliases/expiry/is_active/PATCH, 410 redirect, frontend alias+expiry inputs)
