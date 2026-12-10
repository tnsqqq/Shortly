const { pool } = require('../../config/db');

async function createUser(email, passwordHash) {
  return pool.query(
    `INSERT INTO users (email, password_hash)
     VALUES ($1, $2)
     RETURNING id, email, created_at`,
    [email, passwordHash],
  );
}

async function findUserByEmail(email) {
  const result = await pool.query('SELECT id, email, password_hash FROM users WHERE email = $1', [
    email,
  ]);
  return result.rows[0] || null;
}

async function findUserById(userId) {
  const result = await pool.query('SELECT id, email, created_at FROM users WHERE id = $1', [
    userId,
  ]);
  return result.rows[0] || null;
}

module.exports = { createUser, findUserByEmail, findUserById };
