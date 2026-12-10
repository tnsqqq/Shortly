# Architecture

## Current vs target

| Area | Current | Target |
|------|---------|--------|
| Runtime | Express + Cloudflare Pages Functions | Express web service + separate worker |
| DB client | `pg.Client` opened/closed per op | `pg.Pool` (max 10), reused |
| Short ID | `byte % 62` (modulo bias) | Rejection sampling (discard >= 248) |
| URL validation | Any scheme accepted | http/https only |
| Listing | `GET /url` lists all rows | Explicit `ids` list only (max 100) |
| Redirect | 2 sync DB writes (click_count + visit) | Cache lookup -> enqueue click job -> 302 |
| Analytics | All raw visits, unbounded | Aggregated, bounded by range |
| Auth | None | JWT cookie, ownership enforced |
| Cache | None | Redis cache-aside, TTL |
| Rate limits | None | Per-IP and per-user limits |
| Click persistence | Synchronous | BullMQ queue + fail-open direct SQL |

## Failure behavior

| Failure | Required behavior |
|---------|-------------------|
| Redis down (cache) | Fall back to DB lookup, log warning, redirect works |
| Redis/enqueue fails (queue) | Write click event directly to Postgres (same `event_id`, idempotent), log it |
| Worker down | Jobs accumulate in Redis; processed on restart, no duplicates; `/health` reports queue depth |
| Worker job fails | 5 attempts, exponential backoff; failed jobs retained |
| Postgres down | `/health` returns 503; cached redirects work up to cache TTL |
| Link deleted/disabled/expired | Cache entry deleted on change; max staleness documented |

## Security checklist

- Auth: email + password, bcryptjs cost 12, JWT in httpOnly SameSite=Lax cookie (+Secure in prod), 7-day expiry. `password_hash` never returned or logged.
- All `/api/urls*` routes require `requireAuth`; unauthenticated requests get 401.
- Ownership enforced in the repo layer (`WHERE short_id=$1 AND user_id=$2`); other users' links return 404.
- zod validation on all bodies, params, queries via `validate` middleware.
- `helmet` CSP restricts scripts/styles/fonts to self + Google fonts; `object-src 'none'`, `frame-ancestors 'none'`.
- `cookie-parser` parses the JWT cookie; `X-Content-Type-Options` etc. set by helmet.
- Mutating routes require `Content-Type: application/json` and a matching `Origin`.
- In-memory rate limit on auth routes: 10 per 15 min per IP (Redis store in Phase 4).
- Secrets only via env (`JWT_SECRET` min 32 chars); never logged or returned.
- Frontend stores session in sessionStorage; localStorage ID list removed; links owned server-side per user.
- Redirect stays public and exposes no private fields.
