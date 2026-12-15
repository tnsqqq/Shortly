# Benchmarks (Phase 4: caching and limits)

## Methodology

Run `autocannon` against a locally running service with Redis available:

```bash
# Start the service (Redis + Postgres must be running)
npm start

# Baseline: uncached redirect (cold cache)
autocannon http://localhost:8001/:shortId

# Warmed cache: prime once, then benchmark (cache hit -> zero DB SELECT for redirect)
autocannon http://localhost:8001/:shortId

# Rate-limit ceiling: 429 responses once the per-IP window is exhausted
autocannon --maxConnection 50 http://localhost:8001/:shortId
```

## What to measure

- Redirect p95 latency cold vs. warm (cache hit should eliminate the DB `SELECT`).
- `click_count` still increments synchronously on every redirect (write path unchanged).
- 429 rate with `Retry-After` header once limits are exceeded.
- `/health` returns `redis: true` when Redis is reachable.

## Notes

- Click tracking is asynchronous: redirects enqueue BullMQ jobs; a failed enqueue uses an idempotent direct Postgres fallback.
- Cache TTL is `min(CACHE_TTL_SECONDS, seconds-to-expiry)` (default 3600s); negative cache `__nf__` lasts 60s.
- Staleness after PATCH/DELETE is bounded by the cache invalidation (`DEL url:{code}`) on the same request.

## Results

Not recorded here — Redis was not available in this environment, so no live `autocannon` numbers are reported. Run the commands above against a running service with Redis to capture baseline vs. warmed-cache figures.
