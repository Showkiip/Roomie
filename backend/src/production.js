import pg from 'pg';
import { resolve } from 'node:path';
import { createProductionApp } from './production-app.js';
import { migrate } from './migrations.js';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required for production.');
const trustProxy = Number(process.env.TRUST_PROXY_HOPS ?? 0);
if (!Number.isInteger(trustProxy) || trustProxy < 0 || trustProxy > 5) throw new Error('TRUST_PROXY_HOPS must be an integer between 0 and 5.');
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 10000 });
const app = createProductionApp(pool, {
  webDirectory: process.env.WEB_DIRECTORY ?? resolve('../mobile/dist'),
  trustProxy,
});
// On free hosts, migrations run at startup instead of requiring a paid pre-deploy job.
// Advisory locks serialize simultaneous starts; failed migrations prevent serving requests.
await migrate(pool);
const server = app.listen(Number(process.env.PORT || 3000), '0.0.0.0', () => {
  console.log(`Roomie web app and API listening on port ${process.env.PORT || 3000}`);
});
function shutdown() {
  const timeout = setTimeout(() => process.exit(1), 25000);
  timeout.unref();
  server.close(async () => { await pool.end(); process.exit(0); });
}
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
