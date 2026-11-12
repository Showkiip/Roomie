import assert from 'node:assert/strict';
import test from 'node:test';
import { homeChores } from '../src/lib/home.ts';

const chore = (id, patch = {}) => ({ id, title: id, assignedMemberIds: ['alex'], dueDate: '2026-10-30', completed: false, deletedAt: null, ...patch });

test('Home counts only personal assignments, including shared tasks and actual cover owners', () => {
  const view = homeChores([
    chore('mine'), chore('shared', { assignedMemberIds: ['alex', 'sam'] }),
    chore('sam', { assignedMemberIds: ['sam'] }), chore('anyone', { assignedMemberIds: [] }),
    chore('covered', { assignedMemberIds: ['sam'], regularMemberIds: ['alex'] }),
    chore('done', { completed: true }), chore('deleted', { deletedAt: '2026-10-30' }),
  ], 'alex', '2026-10-30');
  assert.deepEqual(view.today.map(c => c.id), ['mine', 'shared']);
  assert.deepEqual(view.unassigned.map(c => c.id), ['anyone']);
});

test('today, overdue and undated tasks stay distinct; future unassigned tasks are not actionable today', () => {
  const view = homeChores([
    chore('today'), chore('old', { dueDate: '2026-10-28' }), chore('older', { dueDate: '2026-10-20' }),
    chore('anytime', { dueDate: null }), chore('future', { dueDate: '2026-11-01' }),
    chore('unassigned-future', { assignedMemberIds: [], dueDate: '2026-11-01' }),
  ], 'alex', '2026-10-30');
  assert.deepEqual(view.today.map(c => c.id), ['today']);
  assert.deepEqual(view.overdue.map(c => c.id), ['older', 'old']);
  assert.deepEqual(view.anytime.map(c => c.id), ['anytime']);
  assert.equal(view.unassigned.length, 0);
});

test('household progress covers scheduled turns from Monday through today, regardless of owner', () => {
  const view = homeChores([
    chore('today'), chore('monday', { dueDate: '2026-10-26', assignedMemberIds: ['sam'], completed: true }),
    chore('last-week', { dueDate: '2026-10-25', completed: true }),
    chore('future', { dueDate: '2026-10-31' }), chore('undated', { dueDate: null, completed: true }),
    chore('deleted', { deletedAt: '2026-10-30' }),
  ], 'alex', '2026-10-30');
  assert.deepEqual(view.week, { total: 2, completed: 1, start: '2026-10-26' });
});

test('weekly bounds handle Sunday, Monday and year rollover without historical completion inflating progress', () => {
  assert.equal(homeChores([], 'alex', '2026-11-01').week.start, '2026-10-26');
  assert.equal(homeChores([], 'alex', '2026-11-02').week.start, '2026-11-02');
  assert.equal(homeChores([], 'alex', '2027-01-01').week.start, '2026-12-28');
  const old = chore('old', { dueDate: '2026-10-25', completed: true });
  assert.deepEqual(homeChores([old], 'alex', '2026-10-30').week, { total: 0, completed: 0, start: '2026-10-26' });
});
