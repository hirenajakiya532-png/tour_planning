import { Router } from 'express';
import { db } from '../db/client.js';
import { requireAuth } from '../middleware/auth.js';
import { ensureWallet } from '../services/wallet.service.js';

export const walletRouter = Router();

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

    const header = 'ID,Type,Amount_INR,Balance_After_INR,Category,Description,Timestamp\n';
    const csvRows = txRes.rows.map((r) => {
      const desc = `"${String(r.description).replace(/"/g, '""')}"`;
      const amt = (Number(r.amount_paise) / 100).toFixed(2);
      const bal = r.balance_after_paise !== null ? (Number(r.balance_after_paise) / 100).toFixed(2) : '';
      return `${r.id},${r.entry_type},${amt},${bal},${r.category},${desc},${new Date(String(r.created_at)).toISOString()}`;
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="tourify-wallet-statement.csv"');
    res.send(header + csvRows.join('\n'));
  } catch (err) {
    next(err);
  }
});
