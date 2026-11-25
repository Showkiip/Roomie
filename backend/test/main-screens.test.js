import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { after, before, describe, it } from 'node:test';
import pg from 'pg';
import { createApp } from '../src/app.js';
import { migrate } from '../src/migrations.js';

const schema = `roomie_screens_test_${randomUUID().replaceAll('-', '')}`;
const admin = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, options: `-c search_path=${schema}` });
let server, base, sam, kim, lee, outsider;
async function request(path, { token = sam?.token, method = 'GET', body } = {}) {
  const response = await fetch(`${base}${path}`, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: response.status, body: response.status === 204 ? null : await response.json() };
}
const post = (path, body, token) => request(path, { method: 'POST', body: { requestId: randomUUID(), ...body }, token });

describe('main screen actions', { concurrency: false }, () => {
  before(async () => {
    await admin.query(`CREATE SCHEMA ${schema}`);
    await pool.query(await readFile(new URL('../sql/001_initial.sql', import.meta.url), 'utf8'));
    await migrate(pool);
    server = createApp(pool, { maxAttempts: 100 }).listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    base = `http://127.0.0.1:${server.address().port}`;
    sam = (await post('/apartments', { apartmentName: 'Flat', displayName: 'Sam', currency: 'USD' })).body;
    kim = (await post('/apartments/join', { inviteCode: sam.apartment.inviteCode, displayName: 'Kim' })).body;
    lee = (await post('/apartments/join', { inviteCode: sam.apartment.inviteCode, displayName: 'Lee' })).body;
    outsider = (await post('/apartments', { apartmentName: 'Other', displayName: 'Other' })).body;
  });
  after(async () => {
    await new Promise(resolve => server.close(resolve));
    await pool.end(); await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); await admin.end();
  });
  it('checks an apartment code before a name is entered', async () => {
    assert.equal((await post('/apartments/check', { inviteCode: sam.apartment.inviteCode.toLowerCase() }, null)).status, 200);
    const missing = await post('/apartments/check', { inviteCode: 'ZZZZZZ0' }, null);
    assert.equal(missing.status, 404);
    assert.equal(missing.body.error, 'No apartment with this code.');
  });
  it('lets a roommate change the currency of their own apartment only', async () => {
    const change = (currency, token) => request('/apartment/currency', { method: 'PATCH', body: { currency }, token });
    assert.equal((await change('CZK', null)).status, 401);
    assert.equal((await change('GBP', kim.token)).status, 400);
    assert.equal((await change('CZK', kim.token)).status, 200);
    assert.equal((await request('/me')).body.apartment.currency, 'CZK');
    assert.equal((await request('/me', { token: outsider.token })).body.apartment.currency, 'CZK');
    await change('EUR', sam.token);
    assert.equal((await request('/me', { token: outsider.token })).body.apartment.currency, 'CZK');
  });
  it('records a payment from either side, never between other people', async () => {
    assert.equal((await post('/expenses', { description: 'Dinner', totalMinor: 3000, paidBy: sam.member.id, mode: 'equal', memberIds: [sam.member.id, kim.member.id, lee.member.id] })).status, 201);
    assert.equal((await post('/settlements', { fromMember: kim.member.id, toMember: sam.member.id, amountMinor: 1000 }, lee.token)).status, 403);
    assert.equal((await post('/settlements', { fromMember: outsider.member.id, toMember: sam.member.id, amountMinor: 1000 })).status, 400);
    assert.equal((await post('/settlements', { fromMember: kim.member.id, toMember: sam.member.id, amountMinor: 1001 })).status, 400);
    assert.equal((await post('/settlements', { fromMember: kim.member.id, toMember: sam.member.id, amountMinor: 1000 })).status, 201);
    assert.equal((await post('/settlements', { toMember: sam.member.id, amountMinor: 1000 }, lee.token)).status, 201);
    assert.deepEqual((await request('/money')).body.transfers, []);
  });
  it('changes and ends a shared collection without losing contributions', async () => {
    const fundId = (await post('/contributions', { title: 'Party food', targetMinor: 5000 })).body.contributionId;
    const retarget = (targetMinor, token) => request(`/contributions/${fundId}`, { method: 'PATCH', body: { targetMinor }, token });
    assert.equal((await retarget(0)).status, 400);
    assert.equal((await retarget(8000, outsider.token)).status, 404);
    assert.equal((await retarget(8000, kim.token)).status, 200);
    assert.equal((await post(`/contributions/${fundId}/entries`, { amountMinor: 500 }, kim.token)).status, 201);
    assert.equal((await request(`/contributions/${fundId}/close`, { method: 'POST', token: outsider.token })).status, 404);
    assert.equal((await request(`/contributions/${fundId}/close`, { method: 'POST', token: lee.token })).status, 200);
    assert.equal((await post(`/contributions/${fundId}/entries`, { amountMinor: 500 })).status, 409);
    assert.equal((await retarget(9000)).status, 409);
    const [fund] = (await request('/money')).body.contributions;
    assert.ok(fund.closedAt);
    assert.deepEqual([fund.targetMinor, fund.contributedMinor], [8000, 500]);
  });
  it('shares added chores equally and rotates a repeating one', async () => {
    const memberIds = [sam, kim, lee].map(s => s.member.id);
    const add = async (title, intervalDays = 0) => {
      const preview = await request('/chores/distribution-preview', { method: 'POST', body: { titles: [title], memberIds, assignmentMode: 'rotate' } });
      const saved = await post('/chores/batch', { titles: [title], rotationMemberIds: memberIds, assignmentMode: 'rotate', autoAssign: true, distributionVersion: preview.body.version, dueDate: new Date().toISOString().slice(0, 10), intervalDays });
      assert.equal(saved.status, 201, JSON.stringify(saved.body));
      return saved.body.chores[0];
    };
    const finish = chore => request(`/chores/${chore.id}`, { method: 'PATCH', body: { completed: true }, token: [sam, kim, lee].find(s => s.member.id === chore.assignedMemberIds[0]).token });
    // Finished chores still count, so the same title keeps moving between roommates.
    const owners = [];
    for (let i = 0; i < 6; i++) { const chore = await add('Dishes'); owners.push(chore.assignedMemberIds[0]); await finish(chore); }
    for (let i = 1; i < owners.length; i++) assert.notEqual(owners[i], owners[i - 1]);
    for (const id of memberIds) assert.equal(owners.filter(owner => owner === id).length, 2);
    const different = [];
    for (const title of ['Bathroom', 'Kitchen', 'Floors']) different.push((await add(title, 7)).assignedMemberIds[0]);
    assert.equal(new Set(different).size, 3);
    const weekly = await add('Trash', 7);
    assert.notEqual(weekly.nextTurn.assignedMemberIds[0], weekly.assignedMemberIds[0]);
  });
  it('adds a roommate by name, who later claims the profile by joining', async () => {
    const add = (displayName, token) => request('/members', { method: 'POST', body: { displayName }, token });
    assert.equal((await add('Ana', null)).status, 401);
    const taken = await add('kim');
    assert.equal(taken.status, 409);
    assert.deepEqual(taken.body.suggestions, ['kim 2', 'kim 3', 'kim 4']);
    const ana = await add('Ana');
    assert.equal(ana.status, 201);
    assert.equal(ana.body.member.pending, true);
    assert.equal((await add('ana')).status, 409);
    const joined = await post('/apartments/join', { inviteCode: sam.apartment.inviteCode, displayName: 'ANA' });
    assert.equal(joined.body.member.id, ana.body.member.id);
    assert.equal(joined.body.member.pending, false);
    // Only one person can claim it; after that the name is taken.
    const second = await post('/apartments/join', { inviteCode: sam.apartment.inviteCode, displayName: 'Ana' });
    assert.equal(second.status, 409);
    assert.match(second.body.error, /Ana is already taken/);
    assert.deepEqual(second.body.suggestions, ['Ana 2', 'Ana 3', 'Ana 4']);
    assert.equal((await post('/apartments/join', { inviteCode: sam.apartment.inviteCode, displayName: 'Ana 2' })).status, 201);
    assert.deepEqual((await post('/apartments/join', { inviteCode: sam.apartment.inviteCode, displayName: 'Ana' })).body.suggestions, ['Ana 3', 'Ana 4', 'Ana 5']);
    assert.deepEqual((await post('/apartments/join', { inviteCode: sam.apartment.inviteCode, displayName: 'ana 2' })).body.suggestions, ['ana 3', 'ana 4', 'ana 5']);
    assert.equal((await request('/members', { token: outsider.token })).body.members.some(m => m.displayName === 'Ana'), false);
    // The same name is fine in another apartment.
    assert.equal((await post('/apartments/join', { inviteCode: outsider.apartment.inviteCode, displayName: 'Ana' })).status, 201);
  });
  it('keeps one shared chore list and marks what is assigned', async () => {
    const add = (title, token) => request('/chore-list', { method: 'POST', body: { title }, token });
    assert.equal((await add('Mop floor')).status, 201);
    assert.equal((await add(' mop FLOOR ', kim.token)).status, 409);
    assert.equal((await add('', kim.token)).status, 400);
    const list = (await request('/chore-list', { token: kim.token })).body.items;
    // 'Kitchen' and the others were assigned as repeating chores in an earlier test.
    assert.deepEqual(list.map(i => [i.title, i.assigned]), [['Mop floor', false]]);
    await add('Kitchen');
    assert.equal((await request('/chore-list')).body.items.find(i => i.title === 'Kitchen').assigned, true);
    assert.equal((await request('/chore-list', { token: outsider.token })).body.items.length, 0);
    const id = list[0].id;
    assert.equal((await request(`/chore-list/${id}`, { method: 'DELETE', token: outsider.token })).status, 404);
    assert.equal((await request(`/chore-list/${id}`, { method: 'DELETE', token: lee.token })).status, 204);
  });
  it('rotates the whole list each cycle and deletes chores for everyone', async () => {
    const ids = [sam, kim, lee].map(s => s.member.id);
    const day = new Date().toISOString().slice(0, 10);
    const order = first => [...ids.slice(ids.indexOf(first)), ...ids.slice(0, ids.indexOf(first))];
    const tasks = ['Cook', 'Shop', 'Laundry'].map((title, i) => ({ title, assignedMemberIds: order(ids[i]), assignmentMode: 'rotate', dueDate: day, intervalDays: 7, intervalMonths: 0 }));
    assert.equal((await post('/chores/plan', { tasks, replace: true })).status, 201);
    const open = async () => (await request('/chores')).body.chores.filter(c => ['Cook', 'Shop', 'Laundry'].includes(c.title) && !c.completed);
    const first = await open();
    // Everyone has one chore this cycle and a different one next cycle.
    assert.deepEqual(first.map(c => c.assignedMemberIds[0]).sort(), [...ids].sort());
    for (const chore of first) assert.notEqual(chore.nextTurn.assignedMemberIds[0], chore.assignedMemberIds[0]);
    assert.deepEqual(first.map(c => c.nextTurn.assignedMemberIds[0]).sort(), [...ids].sort());
    // Re-sharing replaces the rotation instead of doubling it.
    const reshuffled = tasks.map((t, i) => ({ ...t, assignedMemberIds: order(ids[(i + 1) % 3]) }));
    assert.equal((await post('/chores/plan', { tasks: reshuffled, replace: true })).status, 201);
    const second = await open();
    assert.equal(second.length, 3);
    assert.equal(second.find(c => c.title === 'Cook').assignedMemberIds[0], kim.member.id);
    // Any roommate can delete a chore; it disappears with its repeats.
    assert.equal((await post('/chores/remove', { title: 'cook' }, lee.token)).status, 200);
    assert.deepEqual((await open()).map(c => c.title).sort(), ['Laundry', 'Shop']);
    assert.equal((await post('/chores/remove', { title: 'Cook' }, lee.token)).status, 404);
    const item = (await request('/chore-list', { method: 'POST', body: { title: 'Shop' } })).body.item;
    assert.equal((await request(`/chore-list/${item.id}`, { method: 'DELETE', token: kim.token })).status, 204);
    assert.deepEqual((await open()).map(c => c.title), ['Laundry']);
  });
  it('keeps a day for each chore on the list', async () => {
    const add = body => request('/chore-list', { method: 'POST', body });
    assert.equal((await add({ title: 'Iron', weekday: 7 })).status, 400);
    const item = (await add({ title: 'Iron', weekday: 2 })).body.item;
    assert.equal(item.weekday, 2);
    const set = (weekday, token) => request(`/chore-list/${item.id}`, { method: 'PATCH', body: { weekday }, token });
    assert.equal((await set(1.5)).status, 400);
    assert.equal((await set(4, outsider.token)).status, 404);
    assert.equal((await set(4, kim.token)).status, 200);
    assert.equal((await request('/chore-list')).body.items.find(i => i.id === item.id).weekday, 4);
    assert.equal(item.repeat, 'weekly');
    assert.equal((await request(`/chore-list/${item.id}`, { method: 'PATCH', body: { repeat: 'yearly' } })).status, 400);
    assert.equal((await request(`/chore-list/${item.id}`, { method: 'PATCH', body: { repeat: 'fortnightly' } })).status, 200);
    const saved = (await request('/chore-list')).body.items.find(i => i.id === item.id);
    assert.deepEqual([saved.weekday, saved.repeat], [4, 'fortnightly']);
    assert.equal((await request('/chore-list', { method: 'POST', body: { title: 'Windows', repeat: 'monthly' } })).body.item.repeat, 'monthly');
    assert.equal((await request(`/chore-list/${item.id}`, { method: 'PATCH', body: {} })).status, 400);
  });
  it('clears the whole chore chart but keeps the list and finished turns', async () => {
    const day = new Date().toISOString().slice(0, 10);
    const ids = [sam, kim, lee].map(s => s.member.id);
    await post('/chores/plan', { replace: true, tasks: [{ title: 'Dust', assignedMemberIds: ids, assignmentMode: 'rotate', dueDate: day, intervalDays: 7, intervalMonths: 0 }] });
    const [dust] = (await request('/chores')).body.chores.filter(c => c.title === 'Dust');
    await request(`/chores/${dust.id}`, { method: 'PATCH', body: { completed: true } });
    await post('/chores', { title: 'Fix lamp', assignedTo: kim.member.id });
    const listBefore = (await request('/chore-list')).body.items.length;
    assert.equal((await request('/chores/clear', { method: 'POST', token: outsider.token })).body.removed, 0);
    const cleared = await request('/chores/clear', { method: 'POST', token: kim.token });
    assert.equal(cleared.status, 200);
    const left = (await request('/chores')).body;
    assert.deepEqual(left.chores.filter(c => !c.completed), []);
    assert.ok(left.chores.some(c => c.id === dust.id && c.completed));
    assert.deepEqual(left.upcoming, []);
    assert.equal((await request('/chore-list')).body.items.length, listBefore);
  });
});

