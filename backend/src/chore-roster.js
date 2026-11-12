import { createHash } from 'node:crypto';
import { addDays, assignedMembers, periodIndex, recurrenceDates } from './recurrence.js';

export function nextRosterDate(series, today) {
  // Even a first turn scheduled in the future keeps its original assignment.
  const through = typeof series.generated_through === 'string'
    ? series.generated_through : series.generated_through.toISOString().slice(0, 10);
  const anchor = through > today ? through : today;
  return recurrenceDates(series, addDays(anchor, 1), addDays(anchor, 366), 1)[0];
}

export function rosterOffset(series, dueDate, memberCount) {
  return ((-(periodIndex(series, dueDate) % memberCount)) + memberCount) % memberCount;
}

export function choreRosterPreview(series, members, today) {
  const plans = [];
  for (const plan of series) {
    const added = members.filter(m => new Date(m.created_at) > new Date(plan.created_at)
      && !plan.rotation_member_ids.includes(m.id));
    if (!added.length) continue;
    const effectiveFrom = nextRosterDate(plan, today);
    if (!effectiveFrom) continue;
    const nextOwner = assignedMembers(plan, effectiveFrom)[0];
    const start = Math.max(0, plan.rotation_member_ids.indexOf(nextOwner));
    const memberIds = [...plan.rotation_member_ids.slice(start), ...plan.rotation_member_ids.slice(0, start), ...added.map(m => m.id)];
    const updated = { ...plan, rotation_member_ids: memberIds, rotation_offset: rosterOffset(plan, effectiveFrom, memberIds.length) };
    plans.push({
      seriesId: plan.id, title: plan.title, assignmentMode: plan.assignment_mode,
      expectedVersion: plan.version, addedMemberIds: added.map(m => m.id), memberIds, effectiveFrom,
      nextTurns: plan.assignment_mode === 'rotate'
        ? recurrenceDates(plan, effectiveFrom, addDays(effectiveFrom, 366), Math.min(memberIds.length, 4))
          .map(dueDate => ({ dueDate, assignedMemberIds: assignedMembers(updated, dueDate) })) : [],
    });
  }
  const version = createHash('sha256').update(JSON.stringify({ today, plans, members: members.map(m => m.id) })).digest('hex');
  return { version, plans };
}
