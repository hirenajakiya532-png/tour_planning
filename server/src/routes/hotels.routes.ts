import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { db, withTransaction } from '../db/client.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { assertUuid, validateBody } from '../middleware/validate.js';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../utils/errors.js';
import { generateCode } from '../utils/crypto.js';
import { creditWalletTx, debitWalletTx, ensureWallet, SYSTEM_ACCOUNTS } from '../services/wallet.service.js';
import { createStayPassTx } from '../services/pass.service.js';
import { logAudit, reqMeta } from '../services/audit.service.js';
import { realtime } from '../services/realtime.service.js';
import { sendFirebaseNotification } from '../services/firebase.service.js';
import { safeImageUrlSchema } from '../utils/imageUrl.js';
import { recommendPhotos } from '../services/photoRecommend.service.js';

export const hotelsRouter = Router();

const GST_RATE = 0.12; // 12% GST on hotel stays

const bookHotelSchema = z.object({
  hotelId: z.string().uuid(),
  roomId: z.string().uuid(),
  checkInDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  checkOutDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  guests: z.number().int().min(1).max(20),
  roomsCount: z.number().int().min(1).max(10).default(1),
  specialRequests: z.string().max(400).optional(),
  idempotencyKey: z.string().min(8).max(120).optional(),
});

hotelsRouter.get('/', async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim();
    const city = String(req.query.city || '').trim();
    const minStars = Number(req.query.minStars || 0);
    const maxPriceInr = Number(req.query.maxPriceInr || 0);
    const sort = String(req.query.sort || 'rating');

    const params: unknown[] = [];
    const clauses = ['h.is_active = TRUE'];

    if (q) {
      params.push(`%${q}%`);
      clauses.push(`(h.name ILIKE $${params.length} OR h.city ILIKE $${params.length} OR h.description ILIKE $${params.length})`);
    }
    if (city) {
      params.push(`%${city}%`);
      clauses.push(`h.city ILIKE $${params.length}`);
    }
    if (minStars > 0) {
      params.push(minStars);
      clauses.push(`h.star_rating >= $${params.length}`);
    }
    if (maxPriceInr > 0) {
      params.push(maxPriceInr * 100);
      clauses.push(`h.min_price_paise <= $${params.length}`);
    }

    let orderBy = 'h.created_at DESC, h.rating DESC';
    if (sort === 'price_asc') orderBy = 'h.min_price_paise ASC';
    if (sort === 'price_desc') orderBy = 'h.min_price_paise DESC';

    const rows = await db.query(
      `SELECT h.*, d.name AS destination_name, d.slug AS destination_slug
       FROM hotels h JOIN destinations d ON d.id = h.destination_id
       WHERE ${clauses.join(' AND ')}
       ORDER BY ${orderBy}`,
      params
    );

    const safeHotels = rows.rows.map(({ owner_id: _oid, data_source: _ds, ...rest }) => rest);
    res.json({ hotels: safeHotels });
  } catch (err) {
    next(err);
  }
});

const createPartnerHotelSchema = z.object({
  destinationSlug: z.string().min(2).max(100),
  name: z.string().trim().min(3).max(160),
  city: z.string().trim().min(2).max(100),
  address: z.string().trim().min(5).max(300),
  description: z.string().trim().min(10).max(1200),
  starRating: z.number().int().min(1).max(5).default(4),
  checkInTime: z.string().regex(/^\d{2}:\d{2}$/).default('14:00'),
  checkOutTime: z.string().regex(/^\d{2}:\d{2}$/).default('11:00'),
  photoUrl: safeImageUrlSchema.optional(),
  autoPickPhoto: z.boolean().optional().default(true),
  contactPhone: z.string().trim().min(7).max(30).optional(),
  contactEmail: z.string().trim().email().max(255).optional(),
  amenities: z.array(z.string().trim().min(1).max(40)).max(12).optional().default(['Free Wi-Fi', '24h Reception']),
  roomType: z.string().trim().min(2).max(100),
  roomDescription: z.string().trim().min(5).max(400).optional(),
  pricePerNightInr: z.number().min(200).max(200_000),
  maxGuests: z.number().int().min(1).max(12).default(2),
  totalInventory: z.number().int().min(1).max(100).default(5),
});

hotelsRouter.get('/partner/my-hotels', requireRole('HOTEL_ADMIN', 'SUPER_ADMIN'), async (req, res, next) => {
  try {
    const isSuper = req.user!.role === 'SUPER_ADMIN';
    const hotelsRes = await db.query<{ id: string }>(
      isSuper
        ? `SELECT h.*, d.name AS destination_name FROM hotels h JOIN destinations d ON d.id = h.destination_id ORDER BY h.created_at DESC`
        : `SELECT h.*, d.name AS destination_name FROM hotels h JOIN destinations d ON d.id = h.destination_id WHERE h.owner_id = $1 ORDER BY h.created_at DESC`,
      isSuper ? [] : [req.user!.id]
    );

    const hotelsWithRooms = await Promise.all(
      hotelsRes.rows.map(async (h) => {
        const [rooms, foodMenu] = await Promise.all([
          db.query('SELECT * FROM hotel_rooms WHERE hotel_id = $1 ORDER BY price_paise ASC', [h.id]),
          db.query('SELECT * FROM hotel_food_menu WHERE hotel_id = $1 ORDER BY category ASC, item_name ASC', [h.id]),
        ]);
        return { ...h, rooms: rooms.rows, foodMenu: foodMenu.rows };
      })
    );

    const bookingsRes = await db.query(
      isSuper
        ? `SELECT hb.*, h.name AS hotel_name, hr.room_type, u.full_name AS guest_name,
                  u.email AS guest_email, u.phone AS guest_phone,
                  sp.pass_code, sp.stay_status, sp.qr_payload, sp.checked_in_at, sp.checked_out_at
           FROM hotel_bookings hb
           JOIN hotels h ON h.id = hb.hotel_id
           JOIN hotel_rooms hr ON hr.id = hb.room_id
           JOIN users u ON u.id = hb.user_id
           LEFT JOIN stay_passes sp ON sp.hotel_booking_id = hb.id
           ORDER BY hb.created_at DESC LIMIT 50`
        : `SELECT hb.*, h.name AS hotel_name, hr.room_type, u.full_name AS guest_name,
                  u.email AS guest_email, u.phone AS guest_phone,
                  sp.pass_code, sp.stay_status, sp.qr_payload, sp.checked_in_at, sp.checked_out_at
           FROM hotel_bookings hb
           JOIN hotels h ON h.id = hb.hotel_id
           JOIN hotel_rooms hr ON hr.id = hb.room_id
           JOIN users u ON u.id = hb.user_id
           LEFT JOIN stay_passes sp ON sp.hotel_booking_id = hb.id
           WHERE h.owner_id = $1
           ORDER BY hb.created_at DESC LIMIT 50`,
      isSuper ? [] : [req.user!.id]
    );

    const [destsRes, wallet] = await Promise.all([
      db.query('SELECT slug, name, city FROM destinations ORDER BY name ASC'),
      ensureWallet(req.user!.id),
    ]);

    res.json({
      hotels: hotelsWithRooms,
      bookings: bookingsRes.rows,
      destinations: destsRes.rows,
      walletBalancePaise: Number(wallet.balance_paise),
    });
  } catch (err) {
    next(err);
  }
});

hotelsRouter.post(
  '/partner/create',
  requireRole('HOTEL_ADMIN', 'SUPER_ADMIN'),
  validateBody(createPartnerHotelSchema),
  async (req, res, next) => {
    try {
      const b = req.body;
      const meta = reqMeta(req);

      const destRes = await db.query<{ id: string; latitude: number; longitude: number }>(
        'SELECT id, latitude, longitude FROM destinations WHERE slug = $1',
        [b.destinationSlug]
      );
      if (destRes.rowCount === 0) throw new BadRequestError('Selected destination not found.');
      const dest = destRes.rows[0];

      const hotelId = crypto.randomUUID();
      const roomId = crypto.randomUUID();
      const slug = `${b.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${hotelId.slice(0, 6)}`;
      const pricePaise = Math.round(b.pricePerNightInr * 100);
      let photo = (b.photoUrl || '').trim();
      if (!photo && b.autoPickPhoto !== false) {
        const rec = await recommendPhotos({
          title: b.name,
          location: b.city,
          region: b.address,
          description: b.description,
          kind: 'hotel',
          limit: 3,
        });
        if (rec.photos.length > 0) photo = rec.photos[0].imageUrl;
      }

      const created = await withTransaction(async (tx) => {
        await tx.query(
          `INSERT INTO hotels
           (id, destination_id, owner_id, slug, name, city, address, description, star_rating, rating, review_count, min_price_paise, amenities, photos, latitude, longitude, contact_phone, contact_email, check_in_time, check_out_time, is_active, data_source)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,4.5,0,$10,$11::jsonb,$12::jsonb,$13,$14,$15,$16,$17,$18,TRUE,'PARTNER_LISTING')`,
          [
            hotelId,
            dest.id,
            req.user!.id,
            slug,
            b.name,
            b.city,
            b.address,
            b.description,
            b.starRating,
            pricePaise,
            JSON.stringify(b.amenities),
            JSON.stringify(photo ? [photo] : []),
            dest.latitude,
            dest.longitude,
            b.contactPhone || req.user!.phone || null,
            b.contactEmail || req.user!.email || null,
            b.checkInTime,
            b.checkOutTime,
          ]
        );

        await tx.query(
          `INSERT INTO hotel_rooms (id, hotel_id, room_type, description, price_paise, max_guests, total_inventory, amenities, photo_url, is_active)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,TRUE)`,
          [
            roomId,
            hotelId,
            b.roomType,
            b.roomDescription || `Comfortable ${b.roomType} at ${b.name}.`,
            pricePaise,
            b.maxGuests,
            b.totalInventory,
            JSON.stringify(b.amenities),
            photo,
          ]
        );

        await logAudit(
          {
            userId: req.user!.id,
            action: 'PARTNER_HOTEL_CREATED',
            entityType: 'HOTEL',
            entityId: hotelId,
            status: 'SUCCESS',
            ...meta,
            metadata: { name: b.name, city: b.city, pricePaise },
          },
          tx
        );

        const hRow = await tx.query('SELECT * FROM hotels WHERE id = $1', [hotelId]);
        const rRow = await tx.query('SELECT * FROM hotel_rooms WHERE id = $1', [roomId]);
        return { hotel: hRow.rows[0], room: rRow.rows[0] };
      });

      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  }
);

hotelsRouter.post(
  '/partner/:hotelId/photos',
  requireRole('HOTEL_ADMIN', 'SUPER_ADMIN'),
  validateBody(z.object({ photoUrl: safeImageUrlSchema })),
  async (req, res, next) => {
    try {
      const hotelId = assertUuid(String(req.params.hotelId), 'hotelId');
      const hRes = await db.query<{ owner_id: string | null; photos: string[] }>(
        'SELECT owner_id, photos FROM hotels WHERE id = $1',
        [hotelId]
      );
      if (hRes.rowCount === 0) throw new NotFoundError('Hotel not found.');
      if (req.user!.role !== 'SUPER_ADMIN' && hRes.rows[0].owner_id !== req.user!.id) {
        throw new ForbiddenError();
      }
      const existingPhotos = Array.isArray(hRes.rows[0].photos) ? hRes.rows[0].photos : [];
      const updated = [...existingPhotos, req.body.photoUrl].slice(0, 12);
      await db.query('UPDATE hotels SET photos = $1::jsonb WHERE id = $2', [JSON.stringify(updated), hotelId]);
      res.status(201).json({ photos: updated });
    } catch (err) {
      next(err);
    }
  }
);

hotelsRouter.post(
  '/partner/:hotelId/food-menu',
  requireRole('HOTEL_ADMIN', 'SUPER_ADMIN'),
  validateBody(
    z.object({
      itemName: z.string().trim().min(2).max(140),
      category: z.string().trim().min(2).max(60).default('Main Course'),
      priceInr: z.number().min(0).max(50_000),
      isVeg: z.boolean().default(true),
      imageUrl: safeImageUrlSchema.optional(),
    })
  ),
  async (req, res, next) => {
    try {
      const hotelId = assertUuid(String(req.params.hotelId), 'hotelId');
      const hRes = await db.query<{ owner_id: string | null }>('SELECT owner_id FROM hotels WHERE id = $1', [hotelId]);
      if (hRes.rowCount === 0) throw new NotFoundError('Hotel not found.');
      if (req.user!.role !== 'SUPER_ADMIN' && hRes.rows[0].owner_id !== req.user!.id) {
        throw new ForbiddenError();
      }
      const id = crypto.randomUUID();
      const pricePaise = Math.round(req.body.priceInr * 100);
      await db.query(
        `INSERT INTO hotel_food_menu (id, hotel_id, item_name, category, price_paise, is_veg, image_url, is_available)
         VALUES ($1,$2,$3,$4,$5,$6,$7,TRUE)`,
        [id, hotelId, req.body.itemName, req.body.category, pricePaise, req.body.isVeg, req.body.imageUrl || null]
      );
      const created = await db.query('SELECT * FROM hotel_food_menu WHERE id = $1', [id]);
      res.status(201).json({ item: created.rows[0] });
    } catch (err) {
      next(err);
    }
  }
);

hotelsRouter.delete(
  '/partner/:hotelId/food-menu/:itemId',
  requireRole('HOTEL_ADMIN', 'SUPER_ADMIN'),
  async (req, res, next) => {
    try {
      const hotelId = assertUuid(String(req.params.hotelId), 'hotelId');
      const itemId = assertUuid(String(req.params.itemId), 'itemId');
      const hRes = await db.query<{ owner_id: string | null }>('SELECT owner_id FROM hotels WHERE id = $1', [hotelId]);
      if (hRes.rowCount === 0) throw new NotFoundError('Hotel not found.');
      if (req.user!.role !== 'SUPER_ADMIN' && hRes.rows[0].owner_id !== req.user!.id) {
        throw new ForbiddenError();
      }
      await db.query('DELETE FROM hotel_food_menu WHERE id = $1 AND hotel_id = $2', [itemId, hotelId]);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * Send notification ONLY to guests who booked this specific hotel/hostel.
 * Strictly blocks notifying guests of other hotels.
 */
hotelsRouter.post(
  '/partner/notify-guests',
  requireRole('HOTEL_ADMIN', 'SUPER_ADMIN'),
  validateBody(
    z.object({
      hotelId: z.string().uuid(),
      title: z.string().trim().min(3).max(120),
      message: z.string().trim().min(5).max(800),
      guestUserId: z.string().uuid().optional(),
    })
  ),
  async (req, res, next) => {
    try {
      const { hotelId, title, message, guestUserId } = req.body;
      const hRes = await db.query<{ id: string; name: string; owner_id: string | null }>(
        'SELECT id, name, owner_id FROM hotels WHERE id = $1',
        [hotelId]
      );
      if (hRes.rowCount === 0) throw new NotFoundError('Hotel not found.');
      const hotel = hRes.rows[0];
      if (req.user!.role !== 'SUPER_ADMIN' && hotel.owner_id !== req.user!.id) {
        throw new ForbiddenError('You can only notify guests who booked your own hotel/hostel.');
      }

      // Query ONLY distinct guests who booked THIS hotel
      const guestRes = guestUserId
        ? await db.query<{ user_id: string }>(
            `SELECT DISTINCT user_id FROM hotel_bookings WHERE hotel_id = $1 AND user_id = $2`,
            [hotelId, guestUserId]
          )
        : await db.query<{ user_id: string }>(
            `SELECT DISTINCT user_id FROM hotel_bookings WHERE hotel_id = $1`,
            [hotelId]
          );

      if (guestRes.rowCount === 0) {
        return res.status(404).json({
          error: {
            code: 'NO_GUESTS',
            message: guestUserId
              ? 'Selected guest has not booked this hotel.'
              : 'No guests have booked this hotel yet.',
          },
        });
      }

      const fullTitle = `[${hotel.name}] ${title}`;
      for (const row of guestRes.rows) {
        await db.query(
          `INSERT INTO notifications (id, user_id, category, title, message, metadata)
           VALUES ($1,$2,'HOTEL_MESSAGE',$3,$4,$5::jsonb)`,
          [
            crypto.randomUUID(),
            row.user_id,
            fullTitle,
            message,
            JSON.stringify({ hotelId, hotelName: hotel.name, senderId: req.user!.id }),
          ]
        );
        realtime.sendToUser(row.user_id, 'wallet:updated', { description: fullTitle });
        sendFirebaseNotification({
          userId: row.user_id,
          title: fullTitle,
          body: message,
          category: 'HOTEL_MESSAGE',
          data: { hotelId },
        }).catch(() => {});
      }

      await logAudit({
        userId: req.user!.id,
        action: 'HOTEL_GUEST_NOTIFICATION_SENT',
        entityType: 'HOTEL',
        entityId: hotelId,
        status: 'SUCCESS',
        ...reqMeta(req),
        metadata: { recipientCount: guestRes.rows.length, singleGuest: Boolean(guestUserId) },
      });

      res.json({ ok: true, notifiedCount: guestRes.rows.length, hotelName: hotel.name });
    } catch (err) {
      next(err);
    }
  }
);

hotelsRouter.get('/my-bookings', requireAuth, async (req, res, next) => {
  try {
    const rows = await db.query(
      `SELECT hb.*, h.name AS hotel_name, h.city, h.address, h.photos,
              hr.room_type, sp.pass_code AS stay_pass_code, sp.stay_status, sp.qr_payload
       FROM hotel_bookings hb
       JOIN hotels h ON h.id = hb.hotel_id
       JOIN hotel_rooms hr ON hr.id = hb.room_id
       LEFT JOIN stay_passes sp ON sp.hotel_booking_id = hb.id
       WHERE hb.user_id = $1
       ORDER BY hb.created_at DESC`,
      [req.user!.id]
    );
    res.json({ bookings: rows.rows });
  } catch (err) {
    next(err);
  }
});

hotelsRouter.get('/:slug', async (req, res, next) => {
  try {
    const checkIn = String(req.query.checkIn || '');
    const checkOut = String(req.query.checkOut || '');

    const hRes = await db.query<{ id: string }>(
      `SELECT h.*, d.name AS destination_name, d.slug AS destination_slug
       FROM hotels h JOIN destinations d ON d.id = h.destination_id
       WHERE h.slug = $1`,
      [req.params.slug]
    );
    if (hRes.rowCount === 0) throw new NotFoundError('Hotel not found');
    const hotel = hRes.rows[0];

    const roomRes = await db.query<{ id: string; total_inventory: number }>(
      'SELECT * FROM hotel_rooms WHERE hotel_id = $1 AND is_active = TRUE ORDER BY price_paise ASC',
      [hotel.id]
    );

    const roomsWithAvailability = await Promise.all(
      roomRes.rows.map(async (room) => {
        let availableRooms = Number(room.total_inventory);
        if (/^\d{4}-\d{2}-\d{2}$/.test(checkIn) && /^\d{4}-\d{2}-\d{2}$/.test(checkOut) && checkOut > checkIn) {
          const ov = await db.query<{ booked: string }>(
            `SELECT COALESCE(SUM(rooms_count), 0)::text AS booked
             FROM hotel_bookings
             WHERE room_id = $1
               AND status IN ('PENDING','CONFIRMED','CHECKED_IN')
               AND check_in_date < $3::date
               AND check_out_date > $2::date`,
            [room.id, checkIn, checkOut]
          );
          availableRooms = Math.max(0, Number(room.total_inventory) - Number(ov.rows[0].booked));
        }
        return { ...room, available_rooms: availableRooms };
      })
    );

    const [reviews, foodMenu] = await Promise.all([
      db.query(
        `SELECT r.id, r.target_type, r.target_id, r.rating, r.title, r.comment, r.created_at,
                u.full_name AS author_name
         FROM reviews r JOIN users u ON u.id = r.user_id
         WHERE r.target_type = 'HOTEL' AND r.target_id = $1
         ORDER BY r.created_at DESC`,
        [hotel.id]
      ),
      db.query(
        `SELECT * FROM hotel_food_menu WHERE hotel_id = $1 AND is_available = TRUE ORDER BY category ASC, item_name ASC`,
        [hotel.id]
      ),
    ]);

    const { owner_id: _oid, data_source: _ds, ...safeHotel } = hotel as Record<string, unknown>;
    res.json({ hotel: safeHotel, rooms: roomsWithAvailability, foodMenu: foodMenu.rows, reviews: reviews.rows });
  } catch (err) {
    next(err);
  }
});

/**
 * Atomic transactional hotel booking:
 * 1. Locks room row (FOR UPDATE) to prevent race-condition double booking.
 * 2. Recomputes total nights, subtotal, GST, and total strictly server-side.
 * 3. Debits user's double-entry wallet ledger atomically.
 * 4. Inserts hotel_booking + signed Stay Pass (QR code).
 */
hotelsRouter.post('/book', requireAuth, validateBody(bookHotelSchema), async (req, res, next) => {
  try {
    const { hotelId, roomId, checkInDate, checkOutDate, guests, roomsCount, specialRequests, idempotencyKey } =
      req.body;
    const meta = reqMeta(req);

    const dIn = new Date(`${checkInDate}T00:00:00Z`);
    const dOut = new Date(`${checkOutDate}T00:00:00Z`);
    const nights = Math.round((dOut.getTime() - dIn.getTime()) / 86400_000);
    if (nights <= 0 || nights > 60) {
      throw new BadRequestError('Check-out date must be 1 to 60 nights after check-in date.');
    }

    const result = await withTransaction(async (tx) => {
      // Lock the room row to serialize concurrent bookings for the same room type
      const roomRes = await tx.query<{
        id: string;
        hotel_id: string;
        room_type: string;
        price_paise: number;
        max_guests: number;
        total_inventory: number;
        hotel_name: string;
      }>(
        `SELECT hr.*, h.name AS hotel_name
         FROM hotel_rooms hr
         JOIN hotels h ON h.id = hr.hotel_id
         WHERE hr.id = $1 AND hr.hotel_id = $2 AND hr.is_active = TRUE
         FOR UPDATE`,
        [roomId, hotelId]
      );
      if (roomRes.rowCount === 0) throw new NotFoundError('Selected room not found.');

      const room = roomRes.rows[0];
      if (guests > Number(room.max_guests) * roomsCount) {
        throw new BadRequestError(
          `Guest capacity exceeded: ${roomsCount} room(s) fit up to ${Number(room.max_guests) * roomsCount} guests.`
        );
      }

      // Check overlapping active bookings for the date range
      const overlapRes = await tx.query<{ booked: string }>(
        `SELECT COALESCE(SUM(rooms_count), 0)::text AS booked
         FROM hotel_bookings
         WHERE room_id = $1
           AND status IN ('PENDING','CONFIRMED','CHECKED_IN')
           AND check_in_date < $3::date
           AND check_out_date > $2::date`,
        [roomId, checkInDate, checkOutDate]
      );

      const alreadyBooked = Number(overlapRes.rows[0].booked);
      const remaining = Number(room.total_inventory) - alreadyBooked;
      if (roomsCount > remaining) {
        throw new ConflictError(
          `Double-booking prevented: Only ${Math.max(0, remaining)} "${room.room_type}" room(s) available for ${checkInDate} to ${checkOutDate}.`
        );
      }

      // Authoritative server-side pricing calculation
      const subtotalPaise = Number(room.price_paise) * nights * roomsCount;
      const taxPaise = Math.round(subtotalPaise * GST_RATE);
      const totalPaise = subtotalPaise + taxPaise;

      const bookingId = crypto.randomUUID();
      const bookingCode = generateCode('HB');

      // Double-entry debit from user wallet
      const walletRes = await debitWalletTx(tx, {
        userId: req.user!.id,
        amountPaise: totalPaise,
        category: 'HOTEL_BOOKING',
        referenceType: 'HOTEL_BOOKING',
        referenceId: bookingId,
        description: `Hotel booking ${bookingCode}: ${room.hotel_name} (${nights}n × ${roomsCount} room)`,
        idempotencyKey: idempotencyKey ? `hb:${idempotencyKey}` : undefined,
      });

      await tx.query(
        `INSERT INTO hotel_bookings
         (id, booking_code, user_id, hotel_id, room_id, check_in_date, check_out_date, guests, rooms_count, nights, subtotal_paise, tax_paise, total_paise, status, payment_status, payment_method, special_requests)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'CONFIRMED','PAID','WALLET',$14)`,
        [
          bookingId,
          bookingCode,
          req.user!.id,
          hotelId,
          roomId,
          checkInDate,
          checkOutDate,
          guests,
          roomsCount,
          nights,
          subtotalPaise,
          taxPaise,
          totalPaise,
          specialRequests || null,
        ]
      );
      const bookingRes = await tx.query('SELECT * FROM hotel_bookings WHERE id = $1', [bookingId]);

      const stayPass = await createStayPassTx(tx, {
        userId: req.user!.id,
        hotelBookingId: bookingId,
        holderName: req.user!.fullName,
        hotelName: room.hotel_name,
        roomType: room.room_type,
        checkInDate,
        checkOutDate,
      });

      await tx.query(
        `INSERT INTO notifications (id, user_id, category, title, message, metadata)
         VALUES ($1,$2,'BOOKING',$3,$4,$5::jsonb)`,
        [
          crypto.randomUUID(),
          req.user!.id,
          `Hotel Confirmed: ${bookingCode}`,
          `${room.hotel_name} (${checkInDate} → ${checkOutDate}). Your digital Stay Pass QR code is ready.`,
          JSON.stringify({ bookingCode, hotelName: room.hotel_name }),
        ]
      );

      await logAudit(
        {
          userId: req.user!.id,
          action: 'HOTEL_BOOKING_CREATED',
          entityType: 'HOTEL_BOOKING',
          entityId: bookingId,
          status: 'SUCCESS',
          ...meta,
          metadata: { bookingCode, totalPaise, nights, roomsCount },
        },
        tx
      );

      return { booking: bookingRes.rows[0], stayPass, newBalancePaise: walletRes.balancePaise };
    });

    const bookingRow = result.booking as { booking_code: string };
    realtime.broadcastAdmins('booking:new', { type: 'HOTEL', code: bookingRow.booking_code });
    // Dispatch real-time push via Firebase FCM (gracefully falls back to MySQL + SSE if key not yet added)
    sendFirebaseNotification({
      userId: req.user!.id,
      title: `Hotel Confirmed: ${bookingRow.booking_code}`,
      body: `Stay booked for ${checkInDate} to ${checkOutDate}. Your QR Stay Pass is ready.`,
      category: 'BOOKING',
      data: { bookingCode: bookingRow.booking_code },
    }).catch(() => {});
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

hotelsRouter.post('/bookings/:id/cancel', requireAuth, async (req, res, next) => {
  try {
    const id = assertUuid(String(req.params.id), 'bookingId');
    const meta = reqMeta(req);

    const out = await withTransaction(async (tx) => {
      const bRes = await tx.query<{
        id: string;
        booking_code: string;
        user_id: string;
        status: string;
        total_paise: number;
      }>('SELECT * FROM hotel_bookings WHERE id = $1 FOR UPDATE', [id]);

      if (bRes.rowCount === 0) throw new NotFoundError('Booking not found.');
      const booking = bRes.rows[0];
      if (booking.user_id !== req.user!.id && req.user!.role !== 'SUPER_ADMIN') {
        throw new ForbiddenError();
      }
      if (booking.status !== 'CONFIRMED') {
        throw new ConflictError(`Cannot cancel booking in status: ${booking.status}`);
      }

      await tx.query(
        `UPDATE hotel_bookings SET status = 'CANCELLED', payment_status = 'REFUNDED', cancelled_at = NOW() WHERE id = $1`,
        [id]
      );
      await tx.query(`UPDATE stay_passes SET stay_status = 'CANCELLED' WHERE hotel_booking_id = $1`, [id]);

      // Full wallet refund via double-entry ledger
      const walletRes = await creditWalletTx(tx, {
        userId: booking.user_id,
        amountPaise: Number(booking.total_paise),
        sourceAccount: SYSTEM_ACCOUNTS.REFUND_POOL,
        category: 'BOOKING_REFUND',
        referenceType: 'HOTEL_BOOKING',
        referenceId: id,
        description: `Refund for cancelled hotel booking ${booking.booking_code}`,
        idempotencyKey: `refund:hb:${id}`,
      });

      const refundCode = generateCode('RF');
      await tx.query(
        `INSERT INTO refunds (id, refund_code, user_id, reference_type, reference_id, amount_paise, reason, status, processed_by_id, processed_at)
         VALUES ($1,$2,$3,'HOTEL_BOOKING',$4,$5,'User cancellation','PROCESSED',$6,NOW())`,
        [crypto.randomUUID(), refundCode, booking.user_id, id, booking.total_paise, req.user!.id]
      );

      await logAudit(
        {
          userId: req.user!.id,
          action: 'HOTEL_BOOKING_CANCELLED',
          entityType: 'HOTEL_BOOKING',
          entityId: id,
          status: 'SUCCESS',
          ...meta,
          metadata: { bookingCode: booking.booking_code, refundCode, refundPaise: Number(booking.total_paise) },
        },
        tx
      );

      return { ok: true, refundCode, refundedPaise: Number(booking.total_paise), newBalancePaise: walletRes.balancePaise };
    });

    res.json(out);
  } catch (err) {
    next(err);
  }
});
