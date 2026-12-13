const { Queue, Worker } = require('bullmq');
const IORedis = require('ioredis');
const { UAParser } = require('ua-parser-js');
const env = require('./config/env');
const { pool } = require('./config/db');
const logger = require('./config/logger');
let retentionQueue = null;

const connection = new IORedis(env.REDIS_URL || 'redis://localhost:6379', {
  maxRetriesPerRequest: null,
});

const worker = new Worker(
  'clicks',
  async (job) => {
    if (job.name === 'retention') {
      await pool.query(
        'DELETE FROM click_events WHERE clicked_at < NOW() - $1::interval',
        ['90 days'],
      );
      return;
    }

    const { eventId, shortId, ts, referrer, userAgent } = job.data;
    const parsed = new UAParser(userAgent || '').getResult();
    const device = parsed.device.type || 'desktop';
    const browser = parsed.browser.name || 'Unknown';

    await pool.query(
      `WITH inserted AS (
         INSERT INTO click_events (event_id, short_id, clicked_at, referrer_domain, device, browser)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (event_id) DO NOTHING
         RETURNING short_id
       )
       UPDATE short_urls u
       SET click_count = u.click_count + 1
       FROM inserted
       WHERE u.short_id = inserted.short_id`,
      [eventId, shortId, ts, referrer, device, browser],
    );
  },
  { connection, concurrency: 10 },
);

worker.on('failed', (job, err) => {
  logger.error({ jobId: job?.id, err }, 'Click job failed');
});

async function scheduleRetention() {
  retentionQueue = new Queue('clicks', { connection });
  await retentionQueue.add('retention', {}, {
    repeat: { pattern: '0 3 * * *' },
    removeOnComplete: { count: 100 },
  });
}

async function shutdown(signal) {
  logger.info(`${signal} received: shutting down worker`);
  await worker.close();
  if (retentionQueue) {
    await retentionQueue.close();
  }
  await pool.end();
  await connection.quit();
  process.exit(0);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

scheduleRetention().catch((err) => logger.error(err, 'Unable to schedule retention'));

module.exports = { worker, shutdown };
