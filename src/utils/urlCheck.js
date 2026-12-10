function isValidUrl(input, options = {}) {
  try {
    const url = new URL(input);

    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return false;
    }

    if (url.username || url.password) {
      return false;
    }

    if (url.href.length > 2048) {
      return false;
    }

    if (options.origin) {
      const serviceHost = new URL(options.origin).hostname;
      if (url.hostname === serviceHost) {
        return false;
      }
    }

    return true;
  } catch {
    return false;
  }
}

module.exports = { isValidUrl };
