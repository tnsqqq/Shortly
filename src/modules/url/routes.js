const express = require('express');
const z = require('zod');
const { requireAuth } = require('../../middleware/auth');
const { validate } = require('../../middleware/validate');
const { createLinkRateLimit } = require('../../middleware/rateLimit');
const {
  handleGenerateNewShortURL,
  handleDeleteUrl,
  handleGetAnalytics,
  handleListUrls,
  handlePatchUrl,
  handleRedirect,
} = require('./controller');

const router = express.Router();

// Every /api/urls endpoint requires an authenticated session.
router.use(requireAuth);

const zCodeParams = z.object({
  code: z.string().min(3).max(30).regex(/^[A-Za-z0-9_-]+$/),
});

const zListQuery = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

router.get('/', validate({ query: zListQuery }), handleListUrls);
router.post('/', createLinkRateLimit, handleGenerateNewShortURL);
router.patch('/:code', validate({ params: zCodeParams }), handlePatchUrl);
router.delete('/:code', validate({ params: zCodeParams }), handleDeleteUrl);
router.get('/:code/analytics', validate({ params: zCodeParams }), handleGetAnalytics);

module.exports = router;

module.exports.handleRedirect = handleRedirect;
