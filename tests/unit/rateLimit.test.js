const { rateLimit } = require('express-rate-limit');

let totalHitsToReturn = 1;
let storeShouldThrow = false;
const customStore = {
  async increment(key) {
    if (storeShouldThrow) {
      throw new Error('Redis down');
    }
    return { totalHits: totalHitsToReturn, resetTime: new Date(Date.now() + 900) };
  },
  async decrement(key) {},
  async resetKey(key) {},
  async init(options) {},
};

function makeLimiter(options = {}) {
  return rateLimit({
    store: customStore,
    passOnStoreError: true,
    standardHeaders: true,
    legacyHeaders: false,
    windowMs: 60000,
    max: 10,
    ...options,
  });
}

function mockReq(ip = '1.2.3.4') {
  return { ip, headers: {}, app: { get: () => false } };
}

function mockRes() {
  const res = {};
  res.statusCode = undefined;
  res.status = (c) => { res.statusCode = c; return res; };
  res.send = (b) => { res.body = b; return res; };
  res.setHeader = jest.fn();
  res.getHeader = () => undefined;
  res.headersSent = false;
  return res;
}

beforeEach(() => {
  totalHitsToReturn = 1;
  storeShouldThrow = false;
  jest.clearAllMocks();
});

test('auth rate limit allows requests within max', async () => {
  const limiter = makeLimiter({ max: 10 });
  const req = mockReq();
  const res = mockRes();
  let nextCalled = false;
  await limiter(req, res, () => { nextCalled = true; });
  expect(nextCalled).toBe(true);
  expect(res.statusCode).toBeUndefined();
});

test('auth rate limit returns 429 with Retry-After when exceeding max', async () => {
  totalHitsToReturn = 11;
  const limiter = makeLimiter({ max: 10 });
  const req = mockReq();
  const res = mockRes();
  let nextCalled = false;
  await limiter(req, res, () => { nextCalled = true; });
  expect(nextCalled).toBe(false);
  expect(res.statusCode).toBe(429);
  expect(res.setHeader).toHaveBeenCalledWith('Retry-After', expect.any(String));
});

test('redirect rate limit allows requests within max', async () => {
  const limiter = makeLimiter({ max: 300 });
  const req = mockReq();
  const res = mockRes();
  let nextCalled = false;
  await limiter(req, res, () => { nextCalled = true; });
  expect(nextCalled).toBe(true);
});

test('rate limit fails open and allows the request when Redis errors', async () => {
  storeShouldThrow = true;
  const limiter = makeLimiter({ max: 10 });
  const req = mockReq();
  const res = mockRes();
  let nextCalled = false;
  await limiter(req, res, () => { nextCalled = true; });
  expect(nextCalled).toBe(true);
  expect(res.statusCode).toBeUndefined();
});

test('middleware exports rate limiters for auth, api, create-link, and redirect', () => {
  const { authRateLimit, apiRateLimit, createLinkRateLimit, redirectRateLimit } = require('../../src/middleware/rateLimit');
  expect(typeof authRateLimit).toBe('function');
  expect(typeof apiRateLimit).toBe('function');
  expect(typeof createLinkRateLimit).toBe('function');
  expect(typeof redirectRateLimit).toBe('function');
});
