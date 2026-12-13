import http from 'http';
import { createApp } from './app.js';
import { connectDatabase } from './config/db.js';
import { env } from './config/env.js';
import { initSocket } from './services/socketService.js';
import { seedDatabase } from './seeds/seedData.js';

async function bootstrapMemoryServer() {
  await connectDatabase({ forceMemory: true });
  await seedDatabase({ skipConnect: true });

  const app = createApp();
  const server = http.createServer(app);
  initSocket(server);

  server.listen(env.port, () => {
    console.log(`[API] VoltCharge In-Memory Dev Server running on http://localhost:${env.port}`);
    console.log('[API] WARNING: this in-memory database is temporary; changes are lost on restart.');
    console.log('[API] Seeded multi-tenant demo data ready for login.');
  });
}

bootstrapMemoryServer().catch((err) => {
  console.error('Failed to start VoltCharge in-memory server:', err);
  process.exit(1);
});
