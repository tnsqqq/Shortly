const express = require('express');
const { validate } = require('../../middleware/validate');
const { requireOriginAndContentType } = require('../../middleware/origin');
const { authRateLimit } = require('../../middleware/rateLimit');
const { registerSchema, loginSchema, logoutSchema } = require('./schema');
const { handleRegister, handleLogin, handleLogout, handleMe } = require('./controller');
const { requireAuth } = require('../../middleware/auth');

const router = express.Router();

// Auth endpoints are rate limited per IP via Redis (replaces the in-memory store from Phase 3).
router.use(authRateLimit);

router.post(
  '/register',
  requireOriginAndContentType,
  validate(registerSchema),
  handleRegister,
);

router.post(
  '/login',
  requireOriginAndContentType,
  validate(loginSchema),
  handleLogin,
);

router.post('/logout', validate(logoutSchema), handleLogout);
router.get('/me', requireAuth, handleMe);

module.exports = router;
