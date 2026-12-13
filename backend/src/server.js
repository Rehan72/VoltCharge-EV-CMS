import http from 'http';
import { createApp } from './app.js';
import { connectDatabase } from './config/db.js';
import { env } from './config/env.js';
import { initSocket } from './services/socketService.js';
import { seedDatabaseIfEmpty } from './seeds/seedData.js';

async function bootstrap() {
  await connectDatabase();
  if (env.nodeEnv === 'development' && await seedDatabaseIfEmpty()) {
    console.log('[DB] Seeded multi-tenant demo data into the persistent database.');
  }
  const app = createApp();
  const server = http.createServer(app);
  initSocket(server);

  server.listen(env.port, () => {
    console.log(`[API] VoltCharge Server running on http://localhost:${env.port}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start VoltCharge server:', err);
  process.exit(1);
});
