import type { CalendarChore } from './household';

export function calendarChoreStatus(entry: Pick<CalendarChore, 'completed' | 'dueDate'>, today: string) {
  if (entry.completed) return 'Done' as const;
  if (entry.dueDate < today) return 'Overdue' as const;
  if (entry.dueDate === today) return 'Today' as const;
  return 'Upcoming' as const;
}
