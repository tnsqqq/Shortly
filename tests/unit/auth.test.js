const jwt = require('jsonwebtoken');
const { requireAuth, optionalAuth, COOKIE_NAME } = require('../../src/middleware/auth');
const { hashPassword, comparePassword } = require('../../src/modules/auth/service');
const { rateLimit } = require('../../src/middleware/rateLimit');
const assert = require('node:assert/strict');

const JWT_SECRET = process.env.JWT_SECRET || 'test-secret-0123456789abcdefghijklmn';

function mockReq(cookies = {}, user = undefined) {
  return { cookies, user };
}

function mockRes() {
  const res = {};
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (body) => { res.body = body; return res; };
  res.set = () => res;
  return res;
}

test('COOKIE_NAME is token', () => {
  assert.equal(COOKIE_NAME, 'token');
});

test('requireAuth throws 401 when no cookie', () => {
  const req = mockReq();
  const res = mockRes();
  let nextCalled = false;
  assert.throws(() => requireAuth(req, res, () => { nextCalled = true; }), { statusCode: 401 });
  assert.equal(nextCalled, false);
});

test('requireAuth throws 401 on invalid token', () => {
  const req = mockReq({ token: 'not-a-real-token' });
  const res = mockRes();
  assert.throws(() => requireAuth(req, res, () => {}), { statusCode: 401 });
});

test('requireAuth sets req.user on valid token', () => {
  const token = jwt.sign({ userId: 'user-123' }, JWT_SECRET, { expiresIn: '7d' });
  const req = mockReq({ token });
  const res = mockRes();
  requireAuth(req, res, () => {});
  assert.equal(req.user.id, 'user-123');
});

test('optionalAuth sets req.user on valid token', () => {
  const token = jwt.sign({ userId: 'user-456' }, JWT_SECRET, { expiresIn: '7d' });
  const req = mockReq({ token });
  const res = mockRes();
  let nextCalled = false;
  optionalAuth(req, res, () => { nextCalled = true; });
  assert.equal(nextCalled, true);
  assert.equal(req.user.id, 'user-456');
});

test('optionalAuth does not set req.user when no token', () => {
  const req = mockReq();
  const res = mockRes();
  optionalAuth(req, res, () => {});
  assert.equal(req.user, undefined);
});

test('hashPassword and comparePassword round-trip', async () => {
  const hash = await hashPassword('Secret1234!');
  assert.ok(hash.startsWith('$2a$') || hash.startsWith('$2b$'));
  assert.equal(await comparePassword('Secret1234!', hash), true);
  assert.equal(await comparePassword('WrongPassword', hash), false);
});

test('rateLimit allows requests within max', () => {
  const mw = rateLimit({ windowMs: 60000, max: 3 });
  const req = mockReq();
  const res = mockRes();
  let nextCalled = 0;
  for (let i = 0; i < 3; i += 1) {
    mw(req, res, () => { nextCalled += 1; });
  }
  assert.equal(nextCalled, 3);
});

test('rateLimit throws 429 when exceeding max', () => {
  const mw = rateLimit({ windowMs: 60000, max: 2 });
  const req = mockReq();
  const res = mockRes();
  let nextCalled = 0;
  mw(req, res, () => { nextCalled += 1; });
  mw(req, res, () => { nextCalled += 1; });
  assert.throws(() => mw(req, res, () => { nextCalled += 1; }), { statusCode: 429 });
  assert.equal(nextCalled, 2);
});
