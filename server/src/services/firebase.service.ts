import fs from 'node:fs';
import path from 'node:path';
import { initializeApp, cert, getApps, type ServiceAccount } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';
import { getAuth } from 'firebase-admin/auth';
import { env } from '../config/env.js';
import { db } from '../db/client.js';

let firebaseReady = false;
let initAttempted = false;
let lastInitReason = 'FIREBASE_SERVICE_ACCOUNT_PATH / FIREBASE_SERVICE_ACCOUNT_JSON not configured';

/**
 * Initializes Firebase Admin SDK (modular v13+) for project `tour-f5f41`
 * (Notifications / FCM push alerts & optional Firebase Auth token verification).
 * MySQL (`tour`) remains the authoritative database for hotel bookings, payments, wallets, passes & audit logs.
 */
export function initFirebase(): void {
  if (initAttempted) return;
  initAttempted = true;

  try {
    let serviceAccount: ServiceAccount | null = null;

    if (env.FIREBASE_SERVICE_ACCOUNT_JSON) {
      serviceAccount = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON) as ServiceAccount;
    } else if (env.FIREBASE_SERVICE_ACCOUNT_PATH) {
      const candidates = [
        path.resolve(process.cwd(), env.FIREBASE_SERVICE_ACCOUNT_PATH),
        path.resolve(process.cwd(), 'server', env.FIREBASE_SERVICE_ACCOUNT_PATH),
      ];
      const foundPath = candidates.find((p) => fs.existsSync(p));
      if (foundPath) {
        serviceAccount = JSON.parse(fs.readFileSync(foundPath, 'utf8')) as ServiceAccount;
      } else {
        lastInitReason = `Service account file not found at ${candidates[0]}`;
      }
    }

    if (serviceAccount) {
      if (getApps().length === 0) {
        initializeApp({
          credential: cert(serviceAccount),
          projectId: env.FIREBASE_PROJECT_ID || 'tour-f5f41',
        });
      }
      firebaseReady = true;
      lastInitReason = 'connected';
      console.log(`[FIREBASE] Connected to project ${env.FIREBASE_PROJECT_ID || 'tour-f5f41'} (Notifications / FCM ready)`);
    }
  } catch (err) {
    lastInitReason = err instanceof Error ? err.message : 'Firebase initialization error';
    console.warn('[FIREBASE] Running without live push credentials:', lastInitReason);
  }
}

export function getFirebaseStatus() {
  initFirebase();
  return {
    projectId: env.FIREBASE_PROJECT_ID || 'tour-f5f41',
    configured: firebaseReady,
    mode: firebaseReady ? 'live-fcm' : 'awaiting-service-account-key',
    role: 'Notifications, real-time push alerts & optional Firebase Auth',
    note: firebaseReady
      ? 'Firebase Admin SDK connected for real-time FCM push notifications.'
      : `${lastInitReason}. Notifications are persisted in MySQL and delivered in-app via SSE.`,
  };
}

/**
 * Dispatches a push notification via Firebase Cloud Messaging (FCM) to registered device tokens
 * while always keeping the persistent notification record inside MySQL (`notifications` table).
 */
export async function sendFirebaseNotification(params: {
  userId: string;
  title: string;
  body: string;
  category?: string;
  data?: Record<string, string>;
}): Promise<{ delivered: number; firebaseMessageId: string | null; mode: 'live-fcm' | 'db-sse-only' }> {
  initFirebase();
  if (!firebaseReady) {
    return { delivered: 0, firebaseMessageId: null, mode: 'db-sse-only' };
  }

  try {
    const tokRes = await db.query<{ fcm_token: string }>(
      'SELECT fcm_token FROM firebase_fcm_tokens WHERE user_id = $1',
      [params.userId]
    );
    const tokens = tokRes.rows.map((r) => r.fcm_token).filter(Boolean);
    if (tokens.length === 0) {
      return { delivered: 0, firebaseMessageId: null, mode: 'live-fcm' };
    }

    const resp = await getMessaging().sendEachForMulticast({
      tokens,
      notification: { title: params.title, body: params.body },
      data: {
        category: params.category || 'GENERAL',
        ...(params.data || {}),
      },
    });

    const firstId = resp.responses.find((r) => r.success)?.messageId || null;
    return { delivered: resp.successCount, firebaseMessageId: firstId, mode: 'live-fcm' };
  } catch (err) {
    console.warn('[FIREBASE] Push dispatch failed:', err);
    return { delivered: 0, firebaseMessageId: null, mode: 'live-fcm' };
  }
}

export async function verifyFirebaseIdToken(idToken: string) {
  initFirebase();
  if (!firebaseReady) {
    throw new Error('Firebase Admin credentials are not configured on the server.');
  }
  return getAuth().verifyIdToken(idToken);
}
