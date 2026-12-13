jest.mock('../../src/config/db', () => ({
  pool: { query: jest.fn() },
}));

const { pool } = require('../../src/config/db');
const repo = require('../../src/modules/url/repo');

beforeEach(() => {
  jest.clearAllMocks();
});

test('analytics is ownership-gated and returns bounded 30-day breakdowns', async () => {
  pool.query
    .mockResolvedValueOnce({ rows: [{ '?column?': 1 }] })
    .mockResolvedValueOnce({ rows: [{ click_count: 12 }] })
    .mockResolvedValueOnce({ rows: [{ day: '2026-12-14', clicks: 4 }] })
    .mockResolvedValueOnce({ rows: [{ referrer: 'example.com', clicks: 3 }] })
    .mockResolvedValueOnce({ rows: [{ device: 'mobile', clicks: 4 }] })
    .mockResolvedValueOnce({ rows: [{ clicks: 2 }] });

  const result = await repo.getUrlAnalytics(pool, 'abc123', 'user-1', '30d');

  expect(result).toEqual({
    shortId: 'abc123',
    range: '30d',
    totalClicks: 12,
    clicksByDay: [{ date: '2026-12-14', clicks: 4 }],
    topReferrers: [{ referrer: 'example.com', clicks: 3 }],
    devices: [{ device: 'mobile', clicks: 4 }],
    last24Hours: 2,
  });
  expect(pool.query.mock.calls[2][1]).toEqual(['abc123', 30]);
});

test('analytics returns null for another users link', async () => {
  pool.query.mockResolvedValueOnce({ rows: [] });

  const result = await repo.getUrlAnalytics(pool, 'abc123', 'other-user', '7d');

  expect(result).toBeNull();
});
