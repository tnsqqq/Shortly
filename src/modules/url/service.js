const { pool } = require('../../config/db');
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
  return result.rows[0];
}

async function deleteShortUrl(shortId, userId) {
  if (!isValidShortId(shortId)) {
    throw new AppError(400, 'Invalid short URL ID');
  }
  return deleteShortUrlRepo(pool, shortId, userId);
}

async function getRedirectTarget(shortId) {
  if (!isValidShortId(shortId)) {
    return null;
  }

  const activeResult = await pool.query(
    `SELECT redirect_url FROM short_urls
     WHERE short_id = $1
       AND is_active
       AND (expires_at IS NULL OR expires_at > now())`,
    [shortId],
  );
  if (activeResult.rows[0]) {
    await pool.query('UPDATE short_urls SET click_count = click_count + 1 WHERE short_id = $1', [
      shortId,
    ]);
    return { redirectUrl: activeResult.rows[0].redirect_url };
  }

  const existsResult = await pool.query('SELECT 1 FROM short_urls WHERE short_id = $1', [shortId]);
  return existsResult.rows[0] ? { gone: true } : null;
}

module.exports = {
  createShortUrl,
  deleteShortUrl,
  getUrlAnalytics,
  listShortUrls,
  patchShortUrl,
  getRedirectTarget,
};
