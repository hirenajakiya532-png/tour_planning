import http from 'node:http';
import { initDatabase, closeDatabase, db } from '../db/client.js';
import { createApp } from '../app.js';

async function main() {
  await initDatabase({ dialect: 'mysql' });

  // 1. Verify immutability triggers in live MySQL `tour`
  for (const tbl of ['audit_logs', 'wallet_transactions']) {
    try {
      await db.query(`DELETE FROM ${tbl}`);
      throw new Error(`TRIGGER_MISSING:${tbl}`);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      if (!msg.includes('append-only')) throw e;
      console.log(`TRIGGER_OK (${tbl}): ${msg}`);
    }
  }

  // 2. Verify double-entry ledger balance in live MySQL `tour`
  const ledger = await db.query<{ debits: string; credits: string }>(
    `SELECT SUM(CASE WHEN entry_type='DEBIT' THEN amount_paise ELSE 0 END) AS debits,
            SUM(CASE WHEN entry_type='CREDIT' THEN amount_paise ELSE 0 END) AS credits
     FROM wallet_transactions`
  );
  console.log('MYSQL_LEDGER:', ledger.rows[0]);
  if (Number(ledger.rows[0].debits) !== Number(ledger.rows[0].credits)) {
    throw new Error('LEDGER_IMBALANCE');
  }

  // 3. Spin up Express app against live MySQL `tour` and verify health + login + hotels + admin audit chain
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as { port: number }).port;
  const base = `http://127.0.0.1:${port}`;

  const hRes = await fetch(`${base}/api/health`);
  const cookies = hRes.headers.getSetCookie?.() || [];
  const csrf = cookies.find((c) => c.startsWith('tourify_csrf='))?.split(';')[0].split('=')[1] || '';
  console.log('HEALTH:', JSON.stringify(await hRes.json()));

  const loginRes = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: `tourify_csrf=${csrf}`, 'X-CSRF-Token': csrf },
    body: JSON.stringify({ email: 'admin@tourify.demo', password: 'TourifyAdmin#2026' }),
  });
  const sessionCookie = (loginRes.headers.getSetCookie?.() || []).map((c) => c.split(';')[0]).join('; ');
  console.log('LOGIN_STATUS:', loginRes.status);

  const hotelsRes = await fetch(`${base}/api/hotels`);
  const hotelsData = (await hotelsRes.json()) as { hotels: Array<{ name: string; amenities: unknown }> };
  console.log('HOTELS_COUNT:', hotelsData.hotels.length, 'SAMPLE_AMENITIES_TYPE:', Array.isArray(hotelsData.hotels[0].amenities));

  const verifyRes = await fetch(`${base}/api/admin/audit-logs/verify`, {
    headers: { Cookie: sessionCookie },
  });
  console.log('AUDIT_CHAIN_VERIFY:', await verifyRes.json());

  await new Promise<void>((r) => server.close(() => r()));
  await closeDatabase();
}

main().catch((err) => {
  console.error('MYSQL_SMOKE_FAIL:', err);
  process.exit(1);
});
