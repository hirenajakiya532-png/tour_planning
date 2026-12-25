import nodemailer from 'nodemailer';
import { env, isSmtpConfigured } from '../config/env.js';

export interface OutboxEmail {
  id: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  sentAt: string;
  delivery: 'smtp' | 'dev-outbox';
}

const devOutbox: OutboxEmail[] = [];

const transporter = isSmtpConfigured
  ? nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      auth: {
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
      },
    })
  : null;

export async function sendEmail(to: string, subject: string, html: string, text: string): Promise<void> {
  if (transporter) {
    await transporter.sendMail({
      from: env.EMAIL_FROM,
      to,
      subject,
      html,
      text,
    });
    return;
  }

  // Dev-only fallback: clearly marked as dev-outbox, never pretends SMTP sent it
  if (env.NODE_ENV !== 'production') {
    devOutbox.unshift({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      to,
      subject,
      html,
      text,
      sentAt: new Date().toISOString(),
      delivery: 'dev-outbox',
    });
    if (devOutbox.length > 50) devOutbox.pop();
    if (env.NODE_ENV !== 'test') {
      console.log(`[EMAIL:DEV-OUTBOX] To: ${to} | Subject: ${subject}`);
    }
  }
}

export function getDevOutbox(filterEmail?: string): OutboxEmail[] {
  if (env.NODE_ENV === 'production') return [];
  if (filterEmail) return devOutbox.filter((m) => m.to.toLowerCase() === filterEmail.toLowerCase());
  return devOutbox;
}
