import crypto from 'node:crypto';
import type { DbExecutor } from '../db/client.js';
import { generateCode, randomToken, signQrPayload, verifyQrSignature } from '../utils/crypto.js';
import { realtime } from './realtime.service.js';
import { sendFirebaseNotification } from './firebase.service.js';
import { creditWalletTx, SYSTEM_ACCOUNTS } from './wallet.service.js';

export const LATE_CHECKOUT_HOUR_UTC = 11; // 11:00 hotel policy
export const LATE_FEE_PER_HOUR_PAISE = 50_000; // ₹500/hour late checkout fee

export async function createEntryPassTx(
  tx: DbExecutor,
  params: {
    userId: string;
    passType: 'TOURIST_ENTRY' | 'ATTRACTION_ENTRY' | 'TOUR_PACKAGE' | 'EVENT_ENTRY';
    referenceType?: string;
    referenceId?: string;
    holderName: string;
    title: string;
    locationName: string;
    validFrom: string;
    validUntil: string;
    pricePaise?: number;
  }
) {
  const id = crypto.randomUUID();
  const passCode = generateCode('EP');
  const qrNonce = randomToken(16);
  const qrPayload = signQrPayload(passCode, qrNonce);

  await tx.query(
    `INSERT INTO entry_passes
     (id, pass_code, user_id, pass_type, reference_type, reference_id, holder_name, title, location_name, valid_from, valid_until, price_paise, qr_nonce, qr_payload, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'ACTIVE')`,
    [
      id,
      passCode,
      params.userId,
      params.passType,
      params.referenceType || null,
      params.referenceId || null,
      params.holderName,
      params.title,
      params.locationName,
      params.validFrom,
      params.validUntil,
      params.pricePaise || 0,
      qrNonce,
      qrPayload,
    ]
  );
  const res = await tx.query('SELECT * FROM entry_passes WHERE id = $1', [id]);
  return res.rows[0];
}

export async function createStayPassTx(
  tx: DbExecutor,
  params: {
    userId: string;
    hotelBookingId: string;
    holderName: string;
    hotelName: string;
    roomType: string;
    checkInDate: string;
    checkOutDate: string;
  }
) {
  const id = crypto.randomUUID();
  const passCode = generateCode('SP');
  const qrNonce = randomToken(16);
  const qrPayload = signQrPayload(passCode, qrNonce);

  await tx.query(
    `INSERT INTO stay_passes
     (id, pass_code, user_id, hotel_booking_id, holder_name, hotel_name, room_type, check_in_date, check_out_date, qr_nonce, qr_payload, stay_status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'RESERVED')`,
    [
      id,
      passCode,
      params.userId,
      params.hotelBookingId,
      params.holderName,
      params.hotelName,
      params.roomType,
      params.checkInDate,
      params.checkOutDate,
      qrNonce,
      qrPayload,
    ]
  );
  const res = await tx.query('SELECT * FROM stay_passes WHERE id = $1', [id]);
  return res.rows[0];
}

export function calculateLateCheckout(checkOutDateStr: string, actualCheckout: Date): {
  lateMinutes: number;
  lateFeePaise: number;
} {
  // Expected checkout: check_out_date at 11:00 local server time
  const expected = new Date(`${checkOutDateStr.slice(0, 10)}T11:00:00`);
  const diffMs = actualCheckout.getTime() - expected.getTime();
  if (diffMs <= 30 * 60 * 1000) {
    // 30-minute grace period
    return { lateMinutes: 0, lateFeePaise: 0 };
  }
  const lateMinutes = Math.ceil(diffMs / 60000);
  const billableHours = Math.ceil(lateMinutes / 60);
  return { lateMinutes, lateFeePaise: billableHours * LATE_FEE_PER_HOUR_PAISE };
}

export async function verifyAndOptionallyConsumeQrTx(
  tx: DbExecutor,
  params: {
    qrPayload: string;
    staffUserId: string;
    staffRole?: string;
    action: 'VERIFY' | 'CHECK_IN' | 'CHECK_OUT';
    notes?: string;
  }
) {
  const sigCheck = verifyQrSignature(params.qrPayload);
  let normalizedToken = params.qrPayload.trim();
  if (normalizedToken.includes('token=')) {
    try {
      const parsed = new URL(normalizedToken);
      const t = parsed.searchParams.get('token');
      if (t) normalizedToken = t.trim();
    } catch {
      const m = normalizedToken.match(/[?&]token=([^&]+)/);
      if (m) normalizedToken = decodeURIComponent(m[1]).trim();
    }
  }
  if (!sigCheck.validFormat || !sigCheck.validSignature) {
    await tx.query(
      `INSERT INTO qr_verifications (id, pass_kind, pass_id, pass_code, verified_by_id, result, reason)
       VALUES ($1,'UNKNOWN',NULL,$2,$3,'INVALID_SIGNATURE','QR signature mismatch or tampered payload')`,
      [crypto.randomUUID(), sigCheck.passCode || 'INVALID', params.staffUserId]
    );
    return { valid: false, result: 'INVALID_SIGNATURE', message: 'Invalid or tampered QR signature.' };
  }

  const { passCode } = sigCheck;

  // Check entry_passes first (row lock to prevent duplicate simultaneous scans)
  if (passCode.startsWith('EP-')) {
    const res = await tx.query<{
      id: string;
      pass_code: string;
      user_id: string;
      pass_type: string;
      holder_name: string;
      title: string;
      location_name: string;
      valid_from: string;
      valid_until: string;
      qr_payload: string;
      status: string;
      verification_count: number;
      used_at: string | null;
    }>('SELECT * FROM entry_passes WHERE pass_code = $1 FOR UPDATE', [passCode]);

    if (res.rowCount === 0) {
      await tx.query(
        `INSERT INTO qr_verifications (id, pass_kind, pass_id, pass_code, verified_by_id, result, reason)
         VALUES ($1,'ENTRY',NULL,$2,$3,'NOT_FOUND','Entry pass does not exist')`,
        [crypto.randomUUID(), passCode, params.staffUserId]
      );
      return { valid: false, result: 'NOT_FOUND', message: 'Entry pass not found.' };
    }

    const pass = res.rows[0];
    if (pass.qr_payload !== normalizedToken) {
      return { valid: false, result: 'INVALID_SIGNATURE', message: 'QR payload does not match stored pass.' };
    }

    const now = new Date();
    if (pass.status === 'REVOKED') {
      await tx.query(
        `INSERT INTO qr_verifications (id, pass_kind, pass_id, pass_code, verified_by_id, result, reason)
         VALUES ($1,'ENTRY',$2,$3,$4,'REVOKED','Pass was revoked')`,
        [crypto.randomUUID(), pass.id, pass.pass_code, params.staffUserId]
      );
      return { valid: false, result: 'REVOKED', message: 'This pass has been revoked.', pass };
    }

    if (pass.status === 'USED') {
      await tx.query(
        `INSERT INTO qr_verifications (id, pass_kind, pass_id, pass_code, verified_by_id, result, reason)
         VALUES ($1,'ENTRY',$2,$3,$4,'ALREADY_USED','Duplicate QR scan blocked')`,
        [crypto.randomUUID(), pass.id, pass.pass_code, params.staffUserId]
      );
      return {
        valid: false,
        result: 'ALREADY_USED',
        message: `Duplicate scan blocked! Pass was already used at ${pass.used_at}.`,
        pass,
      };
    }

    if (new Date(pass.valid_until) < now) {
      await tx.query(`UPDATE entry_passes SET status = 'EXPIRED' WHERE id = $1`, [pass.id]);
      await tx.query(
        `INSERT INTO qr_verifications (id, pass_kind, pass_id, pass_code, verified_by_id, result, reason)
         VALUES ($1,'ENTRY',$2,$3,$4,'EXPIRED','Pass validity window has ended')`,
        [crypto.randomUUID(), pass.id, pass.pass_code, params.staffUserId]
      );
      return { valid: false, result: 'EXPIRED', message: 'This pass has expired.', pass };
    }

    if (params.action === 'CHECK_IN' || params.action === 'VERIFY') {
      const consume = params.action === 'CHECK_IN';
      let operatorPayoutPaise = 0;

      await tx.query(
        `UPDATE entry_passes
         SET verification_count = verification_count + 1,
             status = CASE WHEN $2 THEN 'USED' ELSE status END,
             used_at = CASE WHEN $2 THEN NOW() ELSE used_at END
         WHERE id = $1`,
        [pass.id, consume]
      );

      // Settle Tour Package booking payment into the Tour Operator's wallet on QR check-in (idempotent!)
      if (consume && pass.pass_type === 'TOUR_PACKAGE') {
        const refRes = await tx.query<{ reference_id: string | null; reference_type: string | null }>(
          'SELECT reference_id, reference_type FROM entry_passes WHERE id = $1',
          [pass.id]
        );
        const ref = refRes.rows[0];
        if (ref?.reference_type === 'TOUR_BOOKING' && ref.reference_id) {
          const payRes = await tx.query<{ operator_id: string | null; total_paise: number; booking_code: string }>(
            `SELECT t.operator_id, tb.total_paise, tb.booking_code
             FROM tour_bookings tb JOIN tour_packages t ON t.id = tb.tour_package_id
             WHERE tb.id = $1`,
            [ref.reference_id]
          );
          const row = payRes.rows[0];
          if (row?.operator_id && Number(row.total_paise) > 0) {
            operatorPayoutPaise = Number(row.total_paise);
            await creditWalletTx(tx, {
              userId: row.operator_id,
              amountPaise: operatorPayoutPaise,
              sourceAccount: SYSTEM_ACCOUNTS.REVENUE,
              category: 'TOUR_QR_PAYOUT',
              referenceType: 'TOUR_BOOKING',
              referenceId: ref.reference_id,
              description: `Tour QR Check-In Payout (${row.booking_code}) — ${pass.title}`,
              idempotencyKey: `payout:entry:${pass.id}`,
            });
          }
        }
      }

      await tx.query(
        `INSERT INTO qr_verifications (id, pass_kind, pass_id, pass_code, verified_by_id, result, reason)
         VALUES ($1,'ENTRY',$2,$3,$4,'VALID',$5)`,
        [
          crypto.randomUUID(),
          pass.id,
          pass.pass_code,
          params.staffUserId,
          consume ? 'Checked in and marked single-use pass as USED' : 'Verified active pass',
        ]
      );

      if (consume) {
        await tx.query(
          `INSERT INTO checkin_checkout_logs (id, pass_kind, pass_id, pass_code, action, staff_user_id, notes)
           VALUES ($1,'ENTRY',$2,$3,'CHECK_IN',$4,$5)`,
          [crypto.randomUUID(), pass.id, pass.pass_code, params.staffUserId, params.notes || null]
        );
        realtime.sendToUser(pass.user_id, 'pass:updated', {
          passCode: pass.pass_code,
          status: 'USED',
          kind: 'ENTRY',
        });
      }

      realtime.broadcastAdmins('qr:verified', {
        passCode: pass.pass_code,
        kind: 'ENTRY',
        result: 'VALID',
        action: params.action,
      });

      return {
        valid: true,
        result: 'VALID',
        passKind: 'ENTRY',
        ownerPayoutPaise: operatorPayoutPaise,
        message: consume
          ? operatorPayoutPaise > 0
            ? `Tour QR confirmed! ₹${(operatorPayoutPaise / 100).toFixed(2)} credited to your Tour Wallet.`
            : 'Entry approved! Pass marked as USED.'
          : 'Valid active entry pass.',
        pass: { ...pass, status: consume ? 'USED' : pass.status },
      };
    }

    return { valid: false, result: 'BAD_ACTION', message: 'Entry passes only support VERIFY or CHECK_IN.' };
  }

  // Otherwise check stay_passes
  const res = await tx.query<{
    id: string;
    pass_code: string;
    user_id: string;
    hotel_booking_id: string;
    holder_name: string;
    hotel_name: string;
    room_type: string;
    check_in_date: string | Date;
    check_out_date: string | Date;
    qr_payload: string;
    stay_status: string;
    checked_in_at: string | null;
    checked_out_at: string | null;
    late_fee_paise: number;
  }>('SELECT * FROM stay_passes WHERE pass_code = $1 FOR UPDATE', [passCode]);

  if (res.rowCount === 0) {
    await tx.query(
      `INSERT INTO qr_verifications (id, pass_kind, pass_id, pass_code, verified_by_id, result, reason)
       VALUES ($1,'STAY',NULL,$2,$3,'NOT_FOUND','Stay pass does not exist')`,
      [crypto.randomUUID(), passCode, params.staffUserId]
    );
    return { valid: false, result: 'NOT_FOUND', message: 'Stay pass not found.' };
  }

  const stay = res.rows[0];
  if (stay.qr_payload !== normalizedToken) {
    return { valid: false, result: 'INVALID_SIGNATURE', message: 'QR payload does not match stored stay pass.' };
  }

  if (stay.stay_status === 'CANCELLED') {
    return { valid: false, result: 'REVOKED', message: 'This hotel booking was cancelled.', pass: stay };
  }

  // Enforce property ownership for HOTEL_ADMIN accounts
  if (params.staffRole === 'HOTEL_ADMIN') {
    const ownRes = await tx.query<{ owner_id: string | null }>(
      `SELECT h.owner_id
       FROM hotel_bookings hb JOIN hotels h ON h.id = hb.hotel_id
       WHERE hb.id = $1`,
      [stay.hotel_booking_id]
    );
    const ownerId = ownRes.rows[0]?.owner_id;
    if (ownerId && ownerId !== params.staffUserId) {
      return {
        valid: false,
        result: 'WRONG_HOTEL',
        message: 'Access denied: this Stay Pass belongs to another hotel/hostel property.',
      };
    }
  }

  const checkOutStr =
    stay.check_out_date instanceof Date
      ? stay.check_out_date.toISOString().slice(0, 10)
      : String(stay.check_out_date).slice(0, 10);

  if (params.action === 'CHECK_IN') {
    if (stay.stay_status === 'CHECKED_IN') {
      return { valid: false, result: 'ALREADY_USED', message: 'Guest is already checked in.', pass: stay };
    }
    if (stay.stay_status === 'CHECKED_OUT') {
      return { valid: false, result: 'ALREADY_USED', message: 'Stay has already completed.', pass: stay };
    }
    await tx.query(`UPDATE stay_passes SET stay_status = 'CHECKED_IN', checked_in_at = NOW() WHERE id = $1`, [
      stay.id,
    ]);
    await tx.query(`UPDATE hotel_bookings SET status = 'CHECKED_IN' WHERE id = $1`, [stay.hotel_booking_id]);

    // Settle booking payment into the Hotel/Hostel Owner's TOURIFY Wallet on QR confirmation (idempotent!)
    let ownerPayoutPaise = 0;
    const payoutRes = await tx.query<{ owner_id: string | null; total_paise: number; booking_code: string }>(
      `SELECT h.owner_id, hb.total_paise, hb.booking_code
       FROM hotel_bookings hb JOIN hotels h ON h.id = hb.hotel_id
       WHERE hb.id = $1`,
      [stay.hotel_booking_id]
    );
    const ownerRow = payoutRes.rows[0];
    if (ownerRow?.owner_id && Number(ownerRow.total_paise) > 0) {
      ownerPayoutPaise = Number(ownerRow.total_paise);
      await creditWalletTx(tx, {
        userId: ownerRow.owner_id,
        amountPaise: ownerPayoutPaise,
        sourceAccount: SYSTEM_ACCOUNTS.REVENUE,
        category: 'HOSTEL_QR_PAYOUT',
        referenceType: 'HOTEL_BOOKING',
        referenceId: stay.hotel_booking_id,
        description: `Guest QR Check-In Payout (${ownerRow.booking_code}) — ${stay.hotel_name}`,
        idempotencyKey: `payout:stay:${stay.id}`,
      });
    }
    await tx.query(
      `INSERT INTO checkin_checkout_logs (id, pass_kind, pass_id, pass_code, action, staff_user_id, notes)
       VALUES ($1,'STAY',$2,$3,'CHECK_IN',$4,$5)`,
      [crypto.randomUUID(), stay.id, stay.pass_code, params.staffUserId, params.notes || null]
    );
    await tx.query(
      `INSERT INTO qr_verifications (id, pass_kind, pass_id, pass_code, verified_by_id, result, reason)
       VALUES ($1,'STAY',$2,$3,$4,'VALID','Guest checked in')`,
      [crypto.randomUUID(), stay.id, stay.pass_code, params.staffUserId]
    );
    await tx.query(
      `INSERT INTO notifications (id, user_id, category, title, message, metadata)
       VALUES ($1,$2,'BOOKING',$3,$4,$5::jsonb)`,
      [
        crypto.randomUUID(),
        stay.user_id,
        `Check-In Confirmed: ${stay.hotel_name}`,
        `Reception confirmed your Stay Pass ${stay.pass_code}. Enjoy your stay!`,
        JSON.stringify({ passCode: stay.pass_code, status: 'CHECKED_IN' }),
      ]
    );
    realtime.sendToUser(stay.user_id, 'pass:updated', { passCode: stay.pass_code, status: 'CHECKED_IN', kind: 'STAY' });
    sendFirebaseNotification({
      userId: stay.user_id,
      title: `Check-In Confirmed`,
      body: `Welcome to ${stay.hotel_name}! Stay Pass ${stay.pass_code} is checked in.`,
      category: 'BOOKING',
      data: { passCode: stay.pass_code },
    }).catch(() => {});
    return {
      valid: true,
      result: 'VALID',
      passKind: 'STAY',
      ownerPayoutPaise,
      message:
        ownerPayoutPaise > 0
          ? `Check-in confirmed for ${stay.holder_name}. ₹${(ownerPayoutPaise / 100).toFixed(2)} credited to hostel wallet!`
          : `Check-in complete for ${stay.holder_name} at ${stay.hotel_name}.`,
      pass: { ...stay, stay_status: 'CHECKED_IN' },
    };
  }

  if (params.action === 'CHECK_OUT') {
    if (stay.stay_status !== 'CHECKED_IN') {
      return {
        valid: false,
        result: 'ALREADY_USED',
        message: `Cannot check out from status: ${stay.stay_status}. Guest must be checked in first.`,
        pass: stay,
      };
    }
    const { lateMinutes, lateFeePaise } = calculateLateCheckout(checkOutStr, new Date());
    await tx.query(
      `UPDATE stay_passes
       SET stay_status = 'CHECKED_OUT', checked_out_at = NOW(), late_fee_paise = $2
       WHERE id = $1`,
      [stay.id, lateFeePaise]
    );
    await tx.query(`UPDATE hotel_bookings SET status = 'COMPLETED' WHERE id = $1`, [stay.hotel_booking_id]);
    await tx.query(
      `INSERT INTO checkin_checkout_logs (id, pass_kind, pass_id, pass_code, action, staff_user_id, late_minutes, late_fee_paise, notes)
       VALUES ($1,'STAY',$2,$3,'CHECK_OUT',$4,$5,$6,$7)`,
      [
        crypto.randomUUID(),
        stay.id,
        stay.pass_code,
        params.staffUserId,
        lateMinutes,
        lateFeePaise,
        params.notes || null,
      ]
    );
    await tx.query(
      `INSERT INTO qr_verifications (id, pass_kind, pass_id, pass_code, verified_by_id, result, reason)
       VALUES ($1,'STAY',$2,$3,$4,'VALID','Guest checked out')`,
      [crypto.randomUUID(), stay.id, stay.pass_code, params.staffUserId]
    );
    await tx.query(
      `INSERT INTO notifications (id, user_id, category, title, message, metadata)
       VALUES ($1,$2,'BOOKING',$3,$4,$5::jsonb)`,
      [
        crypto.randomUUID(),
        stay.user_id,
        `Check-Out Complete: ${stay.hotel_name}`,
        lateFeePaise > 0
          ? `Checked out of ${stay.hotel_name}. Late fee: Rs. ${(lateFeePaise / 100).toFixed(2)}.`
          : `Checked out on time from ${stay.hotel_name}. Thank you for staying with TOURIFY!`,
        JSON.stringify({ passCode: stay.pass_code, status: 'CHECKED_OUT', lateFeePaise }),
      ]
    );
    realtime.sendToUser(stay.user_id, 'pass:updated', {
      passCode: stay.pass_code,
      status: 'CHECKED_OUT',
      lateFeePaise,
      kind: 'STAY',
    });
    sendFirebaseNotification({
      userId: stay.user_id,
      title: `Check-Out Complete`,
      body: `Thank you for staying at ${stay.hotel_name}!`,
      category: 'BOOKING',
      data: { passCode: stay.pass_code },
    }).catch(() => {});
    return {
      valid: true,
      result: 'VALID',
      passKind: 'STAY',
      lateMinutes,
      lateFeePaise,
      message:
        lateFeePaise > 0
          ? `Check-out complete. Late checkout of ${lateMinutes} min — fee ₹${(lateFeePaise / 100).toFixed(2)}.`
          : `Check-out complete on time for ${stay.holder_name}.`,
      pass: { ...stay, stay_status: 'CHECKED_OUT', late_fee_paise: lateFeePaise },
    };
  }

  await tx.query(
    `INSERT INTO qr_verifications (id, pass_kind, pass_id, pass_code, verified_by_id, result, reason)
     VALUES ($1,'STAY',$2,$3,$4,'VALID','Verified stay pass')`,
    [crypto.randomUUID(), stay.id, stay.pass_code, params.staffUserId]
  );
  return {
    valid: true,
    result: 'VALID',
    passKind: 'STAY',
    message: `Valid stay pass (${stay.stay_status}) for ${stay.hotel_name}.`,
    pass: stay,
  };
}
