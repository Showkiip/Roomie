import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import pg from 'pg';
import { migrate } from '../src/migrations.js';
import { createProductionApp } from '../src/production-app.js';

const schema = `roomie_production_test_${randomUUID().replaceAll('-', '')}`;
const admin = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, options: `-c search_path=${schema}` });
let directory, server, base;
const html = '<!doctype html><title>Roomie production test</title>';

describe('public deployment with PostgreSQL', () => {
  before(async () => {
    await admin.query(`CREATE SCHEMA ${schema}`);
    // Hosted Postgres begins empty, unlike the Docker development volume.
    await Promise.all([migrate(pool), migrate(pool)]);
    directory = await mkdtemp(join(tmpdir(), 'roomie-production-'));
    await mkdir(join(directory, '_expo/static/js'), { recursive: true });
    await writeFile(join(directory, 'index.html'), html);
    await writeFile(join(directory, '_expo/static/js/index-123.js'), 'console.log("Roomie");');
    await writeFile(join(directory, '.env'), 'PRIVATE_TEST_VALUE');
    server = createProductionApp(pool, { webDirectory: directory, trustProxy: 1, maxAttempts: 1 }).listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    base = `http://127.0.0.1:${server.address().port}`;
  });
  after(async () => {
    if (server) await new Promise(resolve => server.close(resolve));
    if (directory) await rm(directory, { recursive: true, force: true });
    await pool.end();
    await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await admin.end();
  });
  it('bootstraps an empty hosted database and preserves data on migration retries', async () => {
    assert.equal((await pool.query('SELECT count(*) FROM schema_migrations')).rows[0].count, '15');
    const id = randomUUID();
    await pool.query("INSERT INTO apartments (id,name,invite_code) VALUES ($1,'Preserve me','ABC123')", [id]);
    await Promise.all([migrate(pool), migrate(pool)]);
    assert.equal((await pool.query('SELECT name FROM apartments WHERE id=$1', [id])).rows[0].name, 'Preserve me');
    assert.ok((await pool.query("SELECT column_name FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='chores'")).rows.some(row => row.column_name === 'assigned_member_ids'));
  });
  it('serves the app and deep links with fresh HTML, and caches hashed bundles', async () => {
    for (const path of ['/', '/dashboard', '/join?inviteCode=ABC123']) {
      const response = await fetch(base + path, { headers: { Accept: 'text/html' } });
      assert.equal(response.status, 200);assert.equal(await response.text(), html);
      assert.equal(response.headers.get('cache-control'), 'no-cache');
      assert.equal(response.headers.get('x-powered-by'), null);
      assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    }
    const asset = await fetch(base + '/_expo/static/js/index-123.js');
    assert.equal(asset.status, 200);assert.match(asset.headers.get('cache-control'), /immutable/);
  });
  it('keeps missing assets and API routes as 404s and never serves hidden files', async () => {
    for (const path of ['/_expo/static/js/missing.js', '/.env', '/api/unknown']) {
      const response = await fetch(base + path, { headers: { Accept: 'text/html' } });
      assert.equal(response.status, 404);assert.ok(!(await response.text()).includes('PRIVATE_TEST_VALUE'));
    }
    assert.equal((await fetch(base + '/unknown', { method: 'POST' })).status, 404);
    const api = await fetch(base + '/api/health/database');assert.equal(api.status, 200);
    assert.deepEqual(await api.json(), { status: 'ok' });assert.equal(api.headers.get('cache-control'), 'no-store');
    assert.equal((await fetch(base + '/api/me')).status, 401);
  });
  it('uses the proxy client IP for separate invite limits and authenticates through /api', async () => {
    const body = JSON.stringify({ apartmentName: 'Hosted household', displayName: 'David' });
    const create = ip => fetch(base + '/api/apartments', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `198.51.100.1, ${ip}` }, body });
    const response = await create('203.0.113.10');assert.equal(response.status, 201);
    const session = await response.json();
    const me = await fetch(base + '/api/me', { headers: { Authorization: `Bearer ${session.token}` } });
    assert.equal(me.status, 200);assert.equal((await me.json()).member.id, session.member.id);
    assert.equal((await create('203.0.113.10')).status, 429);
    assert.equal((await create('203.0.113.11')).status, 201);
  });
  it('refuses to start without the exported web app', () => {
    assert.throws(() => createProductionApp(pool, { webDirectory: join(directory, 'missing') }), /Build the Roomie web app/);
  });
});
