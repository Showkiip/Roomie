import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, describe, it } from 'node:test';
import pg from 'pg';
import { createApp } from '../src/app.js';
import { migrate } from '../src/migrations.js';

const schema = `roomie_roster_${randomUUID().replaceAll('-', '')}`;
const admin = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, options: `-c search_path=${schema}` });
let server, base, alex, sam, day;
async function request(path, body, method = body ? 'POST' : 'GET', token = alex?.token) {
  const response = await fetch(`${base}${path}`, {
    method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, body: response.status === 204 ? null : await response.json() };
}
const join = name => request('/apartments/join', { inviteCode: alex.apartment.inviteCode, displayName: name });
const create = (changes = {}) => request('/chores', {
  requestId: randomUUID(), title: 'Kitchen', dueDate: day, intervalDays: 7,
  assignmentMode: 'rotate', rotationMemberIds: [alex.member.id, sam.member.id], ...changes,
});
const feed = async token => (await request('/chores', undefined, 'GET', token)).body;
const apply = (preview, changes = {}, token) => request('/chores/rotation-roster', {
  requestId: randomUUID(), version: preview.version, ...changes,
}, 'POST', token);

describe('new roommates and future chore rotations', { concurrency: false }, () => {
  before(async () => {
    await admin.query(`CREATE SCHEMA ${schema}`); await migrate(pool);
    server = createApp(pool, { maxAttempts: 1000, today: () => day }).listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    base = `http://127.0.0.1:${server.address().port}`;
  });
  beforeEach(async () => {
    day = '2026-10-19';
    alex = (await request('/apartments', { apartmentName: 'Rotation home', displayName: 'Alex' })).body;
    sam = (await join('Sam')).body;
  });
  after(async () => {
    if (server) await new Promise(resolve => server.close(resolve));
    await pool.end(); await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); await admin.end();
  });

  it('refreshing retains chore IDs, assignments and completion; deleted view does not delete anything', async () => {
    const current = (await create()).body.chore;
    await request(`/chores/${current.id}`, { completed: true }, 'PATCH');
    const first = await feed();
    assert.deepEqual((await request('/chores?deleted=true')).body.chores, []);
    for (let i = 0; i < 3; i++) assert.deepEqual((await feed()).chores, first.chores);
    assert.equal(first.chores[0].id, current.id);
    assert.equal(first.chores[0].completed, true);
  });

  it('offers a joined third roommate without changing anything until confirmed, then rotates future turns', async () => {
    const current = (await create()).body.chore;
    const lee = (await join('Lee')).body;
    const before = await feed();
    const preview = before.rosterUpdate;
    assert.equal(preview.plans.length, 1);
    assert.deepEqual(preview.plans[0].addedMemberIds, [lee.member.id]);
    assert.equal(preview.plans[0].effectiveFrom, '2026-10-26');
    assert.deepEqual(preview.plans[0].memberIds, [sam.member.id, alex.member.id, lee.member.id]);
    assert.deepEqual(before.chores[0].repeat.rotationMemberIds, [alex.member.id, sam.member.id]);
    assert.equal((await apply(preview)).status, 201);
    const after = await feed();
    assert.deepEqual(after.chores[0].assignedMemberIds, current.assignedMemberIds);
    assert.deepEqual(after.chores[0].regularMemberIds, current.regularMemberIds);
    assert.equal(after.chores[0].version, current.version);
    assert.deepEqual(after.rosterUpdate.plans, []);
    day = '2026-11-16';
    const turns = (await feed()).chores.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    assert.deepEqual(turns.map(c => c.assignedTo), [alex.member.id, sam.member.id, alex.member.id, lee.member.id, sam.member.id]);
    assert.equal(new Set(turns.map(c => c.id)).size, turns.length);
  });

  it('preserves completed history, overdue turns, and sick cover when adding new roommates', async () => {
    const completed = (await create()).body.chore;
    await request(`/chores/${completed.id}`, { completed: true }, 'PATCH');
    day = '2026-10-26';
    const current = (await feed()).chores.find(c => !c.completed);
    await request(`/chores/${current.id}/assignment`, {
      assignedMemberIds: [alex.member.id], expectedAssignedMemberIds: current.assignedMemberIds, reason: 'Sam is sick',
    }, 'PATCH');
    await join('Lee');
    const before = await feed();
    assert.equal((await apply(before.rosterUpdate)).status, 201);
    const after = await feed();
    for (const old of before.chores) {
      const saved = after.chores.find(c => c.id === old.id);
      for (const field of ['assignedMemberIds', 'regularMemberIds', 'completed', 'completedBy', 'completedAt', 'points', 'version']) {
        assert.deepEqual(saved[field], old[field], field);
      }
    }
    assert.equal(after.chores.find(c => c.id === current.id).assignmentReason, 'Sam is sick');
  });

  it('keeps the first future-dated occurrence assigned and changes only the following recurrence', async () => {
    const current = (await create({ dueDate: '2026-11-02' })).body.chore;
    await join('Lee');
    const preview = (await feed()).rosterUpdate;
    assert.equal(preview.plans[0].effectiveFrom, '2026-11-09');
    assert.equal((await apply(preview)).status, 201);
    assert.deepEqual((await feed()).chores.find(c => c.id === current.id).assignedMemberIds, [alex.member.id]);
  });

  it('deduplicates concurrent retries and rejects stale plans or a newly changed household roster', async () => {
    await create(); await join('Lee');
    const preview = (await feed()).rosterUpdate;
    await join('Kim');
    assert.equal((await apply(preview)).status, 409);
    const fresh = (await feed()).rosterUpdate;
    const requestId = randomUUID();
    const replies = await Promise.all([apply(fresh, { requestId }), apply(fresh, { requestId })]);
    assert.ok(replies.every(r => r.status === 201));
    assert.deepEqual(replies[0].body, replies[1].body);
    assert.equal((await apply(fresh)).status, 409);
    const saved = (await feed()).chores[0];
    assert.equal(saved.repeat.rotationMemberIds.length, 4);
    assert.equal(saved.repeat.version, 2);
  });

  it('limits automatic updates to the creator’s rotating plans and the same apartment', async () => {
    await create(); await join('Lee');
    const preview = (await feed()).rosterUpdate;
    assert.deepEqual((await feed(sam.token)).rosterUpdate.plans, []);
    assert.equal((await apply(preview, {}, sam.token)).status, 409);
    const other = (await request('/apartments', { apartmentName: 'Other', displayName: 'Other' })).body;
    assert.equal((await apply(preview, {}, other.token)).status, 409);
    assert.equal((await feed()).chores[0].repeat.version, 1);
    assert.equal((await apply(preview)).status, 201);
  });

  it('does not silently convert fixed plans; manual future editing can include a new roommate', async () => {
    const current = (await create({ assignmentMode: 'fixed', rotationMemberIds: [alex.member.id] })).body.chore;
    const lee = (await join('Lee')).body;
    const preview = (await feed()).rosterUpdate;
    assert.equal(preview.plans[0].assignmentMode, 'fixed');
    assert.equal((await apply(preview)).status, 409);
    const body = {
      title: current.title, description: current.description, points: 1,
      assignmentMode: 'rotate', assignedMemberIds: [lee.member.id, sam.member.id, alex.member.id],
      expectedVersion: current.repeat.version, fromNextTurn: true, expectedNextDueDate: '2026-10-26',
    };
    assert.equal((await request(`/chore-series/${current.repeat.id}/plan`, { ...body, expectedNextDueDate: '2026-10-19' }, 'PATCH')).status, 409);
    assert.equal((await request(`/chore-series/${current.repeat.id}/plan`, body, 'PATCH', sam.token)).status, 403);
    assert.equal((await request(`/chore-series/${current.repeat.id}/plan`, body, 'PATCH')).status, 200);
    assert.deepEqual((await feed()).chores.find(c => c.id === current.id).assignedMemberIds, [alex.member.id]);
    day = '2026-10-26';
    assert.deepEqual((await feed()).chores.find(c => c.dueDate === day).assignedMemberIds, [lee.member.id]);
  });

  it('preserves monthly end-of-month scheduling after a new roommate joins', async () => {
    day = '2026-01-31';
    await create({ intervalDays: 0, intervalMonths: 1 });
    const lee = (await join('Lee')).body;
    day = '2026-02-01';
    const preview = (await feed()).rosterUpdate;
    assert.equal(preview.plans[0].effectiveFrom, '2026-02-28');
    assert.equal((await apply(preview)).status, 201);
    day = '2026-04-30';
    const turns = (await feed()).chores.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    assert.deepEqual(turns.map(c => c.dueDate), ['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
    assert.deepEqual(turns.map(c => c.assignedTo), [alex.member.id, sam.member.id, alex.member.id, lee.member.id]);
  });
});
