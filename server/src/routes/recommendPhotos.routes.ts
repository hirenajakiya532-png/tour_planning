import { Router } from 'express';
import { z } from 'zod';
import { recommendPhotos } from '../services/photoRecommend.service.js';
import { validateBody } from '../middleware/validate.js';

export const recommendPhotosRouter = Router();

const recommendSchema = z.object({
  title: z.string().trim().max(180).optional().default(''),
  location: z.string().trim().max(140).optional().default(''),
  region: z.string().trim().max(120).optional().default(''),
  description: z.string().trim().max(1200).optional().default(''),
  kind: z.enum(['tour', 'hotel']).optional().default('tour'),
  limit: z.number().int().min(1).max(8).optional().default(6),
});

recommendPhotosRouter.post('/', validateBody(recommendSchema), async (req, res, next) => {
  try {
    const result = await recommendPhotos(req.body);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

recommendPhotosRouter.get('/', async (req, res, next) => {
  try {
    const result = await recommendPhotos({
      title: String(req.query.title || '').trim(),
      location: String(req.query.location || req.query.city || req.query.q || '').trim(),
      region: String(req.query.region || req.query.state || '').trim(),
      description: String(req.query.description || '').trim(),
      kind: req.query.kind === 'hotel' ? 'hotel' : 'tour',
      limit: Math.min(Math.max(Number(req.query.limit || 6) || 6, 1), 8),
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});
