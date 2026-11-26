export type Chore = { id: string; title: string; description: string; assignedTo: string | null; assignedMemberIds: string[]; regularMemberIds: string[]; points: number; nextTurn: { dueDate: string; assignedMemberIds: string[] } | null; dueDate: string | null; completed: boolean; completedBy: string | null; completedAt: string | null; deletedAt: string | null; version: number; createdBy: string; createdAt: string; assignmentChangedBy: string | null; assignmentChangedAt: string | null; assignmentReason: string | null; handover: { memberIds: string[]; everyDays: number } | null; repeat: { id: string; title: string; description: string; points: number; intervalDays: number; intervalMonths: number; nextDueDate?: string | null; assignmentMode: 'rotate' | 'together' | 'fixed'; rotationMemberIds: string[]; active: boolean; version: number } | null };
export type ChoreActivity = { id: string; choreId: string; choreTitle: string; memberId: string; displayName: string; kind: 'comment' | 'completed' | 'reopened' | 'updated' | 'deleted' | 'restored' | 'reminder' | 'assignment'; message: string; createdAt: string };
export type ChoreRosterPlan = { seriesId: string; title: string; assignmentMode: 'rotate' | 'fixed' | 'together'; expectedVersion: number; addedMemberIds: string[]; memberIds: string[]; effectiveFrom: string; nextTurns: { dueDate: string; assignedMemberIds: string[] }[] };
export type ChoreRosterUpdate = { version: string; plans: ChoreRosterPlan[] };
export type UpcomingChore = { seriesId: string; title: string; dueDate: string; assignedMemberIds: string[] };
export type CalendarChore = { key: string; title: string; dueDate: string; assignedMemberIds: string[]; completed: boolean; projected: boolean; chore: Chore | null };
export type ChoreCalendarFeed = { month: string; today: string; entries: CalendarChore[] };
export type ChoreFeed = { chores: Chore[]; activity: ChoreActivity[]; upcoming?: UpcomingChore[]; rosterUpdate?: ChoreRosterUpdate };
export type Share = { memberId: string; amountMinor: number };
export type Correction = { voidedAt: string | null; correctionReason: string | null };
export type Expense = Correction & { id: string; description: string; totalMinor: number; paidBy: string; createdBy: string; shares: Share[]; receiptItems?: {name:string;amountMinor:number}[]; createdAt: string };
export type Transfer = { fromMember: string; toMember: string; amountMinor: number };
export type Fund = { id: string; title: string; targetMinor: number; contributedMinor: number; createdBy: string; closedAt?: string | null; entries: (Correction & { id: string; memberId: string; amountMinor: number })[] };
export type Money = { balances: { memberId: string; displayName: string; balanceMinor: number }[]; transfers: Transfer[]; expenses: Expense[]; contributions: Fund[]; settlements: (Correction & Transfer & { id: string; createdAt: string })[] };
export type ReminderFeed = { chores: { key: string; title: string; dueDate: string }[]; receipts: { id: string; description: string; createdAt: string }[]; nudges?: ChoreActivity[] };
export type ReceiptItem = { id: string; name: string; amountMinor: number; memberIds: string[] };
export type Receipt = { id: string; description: string; paidBy: string; createdBy: string; expenseId: string | null; items: ReceiptItem[]; createdAt: string };

export function parseAmount(value: string): number | null {
  const normalized = value.trim().replace(',', '.');
  if (!/^\d{1,7}(?:\.\d{1,2})?$/.test(normalized)) return null;
  const [whole, cents = ''] = normalized.split('.');
  const amount = Number(whole) * 100 + Number(cents.padEnd(2, '0'));
  return amount > 0 && amount <= 100000000 ? amount : null;
}
export function formatMoney(minor: number, currency: string) {
  return new Intl.NumberFormat(currency === 'USD' ? 'en-US' : 'en-IE', { style: 'currency', currency }).format(minor / 100);
}
export function requestId() {
  // A retry identifier, not an authentication token.
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const n = Math.floor(Math.random() * 16);
    return (c === 'x' ? n : (n & 3) | 8).toString(16);
  });
}
export function localDate() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}
export function dueLabel(date: string | null) {
  if (!date) return 'No due date';
  if (date === localDate()) return 'Today';
  return new Date(`${date}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}
