const express = require('express');
const pinoHttp = require('pino-http');
const logger = require('./config/logger');
const { errorHandler } = require('./middleware/error');
const urlRoutes = require('./modules/url/routes');
const { handleRedirect } = require('./modules/url/controller');
const path = require('path');

function createApp() {
  const app = express();

  app.use(pinoHttp({ logger }));
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false }));
  app.use(express.static(path.join(__dirname, '..', 'public')));

  app.get('/health', async (_req, res) => {
    try {
      const { pool } = require('./config/db');
      await pool.query('SELECT 1');
      return res.json({ status: 'ok' });
    } catch (err) {
      logger.error(err, 'Health check failed');
      return res.status(503).json({ status: 'error' });
    }
  });

  app.get('/', (_req, res) => {
    res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
  });

  app.use('/api/urls', urlRoutes);

  app.get('/:shortId', handleRedirect);

  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
