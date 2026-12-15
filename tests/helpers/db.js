const { Pool } = require('pg');

async function resetDatabase(connectionString) {
  const pool = new Pool({ connectionString });
  try {
    await pool.query('TRUNCATE TABLE users, short_urls RESTART IDENTITY CASCADE');
  } finally {
    await pool.end();
  }
}

async function canConnect(connectionString) {
  const pool = new Pool({ connectionString, connectionTimeoutMillis: 1000 });
  try {
    await pool.query('SELECT 1');
    return true;
  } catch {
    return false;
  } finally {
    await pool.end();
  }
}

module.exports = { resetDatabase, canConnect };
