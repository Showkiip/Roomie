import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { after, before, describe, it } from 'node:test';
import pg from 'pg';
import { createApp } from '../src/app.js';
import { migrate } from '../src/migrations.js';
import { equalShares, balanceTransfers } from '../src/money.js';

const schema = `roomie_household_test_${randomUUID().replaceAll('-', '')}`;
const admin = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, options: `-c search_path=${schema}` });
let server, base, david, alex, outsider, fund, receipt;
let scanResult = { currency: 'EUR', totalMinor: 150, items: [{ name: 'Milk', amountMinor: 150 }] };
async function request(path, { token = david?.token, method = 'GET', body } = {}) {
  const response = await fetch(`${base}${path}`, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: response.status, body: response.status === 204 ? null : await response.json() };
}
const post = (path, body, token) => request(path, { method: 'POST', body: { requestId: randomUUID(), ...body }, token });
async function listen() {
  server = createApp(pool, { maxAttempts: 100, receiptReader: async () => scanResult }).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
}
const close = () => new Promise(resolve => server.close(resolve));

describe('household features with PostgreSQL', { concurrency: false }, () => {
  before(async () => {
    await admin.query(`CREATE SCHEMA ${schema}`);
    await pool.query(await readFile(new URL('../sql/001_initial.sql', import.meta.url), 'utf8'));
    await migrate(pool); await listen();
    david = (await post('/apartments', { apartmentName: 'BRNO home', displayName: 'David', currency: 'EUR' })).body;
    alex = (await post('/apartments/join', { inviteCode: david.apartment.inviteCode, displayName: 'Alex' })).body;
    outsider = (await post('/apartments', { apartmentName: 'Other', displayName: 'Other' })).body;
  });
  after(async () => {
    if (server) await close();
    await pool.end(); await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); await admin.end();
  });
  it('rounds exact cents deterministically and matches balanced transfers', () => {
    assert.deepEqual(equalShares(100, ['c', 'b', 'a']), [{ memberId: 'a', amountMinor: 34 }, { memberId: 'b', amountMinor: 33 }, { memberId: 'c', amountMinor: 33 }]);
    assert.equal(equalShares(1, ['b', 'a']).reduce((sum, s) => sum + s.amountMinor, 0), 1);
    assert.deepEqual(balanceTransfers([{ memberId: 'a', balanceMinor: -1500 }, { memberId: 'b', balanceMinor: 1500 }]), [{ fromMember: 'a', toMember: 'b', amountMinor: 1500 }]);
  });
  it('requires authentication across every new feature', async () => {
    for (const path of ['/chores', '/money', '/receipts', '/receipts/capabilities']) assert.equal((await request(path, { token: null })).status, 401);
    for (const path of ['/expenses', '/settlements', '/contributions', '/receipts', '/receipts/scan', '/chores']) assert.equal((await post(path, {}, null)).status, 401);
  });
  it('supports short invitations, legacy codes and a single apartment currency', async () => {
    assert.equal(david.apartment.inviteCode.length, 6);
    assert.equal(david.apartment.currency, 'EUR');
    assert.equal((await post('/apartments', { apartmentName: 'Bad', displayName: 'Bad', currency: 'GBP' })).status, 400);
    await pool.query("UPDATE apartments SET invite_code='ABC123DEF456' WHERE id=$1", [outsider.apartment.id]);
    assert.equal((await post('/apartments/join', { inviteCode: ' abc123def456 ', displayName: 'Legacy' })).status, 201);
  });
  it('shares chore assignments, checks dates, and isolates apartments', async () => {
    for (const body of [{ title: '' }, { title: 'Kitchen', assignedTo: outsider.member.id }, { title: 'Kitchen', dueDate: '2026-02-30' }, { title: 'Kitchen', dueDate: '0000-02-01' }, { title: 'Kitchen', dueDate: 'bad' }]) assert.equal((await post('/chores', body)).status, 400);
    const saved = await post('/chores', { title: ' Clean kitchen ', assignedTo: alex.member.id, dueDate: '2026-10-12' });
    assert.equal(saved.status, 201);
    const chore = saved.body.chore;
    assert.equal(chore.title, 'Clean kitchen'); assert.equal(chore.dueDate, '2026-10-12');
    assert.equal((await request('/chores', { token: alex.token })).body.chores[0].assignedTo, alex.member.id);
    assert.equal((await request(`/chores/${chore.id}`, { method: 'PATCH', body: { completed: true }, token: outsider.token })).status, 404);
    assert.equal((await request(`/chores/${chore.id}`, { method: 'PATCH', body: { completed: 'true' } })).status, 400);
    assert.equal((await request(`/chores/${chore.id}`, { method: 'PATCH', body: { completed: true }, token: alex.token })).body.chore.completed, true);
    assert.equal((await request(`/chores/${chore.id}`, { method: 'DELETE', token: outsider.token })).status, 404);
    assert.equal((await request(`/chores/${chore.id}`, { method: 'DELETE' })).status, 204);
  });
  it('creates the David owes €15 / Alex is owed €15 example', async () => {
    assert.equal((await post('/expenses', { description: 'Groceries', totalMinor: 3000, paidBy: alex.member.id, mode: 'equal', memberIds: [david.member.id, alex.member.id] })).status, 201);
    for (const token of [david.token, alex.token]) {
      const result = (await request('/money', { token })).body;
      assert.equal(result.balances.find(b => b.memberId === david.member.id).balanceMinor, -1500);
      assert.equal(result.balances.find(b => b.memberId === alex.member.id).balanceMinor, 1500);
      assert.deepEqual(result.transfers, [{ fromMember: david.member.id, toMember: alex.member.id, amountMinor: 1500 }]);
    }
    assert.equal((await request('/money', { token: outsider.token })).body.expenses.length, 0);
  });
  it('validates totals, participants, membership and request IDs without writing', async () => {
    const original = (await request('/money')).body.expenses.length;
    const good = { description: 'Bad expense', totalMinor: 100, paidBy: david.member.id, mode: 'equal', memberIds: [david.member.id, alex.member.id] };
    for (const patch of [{ totalMinor: 1.5 }, { totalMinor: 0 }, { totalMinor: -1 }, { totalMinor: 100000001 }, { paidBy: outsider.member.id }, { memberIds: [] }, { memberIds: [david.member.id, david.member.id] }, { memberIds: [outsider.member.id] }, { mode: 'custom', shares: [{ memberId: david.member.id, amountMinor: 99 }] }, { mode: 'custom', shares: [null] }, { requestId: 'bad' }]) assert.equal((await post('/expenses', { ...good, ...patch })).status, 400);
    assert.equal((await request('/money')).body.expenses.length, original);
  });
  it('deduplicates concurrent money writes and rejects reused keys with changed input', async () => {
    const body = { requestId: randomUUID(), description: 'Just David', totalMinor: 100, paidBy: david.member.id, mode: 'custom', shares: [{ memberId: david.member.id, amountMinor: 100 }] };
    const results = await Promise.all([post('/expenses', body), post('/expenses', body), post('/expenses', body)]);
    assert.ok(results.every(r => r.status === 201));
    assert.ok(results.every(r => r.body.expenseId === results[0].body.expenseId));
    assert.equal((await post('/expenses', { ...body, totalMinor: 200 })).status, 409);
    assert.equal((await pool.query('SELECT count(*) FROM expenses WHERE description=$1', ['Just David'])).rows[0].count, '1');
  });
  it('records partial and full settlements with the correct signs and safe retries', async () => {
    assert.equal((await post('/settlements', { toMember: alex.member.id, amountMinor: 1501 })).status, 400);
    const body = { requestId: randomUUID(), toMember: alex.member.id, amountMinor: 500 };
    assert.equal((await post('/settlements', body)).status, 201);
    assert.equal((await post('/settlements', body)).status, 201);
    assert.equal((await request('/money')).body.balances.find(b => b.memberId === david.member.id).balanceMinor, -1000);
    assert.equal((await post('/settlements', { toMember: outsider.member.id, amountMinor: 100 })).status, 400);
    assert.equal((await post('/settlements', { toMember: alex.member.id, amountMinor: 1000 })).status, 201);
    assert.ok((await request('/money')).body.balances.every(b => b.balanceMinor === 0));
  });
  it('tracks €65 of €100 and surplus separately from expense balances', async () => {
    fund = (await post('/contributions', { title: 'Party food', targetMinor: 10000 })).body.contributionId;
    const body = { requestId: randomUUID(), amountMinor: 4000, memberId: alex.member.id };
    assert.equal((await post(`/contributions/${fund}/entries`, body)).status, 201);
    assert.equal((await post(`/contributions/${fund}/entries`, body)).status, 201);
    assert.equal((await post(`/contributions/${fund}/entries`, { amountMinor: 2500 }, alex.token)).status, 201);
    let result = (await request('/money')).body;
    assert.equal(result.contributions[0].contributedMinor, 6500); assert.equal(result.contributions[0].targetMinor, 10000);
    assert.equal(result.contributions[0].entries[0].memberId, david.member.id);
    assert.ok(result.balances.every(b => b.balanceMinor === 0));
    assert.equal((await post(`/contributions/${fund}/entries`, { amountMinor: 1 }, outsider.token)).status, 404);
    assert.equal((await post(`/contributions/${fund}/entries`, { amountMinor: 5000 })).status, 201);
    result = (await request('/money')).body;
    assert.equal(result.contributions[0].contributedMinor, 11500); assert.ok(result.balances.every(b => b.balanceMinor === 0));
  });
  it('reads only receipt lines, validates scan results and rejects other currencies', async () => {
    const image = 'data:image/jpeg;base64,YQ==';
    const expensesBefore = (await request('/money')).body.expenses.length;
    assert.equal((await post('/receipts/scan', { image: 'https://example.com/receipt' })).status, 400);
    assert.deepEqual((await post('/receipts/scan', { image })).body, { ...scanResult, discounts: [] });
    scanResult = { ...scanResult, store: '  Our local market  ' };
    assert.equal((await post('/receipts/scan', { image })).body.store, 'Our local market');
    scanResult = { ...scanResult, discounts: [{ name: '  Store coupon  ', amountMinor: 20 }] };
    assert.deepEqual((await post('/receipts/scan', { image })).body.discounts, [{ name: 'Store coupon', amountMinor: 20 }]);
    scanResult = { ...scanResult, discounts: [{ name: 'Nothing off', amountMinor: 0 }] };
    assert.deepEqual((await post('/receipts/scan', { image })).body.discounts, []);
    // Real receipts: a returned bottle deposit printed as a minus line, a free bag at 0, a blank name.
    scanResult = { currency: 'EUR', totalMinor: 340, items: [{ name: 'Milk', amountMinor: 150 }, { name: 'Deposit return', amountMinor: -25 }, { name: 'Bag', amountMinor: 0 }, { name: ' ', amountMinor: 215 }] };
    const mixed = (await post('/receipts/scan', { image })).body;
    assert.deepEqual(mixed.items, [{ name: 'Milk', amountMinor: 150 }, { name: 'Item', amountMinor: 215 }]);
    assert.deepEqual(mixed.discounts, [{ name: 'Deposit return', amountMinor: 25 }]);
    assert.equal(mixed.totalMinor, 340);
    scanResult = { ...scanResult, totalMinor: 0 };
    assert.equal((await post('/receipts/scan', { image })).body.totalMinor, null);
    scanResult = { currency: 'EUR', totalMinor: 150, items: [{ name: 'Milk', amountMinor: 150 }], store: 'Our local market' };
    assert.equal((await request('/money')).body.expenses.length, expensesBefore);
    scanResult = { ...scanResult, currency: 'CZK' };
    assert.equal((await post('/receipts/scan', { image })).status, 400);
    scanResult = { currency: 'EUR', totalMinor: 1, items: [{ name: 'Bad', amountMinor: -1 }] };
    assert.equal((await post('/receipts/scan', { image })).status, 422);
  });
  it('shares receipt drafts and lets roommates claim only their own dots', async () => {
    const result = await post('/receipts', { description: 'Item shopping', paidBy: alex.member.id, items: [{ name: 'Milk', amountMinor: 150 }, { name: 'Rice', amountMinor: 221 }] });
    assert.equal(result.status, 201);
    receipt = (await request('/receipts', { token: alex.token })).body.receipts[0];
    assert.equal(receipt.items.length, 2);
    assert.equal((await request('/receipts', { token: outsider.token })).body.receipts.length, 0);
    assert.equal((await post(`/receipts/${receipt.id}/finalize`, { mode: 'items' })).status, 400);
    assert.equal((await post(`/receipts/${receipt.id}/finalize`, { mode: 'equal', memberIds: [david.member.id, alex.member.id] }, alex.token)).status, 403);
    for (const item of receipt.items) {
      assert.equal((await request(`/receipts/${receipt.id}/items/${item.id}`, { method: 'PATCH', body: { claimed: true, memberId: alex.member.id } })).status, 200);
      assert.equal((await request(`/receipts/${receipt.id}/items/${item.id}`, { method: 'PATCH', body: { claimed: true }, token: outsider.token })).status, 404);
    }
    receipt = (await request('/receipts')).body.receipts[0];
    assert.deepEqual(receipt.items[0].memberIds, [david.member.id]);
    assert.equal((await request(`/receipts/${receipt.id}/items/${receipt.items[1].id}`, { method: 'PATCH', body: { claimed: true }, token: alex.token })).status, 200);
    const body = { requestId: randomUUID(), mode: 'items' };
    const saved = await post(`/receipts/${receipt.id}/finalize`, body);
    assert.equal(saved.status, 201); assert.deepEqual((await post(`/receipts/${receipt.id}/finalize`, body)).body, saved.body);
    assert.equal((await post(`/receipts/${receipt.id}/finalize`, { mode: 'items' })).status, 409);
    assert.equal((await request(`/receipts/${receipt.id}/items/${receipt.items[0].id}`, { method: 'PATCH', body: { claimed: false } })).status, 409);
    assert.equal((await request('/receipts')).body.receipts.length, 0);
    const expense = (await request('/money')).body.expenses.find(e => e.id === saved.body.expenseId);
    assert.equal(expense.totalMinor, 371); assert.equal(expense.shares.reduce((sum, s) => sum + s.amountMinor, 0), 371);
    assert.ok([260, 261].includes(expense.shares.find(s => s.memberId === david.member.id).amountMinor));
  });
  it('supports equal receipt splits with subsets and protects draft deletion', async () => {
    const result = await post('/receipts', { description: 'Equal shopping', paidBy: alex.member.id, items: [{ name: 'Coffee', amountMinor: 100 }] });
    const id = result.body.receiptId;
    assert.equal((await request(`/receipts/${id}`, { method: 'DELETE', token: outsider.token })).status, 404);
    assert.equal((await request(`/receipts/${id}`, { method: 'DELETE', token: alex.token })).status, 403);
    const finalized = await post(`/receipts/${id}/finalize`, { mode: 'equal', memberIds: [alex.member.id] });
    assert.equal(finalized.status, 201);
    const expense = (await request('/money')).body.expenses.find(e => e.id === finalized.body.expenseId);
    assert.deepEqual(expense.shares, [{ memberId: alex.member.id, amountMinor: 100 }]);
  });
  it('preserves financial state through migration retries and API restart', async () => {
    const before = (await request('/money')).body;
    await migrate(pool); await close(); await listen();
    assert.deepEqual((await request('/money')).body, before);
    assert.equal(before.balances.reduce((sum, b) => sum + b.balanceMinor, 0), 0);
  });
});
