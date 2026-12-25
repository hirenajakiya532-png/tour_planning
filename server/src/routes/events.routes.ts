import crypto from 'node:crypto';
import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { realtime } from '../services/realtime.service.js';

export const eventsRouter = Router();

eventsRouter.get('/stream', requireAuth, (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const clientId = crypto.randomUUID();
  realtime.addClient(clientId, req.user!.id, req.user!.role, res);

  const timer = setInterval(() => realtime.heartbeat(), 25_000);
  req.on('close', () => {
    clearInterval(timer);
    realtime.removeClient(clientId);
  });
});
