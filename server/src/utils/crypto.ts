import crypto from 'node:crypto';
import { env } from '../config/env.js';

/**
 * Memory-hard password hashing using Node's native scrypt + random salt + server pepper.
 * Format: scrypt$N$r$p$<saltHex>$<hashHex>
 */
const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LEN = 64;

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const peppered = `${password}:${env.PASSWORD_PEPPER}`;
  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(peppered, salt, KEY_LEN, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P }, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt}$${derived.toString('hex')}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const n = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const salt = parts[4];
  const expectedHex = parts[5];
  if (!n || !r || !p || !salt || !expectedHex) return false;

  const peppered = `${password}:${env.PASSWORD_PEPPER}`;
  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(peppered, salt, KEY_LEN, { N: n, r, p }, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });

  const expected = Buffer.from(expectedHex, 'hex');
  if (expected.length !== derived.length) return false;
  return crypto.timingSafeEqual(expected, derived);
}

export function sha256(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export function hmacSha256(payload: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(payload).digest('hex');
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
}

export function randomToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}

export function generateCode(prefix: string): string {
  const rand = crypto.randomBytes(4).toString('hex').toUpperCase();
  const stamp = Date.now().toString(36).toUpperCase().slice(-4);
  return `${prefix}-${stamp}${rand}`;
}

export function signQrPayload(passCode: string, nonce: string): string {
  const sig = hmacSha256(`${passCode}:${nonce}`, env.QR_SIGNING_SECRET);
  return `TFY1.${passCode}.${nonce}.${sig}`;
}

export function verifyQrSignature(qrPayload: string): {
  validFormat: boolean;
  validSignature: boolean;
  passCode: string;
  nonce: string;
} {
  let raw = qrPayload.trim();
  // Support URLs encoded in QR codes (https://.../pass-verify?token=TFY1...)
  if (raw.includes('token=')) {
    try {
      const parsed = new URL(raw);
      const t = parsed.searchParams.get('token');
      if (t) raw = t.trim();
    } catch {
      const m = raw.match(/[?&]token=([^&]+)/);
      if (m) raw = decodeURIComponent(m[1]).trim();
    }
  }
  const parts = raw.split('.');
  if (parts.length !== 4 || parts[0] !== 'TFY1') {
    return { validFormat: false, validSignature: false, passCode: '', nonce: '' };
  }
  const [, passCode, nonce, providedSig] = parts;
  const expectedSig = hmacSha256(`${passCode}:${nonce}`, env.QR_SIGNING_SECRET);
  const validSignature = timingSafeEqualHex(providedSig, expectedSig);
  return { validFormat: true, validSignature, passCode, nonce };
}
