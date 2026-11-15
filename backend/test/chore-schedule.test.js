import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, describe, it } from 'node:test';
import pg from 'pg';
import { createApp } from '../src/app.js';
import { migrate } from '../src/migrations.js';

const schema = `roomie_schedule_${randomUUID().replaceAll('-', '')}`;
const admin = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, options: `-c search_path=${schema}` });
let server, base, alex, sam, other, today;
async function request(path, body, method = body ? 'POST' : 'GET', token = alex?.token) {
  const response = await fetch(`${base}${path}`, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: response.status, body: response.status === 204 ? null : await response.json() };
}
const create = async (patch = {}) => (await request('/chores', { title: 'Kitchen', dueDate: '2028-01-03', intervalDays: 7, rotationMemberIds: [alex.member.id, sam.member.id], ...patch })).body.chore;
const edit = (chore, patch = {}, token) => request(`/chore-series/${chore.repeat.id}/plan`, { title: 'Kitchen monthly', description: 'Counters', assignedMemberIds: [sam.member.id, alex.member.id], assignmentMode: 'rotate', intervalDays: 0, intervalMonths: 1, nextDueDate: '2028-01-31', expectedVersion: chore.repeat.version, fromChoreId: chore.id, ...patch }, 'PATCH', token);
const feed = async () => (await request('/chores')).body;
const calendar = async month => (await request(`/chores/calendar?month=${month}`)).body.entries;

describe('editable chore schedules', { concurrency: false }, () => {
  before(async () => {
    await admin.query(`CREATE SCHEMA ${schema}`); await migrate(pool);
    server = createApp(pool, { maxAttempts: 1000, today: () => today }).listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve)); base = `http://127.0.0.1:${server.address().port}`;
  });
  beforeEach(async () => {
    today = '2028-01-15';
    alex = (await request('/apartments', { displayName: 'Alex', apartmentName: 'Schedules' })).body;
    sam = (await request('/apartments/join', { displayName: 'Sam', inviteCode: alex.apartment.inviteCode })).body;
    other = (await request('/apartments', { displayName: 'Other', apartmentName: 'Other' })).body;
  });
  after(async () => { if (server) await new Promise(resolve => server.close(resolve)); await pool.end(); await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); await admin.end(); });

  it('changes weekly to monthly, keeps completed turns and cover, and updates calendar/reminders without future writes', async () => {
    const first = await create();
    await request(`/chores/${first.id}`, { completed: true }, 'PATCH');
    const current = (await feed()).chores.find(c => c.dueDate === '2028-01-10');
    await request(`/chores/${current.id}/assignment`, { assignedMemberIds: [alex.member.id], expectedAssignedMemberIds: [sam.member.id], reason: 'Away' }, 'PATCH');
    assert.equal((await edit(first)).status, 200);
    const changed = await feed();
    assert.equal(changed.chores.length, 2);
    const old = changed.chores.find(c => c.id === first.id), covered = changed.chores.find(c => c.id === current.id);
    assert.equal(old.completed, true); assert.equal(old.title, 'Kitchen'); assert.equal(old.dueDate, '2028-01-03');
    assert.deepEqual(covered.assignedMemberIds, [alex.member.id]); assert.deepEqual(covered.regularMemberIds, [sam.member.id]); assert.equal(covered.assignmentReason, 'Away');
    assert.equal(old.repeat.intervalMonths, 1); assert.equal(old.repeat.nextDueDate, '2028-01-31');
    assert.deepEqual(changed.upcoming.map(c => [c.dueDate, c.assignedMemberIds]), [['2028-01-31', [sam.member.id]]]);
    assert.deepEqual((await calendar('2028-01')).map(c => c.dueDate), ['2028-01-03', '2028-01-10', '2028-01-31']);
    assert.deepEqual((await calendar('2028-02')).map(c => [c.dueDate, c.assignedMemberIds]), [['2028-02-29', [alex.member.id]]]);
    assert.deepEqual((await calendar('2028-03')).map(c => [c.dueDate, c.assignedMemberIds]), [['2028-03-31', [sam.member.id]]]);
    const reminders = (await request('/reminders', undefined, 'GET', sam.token)).body.chores;
    assert.ok(reminders.some(c => c.dueDate === '2028-01-31' && c.title === 'Kitchen monthly'));
    assert.ok(!reminders.some(c => c.dueDate === '2028-01-17'));
    assert.equal((await feed()).chores.length, 2);
    today = '2028-01-31';
    const generated = (await feed()).chores.find(c => c.dueDate === today);
    assert.equal(generated.title, 'Kitchen monthly'); assert.deepEqual(generated.assignedMemberIds, [sam.member.id]);
    assert.equal((await feed()).chores.length, 3);
    await request(`/chores/${generated.id}`, { completed: true }, 'PATCH');
    assert.equal((await feed()).upcoming[0].dueDate, '2028-02-29');
  });
  it('preserves due turns that had not been loaded before a schedule change', async () => {
    today = '2028-01-03'; const first = await create(); today = '2028-01-24';
    assert.equal((await edit(first)).status, 200);
    assert.deepEqual((await feed()).chores.map(c => c.dueDate).sort(), ['2028-01-03', '2028-01-10', '2028-01-17', '2028-01-24']);
  });
  it('preserves every old daily turn across more than one generation batch', async () => {
    today = '2028-01-03'; const first = await create({ intervalDays: 1 }); today = '2029-05-15';
    assert.equal((await edit(first, { nextDueDate: '2029-05-31' })).status, 200);
    const turns = (await feed()).chores;
    assert.equal(turns.length, (Date.parse(today) - Date.parse('2028-01-03')) / 86400000 + 1);
    assert.ok(turns.some(c => c.dueDate === today));
    assert.equal((await feed()).upcoming[0].dueDate, '2029-05-31');
  });
  it('validates dates and frequency atomically and rejects stale or unauthorized changes', async () => {
    const first = await create();
    for (const patch of [{ intervalDays: 2, intervalMonths: 0 }, { intervalDays: 7, intervalMonths: 1 }, { intervalDays: 0, intervalMonths: 0 }, { nextDueDate: null }, { nextDueDate: today }, { nextDueDate: '2028-01-10' }, { nextDueDate: '2028-02-30' }, { nextDueDate: '2029-02-01' }, { assignedMemberIds: [other.member.id] }]) assert.equal((await edit(first, patch)).status, 400, JSON.stringify(patch));
    assert.equal((await edit(first, {}, sam.token)).status, 403);
    assert.equal((await edit(first, {}, other.token)).status, 404);
    assert.equal((await feed()).chores[0].repeat.intervalDays, 7);
    const replies = await Promise.all([edit(first), edit(first)]);
    assert.deepEqual(replies.map(r => r.status).sort(), [200, 409]);
    assert.equal((await feed()).chores.length, 2);
  });
  it('changes the next date alone and prevents overwriting an already assigned future turn', async () => {
    const first = await create({ dueDate: '2028-01-20' });
    assert.equal(first.repeat.nextDueDate, '2028-01-27');
    assert.equal((await edit(first, { intervalDays: 7, intervalMonths: 0, nextDueDate: '2028-01-19' })).status, 400);
    assert.equal((await edit(first, { intervalDays: 7, intervalMonths: 0, nextDueDate: '2028-01-28' })).status, 200);
    assert.deepEqual((await calendar('2028-01')).map(c => c.dueDate), ['2028-01-20', '2028-01-28']);
  });
  it('keeps pre-change turns intact when editing assignments again or stopping the new schedule', async () => {
    const first = await create(); await edit(first);
    const latest = (await feed()).chores.find(c => c.id === first.id);
    assert.equal((await edit(latest, { intervalDays: 0, intervalMonths: 1, assignedMemberIds: [alex.member.id], assignmentMode: 'fixed' })).status, 200);
    assert.deepEqual((await feed()).chores.find(c => c.dueDate === '2028-01-10').assignedMemberIds, [sam.member.id]);
    assert.deepEqual((await calendar('2028-01')).find(c => c.projected).assignedMemberIds, [alex.member.id]);
    await request(`/chore-series/${first.repeat.id}/stop`, {});
    assert.deepEqual((await feed()).upcoming, []);
    assert.equal((await calendar('2028-01')).length, 2);
  });
});
