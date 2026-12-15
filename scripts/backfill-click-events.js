require('dotenv').config();

const { Pool } = require('pg');

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const beforeLegacy = await pool.query(
      'SELECT COUNT(*)::int AS count FROM url_visits',
    );
    const beforeEvents = await pool.query(
      'SELECT COUNT(*)::int AS count FROM click_events',
    );

    await pool.query(`
      INSERT INTO click_events (event_id, short_id, clicked_at)
      SELECT
        (md5('url-visits:' || v.id::text || ':' || v.short_id))::uuid,
        v.short_id,
        v.visited_at
      FROM url_visits v
      ON CONFLICT (event_id) DO NOTHING
    `);

    await pool.query(`
      UPDATE short_urls u
      SET click_count = (
        SELECT COUNT(*)::int
        FROM click_events e
        WHERE e.short_id = u.short_id
      )
    `);

    const afterLegacy = await pool.query(
      'SELECT COUNT(*)::int AS count FROM url_visits',
    );
    const afterEvents = await pool.query(
      'SELECT COUNT(*)::int AS count FROM click_events',
    );

    console.log(JSON.stringify({
      legacyBefore: beforeLegacy.rows[0].count,
      legacyAfter: afterLegacy.rows[0].count,
      clickEventsBefore: beforeEvents.rows[0].count,
      clickEventsAfter: afterEvents.rows[0].count,
    }));
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
