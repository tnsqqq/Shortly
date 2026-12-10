const { isValidUrl } = require('../../src/utils/urlCheck');
const assert = require('node:assert/strict');

const origin = 'http://localhost:8001';

test('isValidUrl accepts http and https', () => {
  assert.equal(isValidUrl('https://example.com/path'), true);
  assert.equal(isValidUrl('http://example.com/path'), true);
  assert.equal(isValidUrl('https://example.com', { origin }), true);
});

test('isValidUrl rejects unsafe schemes', () => {
  assert.equal(isValidUrl('not a URL'), false);
  assert.equal(isValidUrl('javascript:alert(1)'), false);
  assert.equal(isValidUrl('data:text/html,<script>'), false);
  assert.equal(isValidUrl('file:///etc/passwd'), false);
  assert.equal(isValidUrl('ftp://example.com'), false);
});

test('isValidUrl rejects userinfo credentials', () => {
  assert.equal(isValidUrl('http://user:pass@example.com/'), false);
});

test('isValidUrl rejects the service host', () => {
  assert.equal(isValidUrl(`http://${new URL(origin).hostname}/evil`, { origin }), false);
});

test('isValidUrl enforces max length', () => {
  const long = 'https://example.com/' + 'a'.repeat(2048);
  assert.equal(isValidUrl(long), false);
});
