import { readdir, readFile } from 'node:fs/promises';

// Bootstrap empty hosted databases and upgrade existing databases without clearing
// their data. Docker may have already initialized the foundation (001).
export async function migrate(pool) {
  const directory = new URL('../sql/', import.meta.url);
  const files = (await readdir(directory)).filter(name => /^\d{3}_.*\.sql$/.test(name) && !name.startsWith('001_')).sort();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT pg_advisory_xact_lock(hashtext('roomie-migrations'))");
    const { rows: [foundation] } = await client.query("SELECT to_regclass('apartments') AS table_name");
    if (!foundation.table_name) await client.query(await readFile(new URL('001_initial.sql', directory), 'utf8'));
    await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
    for (const name of files) {
      const applied = await client.query('SELECT 1 FROM schema_migrations WHERE name = $1', [name]);
      if (applied.rowCount) continue;
      await client.query(await readFile(new URL(name, directory), 'utf8'));
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [name]);
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}
