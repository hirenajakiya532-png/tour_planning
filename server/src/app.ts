import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { env, isRazorpayLive, isSmtpConfigured } from './config/env.js';
import { getDatabaseInfo } from './db/client.js';
import { csrfMiddleware } from './middleware/csrf.js';
import { attachUser } from './middleware/auth.js';
import { apiLimiter } from './middleware/rateLimit.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { authRouter } from './routes/auth.routes.js';
import { destinationsRouter } from './routes/destinations.routes.js';
import { itinerariesRouter } from './routes/itineraries.routes.js';
import { hotelsRouter } from './routes/hotels.routes.js';
import { restaurantsRouter } from './routes/restaurants.routes.js';
import { toursRouter } from './routes/tours.routes.js';
import { passesRouter } from './routes/passes.routes.js';
import { checkinRouter } from './routes/checkin.routes.js';
import { walletRouter } from './routes/wallet.routes.js';
import { paymentsRouter } from './routes/payments.routes.js';
import { reviewsRouter } from './routes/reviews.routes.js';
import { notificationsRouter } from './routes/notifications.routes.js';
import { supportRouter } from './routes/support.routes.js';
import { adminRouter } from './routes/admin.routes.js';
import { eventsRouter } from './routes/events.routes.js';
import { docsRouter } from './routes/docs.routes.js';
import { recommendPhotosRouter } from './routes/recommendPhotos.routes.js';
import { getFirebaseStatus } from './services/firebase.service.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  if (env.TRUST_PROXY) app.set('trust proxy', 1);

  // Security headers & strict CSP
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'unsafe-inline'", 'https://checkout.razorpay.com'],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', 'https://unpkg.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com'],
          imgSrc: ["'self'", 'data:', 'https:', 'http:'],
          connectSrc: ["'self'", env.CLIENT_ORIGIN, 'https://api.razorpay.com'],
        },
      },
      crossOriginEmbedderPolicy: false,
    })
  );

  const allowedOrigins = env.CLIENT_ORIGIN.split(',').map((o) => o.trim().replace(/\/+$/, '')).filter(Boolean);
  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin || allowedOrigins.includes(origin) || env.NODE_ENV !== 'production') {
          cb(null, true);
        } else {
          cb(new Error('CORS policy rejected origin'));
        }
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use('/api', apiLimiter);
  app.use('/api', csrfMiddleware);
  app.use(attachUser);

  // Public health check (never expose DB host, project IDs, or internal config in production)
  app.get('/api/health', (_req, res) => {
    if (env.NODE_ENV === 'production') {
      return res.json({
        status: 'ok',
        service: 'TOURIFY API',
        timestamp: new Date().toISOString(),
      });
    }
    return res.json({
      status: 'ok',
      service: 'TOURIFY API',
      timestamp: new Date().toISOString(),
      environment: env.NODE_ENV,
      modes: {
        database: getDatabaseInfo(),
        firebase: getFirebaseStatus(),
        payments: isRazorpayLive ? 'live-razorpay' : 'sandbox-dev',
        email: isSmtpConfigured ? 'smtp-live' : 'dev-outbox',
        inventoryData: 'sample-seed-mysql-or-pg',
      },
    });
  });

  app.use('/api/docs', docsRouter);
  app.use('/api/recommend-photos', recommendPhotosRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/destinations', destinationsRouter);
  app.use('/api/itineraries', itinerariesRouter);
  app.use('/api/hotels', hotelsRouter);
  app.use('/api/restaurants', restaurantsRouter);
  app.use('/api/tours', toursRouter);
  app.use('/api/passes', passesRouter);
  app.use('/api/checkin', checkinRouter);
  app.use('/api/wallet', walletRouter);
  app.use('/api/payments', paymentsRouter);
  app.use('/api/reviews', reviewsRouter);
  app.use('/api/notifications', notificationsRouter);
  app.use('/api/support', supportRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/events', eventsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
