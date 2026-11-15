import assert from 'node:assert/strict';
import test from 'node:test';
import { memberLabel } from '../src/lib/member-label.ts';
const members = [
  { id: 'old-ali', displayName: 'Ali', createdAt: '2026-11-01' },
  { id: 'sara', displayName: 'Sara', createdAt: '2026-11-01' },
  { id: 'new-ali', displayName: 'Ali', createdAt: '2026-11-12' },
];
test('identifies same-name roommates without treating them as the same rotation member', () => {
  assert.equal(memberLabel(members, 'old-ali', 'new-ali'), 'Ali · 1');
  assert.equal(memberLabel(members, 'new-ali', 'new-ali'), 'Ali (you)');
  assert.notEqual(memberLabel(members, 'old-ali'), memberLabel(members, 'new-ali'));
  assert.equal(memberLabel([...members].reverse(), 'old-ali'), 'Ali · 1');
  assert.equal(memberLabel(members, 'sara'), 'Sara');
  assert.equal(memberLabel(members, 'removed'), 'Roommate');
});
