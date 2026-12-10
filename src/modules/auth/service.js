const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const env = require('../../config/env');
const { COOKIE_NAME } = require('../../middleware/auth');
const { AppError } = require('../../middleware/error');
const {
  createUser: createUserRepo,
  findUserByEmail: findUserByEmailRepo,
  findUserById: findUserByIdRepo,
} = require('./repo');

const SALT_ROUNDS = 12;
const TOKEN_EXPIRES_IN = '7d';

async function hashPassword(password) {
  return bcrypt.hash(password, SALT_ROUNDS);
}

async function comparePassword(password, hash) {
  return bcrypt.compare(password, hash);
}

function signToken(userId) {
  return jwt.sign({ userId }, env.JWT_SECRET, { expiresIn: TOKEN_EXPIRES_IN });
}

function setAuthCookie(res, token) {
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

function clearAuthCookie(res) {
  res.clearCookie(COOKIE_NAME, { path: '/', httpOnly: true, sameSite: 'lax' });
}

function userWithoutPassword(user) {
  return { id: user.id, email: user.email };
}

async function register(input) {
  const email = String(input.email || '').trim().toLowerCase();
  const password = String(input.password || '');

  const existing = await findUserByEmailRepo(email);
  if (existing) {
    throw new AppError(409, 'An account with this email already exists');
  }

  const passwordHash = await hashPassword(password);
  const user = await createUserRepo(email, passwordHash);

  return userWithoutPassword(user);
}

async function login(input, res) {
  const email = String(input.email || '').trim().toLowerCase();
  const password = String(input.password || '');

  const user = await findUserByEmailRepo(email);
  if (!user || !(await comparePassword(password, user.password_hash))) {
    throw new AppError(401, 'Invalid email or password');
  }

  const token = signToken(user.id);
  setAuthCookie(res, token);

  return userWithoutPassword(user);
}

async function logout(res) {
  clearAuthCookie(res);
  return { ok: true };
}

async function me(userId) {
  const user = await findUserByIdRepo(userId);
  if (!user) {
    throw new AppError(401, 'Not authenticated');
  }
  return userWithoutPassword(user);
}

module.exports = { register, login, logout, me, hashPassword, comparePassword };
