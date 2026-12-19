const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const { RedisStore } = require('rate-limit-redis');
const { redis } = require('../config/redis');
const env = require('../config/env');

function createStore() {
  return new RedisStore({
    sendCommand: (...command) => {
      if (env.NODE_ENV === 'test' && redis.status !== 'ready') {
        return Promise.reject(new Error('Redis not ready'));
      }
      return redis.call(command[0], ...command.slice(1));
    },
  });
}

const baseOptions = {
  passOnStoreError: true,
  standardHeaders: true,
  legacyHeaders: false,
};

const authRateLimit = rateLimit({
  ...baseOptions,
  store: createStore(),
  windowMs: 15 * 60 * 1000,
  max: 10,
});

const apiRateLimit = rateLimit({
  ...baseOptions,
  store: createStore(),
  windowMs: 1 * 60 * 1000,
  max: 100,
});

const createLinkRateLimit = rateLimit({
  ...baseOptions,
  store: createStore(),
  windowMs: 60 * 60 * 1000,
  max: 30,
  keyGenerator: (req) => (req.user && req.user.id ? `user:${req.user.id}` : ipKeyGenerator(req)),
});

const redirectRateLimit = rateLimit({
  ...baseOptions,
  store: createStore(),
  windowMs: 1 * 60 * 1000,
  max: 300,
});

module.exports = {
  authRateLimit,
  apiRateLimit,
  createLinkRateLimit,
  redirectRateLimit,
};
