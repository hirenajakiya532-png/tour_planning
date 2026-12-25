import crypto from 'node:crypto';
import type { DbExecutor } from '../db/client.js';
import { db } from '../db/client.js';
import { BadRequestError, ConflictError, NotFoundError } from '../utils/errors.js';
import { realtime } from './realtime.service.js';

export const SYSTEM_ACCOUNTS = {
  CLEARING: 'SYSTEM_RAZORPAY_CLEARING',
  REVENUE: 'SYSTEM_PLATFORM_REVENUE',
  REFUND_POOL: 'SYSTEM_REFUND_POOL',
  WITHDRAWAL_CLEARING: 'SYSTEM_PAYOUT_WITHDRAWAL',
} as const;

export async function ensureWallet(userId: string, executor: DbExecutor = db) {
  const existing = await executor.query<{
    id: string;
    user_id: string;
    balance_paise: number;
    currency: string;
    is_frozen: boolean;
  }>('SELECT id, user_id, balance_paise, currency, is_frozen FROM wallets WHERE user_id = $1', [userId]);

  if (existing.rowCount > 0) return existing.rows[0];

  const id = crypto.randomUUID();
  await executor.query(
    `INSERT INTO wallets (id, user_id, currency, balance_paise)
     VALUES ($1, $2, 'INR', 0)
     ON CONFLICT (user_id) DO NOTHING`,
    [id, userId]
  );
  const fetched = await executor.query<{
    id: string;
    user_id: string;
    balance_paise: number;
    currency: string;
    is_frozen: boolean;
  }>('SELECT id, user_id, balance_paise, currency, is_frozen FROM wallets WHERE user_id = $1', [userId]);
  return fetched.rows[0];
}

/**
 * Credits a user's wallet using double-entry bookkeeping inside an active transaction:
 *   DEBIT  sourceAccount (e.g. SYSTEM_RAZORPAY_CLEARING or SYSTEM_REFUND_POOL)
 *   CREDIT USER_WALLET:<userId>
 */
export async function creditWalletTx(
  tx: DbExecutor,
  params: {
    userId: string;
    amountPaise: number;
    category: string;
    description: string;
    sourceAccount?: string;
    referenceType?: string;
    referenceId?: string;
    idempotencyKey?: string;
  }
): Promise<{ balancePaise: number; transactionGroupId: string; duplicate: boolean }> {
  if (!Number.isInteger(params.amountPaise) || params.amountPaise <= 0) {
    throw new BadRequestError('Amount must be a positive integer in paise');
  }

  const wallet = await ensureWallet(params.userId, tx);
  if (wallet.is_frozen) {
    throw new ConflictError('Wallet is currently frozen. Please contact support.');
  }

  const userAccount = `USER_WALLET:${params.userId}`;
  if (params.idempotencyKey) {
    const dup = await tx.query<{ balance_after_paise: number; transaction_group_id: string }>(
      `SELECT balance_after_paise, transaction_group_id
       FROM wallet_transactions
       WHERE idempotency_key = $1 AND account_code = $2`,
      [params.idempotencyKey, userAccount]
    );
    if (dup.rowCount > 0) {
      return {
        balancePaise: Number(dup.rows[0].balance_after_paise),
        transactionGroupId: dup.rows[0].transaction_group_id,
        duplicate: true,
      };
    }
  }

  // Row-level lock on wallet to guarantee linearizable balance updates
  const locked = await tx.query<{ balance_paise: number }>(
    'SELECT balance_paise FROM wallets WHERE id = $1 FOR UPDATE',
    [wallet.id]
  );
  const newBalance = Number(locked.rows[0].balance_paise) + params.amountPaise;

  await tx.query('UPDATE wallets SET balance_paise = $1, updated_at = NOW() WHERE id = $2', [
    newBalance,
    wallet.id,
  ]);

  const groupId = crypto.randomUUID();
  const sourceAcct = params.sourceAccount || SYSTEM_ACCOUNTS.CLEARING;

  // Entry 1: DEBIT source system account
  await tx.query(
    `INSERT INTO wallet_transactions
     (id, wallet_id, transaction_group_id, account_code, entry_type, amount_paise, balance_after_paise, category, reference_type, reference_id, description, idempotency_key)
     VALUES ($1, NULL, $2, $3, 'DEBIT', $4, NULL, $5, $6, $7, $8, $9)`,
    [
      crypto.randomUUID(),
      groupId,
      sourceAcct,
      params.amountPaise,
      params.category,
      params.referenceType || null,
      params.referenceId || null,
      params.description,
      params.idempotencyKey || null,
    ]
  );

  // Entry 2: CREDIT user wallet
  await tx.query(
    `INSERT INTO wallet_transactions
     (id, wallet_id, transaction_group_id, account_code, entry_type, amount_paise, balance_after_paise, category, reference_type, reference_id, description, idempotency_key)
     VALUES ($1, $2, $3, $4, 'CREDIT', $5, $6, $7, $8, $9, $10, $11)`,
    [
      crypto.randomUUID(),
      wallet.id,
      groupId,
      userAccount,
      params.amountPaise,
      newBalance,
      params.category,
      params.referenceType || null,
      params.referenceId || null,
      params.description,
      params.idempotencyKey || null,
    ]
  );

  realtime.sendToUser(params.userId, 'wallet:updated', {
    balancePaise: newBalance,
    deltaPaise: params.amountPaise,
    type: 'CREDIT',
    description: params.description,
  });

  return { balancePaise: newBalance, transactionGroupId: groupId, duplicate: false };
}

/**
 * Debits a user's wallet using double-entry bookkeeping inside an active transaction:
 *   DEBIT  USER_WALLET:<userId>
 *   CREDIT destinationAccount (default: SYSTEM_PLATFORM_REVENUE)
 */
export async function debitWalletTx(
  tx: DbExecutor,
  params: {
    userId: string;
    amountPaise: number;
    category: string;
    description: string;
    destinationAccount?: string;
    referenceType?: string;
    referenceId?: string;
    idempotencyKey?: string;
  }
): Promise<{ balancePaise: number; transactionGroupId: string; duplicate: boolean }> {
  if (!Number.isInteger(params.amountPaise) || params.amountPaise <= 0) {
    throw new BadRequestError('Amount must be a positive integer in paise');
  }

  const wallet = await ensureWallet(params.userId, tx);
  if (wallet.is_frozen) {
    throw new ConflictError('Wallet is currently frozen. Please contact support.');
  }

  const userAccount = `USER_WALLET:${params.userId}`;
  if (params.idempotencyKey) {
    const dup = await tx.query<{ balance_after_paise: number; transaction_group_id: string }>(
      `SELECT balance_after_paise, transaction_group_id
       FROM wallet_transactions
       WHERE idempotency_key = $1 AND account_code = $2`,
      [params.idempotencyKey, userAccount]
    );
    if (dup.rowCount > 0) {
      return {
        balancePaise: Number(dup.rows[0].balance_after_paise),
        transactionGroupId: dup.rows[0].transaction_group_id,
        duplicate: true,
      };
    }
  }

  const locked = await tx.query<{ balance_paise: number }>(
    'SELECT balance_paise FROM wallets WHERE id = $1 FOR UPDATE',
    [wallet.id]
  );
  if (!locked.rows[0]) throw new NotFoundError('Wallet not found');

  const currentBalance = Number(locked.rows[0].balance_paise);
  if (currentBalance < params.amountPaise) {
    throw new BadRequestError(
      `Insufficient wallet balance. Available: ₹${(currentBalance / 100).toFixed(2)}, Required: ₹${(params.amountPaise / 100).toFixed(2)}. Please add money to your wallet.`
    );
  }

  const newBalance = currentBalance - params.amountPaise;
  await tx.query('UPDATE wallets SET balance_paise = $1, updated_at = NOW() WHERE id = $2', [
    newBalance,
    wallet.id,
  ]);

  const groupId = crypto.randomUUID();
  const destAcct = params.destinationAccount || SYSTEM_ACCOUNTS.REVENUE;

  // Entry 1: DEBIT user wallet
  await tx.query(
    `INSERT INTO wallet_transactions
     (id, wallet_id, transaction_group_id, account_code, entry_type, amount_paise, balance_after_paise, category, reference_type, reference_id, description, idempotency_key)
     VALUES ($1, $2, $3, $4, 'DEBIT', $5, $6, $7, $8, $9, $10, $11)`,
    [
      crypto.randomUUID(),
      wallet.id,
      groupId,
      userAccount,
      params.amountPaise,
      newBalance,
      params.category,
      params.referenceType || null,
      params.referenceId || null,
      params.description,
      params.idempotencyKey || null,
    ]
  );

  // Entry 2: CREDIT destination revenue account
  await tx.query(
    `INSERT INTO wallet_transactions
     (id, wallet_id, transaction_group_id, account_code, entry_type, amount_paise, balance_after_paise, category, reference_type, reference_id, description, idempotency_key)
     VALUES ($1, NULL, $2, $3, 'CREDIT', $4, NULL, $5, $6, $7, $8, $9)`,
    [
      crypto.randomUUID(),
      groupId,
      destAcct,
      params.amountPaise,
      params.category,
      params.referenceType || null,
      params.referenceId || null,
      params.description,
      params.idempotencyKey || null,
    ]
  );

  realtime.sendToUser(params.userId, 'wallet:updated', {
    balancePaise: newBalance,
    deltaPaise: -params.amountPaise,
    type: 'DEBIT',
    description: params.description,
  });

  return { balancePaise: newBalance, transactionGroupId: groupId, duplicate: false };
}
