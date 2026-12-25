import { env, isRazorpayLive, isSmtpConfigured } from './config/env.js';
import { closeDatabase, getDatabaseInfo, initDatabase } from './db/client.js';
import { seedDatabase } from './db/seed.js';
import { createApp } from './app.js';

async function bootstrap() {
  await initDatabase();
  await seedDatabase();

  const app = createApp();
  const server = app.listen(env.PORT, '0.0.0.0', () => {
    const dbInfo = getDatabaseInfo();
    console.log('');
    console.log('======================================================');
    console.log(`  TOURIFY API running at http://localhost:${env.PORT}`);
    console.log(`  Database : ${dbInfo.mode} (${dbInfo.engine})`);
    console.log(`  Payments : ${isRazorpayLive ? 'Razorpay LIVE' : 'SANDBOX DEV MODE (no real charges)'}`);
    console.log(`  Email    : ${isSmtpConfigured ? 'SMTP Live' : 'Local Dev Outbox'}`);
    console.log(`  Docs     : http://localhost:${env.PORT}/api/docs`);
    console.log('======================================================');
    console.log('');
  });

  const shutdown = async () => {
    console.log('\n[SERVER] Shutting down gracefully...');
    server.close(async () => {
      await closeDatabase();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((err) => {
  console.error('[BOOTSTRAP FAILED]', err);
  process.exit(1);
});
