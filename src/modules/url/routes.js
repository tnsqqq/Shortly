const express = require('express');
const {
  handleGenerateNewShortURL,
  handleDeleteUrl,
  handleGetAnalytics,
  handleListUrls,
  handlePatchUrl,
  handleRedirect,
} = require('./controller');

const router = express.Router();

router.get('/', handleListUrls);
router.post('/', handleGenerateNewShortURL);
router.patch('/:code', handlePatchUrl);
router.delete('/:code', handleDeleteUrl);
router.get('/:code/analytics', handleGetAnalytics);

module.exports = router;

module.exports.handleRedirect = handleRedirect;
