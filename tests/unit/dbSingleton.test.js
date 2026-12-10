const { pool: pool1 } = require('../../src/config/db');
const { pool: pool2 } = require('../../src/config/db');
const assert = require('node:assert/strict');

test('config/db exports a single reused pg.Pool', () => {
  assert.equal(pool1, pool2);
  assert.equal(typeof pool1.query, 'function');
  assert.equal(pool1.options.max, 10);
});
