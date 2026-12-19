import { AppError } from '../utils/AppError.js';

/**
 * Validates request parts against zod schemas and exposes the parsed, typed
 * values on `req.validated` (Express 5 makes `req.query` read-only).
 * Unknown keys are stripped, so operator payloads like `{ "$gt": "" }` never
 * reach a Mongo query.
 *
 *   router.post('/', validate({ body: schema }), handler)
 */
export const validate = (schemas) => (req, _res, next) => {
  const validated = {};
  const details = [];

  for (const [part, schema] of Object.entries(schemas)) {
    const result = schema.safeParse(req[part] ?? {});
    if (result.success) {
      validated[part] = result.data;
    } else {
      for (const issue of result.error.issues) {
        details.push({ field: issue.path.join('.') || part, message: issue.message });
      }
    }
  }

  if (details.length > 0) {
    return next(AppError.badRequest('Please fix the highlighted fields', details));
  }
  req.validated = validated;
  return next();
};
