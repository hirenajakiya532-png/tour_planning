import { Router } from 'express';
import { z } from 'zod';
import QRCode from 'qrcode';
import { db, withTransaction } from '../db/client.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { debitWalletTx } from '../services/wallet.service.js';
import { createEntryPassTx, verifyAndOptionallyConsumeQrTx } from '../services/pass.service.js';
import { verifyQrSignature } from '../utils/crypto.js';
import { logAudit, reqMeta } from '../services/audit.service.js';
import { NotFoundError } from '../utils/errors.js';

export const passesRouter = Router();

/**
 * Public read-only verification endpoint opened when a user scans a QR pass
 * using Google Lens or a phone camera (https://<domain>/pass-verify?token=TFY1...).
 * Validates HMAC-SHA256 signature and returns safe hotel/pass details (no email/phone/PII secrets).
 */
passesRouter.get('/public-verify', async (req, res, next) => {
  try {
    const rawToken = String(req.query.token || '').trim();
    if (!rawToken) {
      return res.status(400).json({ valid: false, result: 'MISSING_TOKEN', message: 'No QR token provided.' });
    }

    const sig = verifyQrSignature(rawToken);
    if (!sig.validFormat || !sig.validSignature) {
      return res.status(200).json({
        valid: false,
        result: 'INVALID_SIGNATURE',
        message: 'Invalid or tampered QR pass signature.',
      });
    }

    if (sig.passCode.startsWith('SP-')) {
      const sRes = await db.query<{
        pass_code: string;
        holder_name: string;
        hotel_name: string;
        room_type: string;
        check_in_date: string;
        check_out_date: string;
        stay_status: string;
        checked_in_at: string | null;
        checked_out_at: string | null;
        qr_payload: string;
        address: string | null;
        city: string | null;
        contact_phone: string | null;
        contact_email: string | null;
        check_in_time: string | null;
        check_out_time: string | null;
      }>(
        `SELECT sp.pass_code, sp.holder_name, sp.hotel_name, sp.room_type,
                sp.check_in_date, sp.check_out_date, sp.stay_status,
                sp.checked_in_at, sp.checked_out_at, sp.qr_payload,
                h.address, h.city, h.contact_phone, h.contact_email, h.check_in_time, h.check_out_time
         FROM stay_passes sp
         LEFT JOIN hotel_bookings hb ON hb.id = sp.hotel_booking_id
         LEFT JOIN hotels h ON h.id = hb.hotel_id
         WHERE sp.pass_code = $1`,
        [sig.passCode]
      );
      if (sRes.rowCount === 0 || sRes.rows[0].qr_payload !== rawToken) {
        return res.json({ valid: false, result: 'NOT_FOUND', message: 'Stay pass not found or mismatch.' });
      }
      const s = sRes.rows[0];
      const isCancelled = s.stay_status === 'CANCELLED';
      return res.json({
        valid: !isCancelled,
        result: isCancelled ? 'REVOKED' : 'VALID',
        kind: 'STAY',
        pass: {
          passCode: s.pass_code,
          holderName: s.holder_name,
          title: s.hotel_name,
          hotelName: s.hotel_name,
          roomType: s.room_type,
          address: s.address || s.hotel_name,
          city: s.city || '',
          contactPhone: s.contact_phone || null,
          contactEmail: s.contact_email || null,
          checkInDate: s.check_in_date,
          checkOutDate: s.check_out_date,
          checkInTime: s.check_in_time || '14:00',
          checkOutTime: s.check_out_time || '11:00',
          status: s.stay_status,
          checkedInAt: s.checked_in_at,
          checkedOutAt: s.checked_out_at,
        },
      });
    }

    const eRes = await db.query<{
      pass_code: string;
      pass_type: string;
      holder_name: string;
      title: string;
      location_name: string;
      valid_from: string;
      valid_until: string;
      status: string;
      used_at: string | null;
      qr_payload: string;
    }>(
      `SELECT pass_code, pass_type, holder_name, title, location_name,
              valid_from, valid_until, status, used_at, qr_payload
       FROM entry_passes WHERE pass_code = $1`,
      [sig.passCode]
    );
    if (eRes.rowCount === 0 || eRes.rows[0].qr_payload !== rawToken) {
      return res.json({ valid: false, result: 'NOT_FOUND', message: 'Entry pass not found or mismatch.' });
    }
    const e = eRes.rows[0];
    const expired = new Date(e.valid_until) < new Date();
    const ok = e.status === 'ACTIVE' && !expired;
    return res.json({
      valid: ok,
      result: e.status === 'USED' ? 'ALREADY_USED' : e.status === 'REVOKED' ? 'REVOKED' : expired ? 'EXPIRED' : 'VALID',
      kind: 'ENTRY',
      pass: {
        passCode: e.pass_code,
        passType: e.pass_type,
        holderName: e.holder_name,
        title: e.title,
        location: e.location_name,
        validFrom: e.valid_from,
        validUntil: e.valid_until,
        status: expired && e.status === 'ACTIVE' ? 'EXPIRED' : e.status,
        usedAt: e.used_at,
      },
    });
  } catch (err) {
    next(err);
  }
});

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
