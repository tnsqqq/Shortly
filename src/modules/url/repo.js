async function createShortUrl(pool, shortId, originalUrl) {
  return pool.query(
    `INSERT INTO short_urls (short_id, redirect_url)
     VALUES ($1, $2)
     ON CONFLICT (short_id) DO NOTHING
     RETURNING short_id, redirect_url`,
    [shortId, originalUrl]
  );
}

async function listShortUrls(pool, shortIds) {
  if (shortIds === null || (Array.isArray(shortIds) && shortIds.length === 0)) {
    return { rows: [] };
  }

  const result = await pool.query(
    `SELECT u.short_id, u.redirect_url, u.click_count,
            (SELECT MAX(v.visited_at) FROM url_visits v WHERE v.short_id = u.short_id) AS last_visited
     FROM short_urls u
     WHERE u.short_id = ANY($1::text[])
     ORDER BY u.created_at DESC`,
    [shortIds]
  );

  return result;
}

async function getUrlAnalytics(pool, shortId) {
  const urlResult = await pool.query(
    'SELECT click_count FROM short_urls WHERE short_id = $1',
    [shortId]
  );
  const url = urlResult.rows[0];
  if (!url) {
    return null;
  }

  const visitsResult = await pool.query(
    `SELECT visited_at FROM url_visits
     WHERE short_id = $1
     ORDER BY visited_at ASC`,
    [shortId]
  );

  return {
    shortId,
    totalClicks: Number(url.click_count),
    analytics: visitsResult.rows.map((visit) => ({
      timestamp: new Date(visit.visited_at).getTime(),
    })),
  };
}

async function trackRedirect(pool, shortId) {
  const result = await pool.query(
    `WITH updated AS (
       UPDATE short_urls
       SET click_count = click_count + 1
       WHERE short_id = $1
       RETURNING short_id, redirect_url
     ), visit AS (
       INSERT INTO url_visits (short_id)
       SELECT short_id FROM updated
       RETURNING short_id
     )
     SELECT redirect_url FROM updated`,
    [shortId]
  );

  return result.rows[0]?.redirect_url || null;
}

async function deleteShortUrl(pool, shortId) {
  const result = await pool.query(
    'DELETE FROM short_urls WHERE short_id = $1 RETURNING short_id',
    [shortId]
  );

  return result.rows[0]?.short_id || null;
}

module.exports = {
  createShortUrl,
  deleteShortUrl,
  getUrlAnalytics,
  listShortUrls,
  trackRedirect,
};
