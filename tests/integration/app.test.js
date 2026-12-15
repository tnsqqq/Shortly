const request = require('supertest');
const { createApp } = require('../../src/app');
const assert = require('node:assert/strict');

test('POST /api/urls requires authentication (401 without session)', async () => {
  const app = createApp();
  const res = await request(app)
    .post('/api/urls')
    .send({ url: 'https://example.com/page' })
    .set('Content-Type', 'application/json');
  assert.equal(res.status, 401);
});

test('GET /api/urls requires authentication (401 without session)', async () => {
  const app = createApp();
  const res = await request(app).get('/api/urls');
  assert.equal(res.status, 401);
});

test('DELETE /api/urls/:code requires authentication (401 without session)', async () => {
  const app = createApp();
  const res = await request(app).delete('/api/urls/abc123');
  assert.equal(res.status, 401);
});

test('GET /api/auth/me requires authentication (401 without session)', async () => {
  const app = createApp();
  const res = await request(app).get('/api/auth/me');
  assert.equal(res.status, 401);
});

test('POST /api/auth/register rejects missing fields', async () => {
  const app = createApp();
  const res = await request(app)
    .post('/api/auth/register')
    .send({})
    .set('Content-Type', 'application/json')
    .set('Origin', 'http://127.0.0.1');
  assert.equal(res.status, 400);
});

test('POST /api/auth/register rejects short password', async () => {
  const app = createApp();
  const res = await request(app)
    .post('/api/auth/register')
    .send({ email: 'a@b.com', password: 'short' })
    .set('Content-Type', 'application/json')
    .set('Origin', 'http://127.0.0.1');
  assert.equal(res.status, 400);
});

test('GET / serves the frontend index.html', async () => {
  const app = createApp();
  const res = await request(app).get('/');
  assert.equal(res.status, 200);
  assert.ok(res.text.includes('Shortly'));
});
