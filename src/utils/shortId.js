const { randomBytes } = require('node:crypto');

const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const base = alphabet.length;
const maxUsableByte = 248; // 256 - (256 % 62), avoids modulo bias

function generateShortId(length = 9) {
  const bytes = randomBytes(Math.ceil(length * 256 / maxUsableByte));
  const ids = [];

  for (let i = 0; i < bytes.length && ids.length < length; i += 1) {
    const byte = bytes[i];
    if (byte < maxUsableByte) {
      ids.push(alphabet[byte % base]);
    }
  }

  if (ids.length < length) {
    return generateShortId(length);
  }

  return ids.join('');
}

function isValidShortId(shortId) {
  return /^[A-Za-z0-9_-]{3,30}$/.test(shortId);
}

module.exports = { generateShortId, isValidShortId };
