import crypto from 'node:crypto';
import type { Request } from 'express';
import { db, type DbExecutor } from '../db/client.js';
import { sha256 } from '../utils/crypto.js';
import { realtime } from './realtime.service.js';

export interface AuditInput {
  userId?: string | null;
  action: string;
  entityType?: string | null;
  entityId?: string | null;
  status: 'SUCCESS' | 'FAILURE' | 'BLOCKED';
  ipAddress?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown>;
}

const GENESIS_HASH = '0'.repeat(64);

function redactMetadata(meta: Record<string, unknown>): Record<string, unknown> {
  const sensitive = /password|secret|token|signature|card|cvv|otp|authorization|cookie/i;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) {
    out[k] = sensitive.test(k) ? '[REDACTED]' : v;
  }
  return out;
}

export function reqMeta(req: Request): { ipAddress: string; userAgent: string } {
  return {
    ipAddress: req.ip || req.socket.remoteAddress || 'unknown',
    userAgent: (req.get('user-agent') || 'unknown').slice(0, 240),
  };
}

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}

export async function logAudit(input: AuditInput, executor: DbExecutor = db): Promise<void> {
  try {
    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const cleanMeta = redactMetadata(input.metadata || {});
    const metaStr = canonicalJson(cleanMeta);

    const lastRow = await executor.query<{ record_hash: string }>(
      'SELECT record_hash FROM audit_logs ORDER BY created_at DESC, id DESC LIMIT 1'
    );
    const prevHash = lastRow.rows[0]?.record_hash || GENESIS_HASH;

    const recordHash = sha256(
      [
        prevHash,
        id,
        createdAt,
        input.userId || '',
        input.action,
        input.entityType || '',
        input.entityId || '',
        input.status,
        metaStr,
      ].join('|')
    );

    await executor.query(
      `INSERT INTO audit_logs
       (id, user_id, action, entity_type, entity_id, status, ip_address, user_agent, metadata, prev_hash, record_hash, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12)`,
      [
        id,
        input.userId || null,
        input.action,
        input.entityType || null,
        input.entityId || null,
        input.status,
        input.ipAddress || null,
        input.userAgent || null,
        metaStr,
        prevHash,
        recordHash,
        createdAt,
      ]
    );

    // Push live audit event to admin dashboard streams
    realtime.broadcastAdmins('audit:new', {
      id,
      action: input.action,
      status: input.status,
      entityType: input.entityType || null,
      createdAt,
    });
  } catch (err) {
    console.error('[AUDIT] Failed to record audit log:', err);
  }
}

export async function verifyAuditChain(): Promise<{
  valid: boolean;
  checked: number;
  brokenAtId?: string;
}> {
  const res = await db.query<{
    id: string;
    user_id: string | null;
    action: string;
    entity_type: string | null;
    entity_id: string | null;
    status: string;
    metadata: Record<string, unknown>;
    prev_hash: string;
    record_hash: string;
    created_at: string | Date;
  }>('SELECT * FROM audit_logs ORDER BY created_at ASC, id ASC');

  let prevHash = GENESIS_HASH;
  for (const row of res.rows) {
    if (row.prev_hash !== prevHash) {
      return { valid: false, checked: res.rowCount, brokenAtId: row.id };
    }
    const createdAt =
      row.created_at instanceof Date ? row.created_at.toISOString() : new Date(row.created_at).toISOString();
    const expected = sha256(
      [
        row.prev_hash,
        row.id,
        createdAt,
        row.user_id || '',
        row.action,
        row.entity_type || '',
        row.entity_id || '',
        row.status,
        canonicalJson(row.metadata || {}),
      ].join('|')
    );
    if (expected !== row.record_hash) {
      return { valid: false, checked: res.rowCount, brokenAtId: row.id };
    }
    prevHash = row.record_hash;
  }
  return { valid: true, checked: res.rowCount };
}
