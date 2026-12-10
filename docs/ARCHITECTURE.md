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
