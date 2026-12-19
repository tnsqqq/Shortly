
﻿# Shortly URL Shortener

A Node 22 and Express 5 URL shortener with PostgreSQL, Redis, JWT cookie authentication, BullMQ click processing, bounded analytics, and Docker/Render deployment configuration.

## Features

- HTTP/HTTPS-only destination validation
- Custom aliases and future expiry timestamps
- Enable, disable, and delete operations
- User ownership enforced server-side
- 302 redirects with `Cache-Control: no-store`
- Redis cache-aside redirects and shared rate limits
- BullMQ click jobs with idempotent direct-Postgres fallback
- Owner-only analytics for 7, 30, or 90 days
- 90-day raw click-event retention

## Architecture

```mermaid
flowchart LR
  Browser --> Web[Express web service]
  Web --> Redis[Redis cache and queues]
  Web --> Postgres[PostgreSQL]
  Redis --> Worker[BullMQ worker]
  Worker --> Postgres
```

The redirect path resolves from Redis or PostgreSQL, then queues a privacy-conscious click event. Redis or queue failure falls back to a direct idempotent PostgreSQL insert. The separate worker processes jobs and retains only referrer domain, device class, browser, timestamp, and short-link ID.

## API

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/api/auth/register` | No | Register |
| POST | `/api/auth/login` | No | Login |
| POST | `/api/auth/logout` | No | Logout |
| GET | `/api/auth/me` | Yes | Current session |
| POST | `/api/urls` | Yes | Create link |
| GET | `/api/urls?cursor=&limit=` | Yes | List owned links |
| PATCH | `/api/urls/:code` | Yes | Enable/disable or expire |
| DELETE | `/api/urls/:code` | Yes | Delete link |
| GET | `/api/urls/:code/analytics?range=7d` | Yes | Analytics |
| GET | `/:code` | No | Redirect |
| GET | `/health` | No | DB, Redis, and queue health |

## Setup

```bash
npm ci
docker compose up --build
npm run migrate
npm test
npm run lint
npm run smoke
```

The app loads `.env.local` first, then `.env`. For Neon, use the pooled
`DATABASE_URL` for app traffic and `DATABASE_URL_UNPOOLED` for migrations.
`REDIS_URL` should be the Upstash TCP URL (`rediss://...`), since BullMQ
requires Redis-protocol connections. Keep these values in local ignored env
files or the Render dashboard; never commit them.

Required environment variables:

- `DATABASE_URL`
- `DATABASE_URL_UNPOOLED` (Neon migrations only)
- `REDIS_URL`
- `JWT_SECRET` (32 or more characters)
- `PORT`
- `CACHE_TTL_SECONDS`
- `BASE_URL` (optional)
- `NODE_ENV`

Run web and worker as separate processes:

```bash
npm start
npm run worker
```

## Design Decisions

- Redirects use `302` instead of `301` so every public redirect reaches the analytics server.
- Redis cache and shared rate-limit failures fail open and are logged.
- BullMQ jobs use the event UUID as `jobId`; worker inserts also use `ON CONFLICT (event_id) DO NOTHING`.
- Missing and inaccessible resources return `404`, not `403`.
- Analytics store no IP address or geolocation.
- Legacy `url_visits` rows remain untouched until production cutover verification.

## Cutover and Rollback

Cutover requires explicit approval for backup, migration, deployment, and Cloudflare rollback. Before cutover:

1. Create a disposable staging Neon/Postgres branch or local Docker database.
2. Run `npm run migrate:unpooled`.
3. Run `npm run smoke` against staging.
4. Back up production with `pg_dump` or a provider snapshot.
5. Run additive migrations on production.
6. Run `npm run backfill-clicks` and verify legacy and event row counts.
7. Deploy web and worker, verify `/health`, then keep Cloudflare available for rollback.
8. Merge `upgrade` to `main` only after verification.

Rollback: restore prior hosting routing and keep PostgreSQL on additive schema changes. Do not remove `url_visits` until the verification period is complete.

## Benchmarks

Live benchmark methodology is in `docs/benchmarks.md`. No live Redis/Postgres benchmark numbers are claimed in this repository without measured local or staging output.

## Live Demo

No live demo URL is configured until staging/cutover verification is complete.
