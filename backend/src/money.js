export const MAX_MINOR = 100000000;

export function equalShares(total, memberIds) {
  const ids = [...memberIds].sort();
  if (!Number.isSafeInteger(total) || total < 1 || !ids.length || new Set(ids).size !== ids.length) {
    throw new Error('Invalid equal split.');
  }
  const each = Math.floor(total / ids.length);
  const remainder = total % ids.length;
  return ids.map((memberId, i) => ({ memberId, amountMinor: each + (i < remainder ? 1 : 0) }));
}

// Match creditors and debtors deterministically. These are simplified household
// balances, rather than one payment per original shopping bill.
export function balanceTransfers(balances) {
  const owed = balances.filter(b => b.balanceMinor > 0).map(b => ({ ...b }));
  const owe = balances.filter(b => b.balanceMinor < 0).map(b => ({ ...b }));
  const transfers = [];
  for (const debtor of owe) {
    for (const creditor of owed) {
      const amountMinor = Math.min(-debtor.balanceMinor, creditor.balanceMinor);
      if (amountMinor > 0) {
        transfers.push({ fromMember: debtor.memberId, toMember: creditor.memberId, amountMinor });
        debtor.balanceMinor += amountMinor;
        creditor.balanceMinor -= amountMinor;
      }
    }
  }
  return transfers;
}
