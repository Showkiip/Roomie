// Loaded before every test file. Without DATABASE_URL, tests use a fresh
// in-memory embedded PostgreSQL, so `npm test` needs no Docker either.
import { databaseUrl } from '../src/database.js';

if (!process.env.DATABASE_URL) {
  process.env.ROOMIE_DATA_DIR = 'memory';
  await databaseUrl();
}
