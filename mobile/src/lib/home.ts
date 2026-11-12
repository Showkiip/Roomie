import type { Chore } from './household';

export function homeChores(chores: Chore[], memberId: string, today: string) {
  const visible = chores.filter(chore => !chore.deletedAt);
  const open = visible.filter(chore => !chore.completed).sort((a, b) =>
    (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') || a.title.localeCompare(b.title));
  const mine = open.filter(chore => chore.assignedMemberIds.includes(memberId));
  const monday = new Date(`${today}T12:00:00`);
  monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7);
  const weekStart = `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, '0')}-${String(monday.getDate()).padStart(2, '0')}`;
  // Count scheduled occurrences due so far this week, not all historical turns
  // or future turns that the recurring scheduler has not generated yet.
  const week = visible.filter(chore => chore.dueDate && chore.dueDate >= weekStart && chore.dueDate <= today);
  return {
    today: mine.filter(chore => chore.dueDate === today),
    overdue: mine.filter(chore => chore.dueDate && chore.dueDate < today),
    anytime: mine.filter(chore => !chore.dueDate),
    unassigned: open.filter(chore => !chore.assignedMemberIds.length && (!chore.dueDate || chore.dueDate <= today)),
    week: { total: week.length, completed: week.filter(chore => chore.completed).length, start: weekStart },
  };
}
