import { createApp } from './app.js';
import { closeDatabase, createPool } from './database.js';
import { migrate } from './migrations.js';

// Uses DATABASE_URL when set; otherwise an embedded PostgreSQL in backend/.data/.
const embedded = !process.env.DATABASE_URL;
const pool = await createPool();
await migrate(pool); // Idempotent: creates or upgrades tables without clearing data.
export const app = createApp(pool);
const server = app.listen(Number(process.env.PORT || 3000), '0.0.0.0', () => {
  console.log(`Roomie API listening on port ${process.env.PORT || 3000} (${embedded ? 'embedded database in backend/.data' : 'DATABASE_URL'})`);
});
async function shutdown() { server.close(async () => { await closeDatabase(pool); process.exit(0); }); }
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
