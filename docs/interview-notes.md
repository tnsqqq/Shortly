# Interview notes

## Phase 1: Foundation

- src/layout: moved the Node Express layer into `src/` (app, server, config, middleware, modules/url, utils) while keeping `connect.js`, `lib/*`, and `functions/` for the Cloudflare path until cutover; avoids duplicate routing since old `index.js`/`controllers/`/`routes/` were removed.
- pg.Pool: single pooled client (max 10) in `src/config/db.js` replaces `withPostgres` (opened/closed per op); module cache guarantees one reused instance.
- Validation: `src/utils/urlCheck.js` restricts to http/https, rejects `user:pass@`, caps at 2048 chars, and optionally blocks the service host; `src/utils/shortId.js` uses rejection sampling (discard bytes >= 248) to remove modulo bias.
- Error handling: `AppError` + central JSON handler for consistent errors; validation failures surface as 400, missing resources as 404 via thrown operational errors caught by Express 5.
- Graceful shutdown: `process.on('SIGTERM/SIGINT')` closes `server` then `pool.end()` before `process.exit(0)`.
- Migration 001: reproduces current schema with `IF NOT EXISTS` via `node-pg-migrate`; not applied to a live DB in this phase (approval gate).
- Tests: Jest + Supertest, 14/14 pass; no live DB required (mocks + validation-only routes); `npm ci` and `npm run lint` clean.
