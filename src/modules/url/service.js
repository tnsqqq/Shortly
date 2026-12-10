const { pool } = require('../../config/db');
const { redis } = require('../../config/redis');
const env = require('../../config/env');
const logger = require('../../config/logger');
const { isValidUrl } = require('../../utils/urlCheck');
const { generateShortId, isValidShortId } = require('../../utils/shortId');
const { AppError } = require('../../middleware/error');
const {
  createShortUrl: createShortUrlRepo,
  deleteShortUrl: deleteShortUrlRepo,
  getUrlAnalytics: getUrlAnalyticsRepo,
  listShortUrls: listShortUrlsRepo,
  patchShortUrl: patchShortUrlRepo,
} = require('./repo');

const RESERVED_SHORTS = new Set([
  'api',
  'health',
  'login',
  'register',
  'assets',
  'static',
  'favicon.ico',
  'robots.txt',
]);

function parseFutureDate(value) {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime()) || parsed <= new Date()) {
    return null;
  }
  return parsed;
}

const CACHE_KEY_PREFIX = 'url:';
const NEGATIVE_CACHE_VALUE = '__nf__';
const NEGATIVE_CACHE_TTL_SECONDS = 60;

function cacheKey(code) {
  return `${CACHE_KEY_PREFIX}${code}`;
}

function secondsUntil(date) {
  return Math.ceil((date - new Date()) / 1000);
}

async function getCachedRedirectTarget(code) {
  if (redis.status !== 'ready') {
    logger.warn('Redis not ready, falling back to DB');
    return null;
  }
  try {
    const raw = await redis.get(cacheKey(code));
    if (raw === null) {
      return null;
    }
    if (raw === NEGATIVE_CACHE_VALUE) {
      return { negative: true };
    }
    return JSON.parse(raw);
  } catch (err) {
    logger.warn(err, 'Redis cache get failed, falling back to DB');
    return null;
  }
}

async function setCachedRedirectTarget(code, data, ttlSeconds) {
  if (redis.status !== 'ready') {
    logger.warn('Redis not ready, continuing without cache');
    return;
  }
  try {
    await redis.set(cacheKey(code), JSON.stringify(data), 'EX', Math.max(1, Math.floor(ttlSeconds)));
  } catch (err) {
    logger.warn(err, 'Redis cache set failed, continuing without cache');
  }
}

async function setNegativeCache(code) {
  if (redis.status !== 'ready') {
    logger.warn('Redis not ready, continuing without cache');
    return;
  }
  try {
    await redis.set(cacheKey(code), NEGATIVE_CACHE_VALUE, 'EX', NEGATIVE_CACHE_TTL_SECONDS);
  } catch (err) {
    logger.warn(err, 'Redis negative cache set failed, continuing without cache');
  }
}

async function deleteCachedRedirectTarget(code) {
  if (redis.status !== 'ready') {
    logger.warn('Redis not ready, continuing without cache');
    return;
  }
  try {
    await redis.del(cacheKey(code));
  } catch (err) {
    logger.warn(err, 'Redis cache delete failed, continuing without cache');
  }
}

async function incrementClickCount(shortId) {
  await pool.query('UPDATE short_urls SET click_count = click_count + 1 WHERE short_id = $1', [shortId]);
}

function isActiveRow(row) {
  const expiresAt = row.expires_at ? new Date(row.expires_at) : null;
  return row.is_active && (!expiresAt || expiresAt > new Date());
}


async function createShortUrl(input, origin) {
  const originalUrl = String(input?.url || '').trim();
  if (!originalUrl) {
    throw new AppError(400, 'URL is required');
  }

  if (!isValidUrl(originalUrl, { origin })) {
    throw new AppError(400, 'Please provide a valid absolute URL');
  }

  let expiresAt = null;
  if (input.expiresAt !== undefined && input.expiresAt !== null && input.expiresAt !== '') {
    expiresAt = parseFutureDate(input.expiresAt);
    if (!expiresAt) {
      throw new AppError(400, 'Expiry must be a date in the future');
    }
  }

  let shortId;
  let isCustom = false;

  if (input.alias) {
    if (!isValidShortId(input.alias)) {
      throw new AppError(400, 'Alias must be 3 to 30 characters: A-Z, a-z, 0-9, underscore, hyphen');
    }
    if (RESERVED_SHORTS.has(input.alias)) {
      throw new AppError(400, 'This alias is reserved');
    }
    shortId = input.alias;
    isCustom = true;
  } else {
    shortId = generateShortId();
  }

  const insert = async () =>
    createShortUrlRepo(pool, shortId, originalUrl, {
      expiresAt,
      isCustom,
      userId: input.userId,
    });

  let result;
  if (isCustom) {
    result = await insert();
    if (!result.rows[0]) {
      throw new AppError(409, 'This alias is already taken');
    }
  } else {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      result = await insert();
      if (result.rows[0]) {
        break;
      }
      shortId = generateShortId();
    }
    if (!result.rows[0]) {
      throw new Error('Unable to generate a unique short URL after several attempts');
    }
  }

  return {
    id: shortId,
    shortId,
    shortUrl: `${origin}/${shortId}`,
    redirectURL: result.rows[0].redirect_url,
    expiresAt: expiresAt ? expiresAt.toISOString() : null,
    isCustom,
  };
}

async function listShortUrls(userId, { cursor, limit } = {}) {
  const result = await listShortUrlsRepo(pool, userId, { cursor, limit });
  const rows = result.rows;
  const nextCursor =
    rows.length === limit && rows[rows.length - 1]?.created_at
      ? new Date(rows[rows.length - 1].created_at).toISOString()
      : null;

  return {
    items: rows.map((row) => ({
      shortId: row.short_id,
      redirectURL: row.redirect_url,
      totalClicks: Number(row.click_count),
      expiresAt: row.expires_at ? new Date(row.expires_at).toISOString() : null,
      isActive: row.is_active,
      createdAt: row.created_at ? new Date(row.created_at).toISOString() : null,
    })),
    nextCursor,
  };
}

async function getUrlAnalytics(shortId, userId) {
  return getUrlAnalyticsRepo(pool, shortId, userId);
}

async function patchShortUrl(shortId, userId, updates) {
  if (!isValidShortId(shortId)) {
    throw new AppError(400, 'Invalid short URL ID');
  }

  let expiresAt = null;
  if (updates.expiresAt !== undefined && updates.expiresAt !== null && updates.expiresAt !== '') {
    expiresAt = parseFutureDate(updates.expiresAt);
    if (!expiresAt) {
      throw new AppError(400, 'Expiry must be a date in the future');
    }
  }

  const result = await patchShortUrlRepo(pool, shortId, userId, updates.isActive, expiresAt);
  if (!result.rows[0]) {
    throw new AppError(404, 'Short URL not found');
  }
  await deleteCachedRedirectTarget(shortId);
  return result.rows[0];
}

async function deleteShortUrl(shortId, userId) {
  if (!isValidShortId(shortId)) {
    throw new AppError(400, 'Invalid short URL ID');
  }
  const result = await deleteShortUrlRepo(pool, shortId, userId);
  if (result) {
    await deleteCachedRedirectTarget(shortId);
  }
  return result;
}

async function getRedirectTarget(shortId) {
  if (!isValidShortId(shortId)) {
    return null;
  }

  const cached = await getCachedRedirectTarget(shortId);
  if (cached) {
    if (cached.negative) {
      return null;
    }
    const { url, expiresAt, isActive } = cached;
    const active = isActive && (!expiresAt || new Date(expiresAt) > new Date());
    if (!active) {
      return { gone: true };
    }
    await incrementClickCount(shortId);
    return { redirectUrl: url };
  }

  const rowResult = await pool.query(
    `SELECT short_id, redirect_url, expires_at, is_active FROM short_urls
     WHERE short_id = $1`,
    [shortId],
  );
  const row = rowResult.rows[0];
  if (!row) {
    await setNegativeCache(shortId);
    return null;
  }

  if (isActiveRow(row)) {
    const expiresAt = row.expires_at ? new Date(row.expires_at) : null;
    const secondsUntilExpiry = expiresAt ? secondsUntil(expiresAt) : null;
    const ttl = secondsUntilExpiry !== null ? Math.min(env.CACHE_TTL_SECONDS, secondsUntilExpiry) : env.CACHE_TTL_SECONDS;
    await setCachedRedirectTarget(shortId, {
      id: shortId,
      url: row.redirect_url,
      expiresAt: row.expires_at ? new Date(row.expires_at).toISOString() : null,
      isActive: true,
    }, ttl);
    await incrementClickCount(shortId);
    return { redirectUrl: row.redirect_url };
  }

  await setCachedRedirectTarget(shortId, {
    id: shortId,
    url: row.redirect_url,
    expiresAt: row.expires_at ? new Date(row.expires_at).toISOString() : null,
    isActive: false,
  }, NEGATIVE_CACHE_TTL_SECONDS);
  return { gone: true };
}

module.exports = {
  createShortUrl,
  deleteShortUrl,
  getUrlAnalytics,
  listShortUrls,
  patchShortUrl,
  getRedirectTarget,
};
