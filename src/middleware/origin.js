const { AppError } = require('./error');

function requireOriginAndContentType(req, res, next) {
  const contentType = req.headers['content-type'] || '';
  if (!contentType.startsWith('application/json')) {
    throw new AppError(400, 'Content-Type must be application/json');
  }

  const origin = req.headers.origin;
  const expected = `${req.protocol}://${req.get('host')}`;
  let originMatches = false;
  if (origin) {
    try {
      const originUrl = new URL(origin);
      const expectedUrl = new URL(expected);
      originMatches = originUrl.hostname === expectedUrl.hostname;
    } catch {
      originMatches = false;
    }
  }
  if (!originMatches) {
    throw new AppError(400, 'Origin must match the service host');
  }

  next();
}

module.exports = { requireOriginAndContentType };
