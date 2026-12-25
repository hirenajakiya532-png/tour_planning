import type { Request, Response, NextFunction } from 'express';
import { db } from '../db/client.js';
import { sha256 } from '../utils/crypto.js';
import { ForbiddenError, UnauthorizedError } from '../utils/errors.js';

export const SESSION_COOKIE = 'tourify_session';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: string;
  permissions: string[];
  emailVerified: boolean;
  sessionId: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

async function resolveSession(rawToken: string | undefined): Promise<AuthUser | null> {
  if (!rawToken) return null;
  const tokenHash = sha256(rawToken);

  const res = await db.query<{
    session_id: string;
    user_id: string;
    email: string;
    full_name: string;
    phone: string | null;
    email_verified: boolean;
    is_active: boolean;
    role_id: string;
    role_name: string;
  }>(
    `SELECT s.id AS session_id, u.id AS user_id, u.email, u.full_name, u.phone,
            u.email_verified, u.is_active, r.id AS role_id, r.name AS role_name
     FROM user_sessions s
     JOIN users u ON u.id = s.user_id
     JOIN roles r ON r.id = u.role_id
     WHERE s.token_hash = $1
       AND s.revoked_at IS NULL
       AND s.expires_at > NOW()`,
    [tokenHash]
  );

  if (res.rowCount === 0) return null;
  const row = res.rows[0];
  if (!row.is_active) return null;

  const permRes = await db.query<{ code: string }>(
    `SELECT p.code
     FROM role_permissions rp
     JOIN permissions p ON p.id = rp.permission_id
     WHERE rp.role_id = $1`,
    [row.role_id]
  );

  return {
    id: row.user_id,
    email: row.email,
    fullName: row.full_name,
    phone: row.phone,
    role: row.role_name,
    permissions: permRes.rows.map((p) => p.code),
    emailVerified: row.email_verified,
    sessionId: row.session_id,
  };
}

export async function attachUser(req: Request, _res: Response, next: NextFunction) {
  try {
    const cookieToken = req.cookies?.[SESSION_COOKIE] as string | undefined;
    const authHeader = req.get('authorization');
    const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
    req.user = (await resolveSession(cookieToken || bearerToken)) || undefined;
    next();
  } catch (err) {
    next(err);
  }
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) return next(new UnauthorizedError('Please sign in to continue.'));
  next();
}

export function requireRole(...roles: string[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(new UnauthorizedError());
    if (!roles.includes(req.user.role)) {
      return next(new ForbiddenError(`Requires one of roles: ${roles.join(', ')}`));
    }
    next();
  };
}

export function requirePermission(permission: string) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(new UnauthorizedError());
    if (req.user.role === 'SUPER_ADMIN' || req.user.permissions.includes(permission)) {
      return next();
    }
    return next(new ForbiddenError(`Missing required permission: ${permission}`));
  };
}
