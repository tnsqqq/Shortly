const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { AppError } = require('./error');

const COOKIE_NAME = 'token';

function requireAuth(req, res, next) {
  const token = req.cookies && req.cookies[COOKIE_NAME];
  if (!token) {
    throw new AppError(401, 'Not authenticated');
  }

  let decoded;
  try {
    decoded = jwt.verify(token, env.JWT_SECRET);
  } catch {
    throw new AppError(401, 'Invalid or expired token');
  }

  req.user = { id: decoded.userId };
  next();
}

function optionalAuth(req, res, next) {
  const token = req.cookies && req.cookies[COOKIE_NAME];
  if (!token) {
    return next();
  }

  try {
    const decoded = jwt.verify(token, env.JWT_SECRET);
    req.user = { id: decoded.userId };
  } catch {
    // fall through: treat as unauthenticated
  }

  next();
}

module.exports = { requireAuth, optionalAuth, COOKIE_NAME };
