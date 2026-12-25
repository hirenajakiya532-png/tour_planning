import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/client.js';
import { requireAuth } from '../middleware/auth.js';
import { assertUuid, validateBody } from '../middleware/validate.js';
import { ForbiddenError, NotFoundError } from '../utils/errors.js';
import { logAudit, reqMeta } from '../services/audit.service.js';

export const reviewsRouter = Router();

type TargetType = 'DESTINATION' | 'HOTEL' | 'RESTAURANT' | 'TOUR';

const TARGET_TABLES: Record<TargetType, string> = {
  DESTINATION: 'destinations',
  HOTEL: 'hotels',
  RESTAURANT: 'restaurants',
  TOUR: 'tour_packages',
};

const targetTypeSchema = z.enum(['DESTINATION', 'HOTEL', 'RESTAURANT', 'TOUR']);

async function recomputeTargetRating(targetType: TargetType, targetId: string) {
  const agg = await db.query<{ avg_rating: string | number | null; cnt: string | number }>(
    `SELECT AVG(rating) AS avg_rating, COUNT(*) AS cnt
     FROM reviews
     WHERE target_type = $1 AND target_id = $2`,
    [targetType, targetId]
  );
  const reviewCount = Number(agg.rows[0]?.cnt ?? 0);
  const rawAvg = agg.rows[0]?.avg_rating;
  const avgRating = reviewCount > 0 && rawAvg !== null ? Math.round(Number(rawAvg) * 10) / 10 : 0;

  const table = TARGET_TABLES[targetType];
  await db.query(`UPDATE ${table} SET rating = $1, review_count = $2 WHERE id = $3`, [
    avgRating,
    reviewCount,
    targetId,
  ]);
  return { averageRating: avgRating, reviewCount };
}

reviewsRouter.get('/featured', async (_req, res, next) => {
  try {
    const rows = await db.query(
      `SELECT r.id, r.target_type, r.target_id, r.rating, r.title, r.comment, r.created_at,
              u.full_name AS author_name
       FROM reviews r JOIN users u ON u.id = r.user_id
       ORDER BY r.created_at DESC, r.rating DESC
       LIMIT 6`
    );
    res.json({ reviews: rows.rows });
  } catch (err) {
    next(err);
  }
});

reviewsRouter.get('/my', requireAuth, async (req, res, next) => {
  try {
    const rows = await db.query(
      `SELECT r.*,
              COALESCE(h.name, rest.name, t.title, d.name, 'Listing') AS target_name
       FROM reviews r
       LEFT JOIN hotels h ON r.target_type = 'HOTEL' AND h.id = r.target_id
       LEFT JOIN restaurants rest ON r.target_type = 'RESTAURANT' AND rest.id = r.target_id
       LEFT JOIN tour_packages t ON r.target_type = 'TOUR' AND t.id = r.target_id
       LEFT JOIN destinations d ON r.target_type = 'DESTINATION' AND d.id = r.target_id
       WHERE r.user_id = $1
       ORDER BY r.created_at DESC`,
      [req.user!.id]
    );
    res.json({ reviews: rows.rows });
  } catch (err) {
    next(err);
  }
});

reviewsRouter.get('/', async (req, res, next) => {
  try {
    const parsedType = targetTypeSchema.safeParse(String(req.query.targetType || '').toUpperCase());
    if (!parsedType.success) {
      return res.status(400).json({ error: 'targetType must be HOTEL, RESTAURANT, TOUR, or DESTINATION' });
    }
    const targetId = assertUuid(String(req.query.targetId || ''));
    const targetType = parsedType.data;

    const rows = await db.query(
      `SELECT r.id, r.user_id, r.target_type, r.target_id, r.rating, r.title, r.comment, r.created_at,
              u.full_name AS author_name
       FROM reviews r JOIN users u ON u.id = r.user_id
       WHERE r.target_type = $1 AND r.target_id = $2
       ORDER BY r.created_at DESC`,
      [targetType, targetId]
    );

    const count = rows.rows.length;
    const avg =
      count > 0
        ? Math.round((rows.rows.reduce((sum, row) => sum + Number(row.rating), 0) / count) * 10) / 10
        : 0;

    // Never expose raw reviewer user_id UUIDs in public responses
    const safeReviews = rows.rows.map(({ user_id, ...rest }) => ({
      ...rest,
      is_owner: Boolean(req.user && (req.user.id === user_id || req.user.role === 'SUPER_ADMIN')),
    }));

    res.json({
      reviews: safeReviews,
      stats: { averageRating: avg, reviewCount: count },
    });
  } catch (err) {
    next(err);
  }
});

reviewsRouter.post(
  '/',
  requireAuth,
  validateBody(
    z.object({
      targetType: targetTypeSchema,
      targetId: z.string().uuid(),
      rating: z.number().int().min(1).max(5),
      title: z.string().trim().min(3, 'Title must be at least 3 characters').max(140),
      comment: z.string().trim().min(8, 'Review comment must be at least 8 characters').max(1000),
    })
  ),
  async (req, res, next) => {
    try {
      const { targetType, targetId, rating, title, comment } = req.body as {
        targetType: TargetType;
        targetId: string;
        rating: number;
        title: string;
        comment: string;
      };
      const table = TARGET_TABLES[targetType];
      const targetExists = await db.query(`SELECT id FROM ${table} WHERE id = $1`, [targetId]);
      if (targetExists.rowCount === 0) {
        throw new NotFoundError(`${targetType} listing not found.`);
      }

      const id = crypto.randomUUID();
      await db.query(
        `INSERT INTO reviews (id, user_id, target_type, target_id, rating, title, comment)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [id, req.user!.id, targetType, targetId, rating, title, comment]
      );

      const stats = await recomputeTargetRating(targetType, targetId);
      const inserted = await db.query(
        `SELECT r.*, u.full_name AS author_name
         FROM reviews r JOIN users u ON u.id = r.user_id
         WHERE r.id = $1`,
        [id]
      );

      const meta = reqMeta(req);
      await logAudit({
        userId: req.user!.id,
        action: 'REVIEW_CREATED',
        entityType: targetType,
        entityId: targetId,
        status: 'SUCCESS',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: { reviewId: id, targetType, targetId, rating },
      });

      res.status(201).json({ review: inserted.rows[0], stats });
    } catch (err) {
      next(err);
    }
  }
);

reviewsRouter.delete('/:id', requireAuth, async (req, res, next) => {
  try {
    const id = assertUuid(String(req.params.id));
    const existing = await db.query<{ user_id: string; target_type: TargetType; target_id: string }>(
      'SELECT user_id, target_type, target_id FROM reviews WHERE id = $1',
      [id]
    );
    if (existing.rowCount === 0) throw new NotFoundError('Review not found.');

    const row = existing.rows[0];
    if (row.user_id !== req.user!.id && req.user!.role !== 'SUPER_ADMIN') {
      throw new ForbiddenError('You can only delete your own review.');
    }

    await db.query('DELETE FROM reviews WHERE id = $1', [id]);
    const stats = await recomputeTargetRating(row.target_type, row.target_id);
    res.json({ ok: true, stats });
  } catch (err) {
    next(err);
  }
});
