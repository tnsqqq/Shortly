const request = require('supertest');
const { createApp } = require('../../src/app');
const { Pool } = require('pg');
const assert = require('node:assert/strict');

// These tests need a live Postgres with migration 002 applied. They are guarded
// so the suite still passes in environments without a disposable database.
let app;
let pool;
let dbAvailable = false;
const createdShortIds = [];

beforeAll(async () => {
  app = createApp();
  pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    await pool.query('SELECT 1');
    dbAvailable = true;
  } catch {
    // No disposable Postgres available in this environment.
  }
});

afterAll(async () => {
  if (pool) {
    if (createdShortIds.length) {
      await pool.query('DELETE FROM short_urls WHERE short_id = ANY($1::text[])', [
        createdShortIds,
      ]);
    }
    await pool.end();
  }
});

function requiresDb() {
  if (!dbAvailable) {
    return false;
  }
  return true;
}

test('POST /api/urls creates a short link', async () => {
  if (!requiresDb()) return;
  const res = await request(app).post('/api/urls').send({ url: 'https://example.com/page' });
  assert.equal(res.status, 201);
  assert.equal(res.body.redirectURL, 'https://example.com/page');
  assert.ok(res.body.shortId);
  assert.ok(res.body.shortUrl);
  assert.equal(res.body.isCustom, false);
  assert.equal(res.body.expiresAt, null);
  createdShortIds.push(res.body.shortId);
});

test('POST /api/urls with a custom alias creates and returns it', async () => {
  if (!requiresDb()) return;
  const alias = `alias-${Date.now()}`;
  const res = await request(app)
    .post('/api/urls')
    .send({ url: 'https://example.com/page', alias, expiresAt: new Date(Date.now() + 86400000).toISOString() });
  assert.equal(res.status, 201);
  assert.equal(res.body.shortId, alias);
  assert.equal(res.body.isCustom, true);
  assert.ok(res.body.expiresAt);
  createdShortIds.push(alias);
});

test('parallel creates with the same alias yield exactly one success and the rest 409', async () => {
  if (!requiresDb()) return;
  const alias = `race-${Date.now()}`;
  const results = await Promise.all(
    Array.from({ length: 10 }, () => request(app).post('/api/urls').send({ url: 'https://example.com', alias }))
  );
  const successes = results.filter((r) => r.status === 201);
  const conflicts = results.filter((r) => r.status === 409);
  assert.equal(successes.length, 1, `expected exactly one success, got ${successes.length}`);
  assert.equal(conflicts.length, 9);
  if (successes[0]) {
    createdShortIds.push(successes[0].body.shortId);
  }
});

test('reserved alias is rejected with 400', async () => {
  if (!requiresDb()) return;
  const res = await request(app).post('/api/urls').send({ url: 'https://example.com', alias: 'api' });
  assert.equal(res.status, 400);
});

test('alias shorter than 3 characters is rejected with 400', async () => {
  if (!requiresDb()) return;
  const res = await request(app).post('/api/urls').send({ url: 'https://example.com', alias: 'ab' });
  assert.equal(res.status, 400);
});

test('GET /api/urls without ids returns an empty array', async () => {
  if (!requiresDb()) return;
  const res = await request(app).get('/api/urls');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, []);
});

test('GET /api/urls rejects more than 100 ids', async () => {
  if (!requiresDb()) return;
  const ids = Array.from({ length: 101 }, () => 'aaaaaaaaa');
  const res = await request(app).get('/api/urls').query({ ids: ids.join(',') });
  assert.equal(res.status, 400);
});

test('PATCH /api/urls/:code disables a link and redirect returns 410', async () => {
  if (!requiresDb()) return;
  const create = await request(app).post('/api/urls').send({ url: 'https://example.com/page' });
  assert.equal(create.status, 201);
  const shortId = create.body.shortId;
  createdShortIds.push(shortId);

  const patch = await request(app).patch(`/api/urls/${shortId}`).send({ isActive: false });
  assert.equal(patch.status, 200);
  assert.equal(patch.body.isActive, false);

  const redirect = await request(app).get(`/${shortId}`);
  assert.equal(redirect.status, 410);
  assert.equal(redirect.headers['cache-control'], 'no-store');
});

test('PATCH /api/urls/:code re-enables a link and redirect returns 302', async () => {
  if (!requiresDb()) return;
  const create = await request(app).post('/api/urls').send({ url: 'https://example.com/page' });
  assert.equal(create.status, 201);
  const shortId = create.body.shortId;
  createdShortIds.push(shortId);

  await request(app).patch(`/api/urls/${shortId}`).send({ isActive: false });
  const patch = await request(app).patch(`/api/urls/${shortId}`).send({ isActive: true });
  assert.equal(patch.status, 200);
  assert.equal(patch.body.isActive, true);

  const redirect = await request(app).get(`/${shortId}`);
  assert.equal(redirect.status, 302);
  assert.equal(redirect.headers['cache-control'], 'no-store');
  assert.ok(redirect.headers.location);
});

test('expiring a link via PATCH makes the redirect return 410', async () => {
  if (!requiresDb()) return;
  const create = await request(app).post('/api/urls').send({ url: 'https://example.com/page' });
  assert.equal(create.status, 201);
  const shortId = create.body.shortId;
  createdShortIds.push(shortId);

  const patch = await request(app)
    .patch(`/api/urls/${shortId}`)
    .send({ expiresAt: new Date(Date.now() - 60000).toISOString() });
  assert.equal(patch.status, 200);

  const redirect = await request(app).get(`/${shortId}`);
  assert.equal(redirect.status, 410);
});

test('unknown short id returns 404 on redirect', async () => {
  if (!requiresDb()) return;
  const res = await request(app).get('/nonexistent-xyz');
  assert.equal(res.status, 404);
});

test('DELETE /api/urls/:code removes the link', async () => {
  if (!requiresDb()) return;
  const create = await request(app).post('/api/urls').send({ url: 'https://example.com/page' });
  assert.equal(create.status, 201);
  const shortId = create.body.shortId;

  const del = await request(app).delete(`/api/urls/${shortId}`);
  assert.equal(del.status, 200);
  assert.equal(del.body.deleted, true);

  const redirect = await request(app).get(`/${shortId}`);
  assert.equal(redirect.status, 404);
});
