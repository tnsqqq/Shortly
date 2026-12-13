const express = require('express');
const pinoHttp = require('pino-http');
const cookieParser = require('cookie-parser');
const helmet = require('helmet');
const logger = require('./config/logger');
const { redis } = require('./config/redis');
const { errorHandler } = require('./middleware/error');
const { authRateLimit, apiRateLimit, redirectRateLimit } = require('./middleware/rateLimit');
const authRoutes = require('./modules/auth/routes');
const urlRoutes = require('./modules/url/routes');
const { handleRedirect } = require('./modules/url/controller');
const path = require('path');
const { getQueueDepth } = require('./queues/clickQueue');

function requestSerializer(req) {
  const headers = { ...req.headers };
  delete headers.cookie;
  delete headers.authorization;
  return { method: req.method, url: req.url, headers };
}

function createApp() {
  const app = express();

  app.use(
    pinoHttp({
      logger,
      serializers: { req: requestSerializer },
    }),
  );
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ['\'self\''],
          scriptSrc: ['\'self\''],
          styleSrc: ['\'self\'', 'https://fonts.googleapis.com'],
          fontSrc: ['\'self\'', 'https://fonts.gstatic.com'],
          connectSrc: [
            '\'self\'',
            'https://fonts.googleapis.com',
            'https://fonts.gstatic.com',
          ],
          imgSrc: ['\'self\''],
          objectSrc: ['\'none\''],
          frameAncestors: ['\'none\''],
        },
      },
    }),
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false }));
  app.use(cookieParser());
  app.use(express.static(path.join(__dirname, '..', 'public')));

  app.get('/health', async (_req, res) => {
    let dbOk = false;
    let redisOk = false;
    let queueDepth = null;
    try {
      const { pool } = require('./config/db');
      await pool.query('SELECT 1');
      dbOk = true;
    } catch (err) {
      logger.warn(err, 'Health check: DB unavailable');
    }
    try {
      await redis.ping();
      redisOk = true;
    } catch (err) {
      logger.warn(err, 'Health check: Redis unavailable');
    }
    try {
      queueDepth = await getQueueDepth();
    } catch (err) {
      logger.warn(err, 'Health check: Queue unavailable');
    }
    if (!dbOk || !redisOk) {
      return res.status(503).json({ status: 'error', db: dbOk, redis: redisOk, queueDepth });
    }
    return res.json({ status: 'ok', db: dbOk, redis: redisOk, queueDepth });
  });

  app.get('/', (_req, res) => {
    res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
  });

  app.use('/api/auth', authRateLimit, authRoutes);
  app.use('/api/urls', apiRateLimit, urlRoutes);

  app.get('/:shortId', redirectRateLimit, handleRedirect);

  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
