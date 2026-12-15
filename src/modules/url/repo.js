async function createShortUrl(pool, shortId, originalUrl, { expiresAt, isCustom, userId } = {}) {
  return pool.query(
    `INSERT INTO short_urls (short_id, redirect_url, expires_at, is_custom, user_id)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (short_id) DO NOTHING
     RETURNING short_id, redirect_url`,
    [shortId, originalUrl, expiresAt, isCustom, userId],
  );
}

async function listShortUrls(pool, userId, { cursor, limit } = {}) {
  const values = [userId];
  let sql = `
    SELECT u.short_id, u.redirect_url, u.click_count, u.expires_at, u.is_active, u.created_at
    FROM short_urls u
    WHERE u.user_id = $1
  `;

  if (cursor) {
    values.push(cursor);
    sql += `AND u.created_at < $${values.length} `;
  }

  values.push(limit);
  sql += `ORDER BY u.created_at DESC LIMIT $${values.length}`;

  return pool.query(sql, values);
}

async function patchShortUrl(pool, shortId, userId, isActive, expiresAt) {
  return pool.query(
    `UPDATE short_urls
     SET is_active = COALESCE($2, is_active),
         expires_at = COALESCE($3, expires_at)
     WHERE short_id = $1
        AND user_id = $4
     RETURNING short_id, is_active, expires_at`,
    [shortId, isActive, expiresAt, userId],
  );
}

async function getUrlAnalytics(pool, shortId, userId, range = '7d') {
  const ownershipResult = await pool.query(
    'SELECT 1 FROM short_urls WHERE short_id = $1 AND user_id = $2',
    [shortId, userId],
  );
  if (!ownershipResult.rows[0]) {
    return null;
  }

  const urlResult = await pool.query(
    'SELECT click_count FROM short_urls WHERE short_id = $1',
    [shortId],
  );
  const url = urlResult.rows[0];
  if (!url) {
    return null;
  }

  const rangeDays = { '7d': 7, '30d': 30, '90d': 90 };
  const days = rangeDays[range] || 7;

  const [daysResult, referrersResult, devicesResult, last24hResult] = await Promise.all([
    pool.query(
      `SELECT DATE(clicked_at) AS day, COUNT(*)::int AS clicks
       FROM click_events
       WHERE short_id = $1 AND clicked_at >= NOW() - ($2::int * INTERVAL '1 day')
       GROUP BY DATE(clicked_at)
       ORDER BY day ASC`,
      [shortId, days],
    ),
    pool.query(
      `SELECT COALESCE(referrer_domain, 'Direct') AS referrer, COUNT(*)::int AS clicks
       FROM click_events
       WHERE short_id = $1 AND clicked_at >= NOW() - ($2::int * INTERVAL '1 day')
       GROUP BY COALESCE(referrer_domain, 'Direct')
       ORDER BY clicks DESC
       LIMIT 5`,
      [shortId, days],
    ),
    pool.query(
      `SELECT COALESCE(device, 'Unknown') AS device, COUNT(*)::int AS clicks
       FROM click_events
       WHERE short_id = $1 AND clicked_at >= NOW() - ($2::int * INTERVAL '1 day')
       GROUP BY COALESCE(device, 'Unknown')
       ORDER BY clicks DESC`,
      [shortId, days],
    ),
    pool.query(
      `SELECT COUNT(*)::int AS clicks
       FROM click_events
       WHERE short_id = $1 AND clicked_at >= NOW() - INTERVAL '24 hours'`,
      [shortId],
    ),
  ]);

  return {
    shortId,
    range,
    totalClicks: Number(url.click_count),
    clicksByDay: daysResult.rows.map((row) => ({
      date: new Date(row.day).toISOString().slice(0, 10),
      clicks: Number(row.clicks),
    })),
    topReferrers: referrersResult.rows.map((row) => ({
      referrer: row.referrer,
      clicks: Number(row.clicks),
    })),
    devices: devicesResult.rows.map((row) => ({
      device: row.device,
      clicks: Number(row.clicks),
    })),
    last24Hours: Number(last24hResult.rows[0]?.clicks || 0),
  };
}

async function deleteShortUrl(pool, shortId, userId) {
  const result = await pool.query(
    'DELETE FROM short_urls WHERE short_id = $1 AND user_id = $2 RETURNING short_id',
    [shortId, userId],
  );

  return result.rows[0]?.short_id || null;
}

module.exports = {
  createShortUrl,
  deleteShortUrl,
  getUrlAnalytics,
  listShortUrls,
  patchShortUrl,
};
