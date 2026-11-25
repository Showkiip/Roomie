import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

// Without DATABASE_URL, Roomie runs a real PostgreSQL engine inside Node (PGlite)
// and exposes it on a local socket, so the normal `pg` driver works unchanged.
// Nothing to install besides `npm install`: no Docker, no Postgres server.
// Data is kept in backend/.data/ (or in memory when ROOMIE_DATA_DIR=memory).
let embedded;

export async function databaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  embedded ??= startEmbedded();
  return (await embedded).url;
}

async function startEmbedded() {
  const { PGlite } = await import('@electric-sql/pglite');
  const { PGLiteSocketServer } = await import('@electric-sql/pglite-socket');
  const setting = process.env.ROOMIE_DATA_DIR || fileURLToPath(new URL('../.data/', import.meta.url));
  if (setting !== 'memory') await mkdir(setting, { recursive: true });
  const db = await PGlite.create(setting === 'memory' ? undefined : setting);
  const server = new PGLiteSocketServer({ db, host: '127.0.0.1', port: 0, maxConnections: 20 });
  await server.start();
  server.server.unref(); // Never keep a finished process (tests, migrate) alive.
  const { port } = server.server.address();
  const url = `postgresql://postgres:postgres@127.0.0.1:${port}/postgres?sslmode=disable`;
  process.env.DATABASE_URL = url;
  return { db, server, url };
}

export async function createPool(options = {}) {
  const connectionString = await databaseUrl();
  // The embedded engine is a single database session. Several connections would
  // interleave their transactions, so concurrent requests wait for one connection.
  return new pg.Pool({ connectionString, ...options, ...(embedded ? { max: 1 } : {}) });
}

export async function closeDatabase(pool) {
  await pool?.end();
  if (!embedded) return;
  const { server, db } = await embedded;
  await server.stop();
  await db.close();
}
