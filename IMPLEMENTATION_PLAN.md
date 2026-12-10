# URL Shortener: Engineering Upgrade Plan (v2, merged)

**Purpose:** upgrade the existing URL Shortener into a secure, tested, production-style backend project, in small phases, with low AI token use and no breakage of the live demo.

**Workflow:** one phase per chat. Finish it, verify it, update `PROGRESS.md`, commit, then start a fresh chat with that phase's prompt. This file is the source of truth. Do not rely on earlier chat memory.

Repo files to create in Phase 0: `IMPLEMENTATION_PLAN.md` (this file), `AGENTS.md` (section 6), `PROGRESS.md` (section 9).

---

## 1. Baseline (already audited from the ZIP; agents verify only files they touch)

- Stack: Node.js, Express 5 (local), Cloudflare Pages Functions (production), `pg`, Neon PostgreSQL via Hyperdrive, plain HTML/CSS/JS in `public/`.
- Tables: `short_urls(short_id pk, redirect_url, click_count, created_at)`, `url_visits(id, short_id fk cascade, visited_at)` + index `(short_id, visited_at)`.
- Two runtime paths duplicate the same logic: `controllers/` + `routes/` (Express) and `functions/` (Cloudflare), sharing `lib/url-service.js`.
- Tests: `node --test`, mostly mocked DB.

**Known problems to fix (in the phase shown)**

| # | Problem | Phase |
|---|---|---|
| 1 | `new Client` opened and closed on every operation (no pool in Node) | 1 |
| 2 | `isValidUrl` accepts any scheme (`javascript:`, `data:`, `file:`) | 0 hotfix, 1 |
| 3 | `GET /url` without `ids` returns every link; `DELETE` and analytics have no ownership | 0 hotfix, 2, 3 |
| 4 | Redirect does two synchronous DB writes (hot-row contention on `click_count`) | 4, 5 |
| 5 | `generateShortId` has modulo bias (`byte % 62`) | 1 |
| 6 | `isValidShortId` hard-codes exactly 9 chars (blocks aliases) | 2 |
| 7 | Analytics returns every raw visit, unbounded | 5 |
| 8 | No auth, rate limits, expiry, aliases, CI, integration tests | 2 to 6 |
| 9 | `nodemon` in dependencies; `@neon/*` packages look unused; `DESIGN.md` is an unrelated, large file | 0 |

---

## 2. Decisions locked (agents must not re-ask)

| Topic | Decision | Reason |
|---|---|---|
| Hosting path | **Path B:** Node API + separate worker on Render, Redis-compatible Key Value, Neon Postgres | BullMQ needs a persistent process. Workers/Pages Functions cannot run it |
| Frontend | Served by Express from `public/` (same origin) | No CORS, simple cookies, one deploy |
| Existing production | **Stays untouched until the cutover in Phase 7.** All work on branch `upgrade`; merge to `main` only at cutover | The live demo must not break |
| Cloudflare files | `functions/`, `wrangler.toml`, `lib/pages-utils.mjs` are removed only in the final cutover commit | Safe rollback |
| DB safety | Develop and test migrations on a **Neon branch or disposable local Postgres**. No migration on the production DB without a backup (Neon branch copy or `pg_dump`) and explicit user approval | No data loss |
| Migration style | **Expand/contract:** additive migrations only until cutover. Old code keeps working against the new schema. `url_visits` is dropped only after cutover is verified | Zero-downtime-safe |
| DB access | Keep raw `pg` (Pool) + `node-pg-migrate`. No Prisma | Current SQL is small and parameterized; a rewrite adds no value |
| Auth | Self-managed. Email + password, `bcryptjs` cost 12, JWT in httpOnly, SameSite=Lax (+Secure in prod) cookie, 7 days. Required to create, list, edit, delete, view analytics. Redirects public | Demonstrates backend skills; closes the ownership hole |
| Redirect status | `302` + `Cache-Control: no-store` | Every click must reach the server for analytics |
| Redis | One instance, `maxmemory-policy noeviction` (BullMQ requirement). **Every cache key has a TTL**; cache errors fail open | Simple and safe at this scale |
| Analytics privacy | Store only referrer domain, device class, browser, timestamp. **No IP address, no geolocation.** Raw events kept 90 days, then deleted by a scheduled job | Privacy-conscious, documented in README |
| Tests | Jest + Supertest, integration tests on real Postgres + Redis | Mocked-only tests miss real bugs |
| Node | 22 LTS or newer | |
| Legacy rows | Keep redirecting (`user_id` NULL, not manageable by anyone) | No data loss |

Change a decision here before Phase 0 if you disagree. Do not change them mid-project.

---

## 3. Architecture and failure behavior

```
Browser -> Express API (web service)
              |-- zod validation, JWT cookie auth, rate limits
              |-- Redis cache  url:{code}  (cache-aside, TTL)
              |-- PostgreSQL   users, short_urls, click_events
              '-- BullMQ queue "clicks"
                                |
                         Worker process -> PostgreSQL (idempotent insert)
```

Redirect hot path: cache lookup (DB on miss) -> enqueue click job -> `302`. No Postgres write in the request.

| Failure | Required behavior |
|---|---|
| Redis down (cache) | Fall back to DB lookup, log a warning, redirect still works |
| Redis down or enqueue fails (queue) | Write the click event directly to Postgres (same `event_id`, idempotent) so no click is lost; log it |
| Worker down | Jobs accumulate in Redis; processed on restart with no duplicates; `/health` reports queue depth |
| Worker job fails | 5 attempts, exponential backoff; failed jobs retained for inspection |
| Postgres down | `/health` returns 503; redirects for cached links may still work for up to the cache TTL (documented consistency window) |
| Link deleted/disabled/expired | Cache entry deleted on change; TTL never exceeds time to expiry. Max staleness is documented |

---

## 4. Data model and API contract (do not invent other routes)

**Schema target (additive migrations)**
- `users(id uuid pk default gen_random_uuid(), email text unique not null (lowercased), password_hash text not null, created_at timestamptz)`
- `short_urls`: keep existing columns; add `user_id uuid null references users on delete cascade`, `expires_at timestamptz null`, `is_active boolean not null default true`, `is_custom boolean not null default false`. Index `(user_id, created_at desc)`.
- `click_events(id bigint identity pk, event_id uuid unique not null, short_id text fk cascade, clicked_at timestamptz, referrer_domain text, device text, browser text)`. Index `(short_id, clicked_at)`.

| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/api/auth/register` `/login` `/logout` | no | |
| GET | `/api/auth/me` | yes | |
| POST | `/api/urls` | yes | `{url, alias?, expiresAt?}` |
| GET | `/api/urls?cursor=&limit=` | yes | own links only; default 20, max 100 |
| PATCH | `/api/urls/:code` | yes | `{isActive?, expiresAt?}` |
| DELETE | `/api/urls/:code` | yes | |
| GET | `/api/urls/:code/analytics?range=7d` | yes | range 7d, 30d, 90d only |
| GET | `/api/urls/:code/qr` | yes | PNG (Phase 7, optional) |
| GET | `/:code` | no | 302; 404 unknown; 410 expired or disabled |
| GET | `/health` | no | DB, Redis, queue depth |

Rules: other users' resources return **404** (not 403). Alias: 3 to 30 chars `[A-Za-z0-9_-]`, case-sensitive, reserved words (`api`, `health`, `login`, `register`, `assets`, `static`, `favicon.ico`, `robots.txt`), 409 on conflict. Destination URL: http/https only, max 2048 chars, no `user:pass@`, not pointing at this service's own host. Mutating routes require `Content-Type: application/json` and a matching `Origin`.

**Rate limits:** auth 10 per 15 min per IP; create-link 30 per hour per user; redirect 300 per min per IP; API global 100 per min per IP; `429` with `Retry-After`.

**Env vars (`.env.example`, names only):** `NODE_ENV`, `PORT`, `DATABASE_URL`, `REDIS_URL`, `JWT_SECRET` (32+ chars), `BASE_URL`, `CACHE_TTL_SECONDS=3600`.

**Target structure**
```
src/ app.js server.js worker.js
     config/ env.js db.js redis.js logger.js
     middleware/ auth.js rateLimit.js validate.js error.js
     modules/ auth/ urls/ analytics/ redirect/   (routes, controller, service, repo, schema)
     queues/clickQueue.js   utils/ shortId.js urlCheck.js errors.js
migrations/  tests/unit/  tests/integration/  docs/  public/
```
Layering: routes -> controller (HTTP only) -> service (logic) -> repo (SQL only).

---

## 5. Dependencies by phase (install only in that phase; no duplicates, no extras)

```bash
# Phase 0 (after grep confirms unused; keep wrangler until cutover)
npm uninstall @neon/config @neon/env nodemon && npm i -D nodemon
# Phase 1
npm i zod pino pino-http node-pg-migrate   &&  npm i -D jest supertest eslint
# Phase 3
npm i jsonwebtoken bcryptjs cookie-parser helmet
# Phase 4
npm i ioredis express-rate-limit rate-limit-redis   &&  npm i -D autocannon
# Phase 5
npm i bullmq ua-parser-js
# Phase 7
npm i qrcode
```
Use current stable versions compatible with the existing lockfile; one package manager (npm); one Redis client (`ioredis`). Any other package needs a reason logged in `PROGRESS.md`.

---

## 6. AGENTS.md (copy to repo root; also as CLAUDE.md for Claude Code)

```markdown
# Agent rules

## Start
1. Read only: AGENTS.md, PROGRESS.md, and the CURRENT phase section of IMPLEMENTATION_PLAN.md (plus sections 2, 4 as needed).
2. Do not read node_modules, package-lock.json, DESIGN.md, public/styles.css or unrelated files.
3. Planning is done. Do not re-audit. Output a plan of at most 8 lines (files, risks, commands), then start. Do not wait for approval unless an approval gate below applies.

## Approval gates (stop and ask ONE question)
- Running any migration on a non-disposable database.
- Deleting or changing production/deployment config, or removing files marked "remove at cutover".
- Adding a dependency not listed in plan section 5, or changing a decision in section 2 or the API contract in section 4.

## Working
- Work on the requested phase only. Do not build future phases early. No unrelated refactors or UI redesigns.
- grep first, then view only needed line ranges. Edit with small diffs. Never re-print whole files.
- Chat replies: about 10 lines max. No tutorials. Do not repeat the plan.
- Ambiguity: choose the simplest option, log it under Decisions in PROGRESS.md, continue.
- Never read out, print or commit .env or secrets. Parameterized SQL only. Validate all input. Enforce ownership server-side.
- Tests: add or update tests for every behavior changed; run relevant tests after each task and the full suite at the end.
- Never claim tests, builds, benchmarks, deployments or manual checks passed unless actually run. Report exact commands and results. Never invent numbers.
- One commit per task: `phaseN: message`.

## Interview notes
Do not explain concepts in chat. Append to docs/interview-notes.md, max 6 bullets per feature: what, why this approach, trade-off, failure mode, how tested, one measured number if any.

## End of phase
Run full tests and lint, update PROGRESS.md, commit, then STOP and print the handoff block below. Never start the next phase.

## Handoff block
PHASE COMPLETED:
CHANGES:
FILES CHANGED:
DEPENDENCIES ADDED/REMOVED:
DATABASE MIGRATIONS (and where they were run):
TESTS/COMMANDS RUN + EXACT RESULTS:
KNOWN ISSUES / DECISIONS:
NEXT PHASE + NEXT CHAT PROMPT:
```

---

## 7. Phases

**Prompt template** (use for every phase; replace N and keep the focus line):
```
Read AGENTS.md, PROGRESS.md and only "Phase N" of IMPLEMENTATION_PLAN.md (plus sections 2 and 4 for decisions and contract). Planning is done: give a plan of at most 8 lines, then implement all tasks in order. Follow the agent rules and approval gates. Do not start Phase N+1. End with the handoff block.
Focus: <focus line from the phase>
```

### Phase 0: Prep, baseline, hotfix (no behavior change except the hotfix)
**Tasks**
1. Create branch `upgrade`. Add the three plan files. Create `docs/` with `ARCHITECTURE.md` (1 page: current vs target, failure table from section 3).
2. Repo hygiene: confirm `node_modules` is ignored (the ZIP contained it; do not commit it), move `nodemon` to devDependencies, remove unused `@neon/*` (grep first). Delete `DESIGN.md` and `PROJECT_EXPLANATION.txt` (content moves to README later). Do not touch `functions/`, `wrangler.toml`, `lib/pages-utils.mjs`.
3. Add `docker-compose.yml` (postgres:16; redis:7 with `--maxmemory-policy noeviction`) and `.env.example`.
4. Run existing tests, record the baseline result in `PROGRESS.md`.
5. **Optional hotfix on `main` (separate small commit, user approves):** restrict `isValidUrl` to http/https, and make `GET /url` return `[]` when `ids` is missing (both Express and `functions/`). Closes the two worst live holes now.

**Exit:** compose services start, app runs, baseline tests recorded, no feature changes.
**Focus:** setup only; do not restructure code; keep Cloudflare files.

### Phase 1: Foundation (preserve behavior)
**Tasks**
1. Move code into `src/` layout. Keep the existing `/url` API and frontend working.
2. `config/env.js` (zod, fail fast), `config/db.js` single `pg.Pool` (max 10) replacing `withPostgres`.
3. `pino` + `pino-http` (request IDs, no secrets or query strings with tokens). Central error handler + `AppError`, consistent JSON errors.
4. Graceful shutdown on SIGTERM/SIGINT (server, pool).
5. `node-pg-migrate`: migration `001` reproduces the current schema with `IF NOT EXISTS`. Scripts: `migrate`, `migrate:down`.
6. `utils/urlCheck.js` (rules in section 4) and `utils/shortId.js` with rejection sampling (discard bytes >= 248).
7. Port existing tests to Jest + Supertest; add tests for validation and shortId distribution sanity.

**Exit:** clean `npm ci` works, tests pass, `javascript:`/`data:` rejected, one pool reused, SIGTERM exits cleanly, frontend still works.
**Focus:** structure and correctness only; no Redis, auth or queue.

### Phase 2: Data model and URL features
**Tasks**
1. Migration `002` (additive only; includes `click_events`, old `url_visits` untouched). Include down migration or rollback notes. Test on a disposable DB.
2. Move routes to `/api/urls`; update `public/app.js` callers in the same phase.
3. Aliases (rules in section 4), expiry, `is_active`, `PATCH`. Redirect returns 410 for expired or disabled. Update `isValidShortId` so generated codes and aliases both route.
4. `GET /api/urls` accepts only an explicit `ids` list (max 100) until auth arrives. Never list all rows.
5. Concurrency test: parallel creates with the same alias yield exactly one success and the rest 409.
6. Frontend: alias and expiry inputs, 410 state.

**Exit:** alias collisions 409, expiry 410, reserved words rejected, existing rows still redirect, migration applies and rolls back on a disposable DB.
**Focus:** schema and URL behavior; no auth yet.

### Phase 3: Authentication and authorization
**Tasks**
1. `auth` module: register, login, logout, me (rules in section 2). Never return `password_hash`; never log passwords or tokens.
2. `requireAuth`; all `/api/urls*` require it. List returns only the caller's links with cursor pagination.
3. Ownership in the repo layer (`WHERE short_id=$1 AND user_id=$2`); others' links return 404.
4. zod schemas for all bodies, params, queries via a `validate` middleware. `helmet` (adjust CSP for the existing frontend). Body size limit. Origin and Content-Type checks on mutating routes.
5. In-memory rate limit on auth routes now (Redis store comes in Phase 4).
6. Frontend: login/register UI, logged-in state, logout; remove the localStorage ID list. New links get `user_id`.
7. Security checklist added to `docs/ARCHITECTURE.md`.

**Exit:** user A cannot read, patch or delete user B's link (tested); unauthenticated gets 401; public redirect exposes no private fields; secrets only via env.
**Focus:** auth and authorization with working frontend login; no Redis or queue.

### Phase 4: Redis cache and shared rate limits
**Tasks**
1. `config/redis.js`: `ioredis` for cache and rate limits. Separate connection settings for BullMQ later (`maxRetriesPerRequest: null`).
2. Cache-aside on redirect: key `url:{code}` -> `{id, url, expiresAt, isActive}`; TTL = `min(CACHE_TTL_SECONDS, seconds until expiry)`; negative cache `"__nf__"` for 60 s. `DEL` on PATCH and DELETE.
3. Fail open when Redis errors (section 3).
4. Rate limits with `rate-limit-redis` (section 4 values); `429` + `Retry-After`.
5. `/health` checks DB and Redis.
6. Baseline benchmark with `autocannon` (cache miss vs hit; click write still synchronous). Save command, environment notes and results in `docs/benchmarks.md`.
7. Document the staleness window in `docs/ARCHITECTURE.md`.

**Exit:** cache hit makes zero DB SELECTs (spy test); delete/expire never redirects beyond the documented window; Redis outage test passes; 429 test passes; benchmark recorded with real numbers.
**Focus:** caching and limits only; click tracking stays synchronous; no BullMQ.

### Phase 5: Asynchronous click analytics
**Tasks**
1. `queues/clickQueue.js`: queue `clicks`; `attempts: 5`, exponential backoff (1000 ms), `removeOnComplete {count:1000}`, `removeOnFail {count:5000}`.
2. Redirect: resolve URL, create `eventId` (uuid), enqueue `{eventId, shortId, ts, referrer, userAgent}` with `jobId = eventId`, return `302`. If enqueue fails, write the event directly to Postgres with the same `eventId` (idempotent) and log.
3. `src/worker.js` (separate process, `npm run worker`): concurrency 10, graceful shutdown. Parse referrer domain, device, browser (`ua-parser-js`); store nothing else (no IP). One SQL statement: `INSERT INTO click_events ... ON CONFLICT (event_id) DO NOTHING RETURNING ...`, increment `click_count` only if inserted.
4. Retention: scheduled job deletes raw events older than 90 days (aggregate-friendly; note in README).
5. Analytics endpoints: totals, clicks by day, top 5 referrers, device split, last 24 h; bounded by `range`.
6. Frontend: simple analytics view (plain SVG/canvas bars, no chart library).
7. Re-run benchmarks; add "after" numbers.
8. Do NOT drop `url_visits` here (contract step happens after cutover).

**Exit:** worker stopped -> redirects work and jobs accumulate; restarted -> all processed, no duplicates; Redis-down path loses no clicks; `click_count` equals `COUNT(click_events)` per link in tests; graceful shutdown tested.
**Focus:** queue, worker, analytics queries; no frontend redesign.

### Phase 6: Test hardening and CI
**Tasks**
1. Integration suite on real Postgres + Redis (docker compose locally, service containers in CI) with a DB reset helper.
2. Cover: auth, ownership, alias/expiry/410, cache hit/miss/invalidate/outage, rate limit, queue idempotency and fallback, validation rejects, migration up/down.
3. ESLint + `npm run lint`.
4. `.github/workflows/ci.yml`: Node 22, postgres + redis services, `npm ci`, migrate, lint, test with coverage.
5. Fix bugs the tests expose; log each in `PROGRESS.md`.

**Exit:** CI green on the `upgrade` branch; coverage reported from actual output.
**Focus:** fill test gaps; change app behavior only to fix bugs.

### Phase 7: Docker, staging, cutover, docs
**Tasks**
1. Multi-stage `Dockerfile` (node:22-alpine, non-root, production deps). One image, two commands (web, worker). Compose runs web + worker + postgres + redis.
2. Render config (`render.yaml` if simple): web service, background worker, Key Value (`noeviction`), health check `/health`, pre-deploy `npm run migrate up`. Secrets in the dashboard only.
3. **Staging first** (new Render services + Neon branch). Smoke test: register, create, redirect, analytics, expiry, delete, rate limit.
4. **Cutover (needs user approval at each step):** back up production DB; run additive migrations on production; backfill `click_events` from `url_visits` (one-time script, row counts verified); deploy to production hosting; verify; merge `upgrade` to `main`. Keep the old Cloudflare project available for rollback until verified.
5. Final commit after verification: remove `functions/`, `wrangler.toml`, `lib/pages-utils.mjs`, `wrangler` dependency; migration `003` drops `url_visits` (separate, after a verification period).
6. Optional QR endpoint (`qrcode`).
7. README: features, architecture diagram (Mermaid), API table, design decisions and trade-offs (302 vs 301, fail-open cache, idempotent worker, 404 vs 403, privacy), benchmark results, setup, env var names, backup/restore and rollback notes, live demo link.
8. `docs/resume.md` bullets from measured, shipped facts only.

**Exit:** clean checkout runs with `docker compose up`; CI green; staging and production smoke tests pass; rollback and backup documented; README claims match reality.
**Focus:** deployment and docs; never deploy or touch production without explicit approval.

---

## 8. Definition of done (every phase)

- [ ] Scope implemented, no unrelated refactor, no future-phase work
- [ ] Tests added or updated and actually run; exact results reported
- [ ] Existing functionality (and the frontend) still works
- [ ] Security and failure cases considered
- [ ] Dependency and lockfile changes listed; migrations reviewed and tested on a disposable DB
- [ ] Docs and `PROGRESS.md` updated; interview notes appended
- [ ] Handoff block printed; next phase NOT started

## 9. PROGRESS.md template

```markdown
# Progress
Current phase: 0 | Last completed: none | Branch: upgrade

## Done
- (one line per task)
## Decisions
- (what the agent chose when ambiguous, with reason)
## Known issues
- ...
## Run commands
install: npm ci | services: docker compose up -d | migrate: npm run migrate up
app: npm run dev | worker: npm run worker | tests: npm test | lint: npm run lint
## Next
- Phase N+1, first task: ...
```

## 10. Resume rules

Claim a feature only after its phase is complete and verified. Use measured numbers only (`docs/benchmarks.md`, CI output). Do not list BullMQ, Redis, JWT or Docker before they are shipped.

Template after Phase 7 (fill blanks from real results):
- Built a URL shortener (Node.js, Express, PostgreSQL) with custom aliases, expiring links, JWT cookie authentication and per-user authorization.
- Implemented Redis cache-aside redirects and idempotent BullMQ click analytics with a fail-safe fallback; redirect latency improved from __ ms to __ ms (autocannon, __ req/s).
- Added rate limiting, input validation, integration tests (__% coverage), GitHub Actions CI and Docker deployment on Render.

## 11. Known risks

- Render free instances sleep (first request can be slow); use a paid instance or document it.
- Single Redis with `noeviction`: if memory fills, cache writes fail (fail-open) and enqueues fall back to direct DB writes. Monitor memory.
- Self-managed auth carries security responsibility; keep the Phase 3 checklist and tests.
- Cutover is the riskiest step; staging, backup and rollback are mandatory.