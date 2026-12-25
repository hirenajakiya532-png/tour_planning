import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/client.js';
import { requireAuth } from '../middleware/auth.js';
import { assertUuid, validateBody } from '../middleware/validate.js';
import { getFirebaseStatus, sendFirebaseNotification } from '../services/firebase.service.js';

export const notificationsRouter = Router();

notificationsRouter.get('/status', (_req, res) => {
  res.json(getFirebaseStatus());
});

notificationsRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const rows = await db.query(
      'SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 40',
      [req.user!.id]
    );
    res.json({ notifications: rows.rows, firebase: getFirebaseStatus() });
  } catch (err) {
    next(err);
  }
});

notificationsRouter.post(
  '/register-token',
  requireAuth,
  validateBody(z.object({ fcmToken: z.string().min(20).max(255), deviceLabel: z.string().max(120).optional() })),
  async (req, res, next) => {
    try {
      const { fcmToken, deviceLabel } = req.body;
      await db.query(
        `INSERT INTO firebase_fcm_tokens (id, user_id, fcm_token, device_label)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (fcm_token) DO NOTHING`,
        [crypto.randomUUID(), req.user!.id, fcmToken, deviceLabel || 'Web Browser']
      );
      res.status(201).json({ ok: true, firebase: getFirebaseStatus() });
    } catch (err) {
      next(err);
    }
  }
);

notificationsRouter.post('/test-push', requireAuth, async (req, res, next) => {
  try {
    const id = crypto.randomUUID();
    const title = 'TOURIFY Test Alert';
    const message = 'Hybrid notification pipeline active (MySQL + Firebase FCM / SSE).';
    const pushRes = await sendFirebaseNotification({
      userId: req.user!.id,
      title,
      body: message,
      category: 'SYSTEM',
    });

    await db.query(
      `INSERT INTO notifications (id, user_id, category, title, message, firebase_message_id, metadata)
       VALUES ($1,$2,'SYSTEM',$3,$4,$5,$6::jsonb)`,
      [id, req.user!.id, title, message, pushRes.firebaseMessageId, JSON.stringify({ mode: pushRes.mode })]
    );

    res.json({ ok: true, delivery: pushRes });
  } catch (err) {
    next(err);
  }
});

notificationsRouter.post('/:id/read', requireAuth, async (req, res, next) => {
  try {
    const id = assertUuid(String(req.params.id));
    await db.query('UPDATE notifications SET is_read = TRUE WHERE id = $1 AND user_id = $2', [id, req.user!.id]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
