import assert from 'node:assert/strict';
import test from 'node:test';
import { calendarChoreStatus } from '../src/lib/chore-calendar.ts';

test('calendar marks only unfinished past chores overdue and keeps completed history green', () => {
  const today = '2026-11-15';
  assert.equal(calendarChoreStatus({ dueDate: '2026-11-14', completed: false }, today), 'Overdue');
  assert.equal(calendarChoreStatus({ dueDate: '2026-11-14', completed: true }, today), 'Done');
  assert.equal(calendarChoreStatus({ dueDate: today, completed: false }, today), 'Today');
  assert.equal(calendarChoreStatus({ dueDate: '2026-11-22', completed: false }, today), 'Upcoming');
  assert.equal(calendarChoreStatus({ dueDate: '2026-11-22', completed: true }, today), 'Done');
});
