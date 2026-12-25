import { Router } from 'express';
import { env } from '../config/env.js';

export const docsRouter = Router();

docsRouter.get('/', (req, res) => {
  if (env.NODE_ENV === 'production' && req.user?.role !== 'SUPER_ADMIN') {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Endpoint not found' } });
  }
  res.json({
    name: 'TOURIFY REST API',
    version: '1.0.0',
    security: {
      auth: 'httpOnly SameSite=Lax Session Cookie (hashed SHA-256 in user_sessions)',
      csrf: 'Double-submit cookie (tourify_csrf cookie + X-CSRF-Token header)',
      rbac: ['CUSTOMER', 'HOTEL_ADMIN', 'RESTAURANT_ADMIN', 'TOUR_OPERATOR', 'SUPER_ADMIN'],
    },
    endpoints: [
      { group: 'Health & Docs', paths: ['GET /api/health', 'GET /api/docs', 'GET /api/events/stream (SSE)'] },
      { group: 'Auth', paths: ['POST /api/auth/register', 'POST /api/auth/login', 'POST /api/auth/logout', 'POST /api/auth/logout-all', 'GET /api/auth/me', 'PATCH /api/auth/profile', 'GET /api/auth/sessions', 'DELETE /api/auth/sessions/:id', 'POST /api/auth/verify-email', 'POST /api/auth/forgot-password', 'POST /api/auth/reset-password'] },
      { group: 'Destinations', paths: ['GET /api/destinations', 'GET /api/destinations/:slug'] },
      { group: 'Itineraries', paths: ['GET /api/itineraries', 'POST /api/itineraries', 'PATCH /api/itineraries/:id', 'DELETE /api/itineraries/:id', 'POST /api/itineraries/:id/items', 'DELETE /api/itineraries/:id/items/:itemId', 'GET /api/itineraries/shared/:shareToken'] },
      { group: 'Hotels', paths: ['GET /api/hotels', 'GET /api/hotels/:slug', 'POST /api/hotels/book', 'GET /api/hotels/my-bookings', 'POST /api/hotels/bookings/:id/cancel'] },
      { group: 'Restaurants', paths: ['GET /api/restaurants', 'GET /api/restaurants/:slug', 'POST /api/restaurants/reserve', 'GET /api/restaurants/my-reservations', 'POST /api/restaurants/reservations/:id/cancel'] },
      { group: 'Tours', paths: ['GET /api/tours', 'POST /api/tours/book', 'GET /api/tours/my-bookings', 'POST /api/tours/bookings/:id/cancel'] },
      { group: 'Digital Passes & Check-In', paths: ['GET /api/passes/my', 'GET /api/passes/qr/:passCode', 'POST /api/passes/purchase', 'POST /api/passes/verify', 'POST /api/checkin/scan', 'GET /api/checkin/logs'] },
      { group: 'Wallet & Payments', paths: ['GET /api/wallet', 'GET /api/wallet/statement', 'GET /api/payments/config', 'POST /api/payments/create-order', 'POST /api/payments/sandbox/complete-order', 'POST /api/payments/verify', 'POST /api/payments/webhook'] },
      { group: 'Admin', paths: ['GET /api/admin/overview', 'GET /api/admin/users', 'PATCH /api/admin/users/:id/status', 'GET /api/admin/bookings', 'GET /api/admin/wallet-ledger', 'GET /api/admin/audit-logs', 'GET /api/admin/audit-logs/verify', 'GET /api/admin/tickets', 'PATCH /api/admin/tickets/:id'] },
    ],
  });
});
