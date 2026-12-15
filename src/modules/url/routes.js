const express = require('express');
const z = require('zod');
const { requireAuth } = require('../../middleware/auth');
const { validate } = require('../../middleware/validate');
const { createLinkRateLimit } = require('../../middleware/rateLimit');
const { requireOriginAndContentType } = require('../../middleware/origin');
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
const zAnalyticsQuery = z.object({
  range: z.enum(['7d', '30d', '90d']).default('7d'),
});

router.get('/', validate({ query: zListQuery }), handleListUrls);
router.post('/', createLinkRateLimit, requireOriginAndContentType, handleGenerateNewShortURL);
router.patch('/:code', requireOriginAndContentType, validate({ params: zCodeParams }), handlePatchUrl);
router.delete('/:code', requireOriginAndContentType, validate({ params: zCodeParams }), handleDeleteUrl);
router.get('/:code/analytics', validate({ params: zCodeParams, query: zAnalyticsQuery }), handleGetAnalytics);

module.exports = router;

module.exports.handleRedirect = handleRedirect;
