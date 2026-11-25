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

export const REPEATS = {
  daily: { label: 'Daily', every: 'every day', days: 1, months: 0 },
  weekly: { label: 'Weekly', every: 'every week', days: 7, months: 0 },
  fortnightly: { label: '2 weeks', every: 'every 2 weeks', days: 14, months: 0 },
  monthly: { label: 'Monthly', every: 'every month', days: 0, months: 1 },
} as const;
export type Repeat = keyof typeof REPEATS;

// A sensible starting point; roommates can always change it.
export function suggestedRepeat(title: string): Repeat {
  const t = title.toLowerCase();
  if (/dish|wash.?up|bed/.test(t)) return 'daily';
  if (/fridge|oven|window|curtain|balcon|freezer/.test(t)) return 'monthly';
  if (/floor|vacuum|mop|sweep|living|hall|dust|stair/.test(t)) return 'fortnightly';
  return 'weekly';
}

type DayItem = { id: string; title: string; weekday: number | null; repeat?: Repeat };
const busyDays = (items: DayItem[]) => {
  const count = Array(7).fill(0);
  for (const item of items) if (item.repeat !== 'daily' && item.weekday != null) count[item.weekday] += item.repeat === 'weekly' || !item.repeat ? 2 : 1;
  return count;
};

// The day with the least work, so chores do not pile up on one day. Ties go to the soonest day.
export function quietestDay(items: DayItem[], todayIndex: number) {
  const count = busyDays(items);
  return Array.from({ length: 7 }, (_, i) => (todayIndex + i) % 7).reduce((best, day) => count[day] < count[best] ? day : best);
}

// New days that spread the chores evenly across the week, e.g. three chores on Mon, Wed and Fri.
export function spreadDays(items: DayItem[]) {
  const order = { weekly: 0, fortnightly: 1, monthly: 2, daily: 3 };
  const spread = items.filter(i => i.repeat !== 'daily').sort((a, b) => order[a.repeat ?? 'weekly'] - order[b.repeat ?? 'weekly'] || a.title.localeCompare(b.title));
  return spread.map((item, i) => ({ id: item.id, weekday: Math.floor(i * 7 / spread.length) })).filter(change => change.weekday !== items.find(i => i.id === change.id)!.weekday);
}
