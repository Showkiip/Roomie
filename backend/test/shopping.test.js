import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { after, before, describe, it } from 'node:test';
import pg from 'pg';
import { createApp } from '../src/app.js';
import { migrate } from '../src/migrations.js';

const schema = `roomie_shopping_test_${randomUUID().replaceAll('-', '')}`;
const admin = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, options: `-c search_path=${schema}` });
let server;
let baseUrl;
let creator;
let roommate;
let other;
let item;

async function listen() {
  server = createApp(pool, { maxAttempts: 100 }).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
}
const close = () => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
async function request(path, { token = creator?.token, body, method = body ? 'POST' : 'GET' } = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, headers: response.headers, body: response.status === 204 ? null : await response.json() };
}

describe('shared shopping with PostgreSQL', { concurrency: false }, () => {
  before(async () => {
    await admin.query(`CREATE SCHEMA ${schema}`);
    await pool.query(await readFile(new URL('../sql/001_initial.sql', import.meta.url), 'utf8'));
    await migrate(pool);
    await listen();
    creator = (await request('/apartments', { body: { apartmentName: 'Shopping House', displayName: 'Alex' } })).body;
    roommate = (await request('/apartments/join', { body: { inviteCode: creator.apartment.inviteCode, displayName: 'Sam' } })).body;
    other = (await request('/apartments', { body: { apartmentName: 'Other House', displayName: 'Pat' } })).body;
  });
  after(async () => {
    if (server) await close();
    await pool.end();
    await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await admin.end();
  });

  it('requires valid sessions for all shopping operations', async () => {
    const expired = (await request('/apartments/join', { body: { inviteCode: creator.apartment.inviteCode, displayName: 'Expired' } })).body;
    await pool.query("UPDATE sessions SET expires_at = now() - interval '1 minute' WHERE member_id = $1", [expired.member.id]);
    for (const token of [null, 'x'.repeat(43), expired.token]) {
      for (const [path, method, body] of [
        ['/shopping', 'GET'], ['/shopping', 'POST', { name: 'Milk' }],
        [`/shopping/${randomUUID()}`, 'PATCH', { purchased: true }], [`/shopping/${randomUUID()}`, 'DELETE'],
      ]) assert.equal((await request(path, { token, method, body })).status, 401);
    }
  });

  it('validates names and does not insert invalid items', async () => {
    for (const body of [{}, { name: '' }, { name: '   ' }, { name: 'x'.repeat(121) }, { name: ['Milk'] }]) {
      assert.equal((await request('/shopping', { body })).status, 400);
    }
    assert.deepEqual((await request('/shopping')).body.items, []);
  });

  it('shares a trimmed item and derives apartment/creator from the token', async () => {
    const result = await request('/shopping', { body: { name: '  Milk  ', apartmentId: other.apartment.id, createdBy: other.member.id, purchased: true } });
    assert.equal(result.status, 201);
    assert.equal(result.headers.get('cache-control'), 'no-store');
    item = result.body.item;
    assert.equal(item.name, 'Milk');
    assert.equal(item.apartmentId, creator.apartment.id);
    assert.equal(item.createdBy, creator.member.id);
    assert.equal(item.purchased, false);
    const shared = await request(`/shopping?apartmentId=${other.apartment.id}`, { token: roommate.token });
    assert.deepEqual(shared.body.items, [item]);
    assert.deepEqual((await request('/shopping', { token: other.token })).body.items, []);
  });

  it('allows either roommate to mark purchased and undo, with explicit boolean validation', async () => {
    for (const body of [{}, { purchased: 'false' }, { purchased: 1 }, { purchased: null }]) {
      assert.equal((await request(`/shopping/${item.id}`, { body, method: 'PATCH' })).status, 400);
    }
    assert.equal((await request('/shopping/not-an-id', { body: { purchased: true }, method: 'PATCH' })).status, 400);
    const purchase = await request(`/shopping/${item.id}`, { token: roommate.token, body: { purchased: true }, method: 'PATCH' });
    assert.equal(purchase.status, 200);
    assert.equal(purchase.body.item.purchased, true);
    assert.equal((await request('/shopping')).body.items[0].purchased, true);
    // Repeated explicit updates are idempotent; they do not toggle unexpectedly.
    assert.equal((await request(`/shopping/${item.id}`, { body: { purchased: true }, method: 'PATCH' })).body.item.purchased, true);
    const restored = await request(`/shopping/${item.id}`, { body: { purchased: false }, method: 'PATCH' });
    assert.equal(restored.body.item.purchased, false);
    item = restored.body.item;
  });

  it('denies updates/removals of another apartment and unknown items', async () => {
    for (const id of [item.id, randomUUID()]) {
      assert.equal((await request(`/shopping/${id}`, { token: other.token, method: 'PATCH', body: { purchased: true } })).status, 404);
      assert.equal((await request(`/shopping/${id}`, { token: other.token, method: 'DELETE' })).status, 404);
    }
    assert.equal((await request('/shopping/not-an-id', { method: 'DELETE' })).status, 400);
    assert.equal((await request('/shopping')).body.items.length, 1);
    assert.equal((await request('/shopping')).body.items[0].purchased, false);
  });

  it('keeps existing apartments and items through repeated migrations and API restart', async () => {
    await migrate(pool);
    assert.equal((await pool.query('SELECT count(*) FROM schema_migrations')).rows[0].count, '10');
    await close();
    await listen();
    assert.deepEqual((await request('/shopping', { token: roommate.token })).body.items, [item]);
    assert.equal((await request('/me')).body.apartment.id, creator.apartment.id);
  });

  it('removes the item for both roommates and returns 404 for a stale removal', async () => {
    assert.equal((await request(`/shopping/${item.id}`, { token: roommate.token, method: 'DELETE' })).status, 204);
    assert.deepEqual((await request('/shopping')).body.items, []);
    assert.equal((await request(`/shopping/${item.id}`, { method: 'DELETE' })).status, 404);
  });
});
