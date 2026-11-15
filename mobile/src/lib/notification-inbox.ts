import type { ReminderFeed } from './household';

export type InboxNotification = {
  key: string;
  title: string;
  detail: string;
  status: 'Overdue' | 'Today' | 'Tomorrow' | 'Reminder' | 'Receipt';
  route: '/calendar' | '/(tabs)/chores' | '/(tabs)/receipts';
  date?: string;
};

export function notificationInbox(feed: ReminderFeed | null, today: string): InboxNotification[] {
  if (!feed) return [];
  const nextDay = new Date(`${today}T12:00:00Z`);
  nextDay.setUTCDate(nextDay.getUTCDate() + 1);
  const tomorrow = nextDay.toISOString().slice(0, 10);
  return [
    ...feed.chores.filter(chore => chore.dueDate <= tomorrow).sort((a, b) => a.dueDate.localeCompare(b.dueDate)).map(chore => ({
      key: `chore:${chore.key}`, title: chore.title,
      detail: chore.dueDate < today ? `Due ${new Date(`${chore.dueDate}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}` : chore.dueDate === today ? 'Your turn today' : 'Your turn tomorrow',
      status: (chore.dueDate < today ? 'Overdue' : chore.dueDate === today ? 'Today' : 'Tomorrow') as InboxNotification['status'],
      route: '/calendar' as const, date: chore.dueDate,
    })),
    ...(feed.nudges ?? []).map(nudge => ({
      key: `nudge:${nudge.id}`, title: nudge.choreTitle, detail: `${nudge.displayName}: ${nudge.message}`,
      status: 'Reminder' as const, route: '/(tabs)/chores' as const,
    })),
    ...feed.receipts.map(receipt => ({
      key: `receipt:${receipt.id}`, title: receipt.description, detail: 'Choose your receipt items',
      status: 'Receipt' as const, route: '/(tabs)/receipts' as const,
    })),
  ];
}
