const Redis = require('ioredis');
const env = require('./env');
const logger = require('./logger');

function createClient(url = env.REDIS_URL || 'redis://localhost:6379') {
  return new Redis(url, {
    maxRetriesPerRequest: 0,
    lazyConnect: true,
  });
}

const redis = createClient();

redis.on('error', (err) => {
  logger.warn(err, 'Redis connection error');
});

module.exports = { redis, createClient };
