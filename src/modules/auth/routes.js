const express = require('express');
const { validate } = require('../../middleware/validate');
const { requireOriginAndContentType } = require('../../middleware/origin');
const { rateLimit } = require('../../middleware/rateLimit');
const { registerSchema, loginSchema, logoutSchema } = require('./schema');
const { handleRegister, handleLogin, handleLogout, handleMe } = require('./controller');
const { requireAuth } = require('../../middleware/auth');

const router = express.Router();

// Auth endpoints are rate limited per IP (in-memory store; Redis replaces this in Phase 4).
router.use(rateLimit({ windowMs: 15 * 60 * 1000, max: 10 }));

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
