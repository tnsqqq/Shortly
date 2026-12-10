import urlService from '../../lib/url-service.js';
import { jsonResponse, withDatabase } from '../../lib/pages-utils.mjs';

export async function onRequestDelete({ params, env }) {
  if (!urlService.isValidShortId(params.shortId)) {
    return jsonResponse({ error: 'Invalid short URL ID' }, 400);
  }

  return withDatabase(env, async (db) => {
    const deletedShortId = await urlService.deleteShortUrl(db, params.shortId);
    return deletedShortId
      ? jsonResponse({ deleted: true })
      : jsonResponse({ error: 'Short URL not found' }, 404);
  });
}
