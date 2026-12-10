const env = require('./config/env');
const { createApp } = require('./app');
const { pool } = require('./config/db');
const logger = require('./config/logger');

const app = createApp();
const PORT = env.PORT;

const server = app.listen(PORT, () => {
  logger.info(`Server started on port ${PORT} (${env.NODE_ENV})`);
});

function shutdown(signal) {
  logger.info(`${signal} received: shutting down`);
  server.close(async () => {
    try {
      await pool.end();
      logger.info('pg.Pool closed');
      process.exit(0);
    } catch (err) {
      logger.error(err, 'Error closing pg.Pool');
      process.exit(1);
    }
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

module.exports = { app, server, shutdown };
