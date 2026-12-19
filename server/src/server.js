import { createApp } from './app.js';
import { connectDB, disconnectDB } from './config/db.js';
import { env } from './config/env.js';
import { seedDatabase } from './seed/seed.js';
import { startAutopilot } from './services/autopilot.service.js';
import { ensureDutyOfficer } from './services/officer.service.js';

async function start() {
  await connectDB(env.mongoUri);

  if (env.seedOnStart) {
    await seedDatabase({ reset: false });
  }
  const officer = await ensureDutyOfficer();
  if (officer) console.log(`[api] Officer PIN from OFFICER_PIN opens the "${officer.name}" account`);
  else console.log('[api] OFFICER_PIN is not set: only seeded demo officers can sign in');

  const server = createApp().listen(env.port, () => {
    console.log(`[api] VanRaksha API listening on http://localhost:${env.port}`);
  });
  startAutopilot();

  const shutdown = async (signal) => {
    console.log(`[api] ${signal} received, shutting down`);
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start().catch((err) => {
  console.error('[api] Failed to start:', err.message);
  process.exit(1);
});
