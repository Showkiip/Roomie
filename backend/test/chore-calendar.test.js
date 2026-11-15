import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, describe, it } from 'node:test';
import pg from 'pg';
import { createApp } from '../src/app.js';
import { migrate } from '../src/migrations.js';
import { recurrenceDates } from '../src/recurrence.js';

const schema = `roomie_calendar_${randomUUID().replaceAll('-', '')}`;
const admin = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, options: `-c search_path=${schema}` });
let server, base, alex, sam, other;
let today = '2026-11-15';
async function request(path, { token = alex?.token, body, method = body ? 'POST' : 'GET' } = {}) {
  const response = await fetch(`${base}${path}`, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: response.status, body: response.status === 204 ? null : await response.json() };
}
const post = (path, body, token) => request(path, { body: { requestId: randomUUID(), ...body }, token });
const calendar = async (month = today.slice(0, 7), token) => (await request(`/chores/calendar?month=${month}`, { token })).body;
const weekly = async () => (await post('/chores', { title: 'Kitchen', dueDate: '2026-11-12', intervalDays: 7, rotationMemberIds: [alex.member.id, sam.member.id] })).body.chore;

describe('household chore calendar', { concurrency: false }, () => {
  before(async () => {
    await admin.query(`CREATE SCHEMA ${schema}`); await migrate(pool);
    server = createApp(pool, { maxAttempts: 1000, today: () => today }).listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve)); base = `http://127.0.0.1:${server.address().port}`;
  });
  beforeEach(async () => {
    today = '2026-11-15';
    alex = (await post('/apartments', { apartmentName: 'Calendar home', displayName: 'Alex' })).body;
    sam = (await post('/apartments/join', { displayName: 'Sam', inviteCode: alex.apartment.inviteCode })).body;
    other = (await post('/apartments', { apartmentName: 'Other', displayName: 'Other' })).body;
  });
  after(async () => { if (server) await new Promise(resolve => server.close(resolve)); await pool.end(); await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); await admin.end(); });

  it('requires authentication and a valid, unambiguous month', async () => {
    assert.equal((await request('/chores/calendar?month=2026-11', { token: null })).status, 401);
    for (const query of ['', '?month=', '?month=2026-1', '?month=2026-00', '?month=2026-13', '?month=0000-01', '?month=2026-11&month=2026-12']) assert.equal((await request(`/chores/calendar${query}`)).status, 400);
    assert.deepEqual((await calendar()).entries, []);
  });
  it('shows stored chores and future rotation in the requested month without duplicate dates', async () => {
    const first = await weekly();
    await post('/chores', { title: 'Trash', dueDate: today, assignedMemberIds: [sam.member.id] });
    const feed = await calendar();
    assert.equal(feed.month, '2026-11'); assert.equal(feed.today, today);
    const turns = feed.entries.filter(entry => entry.title === 'Kitchen');
    assert.deepEqual(turns.map(entry => entry.dueDate), ['2026-11-12', '2026-11-19', '2026-11-26']);
    assert.deepEqual(turns.map(entry => entry.assignedMemberIds), [[alex.member.id], [sam.member.id], [alex.member.id]]);
    assert.equal(turns[0].chore.id, first.id); assert.equal(turns[0].projected, false);
    assert.equal(turns[1].chore, null); assert.equal(turns[1].projected, true);
    assert.equal(new Set(feed.entries.map(entry => entry.key)).size, feed.entries.length);
    assert.deepEqual((await calendar('2026-11', other.token)).entries, []);
    assert.deepEqual((await calendar('2026-11', sam.token)).entries, feed.entries);
  });
  it('browses future months without materializing future turns or changing assignments', async () => {
    await weekly();
    const count = async () => Number((await pool.query('SELECT count(*) FROM chores WHERE apartment_id=$1', [alex.apartment.id])).rows[0].count);
    const before = await count();
    const feed = await calendar('2026-12');
    assert.deepEqual(feed.entries.map(entry => entry.dueDate), ['2026-12-03', '2026-12-10', '2026-12-17', '2026-12-24', '2026-12-31']);
    assert.ok(feed.entries.every(entry => entry.projected && !entry.chore));
    assert.deepEqual(feed.entries[0].assignedMemberIds, [sam.member.id]);
    assert.deepEqual((await calendar('2026-12')).entries, feed.entries);
    assert.equal(await count(), before);
    assert.deepEqual((await calendar('2026-10')).entries, []);
  });
  it('prefers actual cover/completion and does not resurrect a deleted occurrence', async () => {
    const first = await weekly();
    assert.equal((await request(`/chores/${first.id}/assignment`, { method: 'PATCH', body: { assignedMemberIds: [sam.member.id], expectedAssignedMemberIds: [alex.member.id], reason: 'Away' } })).status, 200);
    assert.equal((await request(`/chores/${first.id}`, { method: 'PATCH', body: { completed: true } })).status, 200);
    const feed = await calendar();
    const actual = feed.entries.find(entry => entry.dueDate === first.dueDate);
    assert.deepEqual(actual.assignedMemberIds, [sam.member.id]); assert.equal(actual.completed, true);
    assert.equal(actual.chore.completed, true); assert.equal(actual.projected, false);
    assert.deepEqual(feed.entries.find(entry => entry.dueDate === '2026-11-19').assignedMemberIds, [sam.member.id]);
    await request(`/chores/${first.id}`, { method: 'DELETE' });
    assert.ok(!(await calendar()).entries.some(entry => entry.dueDate === first.dueDate));
  });
  it('keeps completed history while stopping future projections', async () => {
    const first = await weekly();
    await request(`/chores/${first.id}`, { method: 'PATCH', body: { completed: true } });
    await request(`/chore-series/${first.repeat.id}/stop`, { body: {} });
    const feed = await calendar();
    assert.equal(feed.entries.length, 1); assert.equal(feed.entries[0].completed, true);
    assert.deepEqual((await calendar('2026-12')).entries, []);
  });
  it('preserves end-of-month rotation through leap years', async () => {
    today = '2028-01-31';
    await post('/chores', { title: 'Monthly clean', dueDate: today, intervalMonths: 1, rotationMemberIds: [alex.member.id, sam.member.id] });
    const february = (await calendar('2028-02')).entries;
    assert.equal(february.length, 1); assert.equal(february[0].dueDate, '2028-02-29'); assert.deepEqual(february[0].assignedMemberIds, [sam.member.id]);
    const march = (await calendar('2028-03')).entries;
    assert.equal(march[0].dueDate, '2028-03-31'); assert.deepEqual(march[0].assignedMemberIds, [alex.member.id]);
  });
  it('bounds recurrence at the final supported calendar year', () => {
    const dates = recurrenceDates({ start_date: '2026-01-01', interval_days: 7 }, '9999-12-01', '9999-12-31', 31);
    assert.ok(dates.length >= 4 && dates.length <= 5); assert.ok(dates.every(date => date.startsWith('9999-12-')));
  });
});
