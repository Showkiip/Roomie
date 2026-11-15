import assert from 'node:assert/strict';
import test from 'node:test';
import { choreFrequency, chorePlanRows, hasChoreCover, orderForChoreTurn, repeatLabel } from '../src/lib/chores.ts';

const turn = (id, patch = {}) => ({ id, title: 'Kitchen', dueDate: '2026-10-19', completed: false, deletedAt: null, createdAt: '2026-10-19T12:00:00Z', assignedMemberIds: ['alex'], regularMemberIds: ['alex'], repeat: { id: 'weekly' }, ...patch });
test('saved frequency groups distinguish all recurrence choices and stopped plans', () => {
  for (const [days, months, label] of [[1, 0, 'Daily'], [7, 0, 'Weekly'], [14, 0, 'Every 2 weeks'], [0, 1, 'Monthly']]) {
    const chore = turn('frequency', { repeat: { active: true, intervalDays: days, intervalMonths: months, assignmentMode: 'fixed' } });
    assert.equal(choreFrequency(chore), label);
    assert.equal(repeatLabel(chore), `${label} · Fixed roommate`);
  }
  assert.equal(choreFrequency(turn('once', { repeat: null })), 'One time');
  assert.equal(choreFrequency(turn('stopped', { repeat: { active: false } })), 'Stopped');
});
test('table retains one row per regular chore and selects the earliest unfinished turn', () => {
  const old = turn('old'), done = turn('done', { dueDate: '2026-10-26', completed: true }), next = turn('next', { dueDate: '2026-11-02' });
  const rows = chorePlanRows([next, done, old]);
  assert.equal(rows.length, 1); assert.equal(rows[0].chore.id, 'old'); assert.equal(rows[0].openTurns, 2);
});
test('completed routines stay in the table using their latest turn; deleted turns stay hidden', () => {
  const rows = chorePlanRows([turn('old', { completed: true }), turn('done', { completed: true, dueDate: '2026-10-26' }), turn('deleted', { dueDate: '2026-11-02', deletedAt: 'now' }), turn('one-off', { repeat: null, title: 'Trash', completed: true })]);
  assert.deepEqual(rows.map(r => r.chore.id), ['done', 'one-off']);
  assert.ok(rows.every(r => r.openTurns === 0));
});
test('a cover is distinct from the regular owner and does not depend on selection order', () => {
  assert.equal(hasChoreCover(turn('covered', { assignedMemberIds: ['sam'] })), true);
  assert.equal(hasChoreCover(turn('regular')), false);
  assert.equal(hasChoreCover(turn('together', { assignedMemberIds: ['sam', 'alex'], regularMemberIds: ['alex', 'sam'] })), false);
});
test('editing a later rotating turn starts with that turn’s regular owner, preserving the cycle',()=>{
  const chore=turn('later',{assignedMemberIds:['alex'],regularMemberIds:['sam'],repeat:{id:'weekly',assignmentMode:'rotate',rotationMemberIds:['alex','sam','lee']}});
  assert.deepEqual(orderForChoreTurn(chore),['sam','lee','alex']);
  assert.deepEqual(chore.repeat.rotationMemberIds,['alex','sam','lee']);
  assert.deepEqual(orderForChoreTurn({...chore,repeat:{...chore.repeat,assignmentMode:'together'}}),['alex','sam','lee']);
});
