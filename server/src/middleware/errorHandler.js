import mongoose from 'mongoose';
import multer from 'multer';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';
import { discardUpload } from './upload.js';

export function notFound(req, _res, next) {
  next(AppError.notFound(`Route not found: ${req.method} ${req.originalUrl}`));
}

/** Maps known library errors onto client-facing AppErrors. */
function normalize(err) {
  if (err instanceof AppError) return err;

  if (err instanceof mongoose.Error.ValidationError) {
    const details = Object.values(err.errors).map((e) => ({ field: e.path, message: e.message }));
    return AppError.badRequest('Please fix the highlighted fields', details);
  }
  if (err instanceof mongoose.Error.CastError) {
    return AppError.badRequest(`Invalid value for ${err.path}`);
  }
  if (err?.code === 11000) {
    const field = Object.keys(err.keyValue ?? {})[0] ?? 'field';
    return AppError.conflict(`That ${field} is already in use`, [{ field, message: `This ${field} is already in use` }]);
  }
  if (err instanceof multer.MulterError) {
    return err.code === 'LIMIT_FILE_SIZE'
      ? new AppError(413, `Photo is too large (max ${env.maxUploadBytes / 1024 / 1024} MB)`, { code: 'FILE_TOO_LARGE' })
      : AppError.badRequest(`Upload error: ${err.message}`);
  }
  if (err?.name === 'TokenExpiredError') {
    return AppError.unauthorized('Your session has expired, please sign in again');
  }
  if (err?.name === 'JsonWebTokenError') {
    return AppError.unauthorized('Invalid session, please sign in again');
  }
  if (err?.type === 'entity.parse.failed') {
    return AppError.badRequest('Request body is not valid JSON');
  }
  if (err?.type === 'entity.too.large') {
    return new AppError(413, 'Request body is too large', { code: 'PAYLOAD_TOO_LARGE' });
  }
  return null;
}

// Express recognises error handlers by their 4-argument signature.
export async function errorHandler(err, req, res, _next) {
  // A failed request must not leave an orphaned photo on disk.
  await discardUpload(req.file);

  const known = normalize(err);
  if (!known) {
    console.error('[error]', err);
    return res.status(500).json({
      error: {
        message: env.isProduction ? 'Something went wrong on our side' : err.message,
        code: 'INTERNAL_ERROR',
      },
    });
  }

  return res.status(known.statusCode).json({
    error: { message: known.message, code: known.code, details: known.details },
  });
}
