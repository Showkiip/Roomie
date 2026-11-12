// Creates a demo apartment with 5 roommates, rotating weekly chores, shopping
// items and a split receipt, through the normal API (works with any database).
// Usage: start the API, then `npm run seed` (from backend/ or the Roomie root).
import { randomUUID } from 'node:crypto';

const api = (process.argv[2] || process.env.ROOMIE_API_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/$/, '');
const names = ['Ali', 'Sara', 'Ahmed', 'Maria', 'John'];
const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Prague' }).format(new Date());

async function call(path, body, token, method = 'POST') {
  const response = await fetch(`${api}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = response.status === 204 ? null : await response.json();
  if (!response.ok) throw Error(`${method} ${path} failed (${response.status}): ${data?.error ?? 'unknown error'}`);
  return data;
}

try { await call('/health/database', undefined, undefined, 'GET'); }
catch { console.error(`Roomie API is not reachable at ${api}. Start it first (npm start), or pass the URL: npm run seed -- http://localhost:3001`); process.exit(1); }

const owner = await call('/apartments', { apartmentName: 'Demo Flat', displayName: names[0], currency: 'EUR' });
const people = [owner];
for (const displayName of names.slice(1)) people.push(await call('/apartments/join', { inviteCode: owner.apartment.inviteCode, displayName }));
const ids = people.map(p => p.member.id);
const ownerToken = owner.token;

// Weekly rotation: each chore starts with a different roommate and moves on every week.
await call('/chores/batch', {
  requestId: randomUUID(), titles: ['Kitchen', 'Bathroom', 'Living room', 'Trash', 'Floors'],
  dueDate: today, intervalDays: 7, assignmentMode: 'rotate', rotationMemberIds: ids, chorePoints: [3, 3, 2, 1, 2],
}, ownerToken);

const shopping = [
  ['Toilet paper', '2 packs', 'high', 1], ['Milk', '2 l', 'high', 2], ['Dish soap', '1', 'normal', 3],
  ['Rice', '5 kg', 'normal', 0], ['Bin bags', '1 roll', 'low', 4], ['Coffee', '500 g', 'normal', 3],
];
for (const [name, quantity, priority, by] of shopping) await call('/shopping', { name, quantity, priority }, people[by].token);

await call('/receipts/quick-split', {
  requestId: randomUUID(), description: 'Lidl weekly groceries', paidBy: ids[1], memberIds: ids,
  items: [{ name: 'Vegetables', amountMinor: 1250 }, { name: 'Chicken', amountMinor: 899 }, { name: 'Bread ×2', amountMinor: 398 }, { name: 'Cleaning spray', amountMinor: 453 }],
  printedTotalMinor: 3000,
}, people[1].token);

console.log(`\nDemo apartment "${owner.apartment.name}" created with ${people.length} roommates.`);
console.log(`Invite code: ${owner.apartment.inviteCode}\n`);
console.log('Open the app as any roommate: Welcome screen → Recover my existing profile → paste the key.');
console.log('(Each key works once; afterwards create a new one in Apartment.)\n');
for (const person of people) {
  const { recoveryKey } = await call('/identity/recovery', {}, person.token);
  console.log(`  ${person.member.displayName.padEnd(6)} ${recoveryKey}`);
}
console.log('');
