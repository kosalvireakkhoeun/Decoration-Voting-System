import knex from 'knex';
import pg from 'pg';
import { fileURLToPath } from 'node:url';

export function openDb(config) {
  const pool = new pg.Pool({
    ...config, max: 5, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 10_000,
    statement_timeout: 25_000, keepAlive: true
  });
  // Idle clients can emit errors during an outage. The pool discards them and reconnects on demand.
  pool.on('error', error => console.error('PostgreSQL idle connection lost:', error.code ?? error.message));
  const db = knex({ client: 'pg', connectionPool: pool, acquireConnectionTimeout: 11_000 });
  return { db, pool, async close() { await db.destroy(); await pool.end(); } };
}

export async function migrate(db) {
  const result = await db.migrate.latest({ directory: fileURLToPath(new URL('../migrations/', import.meta.url)), loadExtensions: ['.js'] });
  await db.transaction(async tx => {
    await tx('teams').insert(Array.from({ length: 7 }, (_, i) => ({ number: i + 1, name: `Group ${i + 1}` }))).onConflict('number').ignore();
    await tx('settings').insert({ id: 1, title: 'Decoration Voting' }).onConflict('id').ignore();
  });
  return result;
}

const connectionFailure = /^(08|53)|^(?:57P0[1235]|ECONN\w+|EHOST\w+|ENET\w+|ETIMEDOUT|EPIPE|ENOTFOUND|EAI_AGAIN|ERR_TLS_\w+|CERT_\w+|UNABLE_TO_\w+|SELF_SIGNED_CERT_IN_CHAIN|DEPTH_ZERO_SELF_SIGNED_CERT)$/;
export const dbUnavailable = error => connectionFailure.test(error.code ?? '') || error.name === 'KnexTimeoutError' || /connection (?:terminated|timeout)|timeout exceeded when trying to connect/i.test(error.message ?? '');
