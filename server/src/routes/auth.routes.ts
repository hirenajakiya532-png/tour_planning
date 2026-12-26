import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { db, withTransaction } from '../db/client.js';
import { env } from '../config/env.js';
import { hashPassword, randomToken, sha256, verifyPassword } from '../utils/crypto.js';
import { BadRequestError, ConflictError, NotFoundError, UnauthorizedError } from '../utils/errors.js';
import { validateBody, assertUuid } from '../middleware/validate.js';
import { requireAuth, SESSION_COOKIE } from '../middleware/auth.js';
import { authLimiter } from '../middleware/rateLimit.js';
import { logAudit, reqMeta } from '../services/audit.service.js';
import { ensureWallet } from '../services/wallet.service.js';
import { getDevOutbox, sendEmail } from '../services/email.service.js';

export const authRouter = Router();

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const passwordPolicy = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128)
  .regex(/[A-Z]/, 'Password must include at least one uppercase letter')
  .regex(/[a-z]/, 'Password must include at least one lowercase letter')
  .regex(/[0-9]/, 'Password must include at least one number')
  .regex(/[^A-Za-z0-9]/, 'Password must include at least one symbol');

const OTP_TTL_MS = 10 * 60 * 1000;

function generateOtp6(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

function hashOtp(userId: string, otp: string): string {
  return sha256(`${userId}:${otp}`);
}

const registerSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, 'Name must be at least 2 characters')
    .max(120)
    .regex(/^[A-Za-z\s]+$/, 'Name can only contain letters and spaces'),
  email: z.string().trim().email().max(255).toLowerCase(),
  phone: z
    .string()
    .trim()
    .regex(/^\d{10}$/, 'Mobile number must be exactly 10 digits'),
  password: passwordPolicy,
  accountType: z.enum(['CUSTOMER', 'HOTEL_ADMIN', 'TOUR_OPERATOR']).optional().default('CUSTOMER'),
  // Optional hotel profile created immediately during HOTEL_ADMIN registration
  hotelName: z
    .string()
    .trim()
    .min(2, 'Hotel name must be at least 2 characters')
    .max(160)
    .regex(/^[A-Za-z\s]+$/, 'Hotel name can only contain letters and spaces')
    .optional(),
  hotelCity: z
    .string()
    .trim()
    .min(2, 'City must be at least 2 characters')
    .max(100)
    .regex(/^[A-Za-z\s]+$/, 'City can only contain letters and spaces')
    .optional(),
  hotelAddress: z.string().trim().min(5).max(300).optional(),
  hotelContactPhone: z
    .string()
    .trim()
    .regex(/^\d{10}$/, 'Hotel contact number must be exactly 10 digits')
    .optional(),
  // Optional tour package created immediately during TOUR_OPERATOR registration
  tourTitle: z
    .string()
    .trim()
    .min(3, 'Tour name must be at least 3 characters')
    .max(180)
    .regex(/^[A-Za-z\s]+$/, 'Tour name can only contain letters and spaces')
    .optional(),
  tourCity: z
    .string()
    .trim()
    .min(2, 'City must be at least 2 characters')
    .max(100)
    .regex(/^[A-Za-z\s]+$/, 'City can only contain letters and spaces')
    .optional(),
  tourDurationDays: z.number().int().min(1).max(30).optional(),
  tourPriceInr: z.number().min(100).max(500_000).optional(),
  tourTransport: z.string().trim().min(2).max(160).optional(),
});

const loginSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(1),
});

const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().min(7).max(20).nullable().optional(),
});

const forgotSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
});

const resetSchema = z.object({
  token: z.string().min(16),
  newPassword: passwordPolicy,
});

function setSessionCookie(res: import('express').Response, rawToken: string) {
  res.cookie(SESSION_COOKIE, rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_TTL_MS,
  });
}

async function createSession(userId: string, ip: string, ua: string) {
  const rawToken = randomToken(32);
  const tokenHash = sha256(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  await db.query(
    `INSERT INTO user_sessions (id, user_id, token_hash, ip_address, user_agent, expires_at)
     VALUES ($1,$2,$3,$4,$5,$6)`,
    [crypto.randomUUID(), userId, tokenHash, ip, ua, expiresAt]
  );
  return rawToken;
}

authRouter.post('/register', authLimiter, validateBody(registerSchema), async (req, res, next) => {
  try {
    const {
      fullName,
      email,
      phone,
      password,
      accountType,
      hotelName,
      hotelCity,
      hotelAddress,
      hotelContactPhone,
      tourTitle,
      tourCity,
      tourDurationDays,
      tourPriceInr,
      tourTransport,
    } = req.body;
    const meta = reqMeta(req);

    if (accountType === 'HOTEL_ADMIN' && (!hotelName || !hotelCity || !hotelAddress)) {
      throw new BadRequestError('Please enter Hotel name, city, and full location address.');
    }
    if (accountType === 'TOUR_OPERATOR' && (!tourTitle || !tourCity)) {
      throw new BadRequestError('Please enter your Tour Package title and destination city.');
    }

    const existingEmail = await db.query('SELECT id FROM users WHERE email = $1', [email]);
    if (existingEmail.rowCount > 0) {
      throw new ConflictError('You are already registered with this email. Please sign in instead.');
    }
    if (phone) {
      const existingPhone = await db.query('SELECT id FROM users WHERE phone = $1', [phone]);
      if (existingPhone.rowCount > 0) {
        throw new ConflictError('You are already registered with this mobile number. Please sign in instead.');
      }
    }

    // Security: never allow self-registering as SUPER_ADMIN
    const assignedRole =
      accountType === 'HOTEL_ADMIN'
        ? 'HOTEL_ADMIN'
        : accountType === 'TOUR_OPERATOR'
        ? 'TOUR_OPERATOR'
        : 'CUSTOMER';
    const roleRes = await db.query<{ id: string }>(`SELECT id FROM roles WHERE name = $1`, [assignedRole]);
    if (roleRes.rowCount === 0) throw new Error(`${assignedRole} role missing. Run db:seed.`);

    const userId = crypto.randomUUID();
    const passwordHash = await hashPassword(password);
    const otp = generateOtp6();

    await withTransaction(async (tx) => {
      await tx.query(
        `INSERT INTO users (id, email, password_hash, full_name, phone, role_id, is_active, email_verified)
         VALUES ($1,$2,$3,$4,$5,$6,TRUE,FALSE)`,
        [userId, email, passwordHash, fullName, phone || null, roleRes.rows[0].id]
      );
      await ensureWallet(userId, tx);
      await tx.query(
        `INSERT INTO auth_tokens (id, user_id, purpose, token_hash, expires_at)
         VALUES ($1,$2,'EMAIL_VERIFY',$3,$4)`,
        [crypto.randomUUID(), userId, hashOtp(userId, otp), new Date(Date.now() + OTP_TTL_MS).toISOString()]
      );
      await tx.query(
        `INSERT INTO notifications (id, user_id, category, title, message, metadata)
         VALUES ($1,$2,'SECURITY','Welcome to TOURIFY','Your account is ready. Enter the 6-digit OTP sent to your email to verify your account.','{}')`,
        [crypto.randomUUID(), userId]
      );

      // Automatically create live Hotel/Hostel profile during owner signup
      if (assignedRole === 'HOTEL_ADMIN' && hotelName && hotelCity && hotelAddress) {
        const destRes = await tx.query<{ id: string; latitude: number; longitude: number }>(
          'SELECT id, latitude, longitude FROM destinations WHERE city ILIKE $1 OR name ILIKE $1 LIMIT 1',
          [`%${hotelCity}%`]
        );
        const fallbackDest =
          destRes.rowCount > 0
            ? destRes.rows[0]
            : (await tx.query<{ id: string; latitude: number; longitude: number }>('SELECT id, latitude, longitude FROM destinations LIMIT 1')).rows[0];

        if (fallbackDest) {
          const hotelId = crypto.randomUUID();
          const slug = `${hotelName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${hotelId.slice(0, 6)}`;
          const defaultPricePaise = 150000; // ₹1,500/night default (editable in Hotel Portal)
          const contactPhone = hotelContactPhone || phone;
          const photo = 'https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=1000&q=80';

          await tx.query(
            `INSERT INTO hotels
             (id, destination_id, owner_id, slug, name, city, address, description, star_rating, rating, review_count, min_price_paise, amenities, photos, latitude, longitude, contact_phone, contact_email, check_in_time, check_out_time, is_active, data_source)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,4,4.5,0,$9,$10::jsonb,$11::jsonb,$12,$13,$14,$15,'14:00','11:00',TRUE,'PARTNER_LISTING')`,
            [
              hotelId,
              fallbackDest.id,
              userId,
              slug,
              hotelName,
              hotelCity,
              hotelAddress,
              `${hotelName} located in ${hotelCity}. Contact ${contactPhone} or ${email} for assistance.`,
              defaultPricePaise,
              JSON.stringify(['Free Wi-Fi', '24h Reception']),
              JSON.stringify([photo]),
              fallbackDest.latitude,
              fallbackDest.longitude,
              contactPhone,
              email,
            ]
          );

          await tx.query(
            `INSERT INTO hotel_rooms (id, hotel_id, room_type, description, price_paise, max_guests, total_inventory, amenities, photo_url, is_active)
             VALUES ($1,$2,'Standard Room / Dorm',$3,$4,2,5,$5::jsonb,$6,TRUE)`,
            [
              crypto.randomUUID(),
              hotelId,
              `Standard accommodation at ${hotelName}.`,
              defaultPricePaise,
              JSON.stringify(['Free Wi-Fi', '24h Reception']),
              photo,
            ]
          );
        }
      }

      // Automatically create initial Tour Package during TOUR_OPERATOR signup
      if (assignedRole === 'TOUR_OPERATOR' && tourTitle && tourCity) {
        const destRes = await tx.query<{ id: string }>(
          'SELECT id FROM destinations WHERE city ILIKE $1 OR name ILIKE $1 LIMIT 1',
          [`%${tourCity}%`]
        );
        const fallbackDest =
          destRes.rowCount > 0
            ? destRes.rows[0]
            : (await tx.query<{ id: string }>('SELECT id FROM destinations LIMIT 1')).rows[0];

        if (fallbackDest) {
          const tourId = crypto.randomUUID();
          const slug = `${tourTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${tourId.slice(0, 6)}`;
          const pricePaise = Math.round((tourPriceInr || 4999) * 100);
          const days = tourDurationDays || 3;
          const transport = tourTransport || 'AC Coach + Local Guide';
          const photo = 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?auto=format&fit=crop&w=1000&q=80';

          await tx.query(
            `INSERT INTO tour_packages
             (id, destination_id, operator_id, slug, title, summary, duration_days, price_paise, max_group_size, highlights, inclusions, transport_info, image_url, rating, review_count, is_trending, is_active)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,15,$9::jsonb,$10::jsonb,$11,$12,4.7,0,TRUE,TRUE)`,
            [
              tourId,
              fallbackDest.id,
              userId,
              slug,
              tourTitle,
              `${tourTitle} in ${tourCity} operated by ${fullName}. Contact ${phone} or ${email}.`,
              days,
              pricePaise,
              JSON.stringify([tourCity, 'Guided Sightseeing']),
              JSON.stringify(['Transport', 'Local Guide', 'Entry Pass']),
              transport,
              photo,
            ]
          );
        }
      }
    });

    await sendEmail(
      email,
      'Your TOURIFY Verification OTP',
      `<div style="font-family:Inter,Arial,sans-serif;padding:24px;color:#0B1F3A"><h2>Verify your email</h2><p>Hello ${fullName},</p><p>Use this 6-digit OTP to verify your TOURIFY account (valid for 10 minutes):</p><div style="font-size:32px;font-weight:800;letter-spacing:8px;padding:16px 24px;background:#f1f5f9;border-radius:12px;display:inline-block;margin:12px 0">${otp}</div><p style="font-size:12px;color:#64748b">If you did not request this, please ignore this email.</p></div>`,
      `Hello ${fullName}, your TOURIFY verification OTP is: ${otp} (valid for 10 minutes).`
    );

    const sessionToken = await createSession(userId, meta.ipAddress, meta.userAgent);
    setSessionCookie(res, sessionToken);

    await logAudit({
      userId,
      action: 'USER_REGISTERED',
      entityType: 'USER',
      entityId: userId,
      status: 'SUCCESS',
      ...meta,
      metadata: { email },
    });

    res.status(201).json({
      user: {
        id: userId,
        email,
        fullName,
        phone: phone || null,
        role: assignedRole,
        emailVerified: false,
      },
      otpSent: true,
      ...(env.NODE_ENV !== 'production' ? { devOtp: otp } : {}),
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/login', authLimiter, validateBody(loginSchema), async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const meta = reqMeta(req);

    const userRes = await db.query<{
      id: string;
      email: string;
      password_hash: string;
      full_name: string;
      phone: string | null;
      is_active: boolean;
      email_verified: boolean;
      failed_login_attempts: number;
      locked_until: string | Date | null;
      role_name: string;
    }>(
      `SELECT u.*, r.name AS role_name
       FROM users u JOIN roles r ON r.id = u.role_id
       WHERE u.email = $1`,
      [email]
    );

    if (userRes.rowCount === 0) {
      await logAudit({
        action: 'LOGIN_FAILED',
        entityType: 'USER',
        status: 'FAILURE',
        ...meta,
        metadata: { email, reason: 'USER_NOT_FOUND' },
      });
      throw new UnauthorizedError('Invalid email or password.');
    }

    const user = userRes.rows[0];
    if (!user.is_active) {
      await logAudit({
        userId: user.id,
        action: 'LOGIN_BLOCKED',
        entityType: 'USER',
        entityId: user.id,
        status: 'BLOCKED',
        ...meta,
        metadata: { reason: 'ACCOUNT_DISABLED' },
      });
      throw new UnauthorizedError('Account has been disabled. Please contact support.');
    }

    if (user.locked_until && new Date(user.locked_until) > new Date()) {
      await logAudit({
        userId: user.id,
        action: 'LOGIN_BLOCKED',
        entityType: 'USER',
        entityId: user.id,
        status: 'BLOCKED',
        ...meta,
        metadata: { reason: 'BRUTE_FORCE_LOCKOUT' },
      });
      throw new UnauthorizedError('Account temporarily locked due to repeated failed attempts. Try again in 15 minutes.');
    }

    const valid = await verifyPassword(password, user.password_hash);
    if (!valid) {
      const attempts = user.failed_login_attempts + 1;
      const lockedUntil =
        attempts >= MAX_FAILED_ATTEMPTS ? new Date(Date.now() + LOCKOUT_MINUTES * 60_000).toISOString() : null;
      await db.query(
        'UPDATE users SET failed_login_attempts = $1, locked_until = $2 WHERE id = $3',
        [attempts, lockedUntil, user.id]
      );
      await logAudit({
        userId: user.id,
        action: 'LOGIN_FAILED',
        entityType: 'USER',
        entityId: user.id,
        status: 'FAILURE',
        ...meta,
        metadata: { attempts, locked: Boolean(lockedUntil) },
      });
      throw new UnauthorizedError(
        lockedUntil
          ? 'Too many failed attempts. Account locked for 15 minutes.'
          : 'Invalid email or password.'
      );
    }

    await db.query(
      'UPDATE users SET failed_login_attempts = 0, locked_until = NULL, last_login_at = NOW() WHERE id = $1',
      [user.id]
    );

    const sessionToken = await createSession(user.id, meta.ipAddress, meta.userAgent);
    setSessionCookie(res, sessionToken);

    await logAudit({
      userId: user.id,
      action: 'USER_LOGIN',
      entityType: 'USER',
      entityId: user.id,
      status: 'SUCCESS',
      ...meta,
      metadata: { role: user.role_name },
    });

    res.json({
      user: {
        id: user.id,
        email: user.email,
        fullName: user.full_name,
        phone: user.phone,
        role: user.role_name,
        emailVerified: user.email_verified,
      },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', async (req, res, next) => {
  try {
    const rawToken = req.cookies?.[SESSION_COOKIE] as string | undefined;
    if (rawToken) {
      await db.query('UPDATE user_sessions SET revoked_at = NOW() WHERE token_hash = $1', [sha256(rawToken)]);
    }
    res.clearCookie(SESSION_COOKIE, { path: '/' });
    if (req.user) {
      await logAudit({
        userId: req.user.id,
        action: 'USER_LOGOUT',
        entityType: 'SESSION',
        entityId: req.user.sessionId,
        status: 'SUCCESS',
        ...reqMeta(req),
      });
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout-all', requireAuth, async (req, res, next) => {
  try {
    await db.query('UPDATE user_sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL', [
      req.user!.id,
    ]);
    res.clearCookie(SESSION_COOKIE, { path: '/' });
    await logAudit({
      userId: req.user!.id,
      action: 'ALL_SESSIONS_REVOKED',
      entityType: 'USER',
      entityId: req.user!.id,
      status: 'SUCCESS',
      ...reqMeta(req),
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', (req, res) => {
  if (!req.user) return res.json({ user: null });
  res.json({ user: req.user });
});

authRouter.patch('/profile', requireAuth, validateBody(updateProfileSchema), async (req, res, next) => {
  try {
    const { fullName, phone } = req.body;
    await db.query(
      `UPDATE users
       SET full_name = COALESCE($1, full_name),
           phone = CASE WHEN $2 THEN $3 ELSE phone END,
           updated_at = NOW()
       WHERE id = $4`,
      [fullName ?? null, phone !== undefined, phone ?? null, req.user!.id]
    );
    const updated = await db.query<{
      id: string;
      email: string;
      full_name: string;
      phone: string | null;
      email_verified: boolean;
    }>('SELECT id, email, full_name, phone, email_verified FROM users WHERE id = $1', [req.user!.id]);
    await logAudit({
      userId: req.user!.id,
      action: 'PROFILE_UPDATED',
      entityType: 'USER',
      entityId: req.user!.id,
      status: 'SUCCESS',
      ...reqMeta(req),
    });
    const u = updated.rows[0];
    res.json({
      user: {
        ...req.user!,
        fullName: u.full_name,
        phone: u.phone,
        emailVerified: u.email_verified,
      },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/sessions', requireAuth, async (req, res, next) => {
  try {
    const rows = await db.query(
      `SELECT id, ip_address, user_agent, expires_at, created_at,
              (id = $2) AS is_current
       FROM user_sessions
       WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > NOW()
       ORDER BY created_at DESC`,
      [req.user!.id, req.user!.sessionId]
    );
    res.json({ sessions: rows.rows });
  } catch (err) {
    next(err);
  }
});

authRouter.delete('/sessions/:id', requireAuth, async (req, res, next) => {
  try {
    const sid = assertUuid(String(req.params.id), 'sessionId');
    await db.query('UPDATE user_sessions SET revoked_at = NOW() WHERE id = $1 AND user_id = $2', [
      sid,
      req.user!.id,
    ]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

authRouter.post(
  '/resend-otp',
  authLimiter,
  validateBody(z.object({ email: z.string().trim().email().toLowerCase() })),
  async (req, res, next) => {
    try {
      const { email } = req.body;
      const uRes = await db.query<{ id: string; full_name: string; email_verified: boolean }>(
        'SELECT id, full_name, email_verified FROM users WHERE email = $1',
        [email]
      );

      let devOtp: string | undefined;
      if (uRes.rowCount > 0 && !uRes.rows[0].email_verified) {
        const user = uRes.rows[0];
        const otp = generateOtp6();
        await withTransaction(async (tx) => {
          await tx.query(
            `UPDATE auth_tokens SET used_at = NOW() WHERE user_id = $1 AND purpose = 'EMAIL_VERIFY' AND used_at IS NULL`,
            [user.id]
          );
          await tx.query(
            `INSERT INTO auth_tokens (id, user_id, purpose, token_hash, expires_at)
             VALUES ($1,$2,'EMAIL_VERIFY',$3,$4)`,
            [crypto.randomUUID(), user.id, hashOtp(user.id, otp), new Date(Date.now() + OTP_TTL_MS).toISOString()]
          );
        });

        await sendEmail(
          email,
          'Your New TOURIFY Verification OTP',
          `<div style="font-family:Inter,Arial,sans-serif;padding:24px;color:#0B1F3A"><h2>Verification OTP</h2><p>Hello ${user.full_name},</p><p>Your new 6-digit OTP (valid for 10 minutes):</p><div style="font-size:32px;font-weight:800;letter-spacing:8px;padding:16px 24px;background:#f1f5f9;border-radius:12px;display:inline-block;margin:12px 0">${otp}</div></div>`,
          `Your new TOURIFY verification OTP is: ${otp} (valid for 10 minutes).`
        );
        if (env.NODE_ENV !== 'production') devOtp = otp;
      }

      res.json({
        ok: true,
        message: 'If your account exists and is unverified, a 6-digit OTP has been sent to your email.',
        ...(devOtp ? { devOtp } : {}),
      });
    } catch (err) {
      next(err);
    }
  }
);

authRouter.post(
  '/verify-email',
  authLimiter,
  validateBody(
    z.object({
      email: z.string().trim().email().toLowerCase(),
      otp: z.string().trim().regex(/^\d{6}$/, 'OTP must be exactly 6 digits'),
    })
  ),
  async (req, res, next) => {
    try {
      const { email, otp } = req.body;
      const uRes = await db.query<{ id: string }>('SELECT id FROM users WHERE email = $1', [email]);
      if (uRes.rowCount === 0) throw new BadRequestError('Invalid email or OTP.');

      const userId = uRes.rows[0].id;
      const tokRes = await db.query<{ id: string }>(
        `SELECT id FROM auth_tokens
         WHERE user_id = $1 AND token_hash = $2 AND purpose = 'EMAIL_VERIFY'
           AND used_at IS NULL AND expires_at > NOW()`,
        [userId, hashOtp(userId, otp)]
      );
      if (tokRes.rowCount === 0) throw new BadRequestError('Invalid or expired 6-digit OTP.');

      const tokId = tokRes.rows[0].id;
      await withTransaction(async (tx) => {
        await tx.query('UPDATE auth_tokens SET used_at = NOW() WHERE id = $1', [tokId]);
        await tx.query('UPDATE users SET email_verified = TRUE, email_verified_at = NOW() WHERE id = $1', [userId]);
      });

      await logAudit({
        userId,
        action: 'EMAIL_VERIFIED_OTP',
        entityType: 'USER',
        entityId: userId,
        status: 'SUCCESS',
        ...reqMeta(req),
      });

      res.json({ ok: true, message: 'Email verified successfully via OTP.' });
    } catch (err) {
      next(err);
    }
  }
);

authRouter.post('/forgot-password', authLimiter, validateBody(forgotSchema), async (req, res, next) => {
  try {
    const { email } = req.body;
    const uRes = await db.query<{ id: string; full_name: string }>('SELECT id, full_name FROM users WHERE email = $1', [email]);
    let devToken: string | undefined;

    if (uRes.rowCount > 0) {
      const user = uRes.rows[0];
      const token = randomToken(24);
      await db.query(
        `INSERT INTO auth_tokens (id, user_id, purpose, token_hash, expires_at)
         VALUES ($1,$2,'PASSWORD_RESET',$3,$4)`,
        [crypto.randomUUID(), user.id, sha256(token), new Date(Date.now() + 60 * 60_000).toISOString()]
      );
      await sendEmail(
        email,
        'Reset your TOURIFY password',
        `<p>Hello ${user.full_name},</p><p>Use token: <code>${token}</code></p><p>Link: ${env.CLIENT_ORIGIN}/reset-password?token=${token}</p>`,
        `Reset token: ${token}`
      );
      if (env.NODE_ENV !== 'production') devToken = token;

      await logAudit({
        userId: user.id,
        action: 'PASSWORD_RESET_REQUESTED',
        entityType: 'USER',
        entityId: user.id,
        status: 'SUCCESS',
        ...reqMeta(req),
      });
    }

    // Always return generic success to prevent email enumeration
    res.json({
      ok: true,
      message: 'If an account matches that email, a password reset link has been sent.',
      ...(devToken ? { devResetToken: devToken } : {}),
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/reset-password', authLimiter, validateBody(resetSchema), async (req, res, next) => {
  try {
    const { token, newPassword } = req.body;
    const tokRes = await db.query<{ id: string; user_id: string }>(
      `SELECT id, user_id FROM auth_tokens
       WHERE token_hash = $1 AND purpose = 'PASSWORD_RESET' AND used_at IS NULL AND expires_at > NOW()`,
      [sha256(token)]
    );
    if (tokRes.rowCount === 0) throw new BadRequestError('Invalid or expired password reset token.');

    const tok = tokRes.rows[0];
    const newHash = await hashPassword(newPassword);

    await withTransaction(async (tx) => {
      await tx.query('UPDATE auth_tokens SET used_at = NOW() WHERE id = $1', [tok.id]);
      await tx.query(
        'UPDATE users SET password_hash = $1, failed_login_attempts = 0, locked_until = NULL, updated_at = NOW() WHERE id = $2',
        [newHash, tok.user_id]
      );
      // Security: revoke all existing sessions on password reset
      await tx.query('UPDATE user_sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL', [
        tok.user_id,
      ]);
    });

    await logAudit({
      userId: tok.user_id,
      action: 'PASSWORD_RESET_COMPLETED',
      entityType: 'USER',
      entityId: tok.user_id,
      status: 'SUCCESS',
      ...reqMeta(req),
    });

    res.json({ ok: true, message: 'Password updated. Please sign in with your new password.' });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/dev-outbox', (_req, res, next) => {
  if (env.NODE_ENV === 'production') {
    return next(new NotFoundError('Dev outbox is disabled in production.'));
  }
  res.json({ emails: getDevOutbox() });
});
