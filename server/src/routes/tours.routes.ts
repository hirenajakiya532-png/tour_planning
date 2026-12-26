import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { db, withTransaction } from '../db/client.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { assertUuid, validateBody } from '../middleware/validate.js';
import { generateCode } from '../utils/crypto.js';
import { ConflictError, ForbiddenError, NotFoundError } from '../utils/errors.js';
import { creditWalletTx, debitWalletTx, ensureWallet, SYSTEM_ACCOUNTS } from '../services/wallet.service.js';
import { createEntryPassTx } from '../services/pass.service.js';
import { logAudit, reqMeta } from '../services/audit.service.js';
import { sendFirebaseNotification } from '../services/firebase.service.js';
import { realtime } from '../services/realtime.service.js';
import { safeImageUrlSchema } from '../utils/imageUrl.js';
import { recommendPhotos } from '../services/photoRecommend.service.js';

export const toursRouter = Router();

const GST_RATE = 0.05; // 5% GST on tour packages

const bookTourSchema = z.object({
  tourPackageId: z.string().uuid(),
  travelDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  travelers: z.number().int().min(1).max(20),
  idempotencyKey: z.string().min(8).max(120).optional(),
});

toursRouter.get('/', async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim();
    const trending = req.query.trending === 'true';
    const params: unknown[] = [];
    const clauses = ['t.is_active = TRUE'];

    if (q) {
      params.push(`%${q}%`);
      clauses.push(`(t.title ILIKE $${params.length} OR t.summary ILIKE $${params.length} OR d.name ILIKE $${params.length})`);
    }
    if (trending) clauses.push('t.is_trending = TRUE');

    const rows = await db.query(
      `SELECT t.*, d.name AS destination_name, d.city, d.slug AS destination_slug
       FROM tour_packages t JOIN destinations d ON d.id = t.destination_id
       WHERE ${clauses.join(' AND ')}
       ORDER BY t.is_trending DESC, t.created_at DESC, t.rating DESC`,
      params
    );
    const safeTours = rows.rows.map(({ operator_id: _oid, ...rest }) => rest);
    res.json({ tours: safeTours });
  } catch (err) {
    next(err);
  }
});

const createTourSchema = z.object({
  destinationSlug: z.string().min(2).max(100).optional(),
  destinationName: z.string().trim().min(2).max(140).optional(),
  title: z.string().trim().min(4).max(180),
  summary: z.string().trim().min(10).max(1200),
  durationDays: z.number().int().min(1).max(30),
  priceInr: z.number().min(100).max(500_000),
  maxGroupSize: z.number().int().min(1).max(100).default(15),
  transportInfo: z.string().trim().min(3).max(160),
  highlights: z.array(z.string().trim().min(1).max(80)).max(12).optional().default([]),
  inclusions: z.array(z.string().trim().min(1).max(80)).max(12).optional().default([]),
  imageUrl: safeImageUrlSchema.optional(),
  autoPickPhoto: z.boolean().optional().default(true),
  region: z.string().trim().max(120).optional().default(''),
  photoAttribution: z.string().trim().max(240).optional().default(''),
  isTrending: z.boolean().optional().default(true),
});

toursRouter.post('/', requireRole('TOUR_OPERATOR', 'SUPER_ADMIN'), validateBody(createTourSchema), async (req, res, next) => {
  try {
    const b = req.body;
    const meta = reqMeta(req);
    const desiredName = (b.destinationName || b.destinationSlug || '').trim();
    if (!desiredName) {
      throw new NotFoundError('Please enter a destination name.');
    }

    // Safe location-accurate image resolution: never fall back to unrelated stock mountain images!
    let resolvedImageUrl = (b.imageUrl || '').trim();
    let resolvedAttribution = b.photoAttribution || '';
    let resolvedMatchConfidence: string | null = null;
    if (!resolvedImageUrl && b.autoPickPhoto !== false) {
      const rec = await recommendPhotos({
        title: b.title,
        location: desiredName,
        region: b.region,
        description: b.summary,
        kind: 'tour',
        limit: 3,
      });
      if (rec.photos.length > 0) {
        resolvedImageUrl = rec.photos[0].imageUrl;
        resolvedAttribution = rec.photos[0].attribution;
        resolvedMatchConfidence = rec.photos[0].confidence;
      }
    }

    // Match existing destination by slug, name, or city; otherwise auto-create so ANY typed name works!
    let destId: string;
    const destRes = b.destinationSlug
      ? await db.query<{ id: string }>('SELECT id FROM destinations WHERE slug = $1', [b.destinationSlug])
      : await db.query<{ id: string }>(
          'SELECT id FROM destinations WHERE name ILIKE $1 OR city ILIKE $1 OR slug ILIKE $1 LIMIT 1',
          [desiredName]
        );

    if (destRes.rowCount > 0) {
      destId = destRes.rows[0].id;
    } else {
      destId = crypto.randomUUID();
      const destSlug = `${desiredName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${destId.slice(0, 5)}`;
      await db.query(
        `INSERT INTO destinations
         (id, slug, name, city, state, country, category, description, best_season, avg_budget_inr, rating, review_count, latitude, longitude, image_url, is_popular, data_source)
         VALUES ($1,$2,$3,$4,$5,'India','Tour',$6,'All Year',$7,4.6,0,22.9734,78.6569,$8,FALSE,'PARTNER_CREATED')`,
        [
          destId,
          destSlug,
          desiredName,
          desiredName,
          b.region || 'India',
          `Tours & travel experiences in ${desiredName}.`,
          Math.max(1000, Math.round(b.priceInr)),
          resolvedImageUrl,
        ]
      );
    }

    const id = crypto.randomUUID();
    const slug = `${b.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${id.slice(0, 6)}`;
    const pricePaise = Math.round(b.priceInr * 100);

    await db.query(
      `INSERT INTO tour_packages
       (id, destination_id, operator_id, slug, title, summary, duration_days, price_paise, max_group_size, highlights, inclusions, transport_info, image_url, rating, review_count, is_trending, is_active)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11::jsonb,$12,$13,4.8,0,$14,TRUE)`,
      [
        id,
        destId,
        req.user!.id,
        slug,
        b.title,
        b.summary,
        b.durationDays,
        pricePaise,
        b.maxGroupSize,
        JSON.stringify(b.highlights),
        JSON.stringify(b.inclusions),
        b.transportInfo,
        resolvedImageUrl,
        b.isTrending,
      ]
    );

    const created = await db.query(
      `SELECT t.*, d.name AS destination_name, d.city, d.slug AS destination_slug
       FROM tour_packages t JOIN destinations d ON d.id = t.destination_id
       WHERE t.id = $1`,
      [id]
    );

    await logAudit({
      userId: req.user!.id,
      action: 'TOUR_PACKAGE_CREATED',
      entityType: 'TOUR_PACKAGE',
      entityId: id,
      status: 'SUCCESS',
      ...meta,
      metadata: {
        title: b.title,
        destination: desiredName,
        pricePaise,
        durationDays: b.durationDays,
        photoMatchConfidence: resolvedMatchConfidence,
        photoAttribution: resolvedAttribution || null,
      },
    });

    res.status(201).json({ tour: created.rows[0] });
  } catch (err) {
    next(err);
  }
});

/**
 * Send notification ONLY to clients who booked this Tour Operator's specific tour.
 */
toursRouter.post(
  '/operator/notify-clients',
  requireRole('TOUR_OPERATOR', 'SUPER_ADMIN'),
  validateBody(
    z.object({
      tourPackageId: z.string().uuid(),
      title: z.string().trim().min(3).max(120),
      message: z.string().trim().min(5).max(800),
      clientUserId: z.string().uuid().optional(),
    })
  ),
  async (req, res, next) => {
    try {
      const { tourPackageId, title, message, clientUserId } = req.body;
      const tRes = await db.query<{ id: string; title: string; operator_id: string | null }>(
        'SELECT id, title, operator_id FROM tour_packages WHERE id = $1',
        [tourPackageId]
      );
      if (tRes.rowCount === 0) throw new NotFoundError('Tour package not found.');
      const tour = tRes.rows[0];
      if (req.user!.role !== 'SUPER_ADMIN' && tour.operator_id !== req.user!.id) {
        throw new ForbiddenError('You can only notify clients who booked your own tour.');
      }

      const clientsRes = clientUserId
        ? await db.query<{ user_id: string }>(
            'SELECT DISTINCT user_id FROM tour_bookings WHERE tour_package_id = $1 AND user_id = $2',
            [tourPackageId, clientUserId]
          )
        : await db.query<{ user_id: string }>(
            'SELECT DISTINCT user_id FROM tour_bookings WHERE tour_package_id = $1',
            [tourPackageId]
          );

      if (clientsRes.rowCount === 0) {
        return res.status(404).json({
          error: {
            code: 'NO_CLIENTS',
            message: clientUserId
              ? 'Selected client has not booked this tour.'
              : 'No clients have booked this tour yet.',
          },
        });
      }

      const fullTitle = `[${tour.title}] ${title}`;
      for (const row of clientsRes.rows) {
        await db.query(
          `INSERT INTO notifications (id, user_id, category, title, message, metadata)
           VALUES ($1,$2,'TOUR_MESSAGE',$3,$4,$5::jsonb)`,
          [
            crypto.randomUUID(),
            row.user_id,
            fullTitle,
            message,
            JSON.stringify({ tourPackageId, tourTitle: tour.title, senderId: req.user!.id }),
          ]
        );
        realtime.sendToUser(row.user_id, 'wallet:updated', { description: fullTitle });
        sendFirebaseNotification({
          userId: row.user_id,
          title: fullTitle,
          body: message,
          category: 'TOUR_MESSAGE',
          data: { tourPackageId },
        }).catch(() => {});
      }

      await logAudit({
        userId: req.user!.id,
        action: 'TOUR_CLIENT_NOTIFICATION_SENT',
        entityType: 'TOUR_PACKAGE',
        entityId: tourPackageId,
        status: 'SUCCESS',
        ...reqMeta(req),
        metadata: { recipientCount: clientsRes.rows.length, singleClient: Boolean(clientUserId) },
      });

      res.json({ ok: true, notifiedCount: clientsRes.rows.length, tourTitle: tour.title });
    } catch (err) {
      next(err);
    }
  }
);

toursRouter.get('/operator/my-tours', requireRole('TOUR_OPERATOR', 'SUPER_ADMIN'), async (req, res, next) => {
  try {
    const isSuper = req.user!.role === 'SUPER_ADMIN';
    const [toursRes, requestsRes, destsRes, wallet] = await Promise.all([
      db.query(
        isSuper
          ? `SELECT t.*, d.name AS destination_name, d.city
             FROM tour_packages t JOIN destinations d ON d.id = t.destination_id
             ORDER BY t.created_at DESC`
          : `SELECT t.*, d.name AS destination_name, d.city
             FROM tour_packages t JOIN destinations d ON d.id = t.destination_id
             WHERE t.operator_id = $1
             ORDER BY t.created_at DESC`,
        isSuper ? [] : [req.user!.id]
      ),
      db.query(
        isSuper
          ? `SELECT tb.*, t.title AS tour_title, t.duration_days, t.transport_info,
                    u.full_name AS client_name, u.email AS client_email, u.phone AS client_phone,
                    ep.pass_code, ep.status AS pass_status, ep.qr_payload
             FROM tour_bookings tb
             JOIN tour_packages t ON t.id = tb.tour_package_id
             JOIN users u ON u.id = tb.user_id
             LEFT JOIN entry_passes ep ON ep.reference_type = 'TOUR_BOOKING' AND ep.reference_id = tb.id
             ORDER BY tb.created_at DESC LIMIT 100`
          : `SELECT tb.*, t.title AS tour_title, t.duration_days, t.transport_info,
                    u.full_name AS client_name, u.email AS client_email, u.phone AS client_phone,
                    ep.pass_code, ep.status AS pass_status, ep.qr_payload
             FROM tour_bookings tb
             JOIN tour_packages t ON t.id = tb.tour_package_id
             JOIN users u ON u.id = tb.user_id
             LEFT JOIN entry_passes ep ON ep.reference_type = 'TOUR_BOOKING' AND ep.reference_id = tb.id
             WHERE t.operator_id = $1
             ORDER BY tb.created_at DESC LIMIT 100`,
        isSuper ? [] : [req.user!.id]
      ),
      db.query('SELECT slug, name, city FROM destinations ORDER BY name ASC'),
      ensureWallet(req.user!.id),
    ]);

    res.json({
      tours: toursRes.rows,
      clientRequests: requestsRes.rows,
      destinations: destsRes.rows,
      walletBalancePaise: Number(wallet.balance_paise),
    });
  } catch (err) {
    next(err);
  }
});

toursRouter.get('/my-bookings', requireAuth, async (req, res, next) => {
  try {
    const rows = await db.query(
      `SELECT tb.*, t.title, t.summary, t.duration_days, t.transport_info, t.image_url,
              t.highlights, t.inclusions, d.city, d.name AS destination_name,
              ep.pass_code AS entry_pass_code, ep.status AS pass_status
       FROM tour_bookings tb
       JOIN tour_packages t ON t.id = tb.tour_package_id
       JOIN destinations d ON d.id = t.destination_id
       LEFT JOIN entry_passes ep ON ep.reference_type = 'TOUR_BOOKING' AND ep.reference_id = tb.id
       WHERE tb.user_id = $1
       ORDER BY tb.created_at DESC`,
      [req.user!.id]
    );
    res.json({ bookings: rows.rows });
  } catch (err) {
    next(err);
  }
});

// Public tour detail endpoint (placed AFTER static routes like /my-bookings and /operator/my-tours)
toursRouter.get('/:slug', async (req, res, next) => {
  try {
    const tRes = await db.query<{ id: string }>(
      `SELECT t.*, d.name AS destination_name, d.city, d.state, d.slug AS destination_slug
       FROM tour_packages t JOIN destinations d ON d.id = t.destination_id
       WHERE t.slug = $1 AND t.is_active = TRUE`,
      [req.params.slug]
    );
    if (tRes.rowCount === 0) throw new NotFoundError('Tour package not found.');
    const tourRow = tRes.rows[0] as Record<string, unknown>;
    const reviewsRes = await db.query(
      `SELECT r.id, r.target_type, r.target_id, r.rating, r.title, r.comment, r.created_at,
              u.full_name AS author_name
       FROM reviews r JOIN users u ON u.id = r.user_id
       WHERE r.target_type = 'TOUR' AND r.target_id = $1
       ORDER BY r.created_at DESC`,
      [tourRow.id]
    );
    const { operator_id: _oid, ...safeTour } = tourRow;
    res.json({ tour: safeTour, reviews: reviewsRes.rows });
  } catch (err) {
    next(err);
  }
});

toursRouter.post('/book', requireAuth, validateBody(bookTourSchema), async (req, res, next) => {
  try {
    const { tourPackageId, travelDate, travelers, idempotencyKey } = req.body;
    const meta = reqMeta(req);

    const out = await withTransaction(async (tx) => {
      const pkgRes = await tx.query<{
        id: string;
        title: string;
        price_paise: number;
        duration_days: number;
        max_group_size: number;
        destination_name: string;
      }>(
        `SELECT t.*, d.name AS destination_name
         FROM tour_packages t JOIN destinations d ON d.id = t.destination_id
         WHERE t.id = $1 AND t.is_active = TRUE
         FOR UPDATE`,
        [tourPackageId]
      );
      if (pkgRes.rowCount === 0) throw new NotFoundError('Tour package not found.');
      const pkg = pkgRes.rows[0];

      const bookedRes = await tx.query<{ cnt: string }>(
        `SELECT COALESCE(SUM(travelers), 0)::text AS cnt
         FROM tour_bookings
         WHERE tour_package_id = $1 AND travel_date = $2::date AND status = 'CONFIRMED'`,
        [tourPackageId, travelDate]
      );
      const remaining = Number(pkg.max_group_size) - Number(bookedRes.rows[0].cnt);
      if (travelers > remaining) {
        throw new ConflictError(`Only ${Math.max(0, remaining)} seat(s) left for ${travelDate}.`);
      }

      const subtotalPaise = Number(pkg.price_paise) * travelers;
      const taxPaise = Math.round(subtotalPaise * GST_RATE);
      const totalPaise = subtotalPaise + taxPaise;

      const bookingId = crypto.randomUUID();
      const bookingCode = generateCode('TBK');

      const walletRes = await debitWalletTx(tx, {
        userId: req.user!.id,
        amountPaise: totalPaise,
        category: 'TOUR_BOOKING',
        referenceType: 'TOUR_BOOKING',
        referenceId: bookingId,
        description: `Tour booking ${bookingCode}: ${pkg.title} (${travelers} travelers)`,
        idempotencyKey: idempotencyKey ? `tb:${idempotencyKey}` : undefined,
      });

      await tx.query(
        `INSERT INTO tour_bookings
         (id, booking_code, user_id, tour_package_id, travel_date, travelers, subtotal_paise, tax_paise, total_paise, status, payment_status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'CONFIRMED','PAID')`,
        [bookingId, bookingCode, req.user!.id, tourPackageId, travelDate, travelers, subtotalPaise, taxPaise, totalPaise]
      );
      const bookingRes = await tx.query('SELECT * FROM tour_bookings WHERE id = $1', [bookingId]);

      const validFrom = new Date(`${travelDate}T00:00:00Z`).toISOString();
      const validUntil = new Date(
        new Date(`${travelDate}T23:59:59Z`).getTime() + (Number(pkg.duration_days) - 1) * 86400_000
      ).toISOString();

      const entryPass = await createEntryPassTx(tx, {
        userId: req.user!.id,
        passType: 'TOUR_PACKAGE',
        referenceType: 'TOUR_BOOKING',
        referenceId: bookingId,
        holderName: req.user!.fullName,
        title: pkg.title,
        locationName: pkg.destination_name,
        validFrom,
        validUntil,
        pricePaise: totalPaise,
      });

      await logAudit(
        {
          userId: req.user!.id,
          action: 'TOUR_BOOKING_CREATED',
          entityType: 'TOUR_BOOKING',
          entityId: bookingId,
          status: 'SUCCESS',
          ...meta,
          metadata: { bookingCode, totalPaise, travelers },
        },
        tx
      );

      await tx.query(
        `INSERT INTO notifications (id, user_id, category, title, message, metadata)
         VALUES ($1,$2,'BOOKING',$3,$4,$5::jsonb)`,
        [
          crypto.randomUUID(),
          req.user!.id,
          `Tour Confirmed: ${bookingCode}`,
          `${pkg.title} on ${travelDate} for ${travelers} traveler(s). Your QR pass is ready.`,
          JSON.stringify({ bookingCode }),
        ]
      );

      return { booking: bookingRes.rows[0], entryPass, newBalancePaise: walletRes.balancePaise };
    });

    const tbRow = out.booking as { booking_code: string };
    sendFirebaseNotification({
      userId: req.user!.id,
      title: `Tour Confirmed: ${tbRow.booking_code}`,
      body: `Your tour on ${travelDate} is confirmed. Open Passes for your QR ticket.`,
      category: 'BOOKING',
      data: { bookingCode: tbRow.booking_code },
    }).catch(() => {});

    res.status(201).json(out);
  } catch (err) {
    next(err);
  }
});

toursRouter.post('/bookings/:id/cancel', requireAuth, async (req, res, next) => {
  try {
    const id = assertUuid(String(req.params.id));
    const meta = reqMeta(req);
    const out = await withTransaction(async (tx) => {
      const bRes = await tx.query<{
        id: string;
        booking_code: string;
        user_id: string;
        status: string;
        total_paise: number;
      }>('SELECT * FROM tour_bookings WHERE id = $1 FOR UPDATE', [id]);
      if (bRes.rowCount === 0) throw new NotFoundError('Tour booking not found.');
      const booking = bRes.rows[0];
      if (booking.user_id !== req.user!.id && req.user!.role !== 'SUPER_ADMIN') throw new ForbiddenError();
      if (booking.status !== 'CONFIRMED') throw new ConflictError(`Cannot cancel status ${booking.status}`);

      await tx.query(
        `UPDATE tour_bookings SET status = 'CANCELLED', payment_status = 'REFUNDED', cancelled_at = NOW() WHERE id = $1`,
        [id]
      );
      await tx.query(`UPDATE entry_passes SET status = 'REVOKED' WHERE reference_id = $1 AND reference_type = 'TOUR_BOOKING'`, [id]);

      const walletRes = await creditWalletTx(tx, {
        userId: booking.user_id,
        amountPaise: Number(booking.total_paise),
        sourceAccount: SYSTEM_ACCOUNTS.REFUND_POOL,
        category: 'BOOKING_REFUND',
        referenceType: 'TOUR_BOOKING',
        referenceId: id,
        description: `Refund for cancelled tour ${booking.booking_code}`,
        idempotencyKey: `refund:tb:${id}`,
      });

      await logAudit(
        {
          userId: req.user!.id,
          action: 'TOUR_BOOKING_CANCELLED',
          entityType: 'TOUR_BOOKING',
          entityId: id,
          status: 'SUCCESS',
          ...meta,
        },
        tx
      );
      return { ok: true, refundedPaise: Number(booking.total_paise), newBalancePaise: walletRes.balancePaise };
    });
    res.json(out);
  } catch (err) {
    next(err);
  }
});
