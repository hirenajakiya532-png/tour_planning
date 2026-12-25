import http from 'node:http';
import { initDatabase, closeDatabase, db } from '../db/client.js';
import { createApp } from '../app.js';

async function main() {
  await initDatabase({ dialect: 'mysql' });
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as { port: number }).port;
  const base = `http://127.0.0.1:${port}`;

  // Bootstrap CSRF
  const hRes = await fetch(`${base}/api/health`);
  const csrf = (hRes.headers.getSetCookie?.() || [])
    .find((c) => c.startsWith('tourify_csrf='))
    ?.split(';')[0].split('=')[1] || '';

  // Login as traveler
  const loginRes = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: `tourify_csrf=${csrf}`, 'X-CSRF-Token': csrf },
    body: JSON.stringify({ email: 'traveler@tourify.demo', password: 'TourifyUser#2026' }),
  });
  const cookieHeader = [
    `tourify_csrf=${csrf}`,
    ...(loginRes.headers.getSetCookie?.() || [])
      .filter((c) => c.startsWith('tourify_session='))
      .map((c) => c.split(';')[0]),
  ].join('; ');

  // Trigger test push
  const pushRes = await fetch(`${base}/api/notifications/test-push`, {
    method: 'POST',
    headers: { Cookie: cookieHeader, 'X-CSRF-Token': csrf },
  });
  console.log('TEST_PUSH_STATUS:', pushRes.status);
  console.log('TEST_PUSH_BODY:', JSON.stringify(await pushRes.json()));

  const cnt = await db.query<{ cnt: string }>('SELECT COUNT(*) AS cnt FROM notifications');
  const fcmTokens = await db.query<{ cnt: string }>('SELECT COUNT(*) AS cnt FROM firebase_fcm_tokens');
  console.log('MYSQL_NOTIFICATIONS_COUNT:', cnt.rows[0].cnt, '| REGISTERED_FCM_TOKENS:', fcmTokens.rows[0].cnt);

  await new Promise<void>((r) => server.close(() => r()));
  await closeDatabase();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
