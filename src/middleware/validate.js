const { z } = require('zod');
const { AppError } = require('./error');

function validate(schema) {
  return (req, res, next) => {
    const parts = {};

    for (const part of ['body', 'params', 'query']) {
      const partSchema = schema.shape ? schema.shape[part] : schema[part];
      if (!partSchema) {
        continue;
      }

      try {
        parts[part] = partSchema.parse(req[part]);
      } catch (err) {
        if (err instanceof z.ZodError) {
          const issues = err.issues || err.errors || [];
          throw new AppError(
            400,
            issues.map((e) => `${e.path.join('.')}: ${e.message}`).join(', '),
          );
        }
        throw err;
      }
    }

    const writableParts = { ...parts };
    delete writableParts.query;
    Object.assign(req, writableParts);
    req.validated = { ...req.validated, ...parts };
    next();
  };
}

module.exports = { validate };
