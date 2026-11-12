import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, afterEach, describe, it } from 'node:test';
import pg from 'pg';
import { createApp } from '../src/app.js';
import { migrate } from '../src/migrations.js';

const schema = `roomie_priorities_${randomUUID().replaceAll('-', '')}`;
const admin = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, options: `-c search_path=${schema}` });
let server, base, alex, sam, other;
async function request(path, { token = alex?.token, body, method = body ? 'POST' : 'GET' } = {}) {
  const response = await fetch(`${base}${path}`, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: response.status, body: response.status === 204 ? null : await response.json() };
}
const create = (body, token) => request('/shopping', { body: { requestId: randomUUID(), ...body }, token });
const patch = (id, body, token, suffix = '') => request(`/shopping/${id}${suffix}`, { method: 'PATCH', body, token });
const feed = async token => (await request('/shopping', { token })).body.items;

describe('shopping priorities and purchase confirmation', { concurrency: false }, () => {
  before(async () => { await admin.query(`CREATE SCHEMA ${schema}`); await migrate(pool); });
  beforeEach(async () => {
    server = createApp(pool, { maxAttempts: 1000 }).listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    base = `http://127.0.0.1:${server.address().port}`;
    alex = (await request('/apartments', { body: { displayName: 'Alex', apartmentName: 'Priorities' } })).body;
    sam = (await request('/apartments/join', { body: { displayName: 'Sam', inviteCode: alex.apartment.inviteCode } })).body;
    other = (await request('/apartments', { body: { displayName: 'Other', apartmentName: 'Other home' } })).body;
  });
  afterEach(async () => { await new Promise(resolve => server.close(resolve)); });
  after(async () => { await pool.end(); await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); await admin.end(); });

  it('defaults to normal priority and shows high items first, with bought items last', async () => {
    const low = (await create({ name: 'Snacks', priority: 'low' })).body.item;
    const normal = (await create({ name: 'Bread' })).body.item;
    const high = (await create({ name: 'Milk', quantity: '2 bottles', priority: 'high' })).body.item;
    assert.equal(normal.priority, 'normal');
    assert.equal(normal.purchasedBy, null); assert.equal(normal.purchasedAt, null);
    assert.deepEqual((await feed(sam.token)).map(item => item.id), [high.id, normal.id, low.id]);
    await patch(high.id, { purchased: true, expectedVersion: high.version }, sam.token);
    assert.deepEqual((await feed()).map(item => item.id), [normal.id, low.id, high.id]);
    assert.deepEqual(await feed(other.token), []);
  });

  it('rejects invalid priorities on create and edit without changing saved items', async () => {
    const item = (await create({ name: 'Milk', priority: 'high' })).body.item;
    for (const priority of [null, 1, true, '', 'urgent', 'HIGH', ['high'], {}]) {
      assert.equal((await create({ name: 'Invalid', priority })).status, 400);
      assert.equal((await patch(item.id, { name: item.name, priority, expectedVersion: item.version }, alex.token, '/details')).status, 400);
    }
    assert.deepEqual(await feed(), [item]);
  });

  it('lets roommates change priority with conflict checks and preserves it for older clients', async () => {
    const item = (await create({ name: 'Milk', priority: 'low' })).body.item;
    const body = { name: item.name, priority: 'high', expectedVersion: item.version };
    assert.equal((await patch(item.id, body, other.token, '/details')).status, 404);
    const updated = await patch(item.id, body, sam.token, '/details');
    assert.equal(updated.status, 200); assert.equal(updated.body.item.priority, 'high');
    assert.equal((await patch(item.id, body, alex.token, '/details')).status, 409);
    const legacyEdit = await patch(item.id, { name: 'Oat milk', expectedVersion: updated.body.item.version }, alex.token, '/details');
    assert.equal(legacyEdit.status, 200); assert.equal(legacyEdit.body.item.priority, 'high');
    assert.equal((await feed(sam.token))[0].name, 'Oat milk');
  });

  it('records the actual buyer and server time once, even if someone repeats confirmation', async () => {
    const item = (await create({ name: 'Milk', priority: 'high' })).body.item;
    const bought = (await patch(item.id, { purchased: true, expectedVersion: item.version, purchasedBy: other.member.id, purchasedAt: '2000-01-01' }, sam.token)).body.item;
    assert.equal(bought.purchased, true); assert.equal(bought.priority, 'high');
    assert.equal(bought.purchasedBy, sam.member.id);
    assert.ok(Math.abs(Date.now() - Date.parse(bought.purchasedAt)) < 10000);
    assert.equal(bought.version, item.version + 1);
    const repeated = await patch(item.id, { purchased: true, expectedVersion: bought.version });
    assert.deepEqual(repeated.body.item, bought);
    assert.deepEqual((await feed())[0], bought);
    assert.equal((await patch(item.id, { purchased: true }, other.token)).status, 404);
  });

  it('returns an item to buy without losing priority and records the next buyer', async () => {
    const item = (await create({ name: 'Milk', priority: 'high' })).body.item;
    const bought = (await patch(item.id, { purchased: true }, sam.token)).body.item;
    const undone = (await patch(item.id, { purchased: false, expectedVersion: bought.version })).body.item;
    assert.equal(undone.purchased, false); assert.equal(undone.purchasedBy, null); assert.equal(undone.purchasedAt, null);
    assert.equal(undone.priority, 'high');
    const again = (await patch(item.id, { purchased: true, expectedVersion: undone.version })).body.item;
    assert.equal(again.purchasedBy, alex.member.id); assert.ok(again.purchasedAt);
    assert.equal((await pool.query('SELECT purchase_count FROM shopping_items WHERE id=$1', [item.id])).rows[0].purchase_count, 2);
  });

  it('rejects a competing stale purchase confirmation instead of replacing its buyer', async () => {
    const item = (await create({ name: 'Milk', priority: 'high' })).body.item;
    const results = await Promise.all([patch(item.id, { purchased: true, expectedVersion: item.version }), patch(item.id, { purchased: true, expectedVersion: item.version }, sam.token)]);
    assert.deepEqual(results.map(result => result.status).sort(), [200, 409]);
    const saved = (await feed())[0];
    assert.equal(saved.purchasedBy, results.find(result => result.status === 200).body.item.purchasedBy);
    assert.equal(saved.version, item.version + 1);
  });

  it('deduplicates adding a priority item and rejects an altered retry', async () => {
    const body = { requestId: randomUUID(), name: 'Milk', priority: 'high' };
    const results = await Promise.all([create(body), create(body)]);
    assert.ok(results.every(result => result.status === 201));
    assert.deepEqual(results[0].body, results[1].body);
    assert.equal((await feed()).length, 1);
    assert.equal((await create({ ...body, priority: 'low' })).status, 409);
  });

  it('upgrades existing items safely and does not invent buyers for old purchases', async () => {
    const item = (await create({ name: 'Existing groceries' })).body.item;
    await patch(item.id, { purchased: true }, sam.token);
    await pool.query('ALTER TABLE shopping_items DROP COLUMN priority, DROP COLUMN purchased_by, DROP COLUMN purchased_at');
    await pool.query("DELETE FROM schema_migrations WHERE name='012_shopping_priorities.sql'");
    await migrate(pool); await migrate(pool);
    const upgraded = (await feed())[0];
    assert.equal(upgraded.id, item.id); assert.equal(upgraded.name, item.name);
    assert.equal(upgraded.priority, 'normal'); assert.equal(upgraded.purchased, true);
    assert.equal(upgraded.purchasedBy, null); assert.equal(upgraded.purchasedAt, null);
  });
});
