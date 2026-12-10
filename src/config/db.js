const { Pool } = require('pg');

const env = require('./env');

const pool = new Pool({
  connectionString: env.DATABASE_URL,
  max: 10,
});

pool.on('error', (err) => {
  console.error('Unexpected pg.Pool error', err);
});

module.exports = { pool };
