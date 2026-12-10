const { pool } = require('../../config/db');
const { isValidUrl } = require('../../utils/urlCheck');
const { generateShortId, isValidShortId } = require('../../utils/shortId');
const { AppError } = require('../../middleware/error');
const {
  createShortUrl: createShortUrlRepo,
  deleteShortUrl: deleteShortUrlRepo,
  getUrlAnalytics: getUrlAnalyticsRepo,
  listShortUrls: listShortUrlsRepo,
  trackRedirect: trackRedirectRepo,
} = require('./repo');

async function createShortUrl(originalUrl, origin) {
  if (!originalUrl) {
    throw new AppError(400, 'URL is required');
  }

  if (!isValidUrl(originalUrl, { origin })) {
    throw new AppError(400, 'Please provide a valid absolute URL');
  }

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const shortId = generateShortId();
    const result = await createShortUrlRepo(pool, shortId, originalUrl);

    if (result.rows[0]) {
      return {
        id: shortId,
        shortId,
        shortUrl: `${origin}/${shortId}`,
        redirectURL: result.rows[0].redirect_url,
      };
    }
  }

  throw new Error('Unable to generate a unique short URL after several attempts');
}

async function listShortUrls(shortIds) {
  const result = await listShortUrlsRepo(pool, shortIds);

  return result.rows.map((row) => ({
    shortId: row.short_id,
    redirectURL: row.redirect_url,
    totalClicks: Number(row.click_count),
    lastVisited: row.last_visited ? new Date(row.last_visited).getTime() : null,
  }));
}

async function getUrlAnalytics(shortId) {
  return getUrlAnalyticsRepo(pool, shortId);
}

async function trackRedirect(shortId) {
  return trackRedirectRepo(pool, shortId);
}

async function deleteShortUrl(shortId) {
  if (!isValidShortId(shortId)) {
    throw new AppError(400, 'Invalid short URL ID');
  }

  return deleteShortUrlRepo(pool, shortId);
}

module.exports = {
  createShortUrl,
  deleteShortUrl,
  getUrlAnalytics,
  listShortUrls,
  trackRedirect,
};
