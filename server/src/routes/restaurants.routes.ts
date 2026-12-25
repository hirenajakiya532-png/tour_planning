import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/client.js';
import { requireAuth } from '../middleware/auth.js';
import { assertUuid, validateBody } from '../middleware/validate.js';
import { generateCode } from '../utils/crypto.js';
import { ForbiddenError, NotFoundError } from '../utils/errors.js';

export const restaurantsRouter = Router();

const reserveSchema = z.object({
  restaurantId: z.string().uuid(),
  reservationTime: z.string().min(10),
  partySize: z.number().int().min(1).max(20),
  notes: z.string().max(300).optional(),
});

restaurantsRouter.get('/', async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim();
    const cuisine = String(req.query.cuisine || '').trim();
    const params: unknown[] = [];
    const clauses = ['r.is_active = TRUE'];

    if (q) {
      params.push(`%${q}%`);
      clauses.push(`(r.name ILIKE $${params.length} OR r.city ILIKE $${params.length} OR r.cuisine_type ILIKE $${params.length})`);
    }
    if (cuisine && cuisine !== 'All') {
      params.push(`%${cuisine}%`);
      clauses.push(`r.cuisine_type ILIKE $${params.length}`);
    }

    const rows = await db.query(
      `SELECT r.*, d.name AS destination_name
       FROM restaurants r JOIN destinations d ON d.id = r.destination_id
       WHERE ${clauses.join(' AND ')}
       ORDER BY r.rating DESC`,
      params
    );
    const safeRestaurants = rows.rows.map(({ owner_id: _oid, data_source: _ds, ...rest }) => rest);
    res.json({
      restaurants: safeRestaurants,
      foodOrderingNotice: 'Table reservations are supported at participating venues.',
    });
  } catch (err) {
    next(err);
  }
});

restaurantsRouter.get('/my-reservations', requireAuth, async (req, res, next) => {
  try {
    const rows = await db.query(
      `SELECT rr.*, r.name AS restaurant_name, r.city, r.cuisine_type, r.address
       FROM restaurant_reservations rr
       JOIN restaurants r ON r.id = rr.restaurant_id
       WHERE rr.user_id = $1
       ORDER BY rr.reservation_time DESC`,
      [req.user!.id]
    );
    res.json({ reservations: rows.rows });
  } catch (err) {
    next(err);
  }
});

restaurantsRouter.get('/:slug', async (req, res, next) => {
  try {
    const rRes = await db.query<{ id: string }>('SELECT * FROM restaurants WHERE slug = $1', [req.params.slug]);
    if (rRes.rowCount === 0) throw new NotFoundError('Restaurant not found.');
    const restaurant = rRes.rows[0];
    const [menus, reviews] = await Promise.all([
      db.query(
        'SELECT * FROM restaurant_menus WHERE restaurant_id = $1 ORDER BY category ASC, item_name ASC',
        [restaurant.id]
      ),
      db.query(
        `SELECT r.id, r.target_type, r.target_id, r.rating, r.title, r.comment, r.created_at,
                u.full_name AS author_name
         FROM reviews r JOIN users u ON u.id = r.user_id
         WHERE r.target_type = 'RESTAURANT' AND r.target_id = $1
         ORDER BY r.created_at DESC`,
        [restaurant.id]
      ),
    ]);
    const { owner_id: _oid, data_source: _ds, ...safeRestaurant } = restaurant as Record<string, unknown>;
    res.json({ restaurant: safeRestaurant, menu: menus.rows, reviews: reviews.rows });
  } catch (err) {
    next(err);
  }
});

restaurantsRouter.post('/reserve', requireAuth, validateBody(reserveSchema), async (req, res, next) => {
  try {
    const { restaurantId, reservationTime, partySize, notes } = req.body;
    const rRes = await db.query<{ id: string; name: string; accepts_tables: boolean }>(
      'SELECT id, name, accepts_tables FROM restaurants WHERE id = $1 AND is_active = TRUE',
      [restaurantId]
    );
    if (rRes.rowCount === 0) throw new NotFoundError('Restaurant not found.');
    if (!rRes.rows[0].accepts_tables) {
      throw new NotFoundError('This restaurant does not accept online table reservations.');
    }

    const id = crypto.randomUUID();
    const code = generateCode('TB');
    await db.query(
      `INSERT INTO restaurant_reservations (id, reservation_code, user_id, restaurant_id, reservation_time, party_size, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [id, code, req.user!.id, restaurantId, new Date(reservationTime).toISOString(), partySize, notes || null]
    );
    const created = await db.query('SELECT * FROM restaurant_reservations WHERE id = $1', [id]);

    res.status(201).json({ reservation: created.rows[0], restaurantName: rRes.rows[0].name });
  } catch (err) {
    next(err);
  }
});

restaurantsRouter.post('/reservations/:id/cancel', requireAuth, async (req, res, next) => {
  try {
    const id = assertUuid(String(req.params.id));
    const existing = await db.query<{ user_id: string }>('SELECT user_id FROM restaurant_reservations WHERE id = $1', [id]);
    if (existing.rowCount === 0) throw new NotFoundError('Reservation not found');
    if (existing.rows[0].user_id !== req.user!.id && req.user!.role !== 'SUPER_ADMIN') {
      throw new ForbiddenError();
    }
    await db.query(`UPDATE restaurant_reservations SET status = 'CANCELLED' WHERE id = $1`, [id]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
