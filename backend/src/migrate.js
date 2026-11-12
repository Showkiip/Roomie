import { closeDatabase, createPool } from './database.js';
import { migrate } from './migrations.js';

const pool = await createPool();
try {
  await migrate(pool);
  console.log('Roomie database migrations are up to date.');
} finally { await closeDatabase(pool); }
