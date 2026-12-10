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
       AND user_id = $2
     RETURNING short_id, is_active, expires_at`,
    [shortId, isActive, expiresAt, userId],
  );
}

async function getUrlAnalytics(pool, shortId, userId) {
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

  const visitsResult = await pool.query(
    `SELECT visited_at FROM url_visits
     WHERE short_id = $1
     ORDER BY visited_at ASC`,
    [shortId],
  );

  return {
    shortId,
    totalClicks: Number(url.click_count),
    analytics: visitsResult.rows.map((visit) => ({
      timestamp: new Date(visit.visited_at).getTime(),
    })),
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
