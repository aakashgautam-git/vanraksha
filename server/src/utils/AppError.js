/**
 * An expected, client-facing error. The central error handler turns it into
 * `{ error: { message, code, details } }` with the given HTTP status.
 */
export class AppError extends Error {
  constructor(statusCode, message, { code, details } = {}) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }

  static badRequest(message, details) {
    return new AppError(400, message, { code: 'BAD_REQUEST', details });
  }

  static unauthorized(message = 'Please sign in to continue') {
    return new AppError(401, message, { code: 'UNAUTHORIZED' });
  }

  static forbidden(message = 'You do not have permission to do that') {
    return new AppError(403, message, { code: 'FORBIDDEN' });
  }

  static notFound(message = 'Resource not found') {
    return new AppError(404, message, { code: 'NOT_FOUND' });
  }

  static conflict(message, details) {
    return new AppError(409, message, { code: 'CONFLICT', details });
  }
}
