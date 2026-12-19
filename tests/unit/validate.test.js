const z = require('zod');
const { validate } = require('../../src/middleware/validate');

test('validation stores parsed query separately from Express request query getter', () => {
  const req = {};
  Object.defineProperty(req, 'query', {
    get: () => ({ limit: '5' }),
  });
  const next = jest.fn();

  validate({ query: z.object({ limit: z.coerce.number().default(20) }) })(req, {}, next);

  expect(req.query).toEqual({ limit: '5' });
  expect(req.validated.query).toEqual({ limit: 5 });
  expect(next).toHaveBeenCalledTimes(1);
});

test('validation applies query defaults to the validated value', () => {
  const req = {};
  Object.defineProperty(req, 'query', {
    get: () => ({}),
  });

  validate({ query: z.object({ limit: z.coerce.number().default(20) }) })(req, {}, jest.fn());

  expect(req.validated.query).toEqual({ limit: 20 });
});
