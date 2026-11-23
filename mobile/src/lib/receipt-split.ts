export function equalReceiptShares(total: number, memberIds: string[]) {
  const ids = [...new Set(memberIds)].sort();
  if (!Number.isSafeInteger(total) || total < 1 || total > 100000000 || !ids.length) return [];
  return ids.map((memberId,index) => ({memberId,amountMinor:Math.floor(total/ids.length)+(index<total%ids.length?1:0)}));
}

export type ReceiptDiscount = {
  name: string;
  amountMinor: number;
};

export type ReceiptSplitInput = {
  description: string;
  paidBy: string;
  memberIds: string[];
  items: { name: string; amountMinor: number }[];
  discounts?: ReceiptDiscount[];
  printedTotalMinor: number | null;
};

export function calculateReceiptTotal(
  items: { amountMinor: number }[],
  discounts: ReceiptDiscount[] = []
) {
  const subtotal = items.reduce(
    (sum, item) => sum + item.amountMinor,
    0
  );

  const discountTotal = discounts.reduce(
    (sum, discount) => sum + discount.amountMinor,
    0
  );

  return {
    subtotal,
    discountTotal,
    total: subtotal - discountTotal
  };
}

// Only explicit participants receive a share. A readable, matching printed total
// is required before an AI read can save an expense without a review step.
export function receiptSplitPayload(input: ReceiptSplitInput, householdMemberIds: string[], automatic = false) {
  if (!input.memberIds.length || new Set(input.memberIds).size !== input.memberIds.length || input.memberIds.some(id => !householdMemberIds.includes(id))) {
    throw Error('Select the roommates sharing this receipt.');
  }
  if (!householdMemberIds.includes(input.paidBy)) throw Error('Choose who paid for this receipt.');
  if (!input.description.trim() || input.description.trim().length > 120) throw Error('Enter a receipt name.');
  if (!input.items.length || input.items.length > 100 || input.items.some(item => !item.name.trim() || item.name.trim().length > 120 || !Number.isSafeInteger(item.amountMinor) || item.amountMinor < 1)) {
    throw Error('Check the item names and prices before splitting.');
  }
const discounts = input.discounts ?? [];

if (
  discounts.length > 100 ||
  discounts.some(
    discount =>
      !discount.name.trim() ||
      discount.name.trim().length > 120 ||
      !Number.isSafeInteger(discount.amountMinor) ||
      discount.amountMinor < 1
  )
) {
  throw Error('Check the receipt discounts before splitting.');
}

const { subtotal, discountTotal, total } =
  calculateReceiptTotal(input.items, discounts);

if (
  !Number.isSafeInteger(subtotal) ||
  !Number.isSafeInteger(discountTotal) ||
  discountTotal > subtotal
) {
  throw Error('Invalid receipt discounts.');
}
  if (!Number.isSafeInteger(total) || total < 1 || total > 100000000) throw Error('Check the receipt total before splitting.');
  if (automatic && input.printedTotalMinor === null) throw Error('AI could not read the printed total. Check the items and total below, then save the split.');
  if (input.printedTotalMinor !== null && input.printedTotalMinor !== total) throw Error('The items do not match the printed total. Check missing items, discounts and prices below before saving.');
return {
  ...input,
  description: input.description.trim(),
  items: input.items.map(item => ({
    ...item,
    name: item.name.trim()
  })),
  discounts: discounts.map(discount => ({
    ...discount,
    name: discount.name.trim()
  })),
  automatic
};
}
