# Progress

Current phase: 0 | Last completed: none | Branch: upgrade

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

## Decisions

- `@neon/*` removed: only referenced in package.json/package-lock.json/neon.ts, not imported by app code
- `DESIGN.md` deleted: unrelated wise.com design language (449 lines), not part of URL shortener
- Kept `functions/`, `wrangler.toml`, `lib/pages-utils.mjs` untouched per plan (remove at cutover only)

## Known issues

- None yet

## Run commands

install: npm ci | services: docker compose up -d | migrate: npm run migrate up
app: npm run dev | worker: npm run worker | tests: npm test | lint: npm run lint

## Next

- Phase 0 optional hotfix on `main`: restrict `isValidUrl` to http/https; `GET /url` returns `[]` when `ids` missing (needs user approval)
- Then Phase 1: Foundation
