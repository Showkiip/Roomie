import type { CalendarChore, Chore } from './household';

const shift = (date: string, days: number) => { const d = new Date(`${date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };

// The 7 dates (Monday to Sunday) of the week `offset` weeks from today's week.
export function weekDates(today: string, offset = 0) {
  const monday = shift(today, -((new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7) + offset * 7);
  return Array.from({ length: 7 }, (_, i) => shift(monday, i));
}
export const monthsOf = (dates: string[]) => [...new Set(dates.map(d => d.slice(0, 7)))];

// Calendar entries grouped by day, like a paper chore chart. Within a day, sorted by roommate then chore.
export function chartDays(dates: string[], entries: CalendarChore[], members: { id: string; displayName: string }[]) {
  const name = (ids: string[]) => members.find(m => m.id === ids[0])?.displayName ?? '￿';
  return dates.map(date => ({
    date,
    entries: entries.filter(e => e.dueDate === date)
      .sort((a, b) => name(a.assignedMemberIds).localeCompare(name(b.assignedMemberIds), undefined, { sensitivity: 'base' }) || a.title.localeCompare(b.title)),
  }));
}

// Open chores from before this week, which still need doing.
export const leftOver = (chores: Chore[], weekStart: string) =>
  chores.filter(c => !c.deletedAt && !c.completed && !!c.dueDate && c.dueDate < weekStart).sort((a, b) => a.dueDate!.localeCompare(b.dueDate!) || a.title.localeCompare(b.title));
