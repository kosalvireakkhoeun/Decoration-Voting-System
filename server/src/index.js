import { loadConfig } from './config.js';
import { migrate, openDb } from './db.js';
import { createApp } from './app.js';

const config = loadConfig();
const db = openDb(config.databaseUrl);
await migrate(db);
const app = await createApp(db, config);
app.listen(config.port, '0.0.0.0', () => console.log(`API listening on port ${config.port}`));
