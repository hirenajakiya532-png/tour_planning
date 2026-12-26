import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { initDatabase, closeDatabase, db } from '../db/client.js';
import { seedDatabase } from '../db/seed.js';
import { createApp } from '../app.js';

class TestClient {
  private baseUrl: string;
  private cookies = new Map<string, string>();

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  private cookieHeader(): string {
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }

  private storeCookies(headers: Headers) {
    const setCookies = headers.getSetCookie?.() || [];
    for (const sc of setCookies) {
      const pair = sc.split(';')[0];
      const eq = pair.indexOf('=');
      if (eq > 0) {
        const name = pair.slice(0, eq).trim();
        const val = pair.slice(eq + 1).trim();
        if (val) this.cookies.set(name, val);
        else this.cookies.delete(name);
      }
    }
  }

  async ensureCsrf() {
    if (!this.cookies.has('tourify_csrf')) {
      await this.request('GET', '/api/health');
    }
  }

  async request<T = Record<string, unknown>>(
    method: string,
    path: string,
    body?: unknown,
    opts?: { skipCsrf?: boolean }
  ): Promise<{ status: number; data: T }> {
    const headers: Record<string, string> = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const cookie = this.cookieHeader();
    if (cookie) headers['Cookie'] = cookie;
    if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && !opts?.skipCsrf) {
      const csrf = this.cookies.get('tourify_csrf');
      if (csrf) headers['X-CSRF-Token'] = csrf;
    }

    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    this.storeCookies(res.headers);
    const data = (await res.json()) as T;
    return { status: res.status, data };
  }
}

let server: http.Server;
let baseUrl: string;

describe('TOURIFY Full-Stack API & Security Tests', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    await initDatabase({ memory: true });
    await seedDatabase();
    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await closeDatabase();
  });

  it('GET /api/health returns ok and transparent runtime modes', async () => {
    const client = new TestClient(baseUrl);
    const res = await client.request<{ status: string; modes: { payments: string } }>('GET', '/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.data.status, 'ok');
    assert.equal(res.data.modes.payments, 'sandbox-dev');
  });

  it('CSRF middleware blocks state-changing requests without token', async () => {
    const client = new TestClient(baseUrl);
    await client.ensureCsrf();
    const res = await client.request('POST', '/api/auth/login', { email: 'x@y.com', password: 'z' }, { skipCsrf: true });
    assert.equal(res.status, 403);
  });

  it('Public catalog endpoints return seeded destinations, hotels, restaurants, tours', async () => {
    const client = new TestClient(baseUrl);
    const d = await client.request<{ destinations: unknown[] }>('GET', '/api/destinations');
    const h = await client.request<{ hotels: unknown[] }>('GET', '/api/hotels');
    const r = await client.request<{ restaurants: unknown[] }>('GET', '/api/restaurants');
    const t = await client.request<{ tours: unknown[] }>('GET', '/api/tours');
    assert.ok(d.data.destinations.length >= 6);
    assert.ok(h.data.hotels.length >= 5);
    assert.ok(r.data.restaurants.length >= 4);
    assert.ok(t.data.tours.length >= 4);
  });

  it('Auth lifecycle: register, email verify, RBAC denied on admin, logout', async () => {
    const client = new TestClient(baseUrl);
    await client.ensureCsrf();

    // Strict validation rejects digits in name, non-10-digit phone, or password without symbol
    const badInput = await client.request('POST', '/api/auth/register', {
      fullName: 'Test123',
      email: 'bad@example.com',
      phone: '12345',
      password: 'WeakPassword1',
    });
    assert.equal(badInput.status, 400);

    const reg = await client.request<{ user: { email: string }; otpSent: boolean; devOtp: string }>(
      'POST',
      '/api/auth/register',
      {
        fullName: 'Test Explorer',
        email: 'explorer.test@example.com',
        phone: '9876543210',
        password: 'StrongPassword#1',
      }
    );
    assert.equal(reg.status, 201);
    assert.equal(reg.data.otpSent, true);
    assert.match(reg.data.devOtp, /^\d{6}$/);

    // Wrong OTP must fail
    const badOtp = await client.request('POST', '/api/auth/verify-email', {
      email: 'explorer.test@example.com',
      otp: '000000',
    });
    assert.equal(badOtp.status, 400);

    // Resend OTP issues fresh 6-digit OTP and invalidates old one
    const resent = await client.request<{ devOtp: string }>('POST', '/api/auth/resend-otp', {
      email: 'explorer.test@example.com',
    });
    assert.equal(resent.status, 200);
    assert.match(resent.data.devOtp, /^\d{6}$/);

    // Valid OTP verifies email
    const ver = await client.request('POST', '/api/auth/verify-email', {
      email: 'explorer.test@example.com',
      otp: resent.data.devOtp,
    });
    assert.equal(ver.status, 200);

    // RBAC: customer cannot access admin or QR check-in
    const adminAttempt = await client.request('GET', '/api/admin/overview');
    assert.equal(adminAttempt.status, 403);
    const checkinAttempt = await client.request('GET', '/api/checkin/logs');
    assert.equal(checkinAttempt.status, 403);

    const out = await client.request('POST', '/api/auth/logout');
    assert.equal(out.status, 200);
  });

  it('Brute-force protection locks account after 5 consecutive failed logins', async () => {
    const client = new TestClient(baseUrl);
    await client.ensureCsrf();

    await client.request('POST', '/api/auth/register', {
      fullName: 'Lockout Test',
      email: 'lockout@example.com',
      phone: '9123456789',
      password: 'ValidPassword#9',
    });
    await client.request('POST', '/api/auth/logout');

    for (let i = 0; i < 5; i++) {
      const bad = await client.request('POST', '/api/auth/login', {
        email: 'lockout@example.com',
        password: 'WrongPassword#1',
      });
      assert.equal(bad.status, 401);
    }

    // Even valid password must now be rejected due to active lockout
    const locked = await client.request('POST', '/api/auth/login', {
      email: 'lockout@example.com',
      password: 'ValidPassword#9',
    });
    assert.equal(locked.status, 401);
    assert.match(JSON.stringify(locked.data), /locked/i);
  });

  it('Double-entry wallet & Razorpay sandbox payment verify signatures & idempotency', async () => {
    const client = new TestClient(baseUrl);
    await client.ensureCsrf();
    await client.request('POST', '/api/auth/login', {
      email: 'traveler@tourify.demo',
      password: 'TourifyUser#2026',
    });

    const beforeW = await client.request<{ wallet: { balance_paise: number } }>('GET', '/api/wallet');
    const initialBal = Number(beforeW.data.wallet.balance_paise);

    const order = await client.request<{ orderId: string }>('POST', '/api/payments/create-order', {
      amountInr: 2000,
      method: 'UPI',
      idempotencyKey: 'test-idemp-topup-001',
    });
    assert.equal(order.status, 201);

    // Idempotent replay returns exact same order
    const replay = await client.request<{ orderId: string; idempotentReplay: boolean }>(
      'POST',
      '/api/payments/create-order',
      { amountInr: 2000, method: 'UPI', idempotencyKey: 'test-idemp-topup-001' }
    );
    assert.equal(replay.data.orderId, order.data.orderId);
    assert.equal(replay.data.idempotentReplay, true);

    // Tampered signature must be rejected
    const badSig = await client.request('POST', '/api/payments/verify', {
      orderId: order.data.orderId,
      paymentId: 'pay_fake_123',
      signature: '0'.repeat(64),
    });
    assert.equal(badSig.status, 400);

    // Create a fresh order to complete cleanly with valid HMAC signature
    const order2 = await client.request<{ orderId: string }>('POST', '/api/payments/create-order', {
      amountInr: 2000,
      method: 'UPI',
      idempotencyKey: 'test-idemp-topup-002',
    });
    const sbx = await client.request<{ orderId: string; paymentId: string; signature: string }>(
      'POST',
      '/api/payments/sandbox/complete-order',
      { orderId: order2.data.orderId }
    );
    const verified = await client.request<{ newBalancePaise: number }>('POST', '/api/payments/verify', sbx.data);
    assert.equal(verified.status, 200);
    assert.equal(verified.data.newBalancePaise, initialBal + 200_000);

    // Double-entry invariant: sum of DEBITs must equal sum of CREDITs across wallet_transactions
    const ledgerCheck = await db.query<{ debits: string; credits: string }>(
      `SELECT
         COALESCE(SUM(CASE WHEN entry_type='DEBIT' THEN amount_paise ELSE 0 END), 0)::text AS debits,
         COALESCE(SUM(CASE WHEN entry_type='CREDIT' THEN amount_paise ELSE 0 END), 0)::text AS credits
       FROM wallet_transactions`
    );
    assert.equal(ledgerCheck.rows[0].debits, ledgerCheck.rows[0].credits);

    // Wallet statement downloads as real PDF (not CSV)
    const pdfRes = await fetch(`${baseUrl}/api/wallet/statement`, {
      headers: { Cookie: client['cookieHeader']() },
    });
    assert.equal(pdfRes.status, 200);
    assert.match(pdfRes.headers.get('content-type') || '', /application\/pdf/i);
    assert.match(pdfRes.headers.get('content-disposition') || '', /tourify-wallet-statement\.pdf/i);
    const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
    assert.equal(pdfBuf.subarray(0, 5).toString('ascii'), '%PDF-');
  });

  it('Hotel booking prevents double booking, issues Stay Pass, and refunds on cancellation', async () => {
    const client = new TestClient(baseUrl);
    await client.ensureCsrf();
    await client.request('POST', '/api/auth/login', {
      email: 'traveler@tourify.demo',
      password: 'TourifyUser#2026',
    });

    const detail = await client.request<{
      hotel: { id: string };
      rooms: Array<{ id: string; total_inventory: number; price_paise: number }>;
    }>('GET', '/api/hotels/azure-bay-resort-goa?checkIn=2027-06-01&checkOut=2027-06-03');
    const suite = detail.data.rooms.find((r) => r.total_inventory === 3) || detail.data.rooms[0];

    // Exceeding room inventory must fail with 409 Conflict
    const overbook = await client.request('POST', '/api/hotels/book', {
      hotelId: detail.data.hotel.id,
      roomId: suite.id,
      checkInDate: '2027-06-01',
      checkOutDate: '2027-06-03',
      guests: 2,
      roomsCount: suite.total_inventory + 1,
    });
    assert.equal(overbook.status, 409);

    // Valid booking succeeds and creates Stay Pass
    const booked = await client.request<{ booking: { id: string }; stayPass: { pass_code: string } }>(
      'POST',
      '/api/hotels/book',
      {
        hotelId: detail.data.hotel.id,
        roomId: suite.id,
        checkInDate: '2027-06-01',
        checkOutDate: '2027-06-03',
        guests: 2,
        roomsCount: 1,
        idempotencyKey: 'test-hb-001',
      }
    );
    assert.equal(booked.status, 201);
    assert.ok(booked.data.stayPass.pass_code.startsWith('SP-'));

    // Cancellation issues refund
    const cancel = await client.request<{ ok: boolean; refundedPaise: number }>(
      'POST',
      `/api/hotels/bookings/${booked.data.booking.id}/cancel`
    );
    assert.equal(cancel.status, 200);
    assert.ok(cancel.data.refundedPaise > 0);
  });

  it('QR pass verification blocks replay & tampering, and audit chain stays intact', async () => {
    const userClient = new TestClient(baseUrl);
    await userClient.ensureCsrf();
    await userClient.request('POST', '/api/auth/login', {
      email: 'traveler@tourify.demo',
      password: 'TourifyUser#2026',
    });

    const bought = await userClient.request<{ pass: { qr_payload: string } }>('POST', '/api/passes/purchase', {
      passType: 'ATTRACTION_ENTRY',
      title: 'Test Fort Entry',
      locationName: 'Jaipur',
      validFrom: new Date().toISOString().slice(0, 10),
      validDays: 2,
    });
    assert.equal(bought.status, 201);
    const qr = bought.data.pass.qr_payload;

    const adminClient = new TestClient(baseUrl);
    await adminClient.ensureCsrf();
    await adminClient.request('POST', '/api/auth/login', {
      email: 'admin@tourify.demo',
      password: 'TourifyAdmin#2026',
    });

    // Tampered signature rejected
    const bad = await adminClient.request<{ result: string }>('POST', '/api/checkin/scan', {
      qrPayload: `${qr.slice(0, -2)}ff`,
      action: 'VERIFY',
    });
    assert.equal(bad.data.result, 'INVALID_SIGNATURE');

    // Public Google Lens verification URL returns safe pass info & rejects tampered signature
    const pubValid = await adminClient.request<{ valid: boolean; pass: { title: string } }>(
      'GET',
      `/api/passes/public-verify?token=${encodeURIComponent(qr)}`
    );
    assert.equal(pubValid.status, 200);
    assert.equal(pubValid.data.valid, true);
    assert.equal(pubValid.data.pass.title, 'Test Fort Entry');

    const pubBad = await adminClient.request<{ valid: boolean; result: string }>(
      'GET',
      `/api/passes/public-verify?token=${encodeURIComponent(`${qr.slice(0, -2)}ff`)}`
    );
    assert.equal(pubBad.data.valid, false);
    assert.equal(pubBad.data.result, 'INVALID_SIGNATURE');

    // First CHECK_IN succeeds (even when given full deployed URL from QR scan)
    const first = await adminClient.request<{ valid: boolean; result: string }>('POST', '/api/checkin/scan', {
      qrPayload: `https://tourify.vercel.app/pass-verify?token=${encodeURIComponent(qr)}`,
      action: 'CHECK_IN',
    });
    assert.equal(first.data.valid, true);
    assert.equal(first.data.result, 'VALID');

    // Replay CHECK_IN is blocked
    const replay = await adminClient.request<{ valid: boolean; result: string }>('POST', '/api/checkin/scan', {
      qrPayload: qr,
      action: 'CHECK_IN',
    });
    assert.equal(replay.data.valid, false);
    assert.equal(replay.data.result, 'ALREADY_USED');

    // Verify immutable SHA-256 audit log chain
    const chain = await adminClient.request<{ valid: boolean; checked: number }>('GET', '/api/admin/audit-logs/verify');
    assert.equal(chain.status, 200);
    assert.equal(chain.data.valid, true);
    assert.ok(chain.data.checked >= 5);
  });

  it('Database triggers enforce immutability on audit_logs and wallet_transactions', async () => {
    await assert.rejects(async () => {
      await db.query(`DELETE FROM audit_logs`);
    });
    await assert.rejects(async () => {
      await db.query(`DELETE FROM wallet_transactions`);
    });
  });

  it('Hotel Owner portal: create hostel profile, guest books QR Stay Pass, owner confirms check-in', async () => {
    // 1. Register Hotel/Hostel owner (with hostel name, location & contact details)
    const owner = new TestClient(baseUrl);
    await owner.ensureCsrf();
    const oReg = await owner.request<{ user: { role: string } }>('POST', '/api/auth/register', {
      fullName: 'Hostel Owner',
      email: 'owner.portal@example.com',
      phone: '9898989898',
      password: 'OwnerPassword#1',
      accountType: 'HOTEL_ADMIN',
      hotelName: 'Sunrise Signup Hostel',
      hotelCity: 'Panaji',
      hotelAddress: '99 Beach Road, Panaji, Goa',
      hotelContactPhone: '9811122233',
    });
    assert.equal(oReg.status, 201);
    assert.equal(oReg.data.user.role, 'HOTEL_ADMIN');

    // Verify auto-created hostel exposes contact details to clients
    const publicList = await owner.request<{ hotels: Array<{ name: string; contact_phone: string; contact_email: string }> }>('GET', '/api/hotels?q=Sunrise');
    assert.ok(publicList.data.hotels.some((h) => h.name === 'Sunrise Signup Hostel' && h.contact_phone === '9811122233' && h.contact_email === 'owner.portal@example.com'));

    // 2. Owner adds their hostel profile + room + photo + food menu item
    const created = await owner.request<{ hotel: { id: string; slug: string }; room: { id: string } }>(
      'POST',
      '/api/hotels/partner/create',
      {
        destinationSlug: 'goa',
        name: 'Backpacker Nest Hostel',
        city: 'Panaji',
        address: '12 Beach Lane, Panaji',
        description: 'Friendly boutique hostel with rooftop deck and Wi-Fi.',
        starRating: 4,
        roomType: 'Private Sea Room',
        pricePerNightInr: 1500,
        maxGuests: 2,
        totalInventory: 5,
      }
    );
    assert.equal(created.status, 201);

    const addPhoto = await owner.request<{ photos: string[] }>(
      'POST',
      `/api/hotels/partner/${created.data.hotel.id}/photos`,
      { photoUrl: 'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?auto=format&fit=crop&w=800&q=80' }
    );
    assert.equal(addPhoto.status, 201);
    assert.ok(addPhoto.data.photos.length >= 1);

    const addFood = await owner.request('POST', `/api/hotels/partner/${created.data.hotel.id}/food-menu`, {
      itemName: 'Masala Chai & Bun Maska',
      category: 'Breakfast',
      priceInr: 120,
      isVeg: true,
    });
    assert.equal(addFood.status, 201);

    // Public hotel detail returns the added food menu
    const detail = await owner.request<{ foodMenu: Array<{ item_name: string }> }>(
      'GET',
      `/api/hotels/${created.data.hotel.slug}`
    );
    assert.ok(detail.data.foodMenu.some((i) => i.item_name === 'Masala Chai & Bun Maska'));

    // 3. Guest books the new hostel and gets Stay Pass QR
    const guest = new TestClient(baseUrl);
    await guest.ensureCsrf();
    await guest.request('POST', '/api/auth/login', {
      email: 'traveler@tourify.demo',
      password: 'TourifyUser#2026',
    });
    const book = await guest.request<{ stayPass: { qr_payload: string } }>('POST', '/api/hotels/book', {
      hotelId: created.data.hotel.id,
      roomId: created.data.room.id,
      checkInDate: '2027-08-01',
      checkOutDate: '2027-08-02',
      guests: 2,
      roomsCount: 1,
    });
    assert.equal(book.status, 201);
    const qr = book.data.stayPass.qr_payload;

    // 4. Different hotel admin CANNOT confirm this property's QR
    const otherOwner = new TestClient(baseUrl);
    await otherOwner.ensureCsrf();
    await otherOwner.request('POST', '/api/auth/login', {
      email: 'hotel@tourify.demo',
      password: 'TourifyHotel#2026',
    });
    const denied = await otherOwner.request<{ valid: boolean; result: string }>('POST', '/api/checkin/scan', {
      qrPayload: qr,
      action: 'CHECK_IN',
    });
    assert.equal(denied.data.valid, false);
    assert.equal(denied.data.result, 'WRONG_HOTEL');

    // 5. Actual owner confirms guest QR -> CHECKED_IN + payout credited to owner wallet!
    const confirmed = await owner.request<{ valid: boolean; result: string; ownerPayoutPaise: number }>(
      'POST',
      '/api/checkin/scan',
      {
        qrPayload: qr,
        action: 'CHECK_IN',
      }
    );
    assert.equal(confirmed.data.valid, true);
    assert.equal(confirmed.data.result, 'VALID');
    assert.ok(confirmed.data.ownerPayoutPaise > 0);

    const ownerPortal = await owner.request<{ walletBalancePaise: number }>('GET', '/api/hotels/partner/my-hotels');
    assert.equal(ownerPortal.data.walletBalancePaise, confirmed.data.ownerPayoutPaise);

    // 6. Hotel Owner cannot manually add money (withdraw only!)
    const blockAdd = await owner.request('POST', '/api/payments/create-order', {
      amountInr: 1000,
      method: 'UPI',
      idempotencyKey: 'owner-should-fail-001',
    });
    assert.equal(blockAdd.status, 403);

    // 7. Hotel Owner withdraws ₹500 from earned balance
    const wd = await owner.request<{ ok: boolean; newBalancePaise: number }>('POST', '/api/wallet/withdraw', {
      amountInr: 500,
      payoutDestination: 'backpacker@upi',
      idempotencyKey: 'wd-test-001',
    });
    assert.equal(wd.status, 201);
    assert.equal(wd.data.newBalancePaise, confirmed.data.ownerPayoutPaise - 50_000);

    // 8. Hotel Owner scans QR to CHECK_OUT guest
    const outRes = await owner.request<{ valid: boolean; pass: { stay_status: string } }>('POST', '/api/checkin/scan', {
      qrPayload: qr,
      action: 'CHECK_OUT',
    });
    assert.equal(outRes.data.valid, true);
    assert.equal(outRes.data.pass.stay_status, 'CHECKED_OUT');

    // 9. Other hotel admin CANNOT notify this hotel's guests; real owner CAN
    const blockNotify = await otherOwner.request('POST', '/api/hotels/partner/notify-guests', {
      hotelId: created.data.hotel.id,
      title: 'Fake Alert',
      message: 'Should be blocked by ownership check.',
    });
    assert.equal(blockNotify.status, 403);

    const okNotify = await owner.request<{ ok: boolean; notifiedCount: number }>(
      'POST',
      '/api/hotels/partner/notify-guests',
      {
        hotelId: created.data.hotel.id,
        title: 'Breakfast Ready',
        message: 'Complimentary breakfast is served from 8 AM to 10 AM.',
      }
    );
    assert.equal(okNotify.status, 200);
    assert.equal(okNotify.data.notifiedCount, 1);
  });

  it('Tour Operator signup creates initial tour and displays client booking requests', async () => {
    const op = new TestClient(baseUrl);
    await op.ensureCsrf();
    const oReg = await op.request<{ user: { role: string } }>('POST', '/api/auth/register', {
      fullName: 'Tour Guide',
      email: 'tour.op.test@example.com',
      phone: '9777766666',
      password: 'TourPassword#1',
      accountType: 'TOUR_OPERATOR',
      tourTitle: 'Sunset Desert Jeep Tour',
      tourCity: 'Jaipur',
      tourDurationDays: 2,
      tourPriceInr: 3500,
      tourTransport: '4x4 Jeep + Guide',
    });
    assert.equal(oReg.status, 201);
    assert.equal(oReg.data.user.role, 'TOUR_OPERATOR');

    const beforePortal = await op.request<{ tours: Array<{ id: string; title: string }> }>(
      'GET',
      '/api/tours/operator/my-tours'
    );
    assert.ok(beforePortal.data.tours.some((t) => t.title === 'Sunset Desert Jeep Tour'));
    const createdTour = beforePortal.data.tours.find((t) => t.title === 'Sunset Desert Jeep Tour')!;

    // Client books the operator's tour
    const client = new TestClient(baseUrl);
    await client.ensureCsrf();
    await client.request('POST', '/api/auth/login', {
      email: 'traveler@tourify.demo',
      password: 'TourifyUser#2026',
    });
    const booked = await client.request('POST', '/api/tours/book', {
      tourPackageId: createdTour.id,
      travelDate: '2027-09-10',
      travelers: 2,
    });
    assert.equal(booked.status, 201);

    // Operator sees client request with name, email, phone & QR pass
    const afterPortal = await op.request<{
      clientRequests: Array<{ client_email: string; tour_title: string; pass_code: string; qr_payload: string }>;
    }>('GET', '/api/tours/operator/my-tours');
    assert.equal(afterPortal.data.clientRequests.length, 1);
    assert.equal(afterPortal.data.clientRequests[0].client_email, 'traveler@tourify.demo');
    assert.equal(afterPortal.data.clientRequests[0].tour_title, 'Sunset Desert Jeep Tour');
    assert.ok(afterPortal.data.clientRequests[0].pass_code.startsWith('EP-'));

    // Operator scans client QR -> credits Tour Wallet!
    const scanRes = await op.request<{ valid: boolean; ownerPayoutPaise: number }>('POST', '/api/checkin/scan', {
      qrPayload: afterPortal.data.clientRequests[0].qr_payload,
      action: 'CHECK_IN',
    });
    assert.equal(scanRes.data.valid, true);
    assert.ok(scanRes.data.ownerPayoutPaise > 0);

    const paidPortal = await op.request<{ walletBalancePaise: number }>('GET', '/api/tours/operator/my-tours');
    assert.equal(paidPortal.data.walletBalancePaise, scanRes.data.ownerPayoutPaise);

    // Operator can create a tour with ANY free-text destination name (no preset dropdown required)
    const customTour = await op.request<{ tour: { destination_name: string } }>('POST', '/api/tours', {
      destinationName: 'Dwarka & Somnath',
      title: 'Dwarka Temple Coastal Circuit',
      summary: 'Two days covering Dwarka temple, Bet Dwarka ferry, and Somnath sunset aarti.',
      durationDays: 2,
      priceInr: 4200,
      transportInfo: 'AC Coach + Guide',
    });
    assert.equal(customTour.status, 201);
    assert.equal(customTour.data.tour.destination_name, 'Dwarka & Somnath');

    // Operator sends notification ONLY to clients who booked their tour
    const notifyRes = await op.request<{ ok: boolean; notifiedCount: number }>(
      'POST',
      '/api/tours/operator/notify-clients',
      {
        tourPackageId: createdTour.id,
        title: 'Pickup Reminder',
        message: 'Your 4x4 jeep leaves at 6:00 AM sharp from the main gate.',
      }
    );
    assert.equal(notifyRes.status, 200);
    assert.equal(notifyRes.data.notifiedCount, 1);
  });

  it('Client reviews work for Hotel, Food (Restaurant), and Tour with live rating recalculation', async () => {
    const reviewer = new TestClient(baseUrl);
    await reviewer.ensureCsrf();
    const reg = await reviewer.request('POST', '/api/auth/register', {
      fullName: 'Happy Reviewer',
      email: 'reviewer.test@example.com',
      phone: '9111222333',
      password: 'ReviewPassword#1',
    });
    assert.equal(reg.status, 201);

    const hotels = await reviewer.request<{ hotels: Array<{ id: string }> }>('GET', '/api/hotels');
    const rests = await reviewer.request<{ restaurants: Array<{ id: string; slug: string }> }>('GET', '/api/restaurants');
    const tours = await reviewer.request<{ tours: Array<{ id: string }> }>('GET', '/api/tours');
    const hotelId = hotels.data.hotels[0].id;
    const restId = rests.data.restaurants[0].id;
    const restSlug = rests.data.restaurants[0].slug;
    const tourId = tours.data.tours[0].id;

    // 404 for unknown targetId
    const bad = await reviewer.request('POST', '/api/reviews', {
      targetType: 'HOTEL',
      targetId: '00000000-0000-4000-8000-000000000099',
      rating: 5,
      title: 'Ghost Hotel',
      comment: 'This hotel does not exist in database.',
    });
    assert.equal(bad.status, 404);

    // Submit Hotel, Food (Restaurant), and Tour reviews
    const hRev = await reviewer.request<{ review: { id: string }; stats: { reviewCount: number; averageRating: number } }>('POST', '/api/reviews', {
      targetType: 'HOTEL',
      targetId: hotelId,
      rating: 5,
      title: 'Spotless rooms',
      comment: 'Loved the stay, clean beds, and warm reception staff.',
    });
    assert.equal(hRev.status, 201);
    assert.ok(hRev.data.stats.reviewCount >= 1);

    const fRev = await reviewer.request<{ review: { id: string } }>('POST', '/api/reviews', {
      targetType: 'RESTAURANT',
      targetId: restId,
      rating: 4,
      title: 'Fresh local food',
      comment: 'Delicious seafood curry and quick table service.',
    });
    assert.equal(fRev.status, 201);

    // Restaurant detail endpoint returns reviews
    const restDetail = await reviewer.request<{ reviews: Array<{ id: string }> }>('GET', `/api/restaurants/${restSlug}`);
    assert.ok(restDetail.data.reviews.some((r) => r.id === fRev.data.review.id));

    const tRev = await reviewer.request<{ review: { id: string } }>('POST', '/api/reviews', {
      targetType: 'TOUR',
      targetId: tourId,
      rating: 5,
      title: 'Unforgettable tour',
      comment: 'Well-organized itinerary, comfortable transport, and great guide.',
    });
    assert.equal(tRev.status, 201);

    // GET /api/reviews?targetType=TOUR&targetId=...
    const tList = await reviewer.request<{ reviews: Array<{ id: string }>; stats: { reviewCount: number } }>(
      'GET',
      `/api/reviews?targetType=TOUR&targetId=${tourId}`
    );
    assert.equal(tList.status, 200);
    assert.ok(tList.data.reviews.some((r) => r.id === tRev.data.review.id));

    // Delete own review recalculates stats
    const del = await reviewer.request<{ ok: boolean; stats: { reviewCount: number } }>(
      'DELETE',
      `/api/reviews/${hRev.data.review.id}`
    );
    assert.equal(del.status, 200);
    assert.equal(del.data.ok, true);
    assert.equal(del.data.stats.reviewCount, hRev.data.stats.reviewCount - 1);
  });

  it('Duplicate registration by email or mobile returns 409 "You are already registered"', async () => {
    const dup = new TestClient(baseUrl);
    await dup.ensureCsrf();

    const dupEmail = await dup.request<{ error: { message: string } }>('POST', '/api/auth/register', {
      fullName: 'Duplicate Person',
      email: 'explorer.test@example.com',
      phone: '9444555666',
      password: 'DupPassword#1',
    });
    assert.equal(dupEmail.status, 409);
    assert.match(dupEmail.data.error.message, /already registered/i);

    const dupPhone = await dup.request<{ error: { message: string } }>('POST', '/api/auth/register', {
      fullName: 'Duplicate Phone',
      email: 'fresh.email@example.com',
      phone: '9876543210',
      password: 'DupPassword#1',
    });
    assert.equal(dupPhone.status, 409);
    assert.match(dupPhone.data.error.message, /already registered/i);
  });

  it('Tour detail endpoint returns tour and reviews without operator_id, and imageUrl accepts uploads & Google imgres links', async () => {
    const client = new TestClient(baseUrl);
    await client.ensureCsrf();

    const list = await client.request<{ tours: Array<{ slug: string }> }>('GET', '/api/tours');
    assert.ok(list.data.tours.length > 0);
    const slug = list.data.tours[0].slug;

    const detail = await client.request<{ tour: Record<string, unknown>; reviews: Array<unknown> }>('GET', `/api/tours/${slug}`);
    assert.equal(detail.status, 200);
    assert.equal(detail.data.tour.slug, slug);
    assert.equal('operator_id' in detail.data.tour, false);
    assert.ok(Array.isArray(detail.data.reviews));

    const notFound = await client.request('GET', '/api/tours/does-not-exist-tour');
    assert.equal(notFound.status, 404);

    // Confirm safeImageUrlSchema unwraps Google imgres URLs and rejects unsafe javascript: URIs
    const { safeImageUrlSchema } = await import('../utils/imageUrl.js');
    const unwrapped = safeImageUrlSchema.parse(
      'https://www.google.com/imgres?imgurl=https://images.unsplash.com/photo-1507525428034-b723cf961d3e&imgrefurl=https://example.com'
    );
    assert.equal(unwrapped, 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e');

    const withProto = safeImageUrlSchema.parse('images.unsplash.com/photo-1507525428034-b723cf961d3e');
    assert.equal(withProto, 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e');

    const validData = safeImageUrlSchema.parse('data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD=');
    assert.ok(validData.startsWith('data:image/jpeg;base64,'));

    assert.throws(() => safeImageUrlSchema.parse('javascript:alert(1)'));
    assert.throws(() => safeImageUrlSchema.parse('data:text/html;base64,PHNjcmlwdD4='));
    // Reject share/redirect links like share.google/...
    assert.throws(() => safeImageUrlSchema.parse('https://share.google/abc123XYZ'));
    assert.throws(() => safeImageUrlSchema.parse('share.google/abc123XYZ'));
    assert.throws(() => safeImageUrlSchema.parse('https://maps.app.goo.gl/xyz'));
  });

  it('AI photo recommender builds ranked queries, rejects cross-city mismatches, and rejects rare unknown places', async () => {
    const { buildRankedQueries, scorePhotoCandidate } = await import('../services/photoRecommend.service.js');

    // Ranked queries: specific -> region -> same-area fallback
    const girCtx = buildRankedQueries({
      title: 'Gir Safari Lion Tour',
      location: 'Sasan Gir',
      region: 'Gujarat',
      kind: 'tour',
    });
    assert.ok(girCtx.queries[0].toLowerCase().includes('sasan gir'));
    assert.ok(girCtx.queries.some((q) => /gujarat/i.test(q)));

    // Accept genuine Sasan Gir lion photo
    const okGir = scorePhotoCandidate(
      {
        imageUrl: 'https://upload.wikimedia.org/gir-lion.jpg',
        thumbnailUrl: 'https://upload.wikimedia.org/gir-lion-thumb.jpg',
        title: 'Asiatic Lions in Gir Forest, Gujarat',
        metaText: 'Sasan Gir National Park wildlife safari',
        attribution: 'Wikimedia Commons',
        source: 'Wikimedia Commons',
        width: 800,
        height: 533,
        fromLandmarkFallback: false,
      },
      girCtx
    );
    assert.equal(okGir.accepted, true);
    assert.equal(okGir.confidence, 'Exact match');

    // Reject Ladakh snow mountain for Talala
    const talalaCtx = buildRankedQueries({
      title: 'Talala Mango Farm Stay',
      location: 'Talala',
      region: 'Gujarat',
    });
    const badTalala = scorePhotoCandidate(
      {
        imageUrl: 'https://upload.wikimedia.org/ladakh.jpg',
        thumbnailUrl: 'https://upload.wikimedia.org/ladakh-t.jpg',
        title: 'Ladakh Snow Mountains Pangong Lake',
        metaText: 'Himalayan peaks in Leh',
        attribution: 'Wikimedia Commons',
        source: 'Wikimedia Commons',
        width: 800,
        height: 533,
        fromLandmarkFallback: false,
      },
      talalaCtx
    );
    assert.equal(badTalala.accepted, false);

    // Reject Hawa Mahal (Jaipur) for Udaipur
    const udaipurCtx = buildRankedQueries({
      title: 'Udaipur Lake Escape',
      location: 'Udaipur',
      region: 'Rajasthan',
    });
    const badUdaipur = scorePhotoCandidate(
      {
        imageUrl: 'https://upload.wikimedia.org/hawa.jpg',
        thumbnailUrl: 'https://upload.wikimedia.org/hawa-t.jpg',
        title: 'Hawa Mahal Jaipur Palace',
        metaText: 'Pink City Jaipur Rajasthan',
        attribution: 'Wikimedia Commons',
        source: 'Wikimedia Commons',
        width: 800,
        height: 533,
        fromLandmarkFallback: false,
      },
      udaipurCtx
    );
    assert.equal(badUdaipur.accepted, false);

    // Reject random person named Sasan Ansari for bare "Sasan"
    const sasanCtx = buildRankedQueries({ title: 'Sasan Tour', location: 'Sasan', region: 'Gujarat' });
    const badSasan = scorePhotoCandidate(
      {
        imageUrl: 'https://upload.wikimedia.org/person.jpg',
        thumbnailUrl: 'https://upload.wikimedia.org/person-t.jpg',
        title: 'Sasan Ansari1',
        metaText: 'portrait',
        attribution: 'Wikimedia Commons',
        source: 'Wikimedia Commons',
        width: 600,
        height: 450,
        fromLandmarkFallback: false,
      },
      sasanCtx
    );
    assert.equal(badSasan.accepted, false);

    // Verify API endpoint responds cleanly to rare made-up village with no random photo
    const c = new TestClient(baseUrl);
    await c.ensureCsrf();
    const rare = await c.request<{ photos: unknown[]; hasExactOrRegionMatch: boolean }>(
      'POST',
      '/api/recommend-photos',
      {
        title: 'Zorblaxpuram Village Walk',
        location: 'Zorblaxpuram Kheda',
      }
    );
    assert.equal(rare.status, 200);
    assert.equal(rare.data.photos.length, 0);
    assert.equal(rare.data.hasExactOrRegionMatch, false);
  });
});
