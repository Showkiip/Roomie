import type { Chore, ChoreActivity } from './household';

export const choreTemplates = [
  { title: 'Clean kitchen', label: 'Kitchen', icon: 'kitchen', note: 'Wipe the counters, clean the sink and hob, and put things away.' },
  { title: 'Clean bathroom', label: 'Bathroom', icon: 'bathroom', note: 'Clean the toilet, sink and shower, and wipe the floor.' },
  { title: 'Take out trash', label: 'Trash & recycling', icon: 'trash', note: 'Empty the bins, sort the recycling and replace the bin bags.' },
  { title: 'Vacuum floors', label: 'Floors', icon: 'broom', note: 'Vacuum the shared rooms and hallway.' },
  { title: 'Clean living room', label: 'Living room', icon: 'home', note: 'Tidy shared surfaces, dust and put shared items away.' },
  { title: 'Clean hallway', label: 'Hallway', icon: 'apartment', note: 'Clear the entrance, tidy shoes and sweep the floor.' },
] as const;

export function choreIcon(title: string) {
  const text = title.toLowerCase();
  if (/kitchen|dishes/.test(text)) return 'kitchen' as const;
  if (/bath|washroom|toilet/.test(text)) return 'bathroom' as const;
  if (/trash|bins|recycl/.test(text)) return 'trash' as const;
  if (/vacuum|floor|sweep/.test(text)) return 'broom' as const;
  return 'chores' as const;
}

export function canComplete(chore: Chore, memberId: string) {
  return !chore.deletedAt && (chore.createdBy === memberId || !chore.assignedMemberIds.length || chore.assignedMemberIds.includes(memberId));
}

export function choreStatus(chore: Chore, today: string) {
  if (chore.completed) return 'Done';
  if (!chore.dueDate) return 'Anytime';
  if (chore.dueDate < today) return 'Overdue';
  if (chore.dueDate === today) return 'Today';
  return 'Upcoming';
}

export function choreFrequency(chore: Chore) {
  if (!chore.repeat) return 'One time';
  if (!chore.repeat.active) return 'Stopped';
  return chore.repeat.intervalMonths ? 'Monthly' : chore.repeat.intervalDays === 14 ? 'Every 2 weeks' : chore.repeat.intervalDays === 7 ? 'Weekly' : 'Daily';
}

export function repeatLabel(chore: Chore) {
  const frequency = choreFrequency(chore);
  if (!chore.repeat?.active) return frequency;
  return `${frequency}${chore.repeat.assignmentMode === 'fixed' ? ' · Fixed roommate' : chore.repeat.rotationMemberIds.length > 1 ? chore.repeat.assignmentMode === 'rotate' ? ' · Rotating turns' : ' · Together' : ''}`;
}

// The shared plan has one row per routine. Turn history is available separately.
// An overdue unfinished turn must remain visible even if a newer turn is done.
export function chorePlanRows(chores: Chore[]) {
  const groups = new Map<string, Chore[]>();
  for (const chore of chores) {
    if (chore.deletedAt) continue;
    const key = chore.repeat?.id ?? chore.id;
    groups.set(key, [...(groups.get(key) ?? []), chore]);
  }
  return [...groups.values()].map(turns => {
    const unfinished = turns.filter(c => !c.completed).sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') || a.id.localeCompare(b.id));
    const chore = unfinished[0] ?? [...turns].sort((a, b) => (b.dueDate ?? '').localeCompare(a.dueDate ?? '') || b.createdAt.localeCompare(a.createdAt))[0];
    return { chore, openTurns: unfinished.length };
  }).sort((a, b) => a.chore.title.localeCompare(b.chore.title) || a.chore.id.localeCompare(b.chore.id));
}

export function hasChoreCover(chore: Chore) {
  return JSON.stringify([...chore.assignedMemberIds].sort()) !== JSON.stringify([...chore.regularMemberIds].sort());
}

export function orderForChoreTurn(chore: Chore) {
  const ids=chore.repeat?.rotationMemberIds??chore.regularMemberIds;
  if(chore.repeat?.assignmentMode!=='rotate')return [...ids];
  const start=Math.max(0,ids.indexOf(chore.regularMemberIds[0]));
  return [...ids.slice(start),...ids.slice(0,start)];
}

export function activityLabel(item: ChoreActivity) {
  return ({ comment: 'left a comment', completed: 'marked it done', reopened: 'reopened the chore', updated: 'updated this turn', deleted: 'deleted this turn', restored: 'restored this turn', reminder: 'sent a gentle reminder', assignment: 'switched this turn' })[item.kind];
}

export function activityTime(value: string) {
  return new Date(value).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}
