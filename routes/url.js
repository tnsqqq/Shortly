const express = require('express');
const {
  handleGenerateNewShortURL,
  handleDeleteUrl,
  handleGetAnalytics,
  handleListUrls,
} = require('../controllers/url');

const router = express.Router();

router.get('/', handleListUrls);
router.post('/', handleGenerateNewShortURL);
router.delete('/:shortId', handleDeleteUrl);
router.get('/analytics/:shortId', handleGetAnalytics);

module.exports = router;