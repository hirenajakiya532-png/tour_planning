import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/client.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';

export const reviewsRouter = Router();

reviewsRouter.get('/featured', async (_req, res, next) => {
  try {
    const rows = await db.query(
      `SELECT r.*, u.full_name AS author_name
       FROM reviews r JOIN users u ON u.id = r.user_id
       ORDER BY r.rating DESC, r.created_at DESC
       LIMIT 6`
    );
    res.json({ reviews: rows.rows });
  } catch (err) {
    next(err);
  }
});

reviewsRouter.post(
  '/',
  requireAuth,
  validateBody(
    z.object({
      targetType: z.enum(['DESTINATION', 'HOTEL', 'RESTAURANT', 'TOUR']),
      targetId: z.string().uuid(),
      rating: z.number().int().min(1).max(5),
      title: z.string().trim().min(3).max(140),
      comment: z.string().trim().min(8).max(1000),
    })
  ),
  async (req, res, next) => {
    try {
      const { targetType, targetId, rating, title, comment } = req.body;
      const id = crypto.randomUUID();
      await db.query(
        `INSERT INTO reviews (id, user_id, target_type, target_id, rating, title, comment)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [id, req.user!.id, targetType, targetId, rating, title, comment]
      );
      const inserted = await db.query('SELECT * FROM reviews WHERE id = $1', [id]);
      res.status(201).json({ review: inserted.rows[0] });
    } catch (err) {
      next(err);
    }
  }
);
