import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { db, withTransaction } from '../db/client.js';
import { requireAuth } from '../middleware/auth.js';
import { paymentLimiter } from '../middleware/rateLimit.js';
import { validateBody } from '../middleware/validate.js';
import {
  createProviderOrder,
  generateSandboxSignature,
  getPaymentConfig,
  verifyPaymentSignature,
  verifyWebhookSignature,
} from '../services/payment.service.js';
import { creditWalletTx } from '../services/wallet.service.js';
import { logAudit, reqMeta } from '../services/audit.service.js';
import { sendFirebaseNotification } from '../services/firebase.service.js';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../utils/errors.js';

export const paymentsRouter = Router();

const createOrderSchema = z.object({
  amountInr: z.number().min(100).max(500_000),
  method: z.enum(['UPI', 'CARD', 'NETBANKING']).default('UPI'),
  idempotencyKey: z.string().min(8).max(120),
});

const verifySchema = z.object({
  orderId: z.string().min(5),
  paymentId: z.string().min(5),
  signature: z.string().min(16),
});

paymentsRouter.get('/config', (_req, res) => {
  res.json(getPaymentConfig());
});

paymentsRouter.post(
  '/create-order',
  requireAuth,
  paymentLimiter,
  validateBody(createOrderSchema),
  async (req, res, next) => {
    try {
      // Partner wallets (hotels/hostels & tour operators) earn from guest QR check-ins and withdraw only.
      if (['HOTEL_ADMIN', 'TOUR_OPERATOR'].includes(req.user!.role)) {
        throw new ForbiddenError(
          'Partner wallets receive payouts from confirmed guest QR bookings and support withdrawals only.'
        );
      }
      const { amountInr, method, idempotencyKey } = req.body;
      const amountPaise = Math.round(amountInr * 100);
      const meta = reqMeta(req);

      // Idempotency check: return existing order if key already used
      const existing = await db.query<{
        id: string;
        user_id: string;
        provider_order_id: string;
        mode: string;
        amount_paise: number;
        status: string;
      }>('SELECT * FROM payment_transactions WHERE idempotency_key = $1', [idempotencyKey]);

      if (existing.rowCount > 0) {
        const txRow = existing.rows[0];
        if (txRow.user_id !== req.user!.id) {
          throw new ConflictError('Idempotency key already used by another request.');
        }
        return res.json({
          payment: txRow,
          orderId: txRow.provider_order_id,
          amountPaise: Number(txRow.amount_paise),
          mode: txRow.mode,
          idempotentReplay: true,
        });
      }

      const providerOrder = await createProviderOrder({
        amountPaise,
        currency: 'INR',
        receipt: `tfy_${idempotencyKey.slice(0, 24)}`,
      });

      const payId = crypto.randomUUID();
      await db.query(
        `INSERT INTO payment_transactions
         (id, user_id, idempotency_key, provider, mode, purpose, provider_order_id, amount_paise, currency, method, status, metadata)
         VALUES ($1,$2,$3,'RAZORPAY',$4,'WALLET_TOPUP',$5,$6,'INR',$7,'CREATED','{}')`,
        [
          payId,
          req.user!.id,
          idempotencyKey,
          providerOrder.mode,
          providerOrder.orderId,
          amountPaise,
          method,
        ]
      );
      const inserted = await db.query('SELECT * FROM payment_transactions WHERE id = $1', [payId]);

      await logAudit({
        userId: req.user!.id,
        action: 'PAYMENT_ORDER_CREATED',
        entityType: 'PAYMENT',
        entityId: (inserted.rows[0] as { id: string }).id,
        status: 'SUCCESS',
        ...meta,
        metadata: { amountPaise, mode: providerOrder.mode, method },
      });

      res.status(201).json({
        payment: inserted.rows[0],
        orderId: providerOrder.orderId,
        keyId: providerOrder.keyId,
        amountPaise,
        currency: 'INR',
        mode: providerOrder.mode,
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * Sandbox-only helper that produces a valid HMAC signature simulating Razorpay Checkout callback.
 * Strictly disabled in live mode or when live Razorpay keys are configured.
 */
paymentsRouter.post(
  '/sandbox/complete-order',
  requireAuth,
  paymentLimiter,
  validateBody(z.object({ orderId: z.string().min(5) })),
  async (req, res, next) => {
    try {
      const pRes = await db.query<{ mode: string; user_id: string; status: string }>(
        'SELECT mode, user_id, status FROM payment_transactions WHERE provider_order_id = $1',
        [req.body.orderId]
      );
      if (pRes.rowCount === 0) throw new NotFoundError('Order not found.');
      const pay = pRes.rows[0];
      if (pay.user_id !== req.user!.id) throw new NotFoundError('Order not found.');
      if (pay.mode !== 'sandbox') {
        throw new BadRequestError('Sandbox completion endpoint is disabled for live orders.');
      }
      const paymentId = `pay_sbx_${crypto.randomBytes(6).toString('hex')}`;
      const signature = generateSandboxSignature(req.body.orderId, paymentId);
      res.json({ orderId: req.body.orderId, paymentId, signature, mode: 'sandbox' });
    } catch (err) {
      next(err);
    }
  }
);

paymentsRouter.post(
  '/verify',
  requireAuth,
  paymentLimiter,
  validateBody(verifySchema),
  async (req, res, next) => {
    try {
      const { orderId, paymentId, signature } = req.body;
      const meta = reqMeta(req);

      const out = await withTransaction(async (tx) => {
        const pRes = await tx.query<{
          id: string;
          user_id: string;
          mode: 'sandbox' | 'live';
          amount_paise: number;
          status: string;
          provider_order_id: string;
          method: string | null;
        }>('SELECT * FROM payment_transactions WHERE provider_order_id = $1 FOR UPDATE', [orderId]);

        if (pRes.rowCount === 0) throw new NotFoundError('Payment order not found.');
        const pay = pRes.rows[0];
        if (pay.user_id !== req.user!.id) throw new NotFoundError('Payment order not found.');

        if (pay.status === 'CAPTURED') {
          return {
            ok: true,
            duplicate: true,
            message: 'Payment already verified and credited.',
            amountPaise: Number(pay.amount_paise),
          };
        }

        const isValid = verifyPaymentSignature({
          orderId,
          paymentId,
          signature,
          mode: pay.mode,
        });

        if (!isValid) {
          await tx.query(`UPDATE payment_transactions SET status = 'FAILED', updated_at = NOW() WHERE id = $1`, [pay.id]);
          await logAudit(
            {
              userId: req.user!.id,
              action: 'PAYMENT_SIGNATURE_INVALID',
              entityType: 'PAYMENT',
              entityId: pay.id,
              status: 'BLOCKED',
              ...meta,
              metadata: { orderId },
            },
            tx
          );
          throw new BadRequestError('Payment signature verification failed. No wallet funds were credited.');
        }

        await tx.query(
          `UPDATE payment_transactions
           SET status = 'CAPTURED', provider_payment_id = $1, provider_signature = $2, updated_at = NOW()
           WHERE id = $3`,
          [paymentId, signature, pay.id]
        );

        const creditRes = await creditWalletTx(tx, {
          userId: pay.user_id,
          amountPaise: Number(pay.amount_paise),
          category: 'WALLET_TOPUP',
          referenceType: 'PAYMENT',
          referenceId: pay.id,
          description: `Wallet top-up via ${pay.mode === 'sandbox' ? 'Razorpay Sandbox' : 'Razorpay'} (${pay.method || 'UPI'}) — ${paymentId}`,
          idempotencyKey: `pay:capture:${pay.id}`,
        });

        await logAudit(
          {
            userId: req.user!.id,
            action: 'WALLET_TOPUP_CAPTURED',
            entityType: 'PAYMENT',
            entityId: pay.id,
            status: 'SUCCESS',
            ...meta,
            metadata: { orderId, amountPaise: Number(pay.amount_paise), mode: pay.mode },
          },
          tx
        );

        await tx.query(
          `INSERT INTO notifications (id, user_id, category, title, message, metadata)
           VALUES ($1,$2,'WALLET',$3,$4,$5::jsonb)`,
          [
            crypto.randomUUID(),
            pay.user_id,
            `Wallet Credited: ₹${(Number(pay.amount_paise) / 100).toFixed(2)}`,
            `Payment ${paymentId} verified via HMAC (${pay.mode}).`,
            JSON.stringify({ orderId, paymentId, mode: pay.mode }),
          ]
        );

        return {
          ok: true,
          mode: pay.mode,
          amountPaise: Number(pay.amount_paise),
          newBalancePaise: creditRes.balancePaise,
          paymentId,
        };
      });

      if (!('duplicate' in out && out.duplicate)) {
        sendFirebaseNotification({
          userId: req.user!.id,
          title: 'Wallet Top-Up Confirmed',
          body: `₹${(Number(out.amountPaise) / 100).toFixed(2)} added to your TOURIFY wallet.`,
          category: 'WALLET',
        }).catch(() => {});
      }

      res.json(out);
    } catch (err) {
      next(err);
    }
  }
);

paymentsRouter.post('/webhook', (req, res) => {
  const signature = req.get('x-razorpay-signature') || '';
  const rawBody = JSON.stringify(req.body || {});
  if (!verifyWebhookSignature(rawBody, signature)) {
    return res.status(400).json({ error: { code: 'INVALID_WEBHOOK_SIGNATURE', message: 'Signature mismatch' } });
  }
  res.json({ received: true });
});
