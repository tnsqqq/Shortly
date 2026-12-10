const { AppError } = require('./error');

function rateLimit({ windowMs, max }) {
  const windows = new Map();

  return (req, res, next) => {
    const key = req.ip;
    const now = Date.now();
    let record = windows.get(key);

    if (!record || now > record.resetAt) {
      record = { count: 0, resetAt: now + windowMs };
      windows.set(key, record);
    }

    record.count += 1;
    res.set('Retry-After', Math.max(0, Math.ceil((record.resetAt - now) / 1000)));

    if (record.count > max) {
      throw new AppError(429, 'Too many requests, please try again later');
    }

    next();
  };
}

module.exports = { rateLimit };
