import pg from 'pg';
import { createApp } from './app.js';
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
export const app = createApp(pool);
const server = app.listen(Number(process.env.PORT || 3000), '0.0.0.0', () => {
  console.log(`Roomie API listening on port ${process.env.PORT || 3000}`);
});
async function shutdown() { server.close(async () => { await pool.end(); process.exit(0); }); }
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
