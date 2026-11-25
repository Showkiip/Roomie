// Pure rules behind the main Roomie screens. Type-only imports keep this testable in Node.
import type { Member, ShoppingItem } from './api';
import type { Chore, Fund, Money, Receipt } from './household';

export const CURRENCIES = {
  EUR: { label: 'Euro', sign: '€', before: true },
  CZK: { label: 'Czech koruna', sign: 'Kč', before: false },
  USD: { label: 'US dollar', sign: '$', before: true },
} as const;
export type CurrencyCode = keyof typeof CURRENCIES;
export const currencyInfo = (code: string) => CURRENCIES[code as CurrencyCode] ?? CURRENCIES.EUR;

export function money(minor: number, code: string) {
  const currency = currencyInfo(code);
  const value = minor % 100 === 0 ? String(minor / 100) : (minor / 100).toFixed(2);
  return currency.before ? currency.sign + value : `${value} ${currency.sign}`;
}

export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
export type Day = typeof DAYS[number];
const noon = (date: string) => new Date(`${date}T12:00:00Z`);
export const weekdayOf = (date: string): Day => DAYS[(noon(date).getUTCDay() + 6) % 7];
// The next calendar date (today included) that falls on the chosen weekday.
export function dateForDay(day: Day, today: string) {
  const date = noon(today);
  date.setUTCDate(date.getUTCDate() + (DAYS.indexOf(day) - DAYS.indexOf(weekdayOf(today)) + 7) % 7);
  return date.toISOString().slice(0, 10);
}
// A weekday is only unambiguous for the coming week; other dates are written out.
export function dayLabel(date: string | null, today: string) {
  if (!date) return 'Anytime';
  const distance = Math.round((noon(date).getTime() - noon(today).getTime()) / 86400000);
  return distance >= 0 && distance < 7 ? weekdayOf(date) : noon(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

// Open chores first by due date, then the ones finished during the last week.
export function visibleChores(chores: Chore[], now = Date.now()) {
  return chores.filter(c => !c.deletedAt && (!c.completed || (!!c.completedAt && now - Date.parse(c.completedAt) < 7 * 86400000)))
    .sort((a, b) => Number(a.completed) - Number(b.completed) || (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') || a.createdAt.localeCompare(b.createdAt));
}

// Shopping quantities are free text on the server ("2 bottles"); the stepper edits the leading number.
export function quantityOf(text: string) {
  const match = /^\s*(\d+)/.exec(text);
  return match ? Math.max(1, Number(match[1])) : 1;
}
export function withQuantity(text: string, count: number) {
  const trimmed = text.trim();
  const next = /^\d+(?:[.,]\d+)?/.test(trimmed) ? trimmed.replace(/^\d+(?:[.,]\d+)?/, String(count)) : trimmed ? `${count} ${trimmed}` : String(count);
  return next.slice(0, 40);
}

export const UNITS = ['pcs', 'pack', 'bottle', 'box', 'can', 'kg', 'g', 'L', 'ml'] as const;
export type Unit = typeof UNITS[number];
export type Quantity = { amount: number; unit: Unit; size: string };
const plurals: Partial<Record<Unit, string>> = { pack: 'packs', bottle: 'bottles', box: 'boxes', can: 'cans' };
// Weights and volumes have no "size of each".
export const isCounted = (unit: Unit) => !['kg', 'g', 'L', 'ml'].includes(unit);
export const unitLabel = (unit: Unit, amount: number) => unit === 'pcs' ? amount === 1 ? 'pc' : 'pcs' : amount === 1 ? unit : plurals[unit] ?? unit;

// "4 packs × 1 L", "1.5 kg" or "3". Anything else stays free text and returns null.
export function parseQuantity(text: string): Quantity | null {
  const match = /^\s*(\d+(?:[.,]\d+)?)\s*([a-z]*)\s*(?:[×]\s*(.+?))?\s*$/i.exec(text);
  if (!match) return null;
  const word = match[2].toLowerCase();
  const unit = !word ? 'pcs' : UNITS.find(u => [u, unitLabel(u, 1), unitLabel(u, 2)].some(label => label.toLowerCase() === word));
  return unit ? { amount: Number(match[1].replace(',', '.')), unit, size: match[3] ?? '' } : null;
}
export function formatQuantity({ amount, unit, size }: Quantity) {
  const each = isCounted(unit) && size.trim() ? ` × ${size.trim()}` : '';
  return `${amount} ${unitLabel(unit, amount)}${each}`.slice(0, 40);
}
// One tap on the stepper. Null means there is nothing left, so the item can be removed.
export function stepQuantity(text: string, direction: 1 | -1) {
  const quantity = parseQuantity(text);
  if (!quantity) {
    const next = quantityOf(text) + direction;
    return next < 1 ? null : withQuantity(text, next);
  }
  const step = quantity.unit === 'g' || quantity.unit === 'ml' ? 100 : quantity.unit === 'kg' || quantity.unit === 'L' ? 0.5 : 1;
  const amount = Math.round((quantity.amount + direction * step) * 1000) / 1000;
  return amount <= 0 ? null : formatQuantity({ ...quantity, amount });
}
// A starting point for the unit picker; the roommate can always choose another.
export function suggestUnit(name: string): Unit {
  const words = name.toLowerCase();
  const has = (list: string) => new RegExp(`\\b(${list})(e?s)?\\b`).test(words);
  if (has('egg|banana|lemon|avocado|cucumber|lettuce|bread|roll|sponge')) return 'pcs';
  if (has('milk|juice|water|oil|cola|soda')) return 'L';
  if (has('rice|flour|sugar|potato|onion|tomato|apple|meat|chicken|beef|pork|fruit|vegetable')) return 'kg';
  if (has('cheese|butter|ham|coffee|salami')) return 'g';
  if (has('beer|wine|shampoo|detergent|vinegar|sauce|ketchup')) return 'bottle';
  if (has('chip|pasta|tissue|toilet paper|biscuit|cookie|yogurt|yoghurt|tea')) return 'pack';
  if (has('cereal')) return 'box';
  return 'pcs';
}

export const PARTY_TITLE = 'Party food';
// The feed is newest first. Using the oldest open one keeps every phone on the same jar.
export const partyFund = (funds: Fund[]) => [...funds].reverse().find(f => f.title === PARTY_TITLE && !f.closedAt);

export function balanceLabel(feed: Money, me: string, currency: string) {
  const balance = feed.balances.find(b => b.memberId === me)?.balanceMinor ?? 0;
  if (balance < 0) return `You owe ${money(-balance, currency)}`;
  if (balance > 0) return `You get ${money(balance, currency)}`;
  const involved = feed.expenses.some(e => !e.voidedAt && (e.paidBy === me || e.shares.some(s => s.memberId === me && s.amountMinor)));
  return involved ? 'All settled' : 'No bills yet';
}

export const receiptTotal = (items: { amountMinor: number }[]) => items.reduce((sum, item) => sum + item.amountMinor, 0);
// Matches the server's rounding: cents left over go to the first claimants by member id.
export function claimedShare(items: Receipt['items'], memberId: string) {
  return items.reduce((sum, item) => {
    const ids = [...item.memberIds].sort(), index = ids.indexOf(memberId);
    return sum + (index < 0 ? 0 : Math.floor(item.amountMinor / ids.length) + (index < item.amountMinor % ids.length ? 1 : 0));
  }, 0);
}

// Spreads receipt discounts across items in proportion to price. Null when a price would drop to zero.
export function discountedItems<T extends { amountMinor: number }>(items: T[], discounts: { amountMinor: number }[]): T[] | null {
  const discount = receiptTotal(discounts), subtotal = receiptTotal(items);
  if (!discount) return items;
  if (subtotal - discount < items.length) return null;
  const parts = items.map((item, index) => {
    const product = BigInt(item.amountMinor) * BigInt(discount);
    return { index, cut: Number(product / BigInt(subtotal)), rest: product % BigInt(subtotal) };
  });
  let remaining = discount - parts.reduce((sum, part) => sum + part.cut, 0);
  for (const part of [...parts].sort((a, b) => a.rest === b.rest ? a.index - b.index : a.rest > b.rest ? -1 : 1)) {
    if (!remaining) break;
    part.cut++; remaining--;
  }
  const result = items.map((item, index) => ({ ...item, amountMinor: item.amountMinor - parts[index].cut }));
  return result.some(item => item.amountMinor < 1) ? null : result;
}

export type ChoreListItem = { id: string; title: string; createdBy: string; assigned: boolean; weekday: number | null; repeat?: ChoreRepeat };
export type ChoreRepeat = 'daily' | 'weekly' | 'fortnightly' | 'monthly';
export type Snapshot = { currency: string; members: Member[]; chores: Chore[]; choreList: ChoreListItem[]; items: ShoppingItem[]; money: Money; receipts: Receipt[] };

// What roommates did between two refreshes, oldest kind first. The last line is shown as a toast.
export function householdNews(before: Snapshot, after: Snapshot, me: string) {
  const news: string[] = [];
  const name = (id: string) => after.members.find(m => m.id === id)?.displayName ?? 'A roommate';
  const fmt = (value: number) => money(value, after.currency);
  const added = <T extends { id: string }>(old: T[], now: T[]) => { const ids = new Set(old.map(x => x.id)); return now.filter(x => !ids.has(x.id)); };
  for (const member of added(before.members, after.members)) if (member.id !== me) news.push(`${member.displayName} joined the apartment`);
  if (before.currency !== after.currency) news.push(`The currency is now ${after.currency}`);
  const oldChores = new Map(before.chores.map(c => [c.id, c]));
  for (const chore of after.chores) {
    const old = oldChores.get(chore.id);
    if (!old && chore.createdBy !== me && !chore.repeat) news.push(`${name(chore.createdBy)} added "${chore.title}"`);
    if (old && !old.completed && chore.completed && chore.completedBy && chore.completedBy !== me) news.push(`${name(chore.completedBy)} finished "${chore.title}"`);
  }
  const oldItems = new Map(before.items.map(i => [i.id, i]));
  for (const item of after.items) {
    const old = oldItems.get(item.id);
    if (!old && item.createdBy !== me) news.push(`${name(item.createdBy)} added ${item.name} to the list`);
    if (old && !old.purchased && item.purchased && item.purchasedBy && item.purchasedBy !== me) news.push(`${name(item.purchasedBy)} bought ${item.name}`);
  }
  for (const receipt of added(before.receipts, after.receipts)) if (receipt.createdBy !== me) news.push(`${name(receipt.createdBy)} scanned a receipt (${fmt(receiptTotal(receipt.items))}). Pick what you had!`);
  for (const expense of added(before.money.expenses, after.money.expenses)) if (expense.createdBy !== me) news.push(`${name(expense.createdBy)} split "${expense.description}" (${fmt(expense.totalMinor)})`);
  for (const payment of added(before.money.settlements, after.money.settlements)) if (payment.fromMember === me || payment.toMember === me) news.push(`Payment recorded: ${payment.fromMember === me ? 'you' : name(payment.fromMember)} paid ${payment.toMember === me ? 'you' : name(payment.toMember)} ${fmt(payment.amountMinor)}`);
  for (const fund of after.money.contributions) {
    const old = before.money.contributions.find(f => f.id === fund.id);
    if (!old) { if (fund.createdBy !== me) news.push(`${name(fund.createdBy)} started ${fund.title} (goal ${fmt(fund.targetMinor)})`); }
    else if (!old.closedAt && fund.closedAt) news.push(`${fund.title} has ended`);
    for (const entry of added(old?.entries ?? [], fund.entries)) if (entry.memberId !== me) news.push(`${name(entry.memberId)} added ${fmt(entry.amountMinor)} to ${fund.title}`);
    if (old && old.contributedMinor < old.targetMinor && fund.contributedMinor >= fund.targetMinor) news.push(`${fund.title} goal reached! Time to party.`);
  }
  return news;
}
