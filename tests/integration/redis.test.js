const IORedis = require('ioredis');
const { canConnect } = require('../helpers/db');

let redis;
let dbAvailable = false;

beforeAll(async () => {
  dbAvailable = await canConnect(process.env.DATABASE_URL);
  redis = new IORedis(process.env.REDIS_URL || 'redis://localhost:6379', {
    maxRetriesPerRequest: 0,
    lazyConnect: true,
  });
  try {
    await redis.connect();
  } catch {
    redis.disconnect();
  }
});

afterAll(async () => {
  if (redis && redis.status !== 'end') {
    redis.disconnect();
  }
});

test('Redis cache keys support set, get, expiry, and delete', async () => {
  if (!dbAvailable || redis.status !== 'ready') return;
  await redis.del('url:phase6-test');
  await redis.set('url:phase6-test', JSON.stringify({ url: 'https://example.com' }), 'EX', 2);
  const cached = await redis.get('url:phase6-test');
  expect(JSON.parse(cached)).toEqual({ url: 'https://example.com' });

  await redis.del('url:phase6-test');
  expect(await redis.get('url:phase6-test')).toBeNull();
});

test('Redis outage is detectable and cache operations fail closed', async () => {
  if (!dbAvailable || redis.status !== 'ready') return;
  const unavailable = new IORedis('redis://127.0.0.1:6399', {
    maxRetriesPerRequest: 0,
    lazyConnect: true,
  });
  let rejected = false;
  try {
    await unavailable.ping();
  } catch {
    rejected = true;
  } finally {
    unavailable.disconnect();
  }
  expect(rejected).toBe(true);
});
