const { generateShortId, isValidShortId } = require('../../src/utils/shortId');
const assert = require('node:assert/strict');

test('generateShortId returns a 9-character valid id', () => {
  const id = generateShortId();
  assert.equal(id.length, 9);
  assert.equal(isValidShortId(id), true);
});

test('isValidShortId accepts aliases', () => {
  assert.equal(isValidShortId('my-link'), true);
  assert.equal(isValidShortId('my_link'), true);
  assert.equal(isValidShortId('abc123'), true);
  assert.equal(isValidShortId('A'), false);
  assert.equal(isValidShortId('ab'), false);
  assert.equal(isValidShortId('a'.repeat(31)), false);
  assert.equal(isValidShortId('my.link'), false);
  assert.equal(isValidShortId('my link'), false);
});

test('generateShortId uses only alphabet characters', () => {
  for (let i = 0; i < 100; i += 1) {
    assert.equal(isValidShortId(generateShortId()), true);
  }
});

test('generateShortId produces varied output (distribution sanity)', () => {
  const ids = new Set();
  for (let i = 0; i < 500; i += 1) {
    ids.add(generateShortId());
  }
  assert.ok(ids.size > 450, `expected high uniqueness, got ${ids.size}`);
});
