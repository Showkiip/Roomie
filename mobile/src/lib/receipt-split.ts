export function equalReceiptShares(total: number, memberIds: string[]) {
  const ids = [...new Set(memberIds)].sort();
  if (!Number.isSafeInteger(total) || total < 1 || total > 100000000 || !ids.length) return [];
  return ids.map((memberId,index) => ({memberId,amountMinor:Math.floor(total/ids.length)+(index<total%ids.length?1:0)}));
}
