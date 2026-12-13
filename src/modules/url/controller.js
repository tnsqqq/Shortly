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
      userId: req.user.id,
    },
    origin
  );
  res.status(201).json(result);
}

async function handleListUrls(req, res) {
  const entries = await listShortUrls(req.user.id, {
    cursor: req.query.cursor,
    limit: req.query.limit,
  });
  res.json(entries);
}

async function handlePatchUrl(req, res) {
  const result = await patchShortUrl(req.params.code, req.user.id, {
    isActive: req.body?.isActive,
    expiresAt: req.body?.expiresAt,
  });
  res.json(result);
}

async function handleDeleteUrl(req, res) {
  const deletedShortId = await deleteShortUrl(req.params.code, req.user.id);
  if (!deletedShortId) {
    throw new AppError(404, 'Short URL not found');
  }
  res.json({ deleted: true });
}

async function handleGetAnalytics(req, res) {
  const result = await getUrlAnalytics(req.params.code, req.user.id, req.query.range);
  if (!result) {
    throw new AppError(404, 'Short URL not found');
  }
  res.json(result);
}

async function handleRedirect(req, res) {
  const result = await getRedirectTarget(req.params.shortId, {
    referrer: req.get('referer'),
    userAgent: req.get('user-agent'),
  });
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
