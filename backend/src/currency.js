// Converting an apartment's money when its currency changes.

const MAX_MINOR = 100000000;
// Used only when today's rate cannot be fetched. Approximate, per 1 EUR.
const FALLBACK_PER_EUR = { EUR: 1, CZK: 25, USD: 1.08 };

export function fallbackRate(from, to) {
  return FALLBACK_PER_EUR[to] / FALLBACK_PER_EUR[from];
}

// Today's rate from the European Central Bank (via frankfurter.app). Only the two currency
// codes are sent. Falls back to the built-in rates when the service cannot be reached.
export async function liveRate(from, to) {
  if (from === to) return { rate: 1, source: 'same' };
  try {
    const response = await fetch(`https://api.frankfurter.app/latest?from=${from}&to=${to}`, { signal: AbortSignal.timeout(4000) });
    if (!response.ok) throw new Error(`rate ${response.status}`);
    const body = await response.json();
    const rate = Number(body?.rates?.[to]);
    if (!Number.isFinite(rate) || rate <= 0) throw new Error('rate missing');
    return { rate, source: 'live', date: typeof body.date === 'string' ? body.date : undefined };
  } catch {
    return { rate: fallbackRate(from, to), source: 'fixed' };
  }
}

const scale = (minor, rate) => Math.max(1, Math.round(minor * rate));

// Splits a converted total over the converted shares so they still add up exactly.
export function convertShares(total, shares, rate) {
  const newTotal = scale(total, rate);
  const converted = shares.map(s => ({ ...s, amountMinor: Math.round(s.amountMinor * rate) }));
  let diff = newTotal - converted.reduce((sum, s) => sum + s.amountMinor, 0);
  // Give the rounding difference to the largest shares, one minor unit at a time.
  const order = converted.map((s, i) => i).sort((a, b) => converted[b].amountMinor - converted[a].amountMinor);
  for (let k = 0; diff !== 0 && order.length; k = (k + 1) % order.length) {
    const s = converted[order[k]];
    if (diff > 0) { s.amountMinor += 1; diff -= 1; }
    else if (s.amountMinor > 0) { s.amountMinor -= 1; diff += 1; }
  }
  return { total: newTotal, shares: converted };
}

// Converts every recorded amount of one apartment, inside the caller's transaction.
export async function convertApartmentMoney(client, apartmentId, rate, fail) {
  const { rows: [{ largest }] } = await client.query(`SELECT GREATEST(
      (SELECT COALESCE(MAX(total_minor),0) FROM expenses WHERE apartment_id=$1),
      (SELECT COALESCE(MAX(amount_minor),0) FROM settlements WHERE apartment_id=$1),
      (SELECT COALESCE(MAX(target_minor),0) FROM contributions WHERE apartment_id=$1),
      (SELECT COALESCE(MAX(e.amount_minor),0) FROM contribution_entries e JOIN contributions c ON c.id=e.contribution_id WHERE c.apartment_id=$1),
      (SELECT COALESCE(MAX(i.amount_minor),0) FROM receipt_items i JOIN receipts r ON r.id=i.receipt_id WHERE r.apartment_id=$1),
      (SELECT COALESCE(MAX(p.amount_minor),0) FROM personal_expenses p JOIN members m ON m.id=p.member_id WHERE m.apartment_id=$1)
    )::bigint AS largest`, [apartmentId]);
  if (Math.round(Number(largest) * rate) > MAX_MINOR) fail(400, 'Some amounts would be over 1,000,000 in the new currency, so they cannot be converted.');

  const { rows: expenses } = await client.query('SELECT id,total_minor FROM expenses WHERE apartment_id=$1', [apartmentId]);
  for (const expense of expenses) {
    const { rows: shares } = await client.query('SELECT member_id,amount_minor FROM expense_shares WHERE expense_id=$1', [expense.id]);
    const result = convertShares(expense.total_minor, shares.map(s => ({ memberId: s.member_id, amountMinor: s.amount_minor })), rate);
    await client.query('UPDATE expenses SET total_minor=$1 WHERE id=$2', [result.total, expense.id]);
    for (const s of result.shares) await client.query('UPDATE expense_shares SET amount_minor=$1 WHERE expense_id=$2 AND member_id=$3', [s.amountMinor, expense.id, s.memberId]);
  }
  const each = 'GREATEST(1, ROUND(%s * $1::numeric))::integer';
  await client.query(`UPDATE settlements SET amount_minor=${each.replace('%s', 'amount_minor')} WHERE apartment_id=$2`, [rate, apartmentId]);
  await client.query(`UPDATE contributions SET target_minor=${each.replace('%s', 'target_minor')} WHERE apartment_id=$2`, [rate, apartmentId]);
  await client.query(`UPDATE contribution_entries SET amount_minor=${each.replace('%s', 'amount_minor')} WHERE contribution_id IN (SELECT id FROM contributions WHERE apartment_id=$2)`, [rate, apartmentId]);
  await client.query(`UPDATE receipt_items SET amount_minor=${each.replace('%s', 'amount_minor')} WHERE receipt_id IN (SELECT id FROM receipts WHERE apartment_id=$2)`, [rate, apartmentId]);
  await client.query(`UPDATE personal_expenses SET amount_minor=${each.replace('%s', 'amount_minor')} WHERE member_id IN (SELECT id FROM members WHERE apartment_id=$2)`, [rate, apartmentId]);
  return { expenses: expenses.length };
}
