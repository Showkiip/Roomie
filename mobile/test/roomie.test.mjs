import assert from 'node:assert/strict';
import { test } from 'node:test';
import { balanceLabel, claimedShare, dateForDay, dayLabel, discountedItems, formatQuantity, householdNews, money, parseQuantity, partyFund, quantityOf, stepQuantity, suggestUnit, visibleChores, withQuantity } from '../src/lib/roomie.ts';

const feed = extra => ({ balances: [], transfers: [], expenses: [], settlements: [], contributions: [], ...extra });

test('formats amounts in each apartment currency', () => {
  assert.equal(money(500, 'EUR'), '€5');
  assert.equal(money(250, 'USD'), '$2.50');
  assert.equal(money(10000, 'CZK'), '100 Kč');
});

test('maps weekdays to the coming week', () => {
  // 2026-11-25 is a Wednesday.
  assert.equal(dateForDay('Wed', '2026-11-25'), '2026-11-25');
  assert.equal(dateForDay('Tue', '2026-11-25'), '2026-12-01');
  assert.equal(dayLabel('2026-12-01', '2026-11-25'), 'Tue');
  assert.equal(dayLabel('2026-11-24', '2026-11-25'), '24 Nov');
  assert.equal(dayLabel(null, '2026-11-25'), 'Anytime');
});

test('edits the number in a free-text quantity', () => {
  assert.equal(quantityOf(''), 1);
  assert.equal(quantityOf('3 bottles'), 3);
  assert.equal(withQuantity('3 bottles', 4), '4 bottles');
  assert.equal(withQuantity('1.5 kg', 2), '2 kg');
  assert.equal(withQuantity('bottles', 2), '2 bottles');
  assert.equal(withQuantity('', 2), '2');
});

test('shows open chores first and drops old finished ones', () => {
  const chore = (id, completed, dueDate, completedAt = null) => ({ id, completed, dueDate, completedAt, createdAt: id, deletedAt: null });
  const now = Date.parse('2026-11-25T12:00:00Z');
  const list = visibleChores([chore('old', true, null, '2026-11-01T00:00:00Z'), chore('done', true, '2026-11-20', '2026-11-24T00:00:00Z'), chore('later', false, null), chore('soon', false, '2026-11-26')], now);
  assert.deepEqual(list.map(c => c.id), ['soon', 'later', 'done']);
});

test('describes my balance', () => {
  assert.equal(balanceLabel(feed({}), 'a', 'EUR'), 'No bills yet');
  assert.equal(balanceLabel(feed({ balances: [{ memberId: 'a', balanceMinor: -250 }] }), 'a', 'EUR'), 'You owe €2.50');
  assert.equal(balanceLabel(feed({ expenses: [{ paidBy: 'a', shares: [], voidedAt: null }] }), 'a', 'EUR'), 'All settled');
});

test('splits receipts exactly', () => {
  assert.deepEqual(discountedItems([{ amountMinor: 100 }, { amountMinor: 200 }], [{ amountMinor: 100 }]).map(i => i.amountMinor), [67, 133]);
  assert.equal(discountedItems([{ amountMinor: 100 }], [{ amountMinor: 100 }]), null);
  const items = [{ amountMinor: 101, memberIds: ['b', 'a'] }];
  assert.equal(claimedShare(items, 'a'), 51);
  assert.equal(claimedShare(items, 'b'), 50);
});

test('uses the oldest open party collection', () => {
  const funds = [{ id: 'new', title: 'Party food' }, { id: 'first', title: 'Party food' }, { id: 'ended', title: 'Party food', closedAt: 'x' }];
  assert.equal(partyFund(funds).id, 'first');
});

test('announces only what roommates did', () => {
  const base = { currency: 'EUR', members: [{ id: 'me', displayName: 'Sam' }], chores: [], choreList: [], items: [], money: feed({}), receipts: [] };
  const next = { ...base, members: [...base.members, { id: 'k', displayName: 'Kim' }], items: [
    { id: '1', name: 'Milk', createdBy: 'k', purchased: false }, { id: '2', name: 'Rice', createdBy: 'me', purchased: false },
  ] };
  assert.deepEqual(householdNews(base, next, 'me'), ['Kim joined the apartment', 'Kim added Milk to the list']);
  assert.deepEqual(householdNews(next, next, 'me'), []);
});

test('handles units, pack sizes and stepper amounts', () => {
  assert.equal(formatQuantity({ amount: 4, unit: 'pack', size: '1 L' }), '4 packs × 1 L');
  assert.deepEqual(parseQuantity('4 packs × 1 L'), { amount: 4, unit: 'pack', size: '1 L' });
  assert.deepEqual(parseQuantity('1,5 kg'), { amount: 1.5, unit: 'kg', size: '' });
  assert.equal(parseQuantity('two bags'), null);
  assert.equal(stepQuantity('1 pack × 1 L', 1), '2 packs × 1 L');
  assert.equal(stepQuantity('1 kg', 1), '1.5 kg');
  assert.equal(stepQuantity('500 g', -1), '400 g');
  assert.equal(stepQuantity('1 pc', -1), null);
  assert.equal(suggestUnit('Milk'), 'L');
  assert.equal(suggestUnit('Eggs'), 'pcs');
  assert.equal(suggestUnit('Tomatoes'), 'kg');
  assert.equal(suggestUnit('Steak'), 'pcs');
});

test('lays out the week like a paper chore chart', async () => {
  const { chartDays, leftOver, monthsOf, weekDates } = await import('../src/lib/chore-view.ts');
  // 2026-11-26 is a Thursday.
  const week = weekDates('2026-11-26');
  assert.deepEqual([week[0], week[6]], ['2026-11-23', '2026-11-29']);
  assert.deepEqual(weekDates('2026-11-30', 0)[0], '2026-11-30');
  const next = weekDates('2026-11-26', 1);
  assert.deepEqual(monthsOf(next), ['2026-11', '2026-12']);
  const members = [{ id: 's', displayName: 'Sam' }, { id: 'a', displayName: 'ana' }];
  const e = (title, dueDate, who) => ({ key: title + dueDate, title, dueDate, assignedMemberIds: [who], completed: false, projected: true, chore: null });
  const days = chartDays(week, [e('Trash', '2026-11-24', 's'), e('Kitchen', '2026-11-24', 'a'), e('Bath', '2026-11-27', 's'), e('Old', '2026-11-10', 's')], members);
  assert.deepEqual(days[1].entries.map(x => x.title), ['Kitchen', 'Trash']);
  assert.equal(days[4].entries.length, 1);
  assert.equal(days.flatMap(d => d.entries).length, 3);
  const chore = (id, dueDate, completed = false) => ({ id, title: id, dueDate, completed, deletedAt: null });
  assert.deepEqual(leftOver([chore('b', '2026-11-20'), chore('a', '2026-11-19'), chore('c', '2026-11-20', true), chore('d', '2026-11-24')], week[0]).map(c => c.id), ['a', 'b']);
});

test('spreads chores over the week with sensible repeats', async () => {
  const { quietestDay, spreadDays, suggestedRepeat } = await import('../src/lib/chore-view.ts');
  assert.equal(suggestedRepeat('Take out trash'), 'weekly');
  assert.equal(suggestedRepeat('Clean toilet'), 'weekly');
  assert.equal(suggestedRepeat('Mop floor'), 'fortnightly');
  assert.equal(suggestedRepeat('Vacuum floors'), 'fortnightly');
  assert.equal(suggestedRepeat('Clean fridge'), 'monthly');
  assert.equal(suggestedRepeat('Wash dishes'), 'daily');
  const item = (id, weekday, repeat = 'weekly') => ({ id, title: id, weekday, repeat });
  // Wednesday (2) is today; it is busy, so Thursday is quietest.
  assert.equal(quietestDay([item('a', 2), item('b', 0)], 2), 3);
  assert.equal(quietestDay([], 2), 2);
  assert.equal(quietestDay([item('a', 2, 'daily')], 2), 2);
  const all = [item('c', 2), item('a', 2), item('b', 2), item('d', 2, 'daily')];
  assert.deepEqual(spreadDays(all), [{ id: 'a', weekday: 0 }, { id: 'c', weekday: 4 }]);
});
