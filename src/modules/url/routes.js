const express = require('express');
const {
  handleGenerateNewShortURL,
  handleDeleteUrl,
  handleGetAnalytics,
  handleListUrls,
} = require('./controller');

const router = express.Router();

router.get('/', handleListUrls);
router.post('/', handleGenerateNewShortURL);
router.delete('/:shortId', handleDeleteUrl);
router.get('/analytics/:shortId', handleGetAnalytics);

module.exports = router;
