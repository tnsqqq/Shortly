jest.mock('../../src/config/redis', () => {
  const redis = {
    status: 'ready',
    get: jest.fn(),
    set: jest.fn(),
    del: jest.fn(),
    call: jest.fn(),
    ping: jest.fn(),
  };
  return { redis };
});

jest.mock('../../src/config/db', () => ({
  pool: { query: jest.fn() },
}));

jest.mock('../../src/queues/clickQueue', () => ({
  enqueueClick: jest.fn().mockResolvedValue(undefined),
}));

const { redis } = require('../../src/config/redis');
const { pool } = require('../../src/config/db');
const { enqueueClick } = require('../../src/queues/clickQueue');
const service = require('../../src/modules/url/service');

beforeEach(() => {
  jest.clearAllMocks();
});

const activeRow = (overrides = {}) => ({
  short_id: 'abc123',
  redirect_url: 'https://example.com/page',
  expires_at: null,
  is_active: true,
  ...overrides,
});

test('cache hit returns redirect URL with zero DB SELECTs', async () => {
  redis.get.mockResolvedValue(
    JSON.stringify({ id: 'abc123', url: 'https://example.com/page', expiresAt: null, isActive: true }),
  );
  pool.query.mockResolvedValue({ rows: [] });

  const result = await service.getRedirectTarget('abc123');

  expect(result).toEqual({ redirectUrl: 'https://example.com/page' });
  expect(redis.get).toHaveBeenCalledTimes(1);
  expect(pool.query).toHaveBeenCalledTimes(0);
  expect(enqueueClick).toHaveBeenCalledWith(expect.objectContaining({
    eventId: expect.any(String),
    shortId: 'abc123',
  }));
});

test('cache miss queries DB, populates cache, and queues the click', async () => {
  redis.get.mockResolvedValue(null);
  const expiresAt = new Date(Date.now() + 86400000).toISOString();
  pool.query.mockResolvedValueOnce({ rows: [activeRow({ expires_at: new Date(expiresAt) })] });

  const result = await service.getRedirectTarget('abc123');

  expect(result).toEqual({ redirectUrl: 'https://example.com/page' });
  expect(pool.query).toHaveBeenCalledTimes(1);
  expect(pool.query.mock.calls[0][0]).toContain('SELECT short_id, redirect_url, expires_at, is_active');
  expect(redis.set).toHaveBeenCalled();
  const setArgs = redis.set.mock.calls[0];
  expect(setArgs[0]).toBe('url:abc123');
  expect(setArgs[2]).toBe('EX');
});

test('TTL is min(CACHE_TTL_SECONDS, seconds until expiry)', async () => {
  redis.get.mockResolvedValue(null);
  const near = new Date(Date.now() + 5000).toISOString();
  pool.query.mockResolvedValueOnce({ rows: [activeRow({ expires_at: new Date(near) })] });

  await service.getRedirectTarget('abc123');

  const setArgs = redis.set.mock.calls[0];
  expect(setArgs[2]).toBe('EX');
  expect(setArgs[3]).toBeGreaterThanOrEqual(1);
  expect(setArgs[3]).toBeLessThanOrEqual(5);
});

test('not found sets negative cache __nf__ for 60s and returns null', async () => {
  redis.get.mockResolvedValue(null);
  pool.query.mockResolvedValue({ rows: [] });

  const result = await service.getRedirectTarget('abc123');

  expect(result).toBeNull();
  expect(redis.set).toHaveBeenCalledWith('url:abc123', '__nf__', 'EX', 60);
  expect(pool.query).toHaveBeenCalledTimes(1);
});

test('cached inactive link returns gone without touching the DB', async () => {
  redis.get.mockResolvedValue(
    JSON.stringify({ id: 'abc123', url: 'https://example.com/page', expiresAt: null, isActive: false }),
  );
  pool.query.mockResolvedValue({ rows: [] });

  const result = await service.getRedirectTarget('abc123');

  expect(result).toEqual({ gone: true });
  expect(pool.query).not.toHaveBeenCalled();
});

test('cached expired link returns gone without touching the DB', async () => {
  const past = new Date(Date.now() - 1000).toISOString();
  redis.get.mockResolvedValue(
    JSON.stringify({ id: 'abc123', url: 'https://example.com/page', expiresAt: past, isActive: true }),
  );
  pool.query.mockResolvedValue({ rows: [] });

  const result = await service.getRedirectTarget('abc123');

  expect(result).toEqual({ gone: true });
  expect(pool.query).not.toHaveBeenCalled();
});

test('redis get failure falls back to the DB (fail open)', async () => {
  redis.get.mockRejectedValue(new Error('Redis down'));
  const expiresAt = new Date(Date.now() + 86400000).toISOString();
  pool.query.mockResolvedValueOnce({ rows: [activeRow({ expires_at: new Date(expiresAt) })] });

  const result = await service.getRedirectTarget('abc123');

  expect(result).toEqual({ redirectUrl: 'https://example.com/page' });
  expect(pool.query).toHaveBeenCalledTimes(1);
});

test('queue failure writes the event directly with an idempotent event ID', async () => {
  redis.get.mockResolvedValue(
    JSON.stringify({ id: 'abc123', url: 'https://example.com/page', expiresAt: null, isActive: true }),
  );
  enqueueClick.mockRejectedValueOnce(new Error('Redis unavailable'));
  pool.query.mockResolvedValueOnce({ rows: [{ short_id: 'abc123' }] });

  await service.getRedirectTarget('abc123');

  expect(pool.query).toHaveBeenCalledWith(
    expect.stringContaining('ON CONFLICT (event_id) DO NOTHING'),
    expect.arrayContaining(['abc123']),
  );
});

test('PATCH invalidates the cache entry', async () => {
  pool.query.mockResolvedValueOnce({ rows: [{ short_id: 'abc123', is_active: false, expires_at: null }] });

  await service.patchShortUrl('abc123', 'user-1', { isActive: false });

  expect(redis.del).toHaveBeenCalledWith('url:abc123');
});

test('DELETE invalidates the cache entry', async () => {
  pool.query.mockResolvedValueOnce({ rows: [{ short_id: 'abc123' }] });

  const result = await service.deleteShortUrl('abc123', 'user-1');

  expect(result).toBe('abc123');
  expect(redis.del).toHaveBeenCalledWith('url:abc123');
});

test('PATCH ownership uses the user ID as SQL parameter 4', async () => {
  pool.query.mockResolvedValueOnce({ rows: [{ short_id: 'abc123', is_active: false, expires_at: null }] });

  await service.patchShortUrl('abc123', 'user-uuid', { isActive: false });

  expect(pool.query.mock.calls[0][1]).toEqual(['abc123', false, null, 'user-uuid']);
  expect(pool.query.mock.calls[0][0]).toContain('AND user_id = $4');
});
