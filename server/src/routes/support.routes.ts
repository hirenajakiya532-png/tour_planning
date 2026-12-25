import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/client.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { generateCode } from '../utils/crypto.js';

export const supportRouter = Router();

supportRouter.get('/my', requireAuth, async (req, res, next) => {
  try {
    const rows = await db.query(
      'SELECT * FROM support_tickets WHERE user_id = $1 ORDER BY created_at DESC',
      [req.user!.id]
    );
    res.json({ tickets: rows.rows });
  } catch (err) {
    next(err);
  }
});

supportRouter.post(
  '/',
  requireAuth,
  validateBody(
    z.object({
      subject: z.string().trim().min(4).max(180),
      category: z.enum(['BOOKING', 'PAYMENT', 'WALLET', 'PASS', 'TECHNICAL', 'OTHER']),
      message: z.string().trim().min(10).max(2000),
    })
  ),
  async (req, res, next) => {
    try {
      const { subject, category, message } = req.body;
      const id = crypto.randomUUID();
      await db.query(
        `INSERT INTO support_tickets (id, ticket_code, user_id, subject, category, message)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [id, generateCode('SUP'), req.user!.id, subject, category, message]
      );
      const inserted = await db.query('SELECT * FROM support_tickets WHERE id = $1', [id]);
      res.status(201).json({ ticket: inserted.rows[0] });
    } catch (err) {
      next(err);
    }
  }
);
