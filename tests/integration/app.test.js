const request = require('supertest');
const { createApp } = require('../../src/app');
const assert = require('node:assert/strict');

test('POST /api/urls rejects invalid URL without touching the database', async () => {
  const app = createApp();
  const res = await request(app)
    .post('/api/urls')
    .send({ url: 'javascript:alert(1)' })
    .set('Content-Type', 'application/json');
  assert.equal(res.status, 400);
  assert.equal(res.body.status, 'fail');
});

test('POST /api/urls rejects missing URL', async () => {
  const app = createApp();
  const res = await request(app)
    .post('/api/urls')
    .send({})
    .set('Content-Type', 'application/json');
  assert.equal(res.status, 400);
});

test('GET /api/urls without ids returns an empty array without the database', async () => {
  const app = createApp();
  const res = await request(app).get('/api/urls');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, []);
});

test('DELETE /api/urls with an invalid short id returns 400', async () => {
  const app = createApp();
  const res = await request(app).delete('/api/urls/not-valid-id!');
  assert.equal(res.status, 400);
});

test('GET / serves the frontend index.html', async () => {
  const app = createApp();
  const res = await request(app).get('/');
  assert.equal(res.status, 200);
  assert.ok(res.text.includes('Shortly'));
});
