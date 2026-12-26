import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ path: path.resolve(process.cwd(), '../.env') });
dotenv.config();

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173'),
  TRUST_PROXY: z
    .string()
    .optional()
    .transform((v) => v === 'true' || v === '1'),

  // Database selector: mysql | postgres | embedded-pglite
  DB_CLIENT: z.enum(['mysql', 'postgres', 'embedded-pglite', 'auto']).default('auto'),

  // MySQL / MariaDB (e.g. XAMPP local or Aiven / TiDB Serverless cloud)
  MYSQL_HOST: z.string().default('127.0.0.1'),
  MYSQL_PORT: z.coerce.number().int().default(3306),
  MYSQL_USER: z.string().default('root'),
  MYSQL_PASSWORD: z.string().default(''),
  MYSQL_DATABASE: z.string().default('tour'),
  MYSQL_SSL: z.string().optional().default('false'),
  MYSQL_SSL_REJECT_UNAUTHORIZED: z.string().optional().default('true'),

  // PostgreSQL
  DATABASE_URL: z.string().optional().default(''),
  PGLITE_DATA_DIR: z.string().default('./data/pgdata'),

  // Redis (optional)
  REDIS_URL: z.string().optional().default(''),

  // Firebase (Notifications, FCM & optional Auth)
  FIREBASE_PROJECT_ID: z.string().default('tour-f5f41'),
  FIREBASE_SERVICE_ACCOUNT_PATH: z.string().optional().default(''),
  FIREBASE_SERVICE_ACCOUNT_JSON: z.string().optional().default(''),

  // Security secrets
  SESSION_SECRET: z
    .string()
    .min(16)
    .default('dev-only-session-secret-change-me-before-production-32bytes'),
  QR_SIGNING_SECRET: z
    .string()
    .min(16)
    .default('dev-only-qr-signing-secret-change-me-before-production-32bytes'),
  PASSWORD_PEPPER: z
    .string()
    .min(8)
    .default('dev-only-password-pepper-change-me-before-production'),

  // Razorpay
  RAZORPAY_KEY_ID: z.string().optional().default(''),
  RAZORPAY_KEY_SECRET: z.string().optional().default(''),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional().default(''),

  // Optional external stock photo APIs (server-side only; never exposed to client)
  UNSPLASH_ACCESS_KEY: z.string().optional().default(''),
  PEXELS_API_KEY: z.string().optional().default(''),

  // SMTP
  SMTP_HOST: z.string().optional().default(''),
  SMTP_PORT: z.coerce.number().int().default(587),
  SMTP_SECURE: z
    .string()
    .optional()
    .transform((v) => v === 'true' || v === '1'),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASS: z.string().optional().default(''),
  EMAIL_FROM: z.string().default('no-reply@tourify.example'),
});

const parsed = EnvSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;

if (env.NODE_ENV === 'production') {
  if (
    env.SESSION_SECRET.startsWith('dev-only-') ||
    env.QR_SIGNING_SECRET.startsWith('dev-only-') ||
    env.PASSWORD_PEPPER.startsWith('dev-only-')
  ) {
    throw new Error('Production environment must override all dev-only security secrets.');
  }
}

export const isRazorpayLive = Boolean(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET);
export const isSmtpConfigured = Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS);

export function resolveDbMode(): 'mysql' | 'postgres' | 'embedded-pglite' {
  if (env.NODE_ENV === 'test') return 'embedded-pglite';
  const hasExternalMysql = Boolean(
    env.MYSQL_HOST && env.MYSQL_HOST !== '127.0.0.1' && env.MYSQL_HOST !== 'localhost'
  );
  if (env.DB_CLIENT === 'mysql') {
    if (env.NODE_ENV === 'production' && !hasExternalMysql) {
      console.warn(
        '[DB] MYSQL_HOST not set for cloud production — starting with embedded-pglite until MYSQL_HOST is configured.'
      );
      return 'embedded-pglite';
    }
    return 'mysql';
  }
  if (env.DB_CLIENT !== 'auto') return env.DB_CLIENT;
  if (env.DATABASE_URL) return 'postgres';
  if (hasExternalMysql) return 'mysql';
  return 'embedded-pglite';
}

export const dbMode = resolveDbMode();
