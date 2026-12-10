import app from './app.js';
import { env } from './config/env.js';
import { initDatabase } from './models/index.js';

async function startServer() {
  await initDatabase();

  const server = app.listen(env.port, () => {
    console.log(
      `[marketplace-backend] Listening on http://localhost:${env.port} (${env.nodeEnv})`
    );
  });

  return server;
}

startServer().catch((err) => {
  console.error('[marketplace-backend] Failed to initialize database or start server:', err);
  process.exit(1);
});
