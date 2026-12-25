import { loadDatabaseConfig } from './config.js';
import { migrate, openDb } from './db.js';

const { db, close } = openDb(loadDatabaseConfig());
try {
  const [, applied] = await migrate(db);
  console.log(applied.length ? `Applied: ${applied.join(', ')}` : 'Database is up to date.');
} finally {
  await close();
}
