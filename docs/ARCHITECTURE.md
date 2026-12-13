# Architecture

## Current vs target

| Area | Current | Target |
|------|---------|--------|
| Runtime | Express + Cloudflare Pages Functions | Express web service + separate worker |
| DB client | `pg.Client` opened/closed per op | `pg.Pool` (max 10), reused |
| Short ID | `byte % 62` (modulo bias) | Rejection sampling (discard >= 248) |
| URL validation | Any scheme accepted | http/https only |
| Listing | `GET /url` lists all rows | Explicit `ids` list only (max 100) |
| Redirect | 1 sync DB read (click_count UPDATE) + Redis cache-aside -> 302 | Cache lookup -> synchronous click_count UPDATE -> 302 |
| Analytics | All raw visits, unbounded | Aggregated, bounded by range |
| Auth | None | JWT cookie, ownership enforced |
| Cache | None | Redis cache-aside, TTL = min(CACHE_TTL_SECONDS, seconds-to-expiry); negative cache `__nf__` 60s |
| Rate limits | None | Redis-backed per-IP and per-user limits |
| Click persistence | Synchronous | BullMQ click job + idempotent worker insert; direct Postgres fallback on enqueue failure |

## Failure behavior

| Failure | Required behavior |
|---------|-------------------|
| Redis down (cache) | Fall back to DB lookup, log warning, redirect works (fail open) |
| Redis down (rate limit) | `passOnStoreError` — allow the request without rate-limiting, log warning |
| Link deleted/disabled/expired | Cache entry deleted on change; max staleness = CACHE_TTL_SECONDS (default 3600s) plus up to 60s negative cache |
| Postgres down | `/health` returns 503; cached redirects work up to cache TTL |

## Security checklist

- Auth: email + password, bcryptjs cost 12, JWT in httpOnly SameSite=Lax cookie (+Secure in prod), 7-day expiry. `password_hash` never returned or logged.
- All `/api/urls*` routes require `requireAuth`; unauthenticated requests get 401.
- Ownership enforced in the repo layer (`WHERE short_id=$1 AND user_id=$2`); other users' links return 404.
- zod validation on all bodies, params, queries via `validate` middleware.
- `helmet` CSP restricts scripts/styles/fonts to self + Google fonts; `object-src 'none'`, `frame-ancestors 'none'`.
- `cookie-parser` parses the JWT cookie; `X-Content-Type-Options` etc. set by helmet.
- Mutating routes require `Content-Type: application/json` and a matching `Origin`.
- Redis-backed rate limit on auth (10/15min/IP), API (100/min/IP), create-link (30/hour), redirect (300/min/IP); `passOnStoreError` fails open.
- Secrets only via env (`JWT_SECRET` min 32 chars); never logged or returned.
- Frontend stores session in sessionStorage; localStorage ID list removed; links owned server-side per user.
- Redirect stays public and exposes no private fields.
