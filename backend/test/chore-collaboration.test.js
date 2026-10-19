import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, describe, it } from 'node:test';
import pg from 'pg';
import { createApp } from '../src/app.js';
import { migrate } from '../src/migrations.js';

const schema = `roomie_chores_${randomUUID().replaceAll('-', '')}`;
const admin = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, options: `-c search_path=${schema}` });
let server, base, creator, roommate, observer, outsider;
async function request(path, { token = creator?.token, method = 'GET', body } = {}) {
  const response = await fetch(`${base}${path}`, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: response.status, body: response.status === 204 ? null : await response.json() };
}
const post = (path, body, token) => request(path, { method: 'POST', body: { requestId: randomUUID(), ...body }, token });
const create = (patch = {}) => post('/chores', { title: 'Clean kitchen', description: 'Clean the sink and wipe the counters.', dueDate: '2026-10-18', assignedTo: roommate.member.id, ...patch });
const patch = (id, body, token) => request(`/chores/${id}`, { method: 'PATCH', body, token });
const remove = (id, token) => request(`/chores/${id}`, { method: 'DELETE', token });
const edit = (chore, token, changes = {}) => request(`/chores/${chore.id}/details`, { method: 'PATCH', token, body: { title: 'Clean kitchen and sink', description: 'Use the blue cloth.', dueDate: chore.dueDate, assignedMemberIds: [roommate.member.id], expectedVersion: chore.version, ...changes } });

describe('shared-apartment chore collaboration', { concurrency: false }, () => {
  before(async () => {
    await admin.query(`CREATE SCHEMA ${schema}`);
    await migrate(pool);
    server = createApp(pool, { maxAttempts: 1000, today: () => '2026-10-18' }).listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    base = `http://127.0.0.1:${server.address().port}`;
  });
  beforeEach(async () => {
    creator = (await post('/apartments', { apartmentName: 'Chore home', displayName: 'Alex' })).body;
    roommate = (await post('/apartments/join', { inviteCode: creator.apartment.inviteCode, displayName: 'Sam' })).body;
    observer = (await post('/apartments/join', { inviteCode: creator.apartment.inviteCode, displayName: 'Lee' })).body;
    outsider = (await post('/apartments', { apartmentName: 'Other home', displayName: 'Other' })).body;
  });
  after(async () => {
    if (server) await new Promise(resolve => server.close(resolve));
    await pool.end(); await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); await admin.end();
  });
  it('keeps details and deletion under creator control, including direct API requests', async () => {
    const c = (await create()).body.chore;
    for (const token of [roommate.token, observer.token]) {
      assert.equal((await edit(c, token)).status, 403);
      assert.equal((await remove(c.id, token)).status, 403);
      assert.equal((await post(`/chores/${c.id}/restore`, {}, token)).status, 403);
      assert.equal((await request(`/chores/${c.id}/assignment`, { token, method: 'PATCH', body: { assignedMemberIds: [creator.member.id], expectedAssignedMemberIds: c.assignedMemberIds } })).status, 403);
    }
    assert.equal((await edit(c, outsider.token)).status, 404);
    assert.equal((await edit(c)).status, 200);
  });
  it('validates updates before saving and rejects stale concurrent changes', async () => {
    const c = (await create()).body.chore;
    for (const changes of [{ assignedMemberIds: [outsider.member.id] }, { title: ' ' }, { dueDate: '2026-02-30' }, { description: 'x'.repeat(501) }]) assert.equal((await edit(c, undefined, changes)).status, 400);
    const replies = await Promise.all([edit(c), edit(c, undefined, { title: 'Another title' })]);
    assert.deepEqual(replies.map(r => r.status).sort(), [200, 409]);
    const activity = (await request(`/chores/${c.id}/activity`)).body.activity;
    assert.equal(activity.length, 1); assert.equal(activity[0].kind, 'updated');
  });
  it('records completion author, time and optional note atomically; observers can only comment', async () => {
    const c = (await create()).body.chore;
    assert.equal((await patch(c.id, { completed: true }, observer.token)).status, 403);
    assert.equal((await patch(c.id, { completed: true, comment: 'x'.repeat(501) }, roommate.token)).status, 400);
    const done = await patch(c.id, { completed: true, comment: 'Sink and counters done.', expectedVersion: c.version }, roommate.token);
    assert.equal(done.status, 200); assert.equal(done.body.chore.completedBy, roommate.member.id); assert.ok(done.body.chore.completedAt);
    const [event] = (await request(`/chores/${c.id}/activity`)).body.activity;
    assert.equal(event.kind, 'completed'); assert.equal(event.message, 'Sink and counters done.');
    assert.equal((await post(`/chores/${c.id}/comments`, { message: 'The hob still needs a wipe.' }, observer.token)).status, 201);
    const reopened = await patch(c.id, { completed: false, comment: 'Will check the hob.', expectedVersion: done.body.chore.version });
    assert.equal(reopened.status, 200); assert.equal(reopened.body.chore.completedBy, null); assert.equal(reopened.body.chore.completedAt, null);
    const events = (await request(`/chores/${c.id}/activity`)).body.activity;
    assert.equal(events.length, 3); assert.ok(events.some(e => e.kind === 'reopened'));
  });
  it('allows assigned roommates and the creator to finish without a comment and avoids duplicate completion events', async () => {
    const c = (await create()).body.chore;
    assert.equal((await patch(c.id, { completed: true }, roommate.token)).status, 200);
    assert.equal((await patch(c.id, { completed: true }, roommate.token)).status, 200);
    assert.equal((await request(`/chores/${c.id}/activity`)).body.activity.length, 1);
    assert.equal((await patch(c.id, { completed: false })).status, 200);
  });
  it('deduplicates concurrent comments and rejects empty comments or changed retries', async () => {
    const c = (await create()).body.chore;
    const body = { requestId: randomUUID(), message: 'We need more cleaning spray.' };
    const replies = await Promise.all([post(`/chores/${c.id}/comments`, body, observer.token), post(`/chores/${c.id}/comments`, body, observer.token)]);
    assert.ok(replies.every(r => r.status === 201));
    assert.equal((await request(`/chores/${c.id}/activity`)).body.activity.length, 1);
    assert.equal((await post(`/chores/${c.id}/comments`, { ...body, message: 'Different' }, observer.token)).status, 409);
    assert.equal((await post(`/chores/${c.id}/comments`, { message: '  ' })).status, 400);
  });
  it('isolates comments, history, reminders and restore across apartments', async () => {
    const c = (await create()).body.chore;
    assert.equal((await request(`/chores/${c.id}/activity`, { token: outsider.token })).status, 404);
    for (const path of ['comments', 'remind', 'restore']) assert.equal((await post(`/chores/${c.id}/${path}`, { message: 'Hello' }, outsider.token)).status, 404);
    assert.deepEqual((await request('/chores', { token: outsider.token })).body.activity, []);
  });
  it('targets nudges to assignees, retries once, and limits the whole household to one nudge per day', async () => {
    const c = (await create()).body.chore;
    const body = { requestId: randomUUID(), message: 'Could you check the sink?' };
    assert.equal((await post(`/chores/${c.id}/remind`, body)).status, 201);
    assert.equal((await post(`/chores/${c.id}/remind`, body)).status, 201);
    assert.equal((await post(`/chores/${c.id}/remind`, {}, observer.token)).status, 429);
    assert.equal((await request('/reminders', { token: roommate.token })).body.nudges.length, 1);
    assert.equal((await request('/reminders')).body.nudges.length, 0);
    assert.equal((await request('/reminders', { token: outsider.token })).body.nudges.length, 0);
    await patch(c.id, { completed: true }, roommate.token);
    assert.equal((await request('/reminders', { token: roommate.token })).body.nudges.length, 0);
    assert.equal((await post(`/chores/${c.id}/remind`, {})).status, 409);
  });
  it('does not let someone nudge only themselves', async () => {
    const c = (await create({ assignedTo: creator.member.id })).body.chore;
    assert.equal((await post(`/chores/${c.id}/remind`, {})).status, 400);
  });
  it('soft-deletes and restores the same chore with its history, completion and creator permissions', async () => {
    const c = (await create()).body.chore;
    await post(`/chores/${c.id}/comments`, { message: 'Use the blue cloth.' }, roommate.token);
    await patch(c.id, { completed: true }, roommate.token);
    assert.equal((await remove(c.id)).status, 204);
    assert.equal((await request('/chores')).body.chores.length, 0);
    assert.equal((await request('/chores?deleted=true', { token: roommate.token })).body.chores.length, 0);
    const deleted = (await request('/chores?deleted=true')).body.chores[0];
    assert.equal(deleted.id, c.id); assert.ok(deleted.deletedAt);
    assert.equal((await post(`/chores/${c.id}/comments`, { message: 'Late' })).status, 404);
    assert.equal((await request(`/chores/${c.id}/activity`, { token: roommate.token })).status, 404);
    assert.equal((await post(`/chores/${c.id}/restore`, {}, roommate.token)).status, 403);
    const restored = await post(`/chores/${c.id}/restore`, { expectedVersion: deleted.version });
    assert.equal(restored.status, 200); assert.equal(restored.body.chore.deletedAt, null); assert.equal(restored.body.chore.completedBy, roommate.member.id);
    assert.equal((await request(`/chores/${c.id}/activity`)).body.activity.length, 4);
  });
  it('keeps creator permissions after profile recovery', async () => {
    const c = (await create()).body.chore;
    const key = (await post('/identity/recovery', {})).body.recoveryKey;
    await remove(c.id);
    const recovered = (await post('/identity/recover', { recoveryKey: key })).body;
    assert.equal(recovered.member.id, creator.member.id);
    assert.equal((await post(`/chores/${c.id}/restore`, {}, recovered.token)).status, 200);
    assert.equal((await edit({ ...c, version: 3 }, recovered.token)).status, 200);
    assert.equal((await request('/chores')).status, 401);
  });
  it('keeps deleted repeating turns hidden and preserves the schedule when editing one turn', async () => {
    const c = (await create({ intervalDays: 7, rotationMemberIds: [roommate.member.id, creator.member.id] })).body.chore;
    assert.equal((await edit(c, undefined, { dueDate: '2026-10-19' })).status, 400);
    assert.equal((await edit(c)).status, 200);
    await remove(c.id);
    assert.equal((await request('/chores')).body.chores.length, 0);
    assert.equal((await request('/chores')).body.chores.length, 0);
    assert.ok(!(await request('/reminders', { token: roommate.token })).body.chores.some(chore => chore.dueDate === c.dueDate));
    assert.equal((await post(`/chores/${c.id}/restore`, {})).status, 200);
    assert.equal((await request('/chores')).body.chores.length, 1);
  });
});
