import { loadConfig } from './config.js';
import { migrate, openDb } from './db.js';

const db = openDb(loadConfig().databaseUrl);
try {
  const [, applied] = await migrate(db);
  console.log(applied.length ? `Applied: ${applied.join(', ')}` : 'Database is up to date.');
} finally {
  await db.destroy();
}
