const { AppError } = require('../../middleware/error');
const { isValidShortId } = require('../../utils/shortId');
const {
  createShortUrl,
  deleteShortUrl,
  getUrlAnalytics,
  listShortUrls,
  patchShortUrl,
  getRedirectTarget,
} = require('./service');

async function handleGenerateNewShortURL(req, res) {
  const origin = `${req.protocol}://${req.get('host')}`;
  const result = await createShortUrl(
    {
      url: req.body?.url,
      alias: req.body?.alias,
      expiresAt: req.body?.expiresAt,
    },
    origin
  );
  res.status(201).json(result);
}

async function handleListUrls(req, res) {
  const idsParameter = new URL(req.originalUrl, 'http://localhost').searchParams.get('ids');
  let shortIds;
  if (idsParameter === null) {
    shortIds = null;
  } else {
    shortIds = idsParameter.split(',').filter(Boolean);
    if (shortIds.length > 100) {
      throw new AppError(400, 'At most 100 ids may be requested');
    }
    for (const shortId of shortIds) {
      if (!isValidShortId(shortId)) {
        throw new AppError(400, 'Invalid short URL ID');
      }
    }
  }
  const entries = await listShortUrls(shortIds);
  res.json(entries);
}

async function handlePatchUrl(req, res) {
  const result = await patchShortUrl(req.params.code, {
    isActive: req.body?.isActive,
    expiresAt: req.body?.expiresAt,
  });
  res.json(result);
}

async function handleDeleteUrl(req, res) {
  const deletedShortId = await deleteShortUrl(req.params.code);
  if (!deletedShortId) {
    throw new AppError(404, 'Short URL not found');
  }
  res.json({ deleted: true });
}

async function handleGetAnalytics(req, res) {
  const result = await getUrlAnalytics(req.params.code);
  if (!result) {
    throw new AppError(404, 'Short URL not found');
  }
  res.json(result);
}

async function handleRedirect(req, res) {
  const result = await getRedirectTarget(req.params.shortId);
  if (!result) {
    res.status(404).json({ error: 'Short URL not found' });
    return;
  }
  if (result.gone) {
    res.status(410).set('Cache-Control', 'no-store').json({ error: 'This short link has expired or been disabled' });
    return;
  }
  res.status(302).set('Cache-Control', 'no-store').redirect(result.redirectUrl);
}

module.exports = {
  handleGenerateNewShortURL,
  handleDeleteUrl,
  handleGetAnalytics,
  handleListUrls,
  handlePatchUrl,
  handleRedirect,
};
