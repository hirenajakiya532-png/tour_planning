import type { Request, Response, NextFunction } from 'express';
import { AppError } from '../utils/errors.js';
import { env } from '../config/env.js';

export function notFoundHandler(req: Request, res: Response) {
  res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: `Endpoint not found: ${req.method} ${req.originalUrl}`,
    },
  });
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      },
    });
  }

  // Handle Postgres constraint errors gracefully
  const pgErr = err as { code?: string; detail?: string; message?: string };
  if (pgErr?.code === '23505') {
    return res.status(409).json({
      error: { code: 'DUPLICATE_RESOURCE', message: 'A record with this unique value already exists.' },
    });
  }
  if (pgErr?.code === '23503') {
    return res.status(400).json({
      error: { code: 'INVALID_REFERENCE', message: 'Referenced record does not exist.' },
    });
  }

  if (env.NODE_ENV !== 'production') {
    console.error('[ERROR]', err);
  } else {
    console.error('[ERROR]', pgErr?.message || 'Internal server error');
  }

  return res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred. Please try again.',
    },
  });
}
