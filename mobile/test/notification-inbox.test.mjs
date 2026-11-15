import assert from 'node:assert/strict';
import test from 'node:test';
import { notificationInbox } from '../src/lib/notification-inbox.ts';

test('notification inbox includes due/overdue/tomorrow turns, nudges and pending receipts with safe destinations', () => {
  const feed = {
    chores: [
      { key: 'old', title: 'Kitchen', dueDate: '2026-11-13' },
      { key: 'today', title: 'Floors', dueDate: '2026-11-15' },
      { key: 'tomorrow', title: 'Trash', dueDate: '2026-11-16' },
      { key: 'future', title: 'Windows', dueDate: '2026-11-19' },
    ],
    receipts: [{ id: 'r', description: 'Groceries' }],
    nudges: [{ id: 'n', choreTitle: 'Kitchen', displayName: 'Sam', message: 'Please check the sink.' }],
  };
  const inbox = notificationInbox(feed, '2026-11-15');
  assert.deepEqual(inbox.map(item => item.status), ['Overdue', 'Today', 'Tomorrow', 'Reminder', 'Receipt']);
  assert.deepEqual(inbox.slice(0, 3).map(item => [item.route, item.date]), [
    ['/calendar', '2026-11-13'], ['/calendar', '2026-11-15'], ['/calendar', '2026-11-16'],
  ]);
  assert.equal(inbox[3].route, '/(tabs)/chores'); assert.equal(inbox[4].route, '/(tabs)/receipts');
  assert.equal(new Set(inbox.map(item => item.key)).size, inbox.length);
});
test('removing a completed turn or finalized receipt clears its inbox reminder and month boundaries are correct', () => {
  assert.deepEqual(notificationInbox(null, '2026-11-15'), []);
  assert.deepEqual(notificationInbox({ chores: [], receipts: [] }, '2026-11-15'), []);
  const inbox = notificationInbox({ chores: [{ key: 'new-year', title: 'Kitchen', dueDate: '2027-01-01' }], receipts: [] }, '2026-12-31');
  assert.equal(inbox[0].status, 'Tomorrow');
});
