import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { after, before, describe, it } from 'node:test';
import pg from 'pg';
import { createApp } from '../src/app.js';
import { convertShares, fallbackRate } from '../src/currency.js';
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
    server = createApp(pool, { maxAttempts: 100, exchangeRate: async (from, to) => ({ rate: fallbackRate(from, to), source: 'fixed' }) }).listen(0, '127.0.0.1');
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
  it('keeps converted shares adding up to the converted total', () => {
    const result = convertShares(1000, [{ id: 'a', amountMinor: 334 }, { id: 'b', amountMinor: 333 }, { id: 'c', amountMinor: 333 }], 25.37);
    assert.equal(result.total, 25370);
    assert.equal(result.shares.reduce((sum, s) => sum + s.amountMinor, 0), 25370);
  });
  it('converts every amount when the currency changes, and back again', async () => {
    const flat = (await post('/apartments', { apartmentName: 'Convert', displayName: 'Ana', currency: 'EUR' })).body;
    const bo = (await post('/apartments/join', { inviteCode: flat.apartment.inviteCode, displayName: 'Bo' })).body;
    const as = token => ({ get: path => request(path, { token }), post: (path, body) => post(path, body, token) });
    const ana = as(flat.token);
    assert.equal((await ana.post('/expenses', { description: 'Dinner', totalMinor: 3001, paidBy: flat.member.id, mode: 'equal', memberIds: [flat.member.id, bo.member.id] })).status, 201);
    assert.equal((await post('/settlements', { fromMember: bo.member.id, toMember: flat.member.id, amountMinor: 500 }, bo.token)).status, 201);
    const fund = (await ana.post('/contributions', { title: 'Party food', targetMinor: 4000 })).body.contributionId;
    assert.equal((await ana.post(`/contributions/${fund}/entries`, { amountMinor: 1200 })).status, 201);
    const before = (await ana.get('/money')).body;
    assert.deepEqual((await ana.get('/exchange-rate?to=CZK')).body, { from: 'EUR', to: 'CZK', rate: 25, source: 'fixed' });
    const change = currency => request('/apartment/currency', { method: 'PATCH', body: { currency }, token: flat.token });
    const changed = await change('CZK');
    assert.equal(changed.status, 200); assert.equal(changed.body.rate, 25); assert.equal(changed.body.apartment.currency, 'CZK');
    const after = (await ana.get('/money')).body;
    const dinner = after.expenses.find(e => e.description === 'Dinner');
    assert.equal(dinner.totalMinor, 75025);
    assert.equal(dinner.shares.reduce((sum, s) => sum + s.amountMinor, 0), 75025);
    assert.equal(after.contributions[0].targetMinor, 100000); assert.equal(after.contributions[0].contributedMinor, 30000);
    // Bo owed 1500.5 - 500 in euros; the debt is the same money in koruna.
    assert.equal(before.transfers.length, 1);
    assert.deepEqual(after.transfers.map(t => [t.fromMember, t.toMember, t.amountMinor]), before.transfers.map(t => [t.fromMember, t.toMember, t.amountMinor * 25]));
    assert.equal((await change('CZK')).body.rate, 1);
    assert.equal((await change('EUR')).status, 200);
    const back = (await ana.get('/money')).body;
    assert.equal(back.expenses.find(e => e.description === 'Dinner').totalMinor, 3001);
    assert.equal(back.contributions[0].targetMinor, 4000);
  });
  it('removes a roommate once money is settled, keeping history and freeing their chores', async () => {
    const flat = (await post('/apartments', { apartmentName: 'Moving out', displayName: 'Ana', currency: 'EUR' })).body;
    const bo = (await post('/apartments/join', { inviteCode: flat.apartment.inviteCode, displayName: 'Bo' })).body;
    const ana = flat.token, remove = (id, token = ana) => request(`/members/${id}`, { method: 'DELETE', token });
    assert.equal((await remove(flat.member.id)).status, 400);
    assert.equal((await remove(bo.member.id, outsider.token)).status, 404);
    assert.equal((await post('/expenses', { description: 'Rent', totalMinor: 2000, paidBy: flat.member.id, mode: 'equal', memberIds: [flat.member.id, bo.member.id] }, ana)).status, 201);
    const blocked = await remove(bo.member.id);
    assert.equal(blocked.status, 409); assert.match(blocked.body.error, /Bo still owes money/);
    assert.equal((await post('/settlements', { toMember: flat.member.id, amountMinor: 1000 }, bo.token)).status, 201);
    assert.equal((await post('/chores/manual', { title: 'Bins', memberIds: [bo.member.id], dueDate: '2099-01-05', repeats: false }, ana)).status, 201);
    assert.equal((await post('/chores/manual', { title: 'Hall', memberIds: [flat.member.id, bo.member.id], dueDate: '2099-01-06', repeats: false }, ana)).status, 201);
    assert.equal((await remove(bo.member.id)).status, 204);
    assert.equal((await request('/me', { token: bo.token })).status, 401);
    assert.deepEqual((await request('/members', { token: ana })).body.members.map(m => m.displayName), ['Ana']);
    const open = (await request('/chores', { token: ana })).body.chores.filter(c => !c.deletedAt);
    assert.deepEqual(open.map(c => [c.title, c.assignedMemberIds]), [['Hall', [flat.member.id]]]);
    assert.equal((await request('/money', { token: ana })).body.expenses.length, 1);
    assert.equal((await post('/expenses', { description: 'Snacks', totalMinor: 500, paidBy: bo.member.id, mode: 'equal', memberIds: [flat.member.id] }, ana)).status, 400);
    assert.equal((await remove(bo.member.id)).status, 404);
    // The name is free again: someone new can join as Bo.
    assert.equal((await post('/apartments/join', { inviteCode: flat.apartment.inviteCode, displayName: 'Bo' })).status, 201);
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
  it('adds a chore by hand for the roommates the user chooses', async () => {
    const day = new Date().toISOString().slice(0, 10);
    const add = (body, token) => post('/chores/manual', body, token);
    assert.equal((await add({ title: 'Water plants', memberIds: [kim.member.id], dueDate: day }, null)).status, 401);
    assert.equal((await add({ title: '', memberIds: [kim.member.id], dueDate: day })).status, 400);
    assert.equal((await add({ title: 'Water plants', memberIds: [], dueDate: day })).status, 400);
    assert.equal((await add({ title: 'Water plants', memberIds: [kim.member.id] })).status, 400);
    assert.equal((await add({ title: 'Water plants', memberIds: [outsider.member.id], dueDate: day })).status, 400);
    const once = await add({ title: 'Water plants', memberIds: [kim.member.id, lee.member.id], dueDate: day });
    assert.equal(once.status, 201);
    // A one-off is shared by everyone chosen and never hands over.
    assert.deepEqual(once.body.chore.assignedMemberIds, [kim.member.id, lee.member.id]);
    assert.equal(once.body.chore.handover, null);
    assert.ok((await request('/chores', { token: lee.token })).body.chores.some(c => c.id === once.body.chore.id));
    assert.equal((await request('/chores', { token: outsider.token })).body.chores.length, 0);
  });
  it('rejects a repeat without a sensible gap and refuses a day-based repeat as well', async () => {
    const day = new Date().toISOString().slice(0, 10);
    const bad = value => post('/chores/manual', { title: `Gap ${value}`, memberIds: [kim.member.id], dueDate: day, repeats: true, everyDays: value });
    for (const value of [0, -1, 366, 1.5, '7', null]) assert.equal((await bad(value)).status, 400, `everyDays ${value}`);
    assert.equal((await post('/chores/manual', { title: 'Repeats?', memberIds: [kim.member.id], dueDate: day, repeats: 'yes' })).status, 400);
    assert.equal((await bad(1)).status, 201);
  });
  it('hands a repeating chore to the next roommate only once its turn is ticked done', async () => {
    const day = new Date().toISOString().slice(0, 10);
    const order = [sam, kim, lee].map(s => s.member.id);
    const created = await post('/chores/manual', { title: 'Mop hallway', memberIds: order, dueDate: day, repeats: true, everyDays: 7 });
    assert.equal(created.status, 201);
    const first = created.body.chore;
    // The first turn belongs to the first roommate alone, with the whole order recorded.
    assert.deepEqual(first.assignedMemberIds, [order[0]]);
    assert.deepEqual(first.handover, { memberIds: order, everyDays: 7 });
    const mops = async token => (await request('/chores', { token })).body.chores.filter(c => c.title === 'Mop hallway');
    // Nothing is waiting for the next roommate until this turn is done.
    assert.equal((await mops()).length, 1);
    const tick = (id, completed, token) => request(`/chores/${id}`, { method: 'PATCH', body: { completed }, token });
    assert.equal((await tick(first.id, true)).status, 200);
    let turns = await mops(kim.token);
    assert.equal(turns.length, 2);
    const second = turns.find(c => c.id !== first.id);
    assert.deepEqual(second.assignedMemberIds, [order[1]]);
    assert.equal(second.dueDate, new Date(Date.parse(`${day}T12:00:00Z`) + 7 * 86400000).toISOString().slice(0, 10));
    assert.deepEqual(second.handover, { memberIds: order, everyDays: 7 });
    // Reopening the finished turn takes the follow-up back.
    assert.equal((await tick(first.id, false)).status, 200);
    assert.equal((await mops()).length, 1);
    // Completing it again hands it on exactly once, never twice.
    await tick(first.id, true);
    await tick(first.id, false);
    await tick(first.id, true);
    turns = await mops();
    assert.equal(turns.length, 2);
    // The round continues through the order and starts again at the first roommate.
    const third = turns.find(c => c.id !== first.id);
    assert.equal((await tick(third.id, true, kim.token)).status, 200);
    const fourth = (await mops()).find(c => ![first.id, third.id].includes(c.id));
    assert.deepEqual(fourth.assignedMemberIds, [order[2]]);
    assert.equal((await tick(fourth.id, true, lee.token)).status, 200);
    const fifth = (await mops()).find(c => ![first.id, third.id, fourth.id].includes(c.id));
    assert.deepEqual(fifth.assignedMemberIds, [order[0]]);
    assert.ok(fifth.dueDate > fourth.dueDate);
    // The chart reads the calendar, so every turn has to show up there, tickable.
    const month = day.slice(0, 7);
    const feed = (await request(`/chores/calendar?month=${month}`)).body.entries.filter(e => e.title === 'Mop hallway');
    assert.ok(feed.length >= 1);
    assert.ok(feed.every(e => e.chore && !e.projected));
    assert.ok(feed.every(e => e.chore.handover.everyDays === 7));

  });
  it('keeps a handover chore out of a roommate\'s hands until they are next in the order', async () => {
    const day = new Date().toISOString().slice(0, 10);
    const created = await post('/chores/manual', { title: 'Sort recycling', memberIds: [kim.member.id, lee.member.id], dueDate: day, repeats: true, everyDays: 2 });
    const turn = created.body.chore;
    // Lee is in the order but has no turn yet, so cannot tick Kim's turn off.
    assert.equal((await request(`/chores/${turn.id}`, { method: 'PATCH', body: { completed: true }, token: lee.token })).status, 403);
    assert.equal((await request(`/chores/${turn.id}`, { method: 'PATCH', body: { completed: true }, token: kim.token })).status, 200);
    const next = (await request('/chores')).body.chores.filter(c => c.title === 'Sort recycling').find(c => c.id !== turn.id);
    assert.deepEqual(next.assignedMemberIds, [lee.member.id]);
    assert.equal((await request(`/chores/${next.id}`, { method: 'PATCH', body: { completed: true }, token: lee.token })).status, 200);
  });
  it('keeps one chore to one day, so every turn has its own date', async () => {
    const day = new Date().toISOString().slice(0, 10);
    const next = new Date(Date.parse(`${day}T12:00:00Z`) + 86400000).toISOString().slice(0, 10);
    const add = (body) => post('/chores/manual', { title: 'Clean kitchen', ...body });
    assert.equal((await add({ memberIds: [sam.member.id], dueDate: day })).status, 201);
    // The same chore cannot go on a day it already sits on, for anybody.
    const clash = await add({ memberIds: [kim.member.id], dueDate: day });
    assert.equal(clash.status, 409);
    assert.match(clash.body.error, /already on the chart/);
    assert.equal((await add({ memberIds: [sam.member.id], dueDate: day })).status, 409);
    // A different day is free, and a different chore may share the day.
    assert.equal((await add({ memberIds: [kim.member.id], dueDate: next })).status, 201);
    assert.equal((await post('/chores/manual', { title: 'Clean bathroom', memberIds: [lee.member.id], dueDate: day })).status, 201);
    // Only the two kitchen turns exist, on their own days, with the roommates chosen by hand.
    const kitchen = (await request('/chores')).body.chores.filter(c => c.title === 'Clean kitchen');
    assert.deepEqual(kitchen.map(c => [c.dueDate, c.assignedMemberIds[0]]).sort((a, b) => a[0].localeCompare(b[0])),
      [[day, sam.member.id], [next, kim.member.id]]);
    // Freeing the day by deleting the turn makes it available again.
    const [first] = kitchen.filter(c => c.dueDate === day);
    assert.equal((await request(`/chores/${first.id}`, { method: 'DELETE' })).status, 204);
    assert.equal((await add({ memberIds: [lee.member.id], dueDate: day })).status, 201);
  });
  it('hands a chore to the next roommate on the first day it is free', async () => {
    const day = new Date().toISOString().slice(0, 10);
    const plus = days => new Date(Date.parse(`${day}T12:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
    // A turn already sits on the day the handover would land on, and on the day after it.
    assert.equal((await post('/chores/manual', { title: 'Hoover stairs', memberIds: [lee.member.id], dueDate: plus(7) })).status, 201);
    assert.equal((await post('/chores/manual', { title: 'Hoover stairs', memberIds: [lee.member.id], dueDate: plus(8) })).status, 201);
    const created = await post('/chores/manual', { title: 'Hoover stairs', memberIds: [sam.member.id, kim.member.id], dueDate: day, repeats: true, everyDays: 7 });
    assert.equal(created.status, 201);
    await request(`/chores/${created.body.chore.id}`, { method: 'PATCH', body: { completed: true } });
    const turns = (await request('/chores')).body.chores.filter(c => c.title === 'Hoover stairs');
    const handed = turns.find(c => c.assignedMemberIds[0] === kim.member.id);
    // Day 7 and day 8 were taken, so Kim's turn skips to the first free day.
    assert.equal(handed.dueDate, plus(9));
    assert.equal(turns.filter(c => c.dueDate === plus(7)).length, 1);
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

