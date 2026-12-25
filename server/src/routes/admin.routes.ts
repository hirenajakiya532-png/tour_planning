import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/client.js';
import { requireRole } from '../middleware/auth.js';
import { assertUuid, validateBody } from '../middleware/validate.js';
import { logAudit, reqMeta, verifyAuditChain } from '../services/audit.service.js';

export const adminRouter = Router();

const anyAdmin = ['SUPER_ADMIN', 'HOTEL_ADMIN', 'RESTAURANT_ADMIN', 'TOUR_OPERATOR'];

adminRouter.get('/overview', requireRole(...anyAdmin), async (_req, res, next) => {
  try {
    const [
      usersCnt,
      hotelBookingsRes,
      tourBookingsRes,
      hotelsCnt,
      restCnt,
      toursCnt,
      pendingPayRes,
      refundsRes,
      qrStatsRes,
      walletsRes,
      ticketsRes,
    ] = await Promise.all([
      db.query<{ cnt: string }>('SELECT COUNT(*)::text AS cnt FROM users'),
      db.query<{ cnt: string; rev: string }>(
        `SELECT COUNT(*)::text AS cnt, COALESCE(SUM(CASE WHEN payment_status='PAID' THEN total_paise ELSE 0 END),0)::text AS rev FROM hotel_bookings`
      ),
      db.query<{ cnt: string; rev: string }>(
        `SELECT COUNT(*)::text AS cnt, COALESCE(SUM(CASE WHEN payment_status='PAID' THEN total_paise ELSE 0 END),0)::text AS rev FROM tour_bookings`
      ),
      db.query<{ cnt: string }>('SELECT COUNT(*)::text AS cnt FROM hotels WHERE is_active = TRUE'),
      db.query<{ cnt: string }>('SELECT COUNT(*)::text AS cnt FROM restaurants WHERE is_active = TRUE'),
      db.query<{ cnt: string }>('SELECT COUNT(*)::text AS cnt FROM tour_packages WHERE is_active = TRUE'),
      db.query<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM payment_transactions WHERE status = 'CREATED'`),
      db.query<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM refunds WHERE status = 'PENDING'`),
      db.query<{ result: string; cnt: string }>(
        'SELECT result, COUNT(*)::text AS cnt FROM qr_verifications GROUP BY result'
      ),
      db.query<{ total: string }>('SELECT COALESCE(SUM(balance_paise),0)::text AS total FROM wallets'),
      db.query<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM support_tickets WHERE status IN ('OPEN','IN_PROGRESS')`),
    ]);

    const totalRevenuePaise = Number(hotelBookingsRes.rows[0].rev) + Number(tourBookingsRes.rows[0].rev);
    res.json({
      stats: {
        totalUsers: Number(usersCnt.rows[0].cnt),
        totalBookings: Number(hotelBookingsRes.rows[0].cnt) + Number(tourBookingsRes.rows[0].cnt),
        totalRevenuePaise,
        activeHotels: Number(hotelsCnt.rows[0].cnt),
        activeRestaurants: Number(restCnt.rows[0].cnt),
        activeTours: Number(toursCnt.rows[0].cnt),
        pendingPayments: Number(pendingPayRes.rows[0].cnt),
        pendingRefunds: Number(refundsRes.rows[0].cnt),
        totalWalletBalancePaise: Number(walletsRes.rows[0].total),
        openTickets: Number(ticketsRes.rows[0].cnt),
        qrVerificationStats: qrStatsRes.rows.map((r) => ({ result: r.result, count: Number(r.cnt) })),
      },
    });
  } catch (err) {
    next(err);
  }
});

adminRouter.get('/users', requireRole('SUPER_ADMIN'), async (_req, res, next) => {
  try {
    const rows = await db.query(
      `SELECT u.id, u.email, u.full_name, u.phone, u.is_active, u.email_verified,
              u.failed_login_attempts, u.last_login_at, u.created_at,
              r.name AS role, COALESCE(w.balance_paise, 0) AS wallet_balance_paise
       FROM users u
       JOIN roles r ON r.id = u.role_id
       LEFT JOIN wallets w ON w.user_id = u.id
       ORDER BY u.created_at DESC`
    );
    res.json({ users: rows.rows });
  } catch (err) {
    next(err);
  }
});

adminRouter.patch(
  '/users/:id/status',
  requireRole('SUPER_ADMIN'),
  validateBody(z.object({ isActive: z.boolean() })),
  async (req, res, next) => {
    try {
      const uid = assertUuid(String(req.params.id));
      await db.query('UPDATE users SET is_active = $1, updated_at = NOW() WHERE id = $2', [req.body.isActive, uid]);
      if (!req.body.isActive) {
        await db.query('UPDATE user_sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL', [uid]);
      }
      await logAudit({
        userId: req.user!.id,
        action: 'ADMIN_USER_STATUS_CHANGED',
        entityType: 'USER',
        entityId: uid,
        status: 'SUCCESS',
        ...reqMeta(req),
        metadata: { isActive: req.body.isActive },
      });
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  }
);

adminRouter.get('/bookings', requireRole(...anyAdmin), async (_req, res, next) => {
  try {
    const [hotels, tours, reservations] = await Promise.all([
      db.query(
        `SELECT hb.*, u.full_name AS customer_name, u.email AS customer_email, h.name AS hotel_name, hr.room_type
         FROM hotel_bookings hb
         JOIN users u ON u.id = hb.user_id
         JOIN hotels h ON h.id = hb.hotel_id
         JOIN hotel_rooms hr ON hr.id = hb.room_id
         ORDER BY hb.created_at DESC LIMIT 50`
      ),
      db.query(
        `SELECT tb.*, u.full_name AS customer_name, t.title AS tour_title
         FROM tour_bookings tb
         JOIN users u ON u.id = tb.user_id
         JOIN tour_packages t ON t.id = tb.tour_package_id
         ORDER BY tb.created_at DESC LIMIT 50`
      ),
      db.query(
        `SELECT rr.*, u.full_name AS customer_name, r.name AS restaurant_name
         FROM restaurant_reservations rr
         JOIN users u ON u.id = rr.user_id
         JOIN restaurants r ON r.id = rr.restaurant_id
         ORDER BY rr.created_at DESC LIMIT 50`
      ),
    ]);
    res.json({ hotelBookings: hotels.rows, tourBookings: tours.rows, reservations: reservations.rows });
  } catch (err) {
    next(err);
  }
});

adminRouter.get('/wallet-ledger', requireRole('SUPER_ADMIN'), async (_req, res, next) => {
  try {
    const rows = await db.query(
      `SELECT wt.*, u.email AS user_email
       FROM wallet_transactions wt
       LEFT JOIN wallets w ON w.id = wt.wallet_id
       LEFT JOIN users u ON u.id = w.user_id
       ORDER BY wt.created_at DESC
       LIMIT 100`
    );
    const refunds = await db.query(
      `SELECT rf.*, u.email AS user_email
       FROM refunds rf JOIN users u ON u.id = rf.user_id
       ORDER BY rf.created_at DESC LIMIT 50`
    );
    res.json({ ledger: rows.rows, refunds: refunds.rows });
  } catch (err) {
    next(err);
  }
});

adminRouter.get('/audit-logs', requireRole('SUPER_ADMIN'), async (req, res, next) => {
  try {
    const action = String(req.query.action || '').trim();
    const params: unknown[] = [];
    let where = '';
    if (action) {
      params.push(`%${action}%`);
      where = `WHERE a.action ILIKE $1`;
    }
    const rows = await db.query(
      `SELECT a.*, u.email AS actor_email, u.full_name AS actor_name
       FROM audit_logs a
       LEFT JOIN users u ON u.id = a.user_id
       ${where}
       ORDER BY a.created_at DESC
       LIMIT 150`,
      params
    );
    res.json({ logs: rows.rows });
  } catch (err) {
    next(err);
  }
});

adminRouter.get('/audit-logs/verify', requireRole('SUPER_ADMIN'), async (_req, res, next) => {
  try {
    const result = await verifyAuditChain();
    res.json(result);
  } catch (err) {
    next(err);
  }
});

adminRouter.get('/tickets', requireRole('SUPER_ADMIN'), async (_req, res, next) => {
  try {
    const rows = await db.query(
      `SELECT t.*, u.email AS user_email, u.full_name AS user_name
       FROM support_tickets t JOIN users u ON u.id = t.user_id
       ORDER BY t.created_at DESC LIMIT 50`
    );
    res.json({ tickets: rows.rows });
  } catch (err) {
    next(err);
  }
});

adminRouter.patch(
  '/tickets/:id',
  requireRole('SUPER_ADMIN'),
  validateBody(z.object({ status: z.enum(['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED']), adminReply: z.string().max(1500).optional() })),
  async (req, res, next) => {
    try {
      const id = assertUuid(String(req.params.id));
      await db.query(
        `UPDATE support_tickets SET status = $1, admin_reply = COALESCE($2, admin_reply), updated_at = NOW() WHERE id = $3`,
        [req.body.status, req.body.adminReply ?? null, id]
      );
      const updated = await db.query('SELECT * FROM support_tickets WHERE id = $1', [id]);
      res.json({ ticket: updated.rows[0] });
    } catch (err) {
      next(err);
    }
  }
);
