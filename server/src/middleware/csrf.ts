import type { Request, Response, NextFunction } from 'express';
import { randomToken } from '../utils/crypto.js';
import { env } from '../config/env.js';
import { ForbiddenError } from '../utils/errors.js';

export const CSRF_COOKIE = 'tourify_csrf';
export const CSRF_HEADER = 'x-csrf-token';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Double-submit cookie CSRF protection for state-changing requests.
 * Exempt paths: public webhooks (signature-verified separately) and initial CSRF bootstrap.
 */
export function csrfMiddleware(req: Request, res: Response, next: NextFunction) {
  let token = req.cookies?.[CSRF_COOKIE] as string | undefined;
  if (!token) {
    token = randomToken(24);
    res.cookie(CSRF_COOKIE, token, {
      httpOnly: false, // Must be readable by SPA JS to echo in X-CSRF-Token header
      sameSite: 'lax',
      secure: env.NODE_ENV === 'production',
      path: '/',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
  }

  if (SAFE_METHODS.has(req.method)) return next();

  // Exempt signature-verified payment webhook
  if (req.path === '/api/payments/webhook' || req.originalUrl.startsWith('/api/payments/webhook')) {
    return next();
  }

  const headerToken = req.get(CSRF_HEADER);
  if (!headerToken || headerToken !== token) {
    return next(new ForbiddenError('Invalid or missing CSRF token. Refresh the page and retry.'));
  }

  next();
}
