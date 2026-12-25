import { Router } from 'express';
import { z } from 'zod';
import QRCode from 'qrcode';
import { db, withTransaction } from '../db/client.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { debitWalletTx } from '../services/wallet.service.js';
import { createEntryPassTx, verifyAndOptionallyConsumeQrTx } from '../services/pass.service.js';
import { logAudit, reqMeta } from '../services/audit.service.js';
import { NotFoundError } from '../utils/errors.js';

export const passesRouter = Router();

const purchasePassSchema = z.object({
  passType: z.enum(['TOURIST_ENTRY', 'ATTRACTION_ENTRY', 'TOUR_PACKAGE', 'EVENT_ENTRY']),
  title: z.string().trim().min(3).max(180),
  locationName: z.string().trim().min(2).max(180),
  validFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  validDays: z.number().int().min(1).max(30).default(1),
  attractionId: z.string().uuid().optional(),
  idempotencyKey: z.string().min(8).max(120).optional(),
});

// Server-authoritative pass pricing (never trust prices from frontend)
const BASE_PASS_PRICES_PAISE: Record<string, number> = {
  TOURIST_ENTRY: 49900,
  ATTRACTION_ENTRY: 35000,
  TOUR_PACKAGE: 149900,
  EVENT_ENTRY: 79900,
};

passesRouter.get('/my', requireAuth, async (req, res, next) => {
  try {
    const [entryRes, stayRes] = await Promise.all([
      db.query('SELECT * FROM entry_passes WHERE user_id = $1 ORDER BY created_at DESC', [req.user!.id]),
      db.query('SELECT * FROM stay_passes WHERE user_id = $1 ORDER BY created_at DESC', [req.user!.id]),
    ]);
    res.json({ entryPasses: entryRes.rows, stayPasses: stayRes.rows });
  } catch (err) {
    next(err);
  }
});

passesRouter.get('/qr/:passCode', requireAuth, async (req, res, next) => {
  try {
    const code = String(req.params.passCode);
    const isStaff = ['SUPER_ADMIN', 'HOTEL_ADMIN', 'TOUR_OPERATOR'].includes(req.user!.role);

    const table = code.startsWith('SP-') ? 'stay_passes' : 'entry_passes';
    const found = await db.query<{ user_id: string; qr_payload: string }>(
      `SELECT user_id, qr_payload FROM ${table} WHERE pass_code = $1`,
      [code]
    );
    if (found.rowCount === 0) throw new NotFoundError('Pass not found.');
    if (found.rows[0].user_id !== req.user!.id && !isStaff) {
      throw new NotFoundError('Pass not found.');
    }

    const dataUrl = await QRCode.toDataURL(found.rows[0].qr_payload, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 300,
      color: { dark: '#0B1F3A', light: '#FFFFFF' },
    });
    res.json({ passCode: code, qrPayload: found.rows[0].qr_payload, dataUrl });
  } catch (err) {
    next(err);
  }
});

passesRouter.post('/purchase', requireAuth, validateBody(purchasePassSchema), async (req, res, next) => {
  try {
    const { passType, title, locationName, validFrom, validDays, attractionId, idempotencyKey } = req.body;
    const meta = reqMeta(req);

    const out = await withTransaction(async (tx) => {
      let pricePaise = BASE_PASS_PRICES_PAISE[passType] * validDays;
      if (attractionId) {
        const aRes = await tx.query<{ entry_fee_paise: number }>(
          'SELECT entry_fee_paise FROM attractions WHERE id = $1',
          [attractionId]
        );
        if (aRes.rowCount > 0 && Number(aRes.rows[0].entry_fee_paise) > 0) {
          pricePaise = Number(aRes.rows[0].entry_fee_paise);
        }
      }

      const walletRes = await debitWalletTx(tx, {
        userId: req.user!.id,
        amountPaise: pricePaise,
        category: 'PASS_PURCHASE',
        referenceType: 'ENTRY_PASS',
        description: `Digital ${passType.replace('_', ' ')}: ${title}`,
        idempotencyKey: idempotencyKey ? `ep:${idempotencyKey}` : undefined,
      });

      const fromIso = new Date(`${validFrom}T00:00:00Z`).toISOString();
      const untilIso = new Date(new Date(`${validFrom}T23:59:59Z`).getTime() + (validDays - 1) * 86400_000).toISOString();

      const pass = await createEntryPassTx(tx, {
        userId: req.user!.id,
        passType,
        referenceType: attractionId ? 'ATTRACTION' : undefined,
        referenceId: attractionId,
        holderName: req.user!.fullName,
        title,
        locationName,
        validFrom: fromIso,
        validUntil: untilIso,
        pricePaise,
      });

      await logAudit(
        {
          userId: req.user!.id,
          action: 'ENTRY_PASS_GENERATED',
          entityType: 'ENTRY_PASS',
          entityId: (pass as { id: string }).id,
          status: 'SUCCESS',
          ...meta,
          metadata: { passCode: (pass as { pass_code: string }).pass_code, pricePaise },
        },
        tx
      );

      return { pass, newBalancePaise: walletRes.balancePaise };
    });

    res.status(201).json(out);
  } catch (err) {
    next(err);
  }
});

passesRouter.post(
  '/verify',
  requireRole('SUPER_ADMIN', 'HOTEL_ADMIN', 'TOUR_OPERATOR'),
  validateBody(z.object({ qrPayload: z.string().min(10) })),
  async (req, res, next) => {
    try {
      const meta = reqMeta(req);
      const out = await withTransaction((tx) =>
        verifyAndOptionallyConsumeQrTx(tx, {
          qrPayload: req.body.qrPayload,
          staffUserId: req.user!.id,
          action: 'VERIFY',
        })
      );
      await logAudit({
        userId: req.user!.id,
        action: 'QR_PASS_VERIFIED',
        entityType: 'QR_VERIFICATION',
        status: out.valid ? 'SUCCESS' : 'FAILURE',
        ...meta,
        metadata: { result: out.result },
      });
      res.json(out);
    } catch (err) {
      next(err);
    }
  }
);
