import { Router } from 'express';
import { z } from 'zod';
import { db, withTransaction } from '../db/client.js';
import { requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { verifyAndOptionallyConsumeQrTx } from '../services/pass.service.js';
import { logAudit, reqMeta } from '../services/audit.service.js';

export const checkinRouter = Router();

const staffRoles = ['SUPER_ADMIN', 'HOTEL_ADMIN', 'TOUR_OPERATOR'];

const actionSchema = z.object({
  qrPayload: z.string().min(10),
  action: z.enum(['VERIFY', 'CHECK_IN', 'CHECK_OUT']),
  notes: z.string().max(400).optional(),
});

checkinRouter.post('/scan', requireRole(...staffRoles), validateBody(actionSchema), async (req, res, next) => {
  try {
    const meta = reqMeta(req);
    const out = await withTransaction((tx) =>
      verifyAndOptionallyConsumeQrTx(tx, {
        qrPayload: req.body.qrPayload,
        staffUserId: req.user!.id,
        staffRole: req.user!.role,
        action: req.body.action,
        notes: req.body.notes,
      })
    );

    await logAudit({
      userId: req.user!.id,
      action: `QR_${req.body.action}`,
      entityType: 'CHECKIN_CHECKOUT',
      status: out.valid ? 'SUCCESS' : 'FAILURE',
      ...meta,
      metadata: { result: out.result, message: out.message },
    });

    res.json(out);
  } catch (err) {
    next(err);
  }
});

checkinRouter.get('/logs', requireRole(...staffRoles), async (_req, res, next) => {
  try {
    const [logsRes, verifRes, activePassesRes] = await Promise.all([
      db.query(
        `SELECT l.*, u.full_name AS staff_name
         FROM checkin_checkout_logs l
         JOIN users u ON u.id = l.staff_user_id
         ORDER BY l.event_time DESC
         LIMIT 50`
      ),
      db.query(
        `SELECT q.*, u.full_name AS staff_name
         FROM qr_verifications q
         JOIN users u ON u.id = q.verified_by_id
         ORDER BY q.verified_at DESC
         LIMIT 50`
      ),
      db.query(
        `SELECT pass_code, holder_name, hotel_name AS title, stay_status AS status, qr_payload, 'STAY' AS kind
         FROM stay_passes WHERE stay_status IN ('RESERVED','CHECKED_IN')
         UNION ALL
         SELECT pass_code, holder_name, title, status, qr_payload, 'ENTRY' AS kind
         FROM entry_passes WHERE status = 'ACTIVE'
         LIMIT 20`
      ),
    ]);

    res.json({
      checkinLogs: logsRes.rows,
      verifications: verifRes.rows,
      sampleActivePasses: activePassesRes.rows,
    });
  } catch (err) {
    next(err);
  }
});
