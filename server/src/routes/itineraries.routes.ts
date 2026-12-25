import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/client.js';
import { requireAuth } from '../middleware/auth.js';
import { assertUuid, validateBody } from '../middleware/validate.js';
import { randomToken } from '../utils/crypto.js';
import { ForbiddenError, NotFoundError } from '../utils/errors.js';

export const itinerariesRouter = Router();

const createItinerarySchema = z.object({
  title: z.string().trim().min(3).max(160),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  travelers: z.number().int().min(1).max(30).default(2),
  notes: z.string().max(1000).optional(),
  isPublic: z.boolean().optional().default(false),
});

const itemSchema = z.object({
  dayNumber: z.number().int().min(1).max(60),
  itemType: z.enum(['DESTINATION', 'ATTRACTION', 'HOTEL', 'RESTAURANT', 'TRANSPORT', 'ACTIVITY']),
  title: z.string().trim().min(2).max(160),
  locationName: z.string().trim().min(2).max(160),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  estimatedInr: z.number().int().min(0).max(10_000_000).default(0),
  scheduledTime: z.string().max(16).optional(),
  notes: z.string().max(500).optional(),
});

async function recalcItineraryCost(itineraryId: string) {
  const sumRes = await db.query<{ total: string }>(
    'SELECT COALESCE(SUM(estimated_inr), 0)::text AS total FROM itinerary_items WHERE itinerary_id = $1',
    [itineraryId]
  );
  const total = Number(sumRes.rows[0].total);
  await db.query('UPDATE itineraries SET estimated_cost_inr = $1, updated_at = NOW() WHERE id = $2', [
    total,
    itineraryId,
  ]);
  return total;
}

itinerariesRouter.get('/shared/:shareToken', async (req, res, next) => {
  try {
    const itRes = await db.query<{ id: string; is_public: boolean }>(
      'SELECT * FROM itineraries WHERE share_token = $1',
      [req.params.shareToken]
    );
    if (itRes.rowCount === 0 || !itRes.rows[0].is_public) {
      throw new NotFoundError('Shared itinerary not found or private.');
    }
    const items = await db.query(
      'SELECT * FROM itinerary_items WHERE itinerary_id = $1 ORDER BY day_number ASC, sort_order ASC, scheduled_time ASC',
      [itRes.rows[0].id]
    );
    res.json({ itinerary: itRes.rows[0], items: items.rows });
  } catch (err) {
    next(err);
  }
});

itinerariesRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const itins = await db.query<{ id: string }>(
      'SELECT * FROM itineraries WHERE user_id = $1 ORDER BY updated_at DESC',
      [req.user!.id]
    );
    const enriched = await Promise.all(
      itins.rows.map(async (it) => {
        const items = await db.query(
          'SELECT * FROM itinerary_items WHERE itinerary_id = $1 ORDER BY day_number ASC, sort_order ASC',
          [it.id]
        );
        return { ...it, items: items.rows };
      })
    );
    res.json({ itineraries: enriched });
  } catch (err) {
    next(err);
  }
});

itinerariesRouter.post('/', requireAuth, validateBody(createItinerarySchema), async (req, res, next) => {
  try {
    const { title, startDate, endDate, travelers, notes, isPublic } = req.body;
    const id = crypto.randomUUID();
    const shareToken = randomToken(10);
    await db.query(
      `INSERT INTO itineraries (id, user_id, title, start_date, end_date, travelers, share_token, is_public, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [id, req.user!.id, title, startDate, endDate, travelers, shareToken, isPublic, notes || null]
    );
    const inserted = await db.query('SELECT * FROM itineraries WHERE id = $1', [id]);
    res.status(201).json({ itinerary: { ...inserted.rows[0], items: [] } });
  } catch (err) {
    next(err);
  }
});

itinerariesRouter.patch('/:id', requireAuth, validateBody(createItinerarySchema.partial()), async (req, res, next) => {
  try {
    const id = assertUuid(String(req.params.id));
    const existing = await db.query<{ user_id: string }>('SELECT user_id FROM itineraries WHERE id = $1', [id]);
    if (existing.rowCount === 0) throw new NotFoundError('Itinerary not found');
    if (existing.rows[0].user_id !== req.user!.id && req.user!.role !== 'SUPER_ADMIN') {
      throw new ForbiddenError();
    }
    const { title, startDate, endDate, travelers, notes, isPublic } = req.body;
    await db.query(
      `UPDATE itineraries
       SET title = COALESCE($1, title),
           start_date = COALESCE($2, start_date),
           end_date = COALESCE($3, end_date),
           travelers = COALESCE($4, travelers),
           notes = COALESCE($5, notes),
           is_public = COALESCE($6, is_public),
           updated_at = NOW()
       WHERE id = $7`,
      [title ?? null, startDate ?? null, endDate ?? null, travelers ?? null, notes ?? null, isPublic ?? null, id]
    );
    const updated = await db.query('SELECT * FROM itineraries WHERE id = $1', [id]);
    res.json({ itinerary: updated.rows[0] });
  } catch (err) {
    next(err);
  }
});

itinerariesRouter.delete('/:id', requireAuth, async (req, res, next) => {
  try {
    const id = assertUuid(String(req.params.id));
    const existing = await db.query<{ user_id: string }>('SELECT user_id FROM itineraries WHERE id = $1', [id]);
    if (existing.rowCount === 0) throw new NotFoundError('Itinerary not found');
    if (existing.rows[0].user_id !== req.user!.id && req.user!.role !== 'SUPER_ADMIN') {
      throw new ForbiddenError();
    }
    await db.query('DELETE FROM itineraries WHERE id = $1', [id]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

itinerariesRouter.post('/:id/items', requireAuth, validateBody(itemSchema), async (req, res, next) => {
  try {
    const id = assertUuid(String(req.params.id));
    const existing = await db.query<{ user_id: string }>('SELECT user_id FROM itineraries WHERE id = $1', [id]);
    if (existing.rowCount === 0) throw new NotFoundError('Itinerary not found');
    if (existing.rows[0].user_id !== req.user!.id) throw new ForbiddenError();

    const body = req.body;
    const itemId = crypto.randomUUID();
    const maxRes = await db.query<{ mx: string }>(
      'SELECT COALESCE(MAX(sort_order), 0) + 1 AS mx FROM itinerary_items WHERE itinerary_id = $1 AND day_number = $2',
      [id, body.dayNumber]
    );
    await db.query(
      `INSERT INTO itinerary_items
       (id, itinerary_id, day_number, sort_order, item_type, title, location_name, latitude, longitude, estimated_inr, scheduled_time, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [
        itemId,
        id,
        body.dayNumber,
        Number(maxRes.rows[0].mx || 1),
        body.itemType,
        body.title,
        body.locationName,
        body.latitude ?? null,
        body.longitude ?? null,
        body.estimatedInr,
        body.scheduledTime || null,
        body.notes || null,
      ]
    );
    const inserted = await db.query('SELECT * FROM itinerary_items WHERE id = $1', [itemId]);
    const estimatedCostInr = await recalcItineraryCost(id);
    res.status(201).json({ item: inserted.rows[0], estimatedCostInr });
  } catch (err) {
    next(err);
  }
});

itinerariesRouter.delete('/:id/items/:itemId', requireAuth, async (req, res, next) => {
  try {
    const id = assertUuid(String(req.params.id));
    const itemId = assertUuid(String(req.params.itemId), 'itemId');
    const existing = await db.query<{ user_id: string }>('SELECT user_id FROM itineraries WHERE id = $1', [id]);
    if (existing.rowCount === 0) throw new NotFoundError('Itinerary not found');
    if (existing.rows[0].user_id !== req.user!.id) throw new ForbiddenError();

    await db.query('DELETE FROM itinerary_items WHERE id = $1 AND itinerary_id = $2', [itemId, id]);
    const estimatedCostInr = await recalcItineraryCost(id);
    res.json({ ok: true, estimatedCostInr });
  } catch (err) {
    next(err);
  }
});
