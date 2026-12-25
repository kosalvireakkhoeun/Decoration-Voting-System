import knex from 'knex';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { root } from './config.js';

export function openDb(url) {
  if (!url.startsWith('sqlite:')) return knex({ client: 'pg', connection: url });
  const path = url.slice('sqlite:'.length);
  const filename = path === ':memory:' ? path : resolve(root, path);
  if (filename !== ':memory:') mkdirSync(dirname(filename), { recursive: true });
  return knex({
    client: 'better-sqlite3', connection: { filename }, useNullAsDefault: true,
    pool: { min: 1, max: 1, afterCreate(connection, done) {
      try {
        connection.pragma('foreign_keys = ON');
        connection.pragma('busy_timeout = 5000');
        if (filename !== ':memory:') connection.pragma('journal_mode = WAL');
        done(null, connection);
      } catch (error) { done(error, connection); }
    } }
  });
}

export const migrate = db => db.migrate.latest({
  directory: fileURLToPath(new URL('../migrations/', import.meta.url)), loadExtensions: ['.js']
});
