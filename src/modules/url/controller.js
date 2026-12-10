const { AppError } = require('../../middleware/error');
const {
  createShortUrl,
  deleteShortUrl,
  getUrlAnalytics,
  listShortUrls,
} = require('./service');

async function handleGenerateNewShortURL(req, res) {
  const origin = `${req.protocol}://${req.get('host')}`;
  const result = await createShortUrl(String(req.body?.url || '').trim(), origin);
  res.json(result);
}

async function handleListUrls(req, res) {
  const idsParameter = new URL(req.originalUrl, 'http://localhost').searchParams.get('ids');
  const shortIds = idsParameter === null ? null : idsParameter.split(',').filter(Boolean);
  const entries = await listShortUrls(shortIds);
  res.json(entries);
}

async function handleDeleteUrl(req, res) {
  const { shortId } = req.params;
  const deletedShortId = await deleteShortUrl(shortId);
  if (!deletedShortId) {
    throw new AppError(404, 'Short URL not found');
  }
  res.json({ deleted: true });
}

async function handleGetAnalytics(req, res) {
  const result = await getUrlAnalytics(req.params.shortId);
  if (!result) {
    throw new AppError(404, 'Short URL not found');
  }
  res.json(result);
}

module.exports = {
  handleGenerateNewShortURL,
  handleDeleteUrl,
  handleGetAnalytics,
  handleListUrls,
};
