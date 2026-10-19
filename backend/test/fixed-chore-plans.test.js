import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, describe, it } from 'node:test';
import pg from 'pg';
import { createApp } from '../src/app.js';
import { migrate } from '../src/migrations.js';

const schema = `roomie_fixed_${randomUUID().replaceAll('-', '')}`;
const admin = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, options: `-c search_path=${schema}` });
let server, base, alex, sam, lee, other, day;
async function request(path, body, method = body ? 'POST' : 'GET', token = alex?.token) {
  const response = await fetch(`${base}${path}`, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: response.status, body: response.status === 204 ? null : await response.json() };
}
const members = () => [alex.member.id, sam.member.id, lee.member.id];
const preview = (titles = ['Kitchen', 'Bathroom', 'Trash', 'Floors', 'Hall', 'Living room'], memberIds = members()) => request('/chores/distribution-preview', { titles, memberIds });
const save = (plan, patch = {}) => request('/chores/batch', { requestId: randomUUID(), titles: plan.assignments.map(a => a.title), rotationMemberIds: plan.loads.map(m => m.memberId), assignmentMode: 'fixed', autoAssign: true, distributionVersion: plan.version, dueDate: day, intervalDays: 7, ...patch });
const cover = (chore, assignedMemberIds = [sam.member.id], token) => request(`/chores/${chore.id}/assignment`, { assignedMemberIds, expectedAssignedMemberIds: chore.assignedMemberIds, reason: 'Roommate is sick' }, 'PATCH', token);
const edit = (chore, patch = {}, token) => request(`/chore-series/${chore.repeat.id}/plan`, { title: 'Kitchen and counters', description: 'Wipe everything.', assignedMemberIds: [lee.member.id], expectedVersion: chore.repeat.version, ...patch }, 'PATCH', token);

describe('fixed household chore plans', { concurrency: false }, () => {
  before(async () => {
    await admin.query(`CREATE SCHEMA ${schema}`); await migrate(pool);
    server = createApp(pool, { maxAttempts: 1000, today: () => day }).listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve)); base = `http://127.0.0.1:${server.address().port}`;
  });
  beforeEach(async () => {
    day = '2026-10-19';
    alex = (await request('/apartments', { apartmentName: 'Fixed home', displayName: 'Alex' })).body;
    sam = (await request('/apartments/join', { inviteCode: alex.apartment.inviteCode, displayName: 'Sam' })).body;
    lee = (await request('/apartments/join', { inviteCode: alex.apartment.inviteCode, displayName: 'Lee' })).body;
    other = (await request('/apartments', { apartmentName: 'Other home', displayName: 'Other' })).body;
  });
  after(async () => {
    if (server) await new Promise(resolve => server.close(resolve));
    await pool.end(); await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); await admin.end();
  });
  it('previews six chores equally for three roommates without writing any chores', async () => {
    const plan = await preview(); assert.equal(plan.status, 200);
    assert.deepEqual(plan.body.loads.map(m => m.added), [2, 2, 2]);
    assert.equal((await request('/chores')).body.chores.length, 0);
    const saved = await save(plan.body); assert.equal(saved.status, 201);
    assert.deepEqual(saved.body.chores.map(c => c.assignedTo), plan.body.assignments.map(a => a.memberId));
    assert.ok(saved.body.chores.every(c => c.repeat.assignmentMode === 'fixed' && c.repeat.rotationMemberIds.length === 1 && c.regularMemberIds[0] === c.assignedTo));
  });
  it('balances odd remainders and excludes unselected roommates', async () => {
    const plan = (await preview(['Kitchen', 'Bathroom', 'Trash', 'Floors', 'Hall'], members().slice(0, 2))).body;
    assert.deepEqual(plan.loads.map(m => m.added), [3, 2]);
    assert.ok(plan.assignments.every(a => a.memberId !== lee.member.id));
  });
  it('counts each standing chore once, including completed turns, and ignores temporary cover', async () => {
    const first = (await save((await preview(['Kitchen'], [alex.member.id])).body, { intervalDays: 1 })).body.chores[0];
    await cover(first);
    await request(`/chores/${first.id}`, { completed: true }, 'PATCH');
    day = '2026-10-23'; await request('/chores');
    const plan = (await preview(['Trash', 'Bathroom'])).body;
    assert.deepEqual(plan.assignments.map(a => a.memberId), [sam.member.id, lee.member.id]);
    assert.deepEqual(plan.loads.map(m => m.count), [1, 1, 1]);
  });
  it('keeps ownership fixed across weekly turns and temporary sick cover affects only this turn', async () => {
    const first = (await save((await preview(['Kitchen'], [alex.member.id])).body)).body.chores[0];
    assert.equal((await cover(first, [sam.member.id], sam.token)).status, 403);
    const covered = await cover(first); assert.equal(covered.status, 200);
    assert.deepEqual(covered.body.chore.regularMemberIds, [alex.member.id]);
    assert.deepEqual(covered.body.chore.assignedMemberIds, [sam.member.id]);
    assert.equal((await cover(first, [lee.member.id])).status, 409);
    day = '2026-11-02';
    const turns = (await request('/chores')).body.chores;
    assert.equal(turns.length, 3);
    assert.ok(turns.filter(c => c.id !== first.id).every(c => c.assignedTo === alex.member.id && c.regularMemberIds[0] === alex.member.id));
    const restored = await cover(covered.body.chore, [alex.member.id]); assert.equal(restored.status, 200);
    assert.deepEqual(restored.body.chore.assignedMemberIds, restored.body.chore.regularMemberIds);
  });
  it('rejects stale previews without writes and safely deduplicates an uncertain save', async () => {
    const plan = (await preview(['Kitchen'])).body;
    const requestId = randomUUID();
    const replies = await Promise.all([save(plan, { requestId }), save(plan, { requestId })]);
    assert.ok(replies.every(r => r.status === 201));
    assert.deepEqual(replies[0].body, replies[1].body);
    assert.equal((await save(plan)).status, 409);
    assert.equal((await request('/chores')).body.chores.length, 1);
    assert.equal((await save((await preview(['Trash'])).body)).status, 201);
  });
  it('serializes competing plans so an old reviewed assignment cannot silently change', async () => {
    const plan = (await preview(['Kitchen'])).body;
    const replies = await Promise.all([save(plan), save(plan)]);
    assert.deepEqual(replies.map(r => r.status).sort(), [201, 409]);
    assert.equal((await request('/chores')).body.chores.length, 1);
  });
  it('validates selected roommates, titles and household isolation', async () => {
    for (const ids of [[], [other.member.id], [alex.member.id, alex.member.id]]) assert.equal((await preview(['Kitchen'], ids)).status, 400);
    for (const titles of [[], ['Kitchen', ' kitchen '], [' '], Array.from({ length: 21 }, (_, i) => `Chore ${i}`)]) assert.equal((await preview(titles)).status, 400);
    assert.equal((await request('/chores/distribution-preview', { titles: ['Kitchen'], memberIds: members() }, 'POST', other.token)).status, 400);
  });
  it('permanently edits future responsibility with creator and version checks, preserving covers and completed history', async () => {
    const first = (await save((await preview(['Kitchen'], [alex.member.id])).body)).body.chores[0];
    await request(`/chores/${first.id}`, { completed: true }, 'PATCH');
    day = '2026-10-26';
    const current = (await request('/chores')).body.chores.find(c => !c.completed);
    await cover(current);
    assert.equal((await edit(current, {}, sam.token)).status, 403);
    assert.equal((await edit(current, {}, other.token)).status, 404);
    assert.equal((await edit(current, { assignedMemberIds: [other.member.id] })).status, 400);
    assert.equal((await edit(current, { assignedMemberIds: [alex.member.id, lee.member.id] })).status, 400);
    assert.equal((await edit(current)).status, 200);
    assert.equal((await edit(current)).status, 409);
    let turns = (await request('/chores')).body.chores;
    const old = turns.find(c => c.id === first.id), covered = turns.find(c => c.id === current.id);
    assert.equal(old.title, 'Kitchen'); assert.deepEqual(old.regularMemberIds, [alex.member.id]);
    assert.deepEqual(covered.assignedMemberIds, [sam.member.id]); assert.deepEqual(covered.regularMemberIds, [lee.member.id]);
    day = '2026-11-02'; turns = (await request('/chores')).body.chores;
    const next = turns.find(c => c.dueDate === day);
    assert.equal(next.title, 'Kitchen and counters'); assert.equal(next.assignedTo, lee.member.id);
  });
});
