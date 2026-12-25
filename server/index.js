import { loadConfig } from './src/config.js';
import { openDb } from './src/db.js';
import { createApp } from './src/app.js';

const config = loadConfig();
const { db, close } = openDb(config.database);
const app = await createApp(db, config);
const server = app.listen(config.port, '0.0.0.0', () => console.log(`API listening on port ${config.port}`));

let shuttingDown = false;
async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  const drained = new Promise(resolve => server.close(resolve));
  app.locals.live.close();
  const timeout = setTimeout(() => server.closeAllConnections(), 8000).unref();
  try { await drained; await close(); }
  catch (error) { console.error('Shutdown failed:', error.message); process.exitCode = 1; }
  finally { clearTimeout(timeout); app.locals.storage.close(); }
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
