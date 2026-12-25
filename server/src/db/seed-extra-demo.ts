import crypto from 'node:crypto';
import { initDatabase, closeDatabase, db } from '../db/client.js';
import { signQrPayload, randomToken } from '../utils/crypto.js';
import { logAudit } from '../services/audit.service.js';

function detId(key: string): string {
  const hash = crypto.createHash('sha256').update(`tourify:${key}`).digest('hex');
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

async function main() {
  await initDatabase({ dialect: 'mysql' });

  const travelerId = detId('user:traveler');
  const adminId = detId('user:admin');
  const hotelAdminId = detId('user:hotel');

  // 1. Demo Sandbox Payment Transaction
  await db.query(
    `INSERT INTO payment_transactions
     (id, user_id, idempotency_key, provider, mode, purpose, provider_order_id, provider_payment_id, amount_paise, currency, method, status, metadata)
     VALUES ($1,$2,'demo-seed-pay-001','RAZORPAY','sandbox','WALLET_TOPUP','order_sbx_DEMO001','pay_sbx_DEMO001',5000000,'INR','UPI','CAPTURED',$3)
     ON CONFLICT (id) DO NOTHING`,
    [detId('pay:demo-001'), travelerId, JSON.stringify({ note: 'Sample sandbox wallet top-up record' })]
  );

  // 2. Demo Tour Booking + Tour Entry Pass
  const tourPkg = await db.query<{ id: string; title: string; price_paise: number }>(
    `SELECT id, title, price_paise FROM tour_packages WHERE slug = 'goa-coastal-escape-4d'`
  );
  if (tourPkg.rowCount > 0) {
    const pkg = tourPkg.rows[0];
    const tbId = detId('tb:demo-goa-001');
    const subtotal = Number(pkg.price_paise) * 2;
    const tax = Math.round(subtotal * 0.05);
    const total = subtotal + tax;
    await db.query(
      `INSERT INTO tour_bookings
       (id, booking_code, user_id, tour_package_id, travel_date, travelers, subtotal_paise, tax_paise, total_paise, status, payment_status)
       VALUES ($1,'TBK-DEMO101',$2,$3,'2027-02-10',2,$4,$5,$6,'CONFIRMED','PAID')
       ON CONFLICT (id) DO NOTHING`,
      [tbId, travelerId, pkg.id, subtotal, tax, total]
    );
    const epId = detId('ep:demo-tour-001');
    const nonce = randomToken(16);
    const qrPayload = signQrPayload('EP-DEMO102', nonce);
    await db.query(
      `INSERT INTO entry_passes
       (id, pass_code, user_id, pass_type, reference_type, reference_id, holder_name, title, location_name, valid_from, valid_until, price_paise, qr_nonce, qr_payload, status)
       VALUES ($1,'EP-DEMO102',$2,'TOUR_PACKAGE','TOUR_BOOKING',$3,'Ananya Kapoor',$4,'Goa Coast & Beaches','2027-02-10 00:00:00','2027-02-13 23:59:59',$5,$6,$7,'ACTIVE')
       ON CONFLICT (id) DO NOTHING`,
      [epId, travelerId, tbId, pkg.title, total, nonce, qrPayload]
    );
  }

  // 3. Demo Restaurant Table Reservation
  const rest = await db.query<{ id: string }>(`SELECT id FROM restaurants WHERE slug = 'coastal-spice-shack'`);
  if (rest.rowCount > 0) {
    await db.query(
      `INSERT INTO restaurant_reservations
       (id, reservation_code, user_id, restaurant_id, reservation_time, party_size, status, notes)
       VALUES ($1,'TB-DEMO201',$2,$3,'2027-01-16 19:30:00',2,'CONFIRMED','Window table requested')
       ON CONFLICT (id) DO NOTHING`,
      [detId('res:demo-001'), travelerId, rest.rows[0].id]
    );
  }

  // 4. Demo Support Ticket
  await db.query(
    `INSERT INTO support_tickets
     (id, ticket_code, user_id, subject, category, message, status, admin_reply)
     VALUES ($1,'SUP-DEMO301',$2,'Request early check-in at Azure Bay','BOOKING','Arriving around 11:30 AM at Panaji. Can early check-in be noted?','RESOLVED','Noted on booking HB-SAMPLE101. Subject to room readiness.')
     ON CONFLICT (id) DO NOTHING`,
    [detId('ticket:demo-001'), travelerId]
  );

  // 5. Demo QR Verification & Check-In Log (against existing Stay Pass)
  const stayPass = await db.query<{ id: string; pass_code: string }>('SELECT id, pass_code FROM stay_passes LIMIT 1');
  if (stayPass.rowCount > 0) {
    const sp = stayPass.rows[0];
    await db.query(
      `INSERT INTO qr_verifications
       (id, pass_kind, pass_id, pass_code, verified_by_id, result, reason)
       VALUES ($1,'STAY',$2,$3,$4,'VALID','Pre-arrival demo verification check')
       ON CONFLICT (id) DO NOTHING`,
      [detId('qrv:demo-001'), sp.id, sp.pass_code, hotelAdminId]
    );
    await db.query(
      `INSERT INTO checkin_checkout_logs
       (id, pass_kind, pass_id, pass_code, action, staff_user_id, late_minutes, late_fee_paise, notes)
       VALUES ($1,'STAY',$2,$3,'CHECK_IN',$4,0,0,'Sample check-in event for demo visibility')
       ON CONFLICT (id) DO NOTHING`,
      [detId('cico:demo-001'), sp.id, sp.pass_code, hotelAdminId]
    );
  }

  // 6. Demo Refund Record (historical processed sample)
  const hb = await db.query<{ id: string }>('SELECT id FROM hotel_bookings LIMIT 1');
  if (hb.rowCount > 0) {
    await db.query(
      `INSERT INTO refunds
       (id, refund_code, user_id, payment_transaction_id, reference_type, reference_id, amount_paise, reason, status, processed_by_id, processed_at)
       VALUES ($1,'RF-DEMO401',$2,$3,'HOTEL_BOOKING',$4,150000,'Sample partial promotional adjustment','PROCESSED',$5,NOW())
       ON CONFLICT (id) DO NOTHING`,
      [detId('refund:demo-001'), travelerId, detId('pay:demo-001'), hb.rows[0].id, adminId]
    );
  }

  // Append one tamper-evident audit entry
  const existingAudit = await db.query<{ cnt: string }>(
    `SELECT COUNT(*) AS cnt FROM audit_logs WHERE action = 'DEMO_RECORDS_POPULATED'`
  );
  if (Number(existingAudit.rows[0].cnt) === 0) {
    await logAudit({
      userId: adminId,
      action: 'DEMO_RECORDS_POPULATED',
      entityType: 'SYSTEM',
      status: 'SUCCESS',
      metadata: { note: 'Populated sample operational records across all MySQL tour tables.' },
    });
  }

  console.log('=== UPDATED MYSQL `tour` ROW COUNTS ===');
  const tablesRes = await db.query<Record<string, string>>('SHOW TABLES');
  for (const r of tablesRes.rows) {
    const t = Object.values(r)[0];
    const cnt = await db.query<{ cnt: string }>(`SELECT COUNT(*) AS cnt FROM \`${t}\``);
    console.log(`${t.padEnd(28)} ${cnt.rows[0].cnt}`);
  }

  await closeDatabase();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
