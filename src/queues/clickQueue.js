const { Queue } = require('bullmq');
const IORedis = require('ioredis');
const env = require('../config/env');
const logger = require('../config/logger');
const { redis } = require('../config/redis');

let connection = null;
let clickQueue = null;

function getQueue() {
  if (clickQueue) {
    return { clickQueue, connection };
  }
  connection = new IORedis(env.REDIS_URL || 'redis://localhost:6379', {
    maxRetriesPerRequest: null,
    lazyConnect: true,
  });
  connection.on('error', (err) => {
    logger.warn(err, 'BullMQ Redis connection error');
  });
  clickQueue = new Queue('clicks', { connection });
  return { clickQueue, connection };
}

async function enqueueClick(payload) {
  const queue = getQueue().clickQueue;
  await queue.add('click', payload, {
    jobId: payload.eventId,
    attempts: 5,
    backoff: { type: 'exponential', delay: 1000 },
    removeOnComplete: { count: 1000 },
    removeOnFail: { count: 5000 },
  });
}

async function getQueueDepth() {
  if (redis.status !== 'ready') {
    return null;
  }
  const queue = getQueue().clickQueue;
  return queue.getWaitingCount();
}

async function closeClickQueue() {
  if (!clickQueue) {
    return;
  }
  await clickQueue.close();
  await connection.quit();
}

module.exports = { clickQueue, enqueueClick, getQueueDepth, closeClickQueue };
