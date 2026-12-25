import { Router } from 'express';
import { db } from '../db/client.js';
import { NotFoundError } from '../utils/errors.js';

export const destinationsRouter = Router();

destinationsRouter.get('/', async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim();
    const category = String(req.query.category || '').trim();
    const popular = req.query.popular === 'true';

    const params: unknown[] = [];
    const clauses: string[] = [];

    if (q) {
      params.push(`%${q}%`);
      clauses.push(`(name ILIKE $${params.length} OR city ILIKE $${params.length} OR state ILIKE $${params.length} OR description ILIKE $${params.length})`);
    }
    if (category && category !== 'All') {
      params.push(category);
      clauses.push(`category = $${params.length}`);
    }
    if (popular) {
      clauses.push('is_popular = TRUE');
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = await db.query(
      `SELECT * FROM destinations ${where} ORDER BY is_popular DESC, rating DESC`,
      params
    );
    res.json({ destinations: rows.rows });
  } catch (err) {
    next(err);
  }
});

destinationsRouter.get('/:slug', async (req, res, next) => {
  try {
    const dRes = await db.query<{ id: string }>('SELECT * FROM destinations WHERE slug = $1', [req.params.slug]);
    if (dRes.rowCount === 0) throw new NotFoundError('Destination not found');
    const dest = dRes.rows[0];

    const [attractions, hotels, restaurants, tours, reviews] = await Promise.all([
      db.query('SELECT * FROM attractions WHERE destination_id = $1 ORDER BY rating DESC', [dest.id]),
      db.query('SELECT * FROM hotels WHERE destination_id = $1 AND is_active = TRUE ORDER BY rating DESC', [dest.id]),
      db.query('SELECT * FROM restaurants WHERE destination_id = $1 AND is_active = TRUE ORDER BY rating DESC', [dest.id]),
      db.query('SELECT * FROM tour_packages WHERE destination_id = $1 AND is_active = TRUE ORDER BY rating DESC', [dest.id]),
      db.query(
        `SELECT r.*, u.full_name AS author_name
         FROM reviews r JOIN users u ON u.id = r.user_id
         WHERE r.target_type = 'DESTINATION' AND r.target_id = $1
         ORDER BY r.created_at DESC`,
        [dest.id]
      ),
    ]);

    res.json({
      destination: dest,
      attractions: attractions.rows,
      hotels: hotels.rows,
      restaurants: restaurants.rows,
      tours: tours.rows,
      reviews: reviews.rows,
    });
  } catch (err) {
    next(err);
  }
});
