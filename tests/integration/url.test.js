const request = require('supertest');
const { createApp } = require('../../src/app');
const { Pool } = require('pg');
const assert = require('node:assert/strict');
const { resetDatabase, canConnect } = require('../helpers/db');

// These tests need a live Postgres with migrations 002 and 003 applied. They are
// guarded so the suite still passes in environments without a disposable database.
let app;
let pool;
let dbAvailable = false;
const createdShortIds = [];

beforeAll(async () => {
  app = createApp();
  pool = new Pool({ connectionString: process.env.DATABASE_URL });
  dbAvailable = await canConnect(process.env.DATABASE_URL);
  if (dbAvailable) {
    await resetDatabase(process.env.DATABASE_URL);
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

  function mutating(req) {
    return req
      .set('Content-Type', 'application/json')
      .set('Origin', 'http://127.0.0.1');
  }
  return true;
}

// Registers a user, logs in, and returns a supertest agent that persists the
// session cookie for subsequent authenticated requests.
async function authenticatedAgent() {
  const agent = request.agent(app);
  const email = `user-${Date.now()}@example.com`;
  await mutating(agent.post('/api/auth/register')).send({ email, password: 'Secret1234!' });
  await mutating(agent.post('/api/auth/login')).send({ email, password: 'Secret1234!' });
  return agent;
}

test('POST /api/urls creates a short link', async () => {
  if (!requiresDb()) return;
  const agent = await authenticatedAgent();
  const res = await mutating(agent.post('/api/urls')).send({ url: 'https://example.com/page' });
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
  const agent = await authenticatedAgent();
  const alias = `alias-${Date.now()}`;
  const res = await mutating(
    agent.post('/api/urls'),
  )
    .send({ url: 'https://example.com/page', alias, expiresAt: new Date(Date.now() + 86400000).toISOString() });
  assert.equal(res.status, 201);
  assert.equal(res.body.shortId, alias);
  assert.equal(res.body.isCustom, true);
  assert.ok(res.body.expiresAt);
  createdShortIds.push(alias);
});

test('parallel creates with the same alias yield exactly one success and the rest 409', async () => {
  if (!requiresDb()) return;
  const agent = await authenticatedAgent();
  const alias = `race-${Date.now()}`;
  const results = await Promise.all(
    Array.from({ length: 10 }, () => mutating(agent.post('/api/urls')).send({ url: 'https://example.com', alias }))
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
  const agent = await authenticatedAgent();
  const res = await mutating(agent.post('/api/urls')).send({ url: 'https://example.com', alias: 'api' });
  assert.equal(res.status, 400);
});

test('alias shorter than 3 characters is rejected with 400', async () => {
  if (!requiresDb()) return;
  const agent = await authenticatedAgent();
  const res = await mutating(agent.post('/api/urls')).send({ url: 'https://example.com', alias: 'ab' });
  assert.equal(res.status, 400);
});

test('GET /api/urls without ids returns an empty array', async () => {
  if (!requiresDb()) return;
  const agent = await authenticatedAgent();
  const res = await agent.get('/api/urls');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { items: [], nextCursor: null });
});

test('GET /api/urls paginates with cursor and limit', async () => {
  if (!requiresDb()) return;
  const agent = await authenticatedAgent();
  for (let i = 0; i < 5; i += 1) {
    const res = await mutating(agent.post('/api/urls')).send({ url: `https://example.com/${i}` });
    createdShortIds.push(res.body.shortId);
  }
  const first = await agent.get('/api/urls?limit=2');
  assert.equal(first.status, 200);
  assert.equal(first.body.items.length, 2);
  assert.ok(first.body.nextCursor);

  const second = await agent.get(`/api/urls?limit=2&cursor=${encodeURIComponent(first.body.nextCursor)}`);
  assert.equal(second.status, 200);
  assert.equal(second.body.items.length, 2);
});

test('GET /api/urls returns only the callers links (ownership)', async () => {
  if (!requiresDb()) return;
  const agentA = await authenticatedAgent();
  const resA = await mutating(agentA.post('/api/urls')).send({ url: 'https://example.com/a' });
  const shortIdA = resA.body.shortId;
  createdShortIds.push(shortIdA);

  const agentB = await authenticatedAgent();
  const resB = await mutating(agentB.post('/api/urls')).send({ url: 'https://example.com/b' });
  const shortIdB = resB.body.shortId;
  createdShortIds.push(shortIdB);

  const listA = await agentA.get('/api/urls?limit=100');
  assert.equal(listA.status, 200);
  const idsA = listA.body.items.map((i) => i.shortId);
  assert.ok(idsA.includes(shortIdA), `user A should see own link ${shortIdA}`);
  assert.equal(idsA.includes(shortIdB), false, `user A should not see user B link ${shortIdB}`);

  const listB = await agentB.get('/api/urls?limit=100');
  assert.equal(listB.status, 200);
  const idsB = listB.body.items.map((i) => i.shortId);
  assert.ok(idsB.includes(shortIdB), `user B should see own link ${shortIdB}`);
  assert.equal(idsB.includes(shortIdA), false, `user B should not see user A link ${shortIdA}`);
});

test('PATCH /api/urls/:code disables a link and redirect returns 410', async () => {
  if (!requiresDb()) return;
  const agent = await authenticatedAgent();
  const create = await mutating(agent.post('/api/urls')).send({ url: 'https://example.com/page' });
  assert.equal(create.status, 201);
  const shortId = create.body.shortId;
  createdShortIds.push(shortId);

  const patch = await mutating(agent.patch(`/api/urls/${shortId}`)).send({ isActive: false });
  assert.equal(patch.status, 200);
  assert.equal(patch.body.isActive, false);

  const redirect = await request(app).get(`/${shortId}`);
  assert.equal(redirect.status, 410);
  assert.equal(redirect.headers['cache-control'], 'no-store');
});

test('PATCH /api/urls/:code re-enables a link and redirect returns 302', async () => {
  if (!requiresDb()) return;
  const agent = await authenticatedAgent();
  const create = await mutating(agent.post('/api/urls')).send({ url: 'https://example.com/page' });
  assert.equal(create.status, 201);
  const shortId = create.body.shortId;
  createdShortIds.push(shortId);

  await mutating(agent.patch(`/api/urls/${shortId}`)).send({ isActive: false });
  const patch = await mutating(agent.patch(`/api/urls/${shortId}`)).send({ isActive: true });
  assert.equal(patch.status, 200);
  assert.equal(patch.body.isActive, true);

  const redirect = await request(app).get(`/${shortId}`);
  assert.equal(redirect.status, 302);
  assert.equal(redirect.headers['cache-control'], 'no-store');
  assert.ok(redirect.headers.location);
});

test('expiring a link via PATCH makes the redirect return 410', async () => {
  if (!requiresDb()) return;
  const agent = await authenticatedAgent();
  const create = await mutating(agent.post('/api/urls')).send({ url: 'https://example.com/page' });
  assert.equal(create.status, 201);
  const shortId = create.body.shortId;
  createdShortIds.push(shortId);

  const expiresAt = new Date(Date.now() + 3000);
  const patch = await mutating(
    agent.patch(`/api/urls/${shortId}`),
  )
    .send({ expiresAt: expiresAt.toISOString() });
  assert.equal(patch.status, 200);

  await new Promise((resolve) => setTimeout(resolve, expiresAt.getTime() - Date.now() + 250));
  const redirect = await request(app).get(`/${shortId}`);
  assert.equal(redirect.status, 410);
});

test('unknown short id returns 404 on redirect', async () => {
  if (!requiresDb()) return;
  const res = await request(app).get('/nonexistent-xyz');
  assert.equal(res.status, 404);
});

test('user cannot patch or delete another users link (404)', async () => {
  if (!requiresDb()) return;
  const agentA = await authenticatedAgent();
  const create = await mutating(agentA.post('/api/urls')).send({ url: 'https://example.com/owned' });
  const shortId = create.body.shortId;
  createdShortIds.push(shortId);

  const agentB = await authenticatedAgent();
  const patch = await mutating(agentB.patch(`/api/urls/${shortId}`)).send({ isActive: false });
  assert.equal(patch.status, 404);

  const del = await mutating(agentB.delete(`/api/urls/${shortId}`));
  assert.equal(del.status, 404);
});

test('DELETE /api/urls/:code removes the link', async () => {
  if (!requiresDb()) return;
  const agent = await authenticatedAgent();
  const create = await mutating(agent.post('/api/urls')).send({ url: 'https://example.com/page' });
  assert.equal(create.status, 201);
  const shortId = create.body.shortId;

  const del = await mutating(agent.delete(`/api/urls/${shortId}`));
  assert.equal(del.status, 200);
  assert.equal(del.body.deleted, true);

  const redirect = await request(app).get(`/${shortId}`);
  assert.equal(redirect.status, 404);
});
