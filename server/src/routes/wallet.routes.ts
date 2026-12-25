import { Router } from 'express';
import { z } from 'zod';
import PDFDocument from 'pdfkit';
import { db, withTransaction } from '../db/client.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { debitWalletTx, ensureWallet, SYSTEM_ACCOUNTS } from '../services/wallet.service.js';
import { logAudit, reqMeta } from '../services/audit.service.js';
import { generateCode } from '../utils/crypto.js';

export const walletRouter = Router();

const withdrawSchema = z.object({
  amountInr: z.number().min(100, 'Minimum withdrawal is ₹100').max(500_000),
  payoutDestination: z.string().trim().min(4, 'Enter a valid UPI ID or bank account reference').max(120),
  idempotencyKey: z.string().min(8).max(120).optional(),
});

walletRouter.post(
  '/withdraw',
  requireRole('HOTEL_ADMIN', 'TOUR_OPERATOR', 'SUPER_ADMIN'),
  validateBody(withdrawSchema),
  async (req, res, next) => {
    try {
      const { amountInr, payoutDestination, idempotencyKey } = req.body;
      const amountPaise = Math.round(amountInr * 100);
      const masked =
        payoutDestination.length > 4
          ? `${'*'.repeat(Math.min(6, payoutDestination.length - 4))}${payoutDestination.slice(-4)}`
          : payoutDestination;
      const refCode = generateCode('WD');
      const meta = reqMeta(req);

      const out = await withTransaction(async (tx) => {
        const debit = await debitWalletTx(tx, {
          userId: req.user!.id,
          amountPaise,
          destinationAccount: SYSTEM_ACCOUNTS.WITHDRAWAL_CLEARING,
          category: 'PARTNER_WITHDRAWAL',
          referenceType: 'WITHDRAWAL',
          referenceId: refCode,
          description: `Wallet withdrawal ${refCode} to ${masked}`,
          idempotencyKey: idempotencyKey ? `wd:${idempotencyKey}` : undefined,
        });

        await logAudit(
          {
            userId: req.user!.id,
            action: 'PARTNER_WALLET_WITHDRAWAL',
            entityType: 'WALLET',
            entityId: refCode,
            status: 'SUCCESS',
            ...meta,
            metadata: { amountPaise, destinationMasked: masked },
          },
          tx
        );

        return {
          ok: true,
          withdrawalCode: refCode,
          amountPaise,
          newBalancePaise: debit.balancePaise,
          mode: 'sandbox-recorded',
          message: `Withdrawal ${refCode} of ₹${amountInr.toLocaleString('en-IN')} recorded (test mode — live bank transfer requires RazorpayX payout keys).`,
        };
      });

      res.status(201).json(out);
    } catch (err) {
      next(err);
    }
  }
);

function fmtRs(paise: number | string | null | undefined): string {
  const num = Number(paise || 0) / 100;
  return `Rs. ${num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtDate(val: unknown): string {
  const d = new Date(String(val));
  if (Number.isNaN(d.getTime())) return String(val || '');
  return d.toISOString().slice(0, 16).replace('T', ' ');
}

walletRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const wallet = await ensureWallet(req.user!.id);
    const txRes = await db.query(
      `SELECT id, transaction_group_id, account_code, entry_type, amount_paise,
              balance_after_paise, category, reference_type, reference_id,
              description, idempotency_key, created_at
       FROM wallet_transactions
       WHERE wallet_id = $1
       ORDER BY created_at DESC
       LIMIT 100`,
      [wallet.id]
    );
    const payRes = await db.query(
      `SELECT id, provider, mode, purpose, provider_order_id, provider_payment_id,
              amount_paise, currency, method, status, created_at
       FROM payment_transactions
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT 50`,
      [req.user!.id]
    );
    const refundRes = await db.query(
      `SELECT * FROM refunds WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30`,
      [req.user!.id]
    );

    res.json({
      wallet,
      transactions: txRes.rows,
      payments: payRes.rows,
      refunds: refundRes.rows,
    });
  } catch (err) {
    next(err);
  }
});

walletRouter.get('/statement', requireAuth, async (req, res, next) => {
  try {
    const wallet = await ensureWallet(req.user!.id);
    const txRes = await db.query(
      `SELECT id, entry_type, amount_paise, balance_after_paise, category, description, created_at
       FROM wallet_transactions
       WHERE wallet_id = $1
       ORDER BY created_at DESC`,
      [wallet.id]
    );

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="tourify-wallet-statement.pdf"');

    const doc = new PDFDocument({ size: 'A4', margin: 40 });
    doc.pipe(res);

    // Header Banner
    doc.rect(0, 0, doc.page.width, 84).fill('#0B1F3A');
    doc.rect(0, 84, doc.page.width, 4).fill('#F97316');

    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(22).text('TOURIFY', 40, 24);
    doc.fillColor('#38BDF8').font('Helvetica').fontSize(10).text('WALLET ACCOUNT STATEMENT', 40, 52);
    doc
      .fillColor('#CBD5E1')
      .font('Helvetica')
      .fontSize(9)
      .text(`Generated: ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`, 350, 34, {
        width: 205,
        align: 'right',
      });

    // Account Summary Card
    let y = 108;
    doc.roundedRect(40, y, 515, 72, 8).fill('#F8FAFC').stroke('#E2E8F0');
    doc.fillColor('#64748B').font('Helvetica-Bold').fontSize(8).text('ACCOUNT HOLDER', 56, y + 14);
    doc.fillColor('#0B1F3A').font('Helvetica-Bold').fontSize(12).text(req.user!.fullName, 56, y + 27);
    doc.fillColor('#475569').font('Helvetica').fontSize(9).text(req.user!.email, 56, y + 45);

    doc
      .fillColor('#64748B')
      .font('Helvetica-Bold')
      .fontSize(8)
      .text('CURRENT BALANCE', 360, y + 14, { width: 180, align: 'right' });
    doc
      .fillColor('#0B1F3A')
      .font('Helvetica-Bold')
      .fontSize(18)
      .text(fmtRs(wallet.balance_paise), 330, y + 28, { width: 210, align: 'right' });
    doc
      .fillColor('#64748B')
      .font('Helvetica')
      .fontSize(8)
      .text(`Transactions: ${txRes.rows.length} | Currency: INR`, 330, y + 52, {
        width: 210,
        align: 'right',
      });

    // Table Header
    y = 202;
    const drawTableHeader = (topY: number) => {
      doc.rect(40, topY, 515, 24).fill('#0F294A');
      doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(8);
      doc.text('DATE (UTC)', 48, topY + 8, { width: 88 });
      doc.text('TYPE', 138, topY + 8, { width: 46 });
      doc.text('DESCRIPTION', 186, topY + 8, { width: 194 });
      doc.text('AMOUNT', 382, topY + 8, { width: 82, align: 'right' });
      doc.text('BALANCE', 466, topY + 8, { width: 81, align: 'right' });
      return topY + 24;
    };

    y = drawTableHeader(y);

    if (txRes.rows.length === 0) {
      doc.fillColor('#64748B').font('Helvetica').fontSize(10).text('No wallet transactions found.', 40, y + 20, {
        width: 515,
        align: 'center',
      });
    } else {
      txRes.rows.forEach((row, idx) => {
        if (y > 760) {
          doc.addPage();
          y = drawTableHeader(40);
        }
        const rowH = 26;
        if (idx % 2 === 1) {
          doc.rect(40, y, 515, rowH).fill('#F8FAFC');
        }
        doc.moveTo(40, y + rowH).lineTo(555, y + rowH).strokeColor('#E2E8F0').lineWidth(0.5).stroke();

        const isCredit = row.entry_type === 'CREDIT';
        const desc = String(row.description || '').slice(0, 46);
        doc.fillColor('#475569').font('Helvetica').fontSize(7.5).text(fmtDate(row.created_at), 48, y + 9, {
          width: 88,
        });
        doc
          .fillColor(isCredit ? '#059669' : '#DC2626')
          .font('Helvetica-Bold')
          .fontSize(7.5)
          .text(String(row.entry_type), 138, y + 9, { width: 46 });
        doc.fillColor('#0F172A').font('Helvetica').fontSize(8).text(desc, 186, y + 9, { width: 194 });
        doc
          .fillColor(isCredit ? '#059669' : '#DC2626')
          .font('Helvetica-Bold')
          .fontSize(8)
          .text(`${isCredit ? '+' : '-'}${fmtRs(row.amount_paise as number)}`, 382, y + 9, {
            width: 82,
            align: 'right',
          });
        doc
          .fillColor('#0F172A')
          .font('Helvetica')
          .fontSize(8)
          .text(row.balance_after_paise !== null ? fmtRs(row.balance_after_paise as number) : '-', 466, y + 9, {
            width: 81,
            align: 'right',
          });
        y += rowH;
      });
    }

    // Footer
    doc
      .fillColor('#94A3B8')
      .font('Helvetica')
      .fontSize(7.5)
      .text(
        'This statement is electronically generated by TOURIFY and reflects all settled wallet ledger entries.',
        40,
        Math.min(y + 24, 790),
        { width: 515, align: 'center' }
      );

    doc.end();
  } catch (err) {
    next(err);
  }
});
