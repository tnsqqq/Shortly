const { z } = require('zod');
const { AppError } = require('./error');

function validate(schema) {
  return (req, res, next) => {
    const parts = {};

    for (const part of ['body', 'params', 'query']) {
      const partSchema = schema[part];
      if (!partSchema) {
        continue;
      }

      try {
        parts[part] = partSchema.parse(req[part]);
      } catch (err) {
        if (err instanceof z.ZodError) {
          throw new AppError(
            400,
            err.errors.map((e) => `${e.path.join('.')}: ${e.message}`).join(', '),
          );
        }
        throw err;
      }
    }

    Object.assign(req, parts);
    next();
  };
}

module.exports = { validate };
