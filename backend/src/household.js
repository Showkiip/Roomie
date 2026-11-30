import { createHash, randomUUID } from 'node:crypto';
import { balanceTransfers, equalShares, MAX_MINOR } from './money.js';
import { readHouseholdReceipt, receiptProvider } from './receipt-service.js';
import { registerChores } from './chores.js';
import { registerMoneyReports } from './money-reports.js';

export function registerHousehold(app, pool, { authenticate, HttpError, textField, transaction, rateLimiter, receiptReader = readHouseholdReceipt, chorePlanner, today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Prague' }).format(new Date()) }) {
  const fail = (status, message) => { throw new HttpError(status, message); };
  const uuid = value => {
    if (typeof value !== 'string' || !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(value)) fail(400, 'Invalid record.');
    return value;
  };
  const amount = value => {
    if (!Number.isSafeInteger(value) || value < 1 || value > MAX_MINOR) fail(400, 'Enter a positive amount of at most 1,000,000.');
    return value;
  };
  const date = value => {
    if (value == null || value === '') return null;
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000-') || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) fail(400, 'Enter a valid date as YYYY-MM-DD.');
    return value;
  };
  async function member(client, apartmentId, id) {
    uuid(id);
    if (!(await client.query('SELECT 1 FROM members WHERE id = $1 AND apartment_id = $2 AND removed_at IS NULL', [id, apartmentId])).rowCount) fail(400, 'Choose a roommate from your apartment.');
    return id;
  }
  async function participants(client, apartmentId, ids) {
    if (!Array.isArray(ids) || !ids.length || ids.length > 100 || new Set(ids).size !== ids.length) fail(400, 'Choose at least one roommate, without duplicates.');
    for (const id of ids) await member(client, apartmentId, id);
    return ids;
  }
  // Serialize a household's financial writes, then persist the result in the same
  // transaction as the entry. The UI keeps its key when a request times out.
  async function financial(req, res, work, status = 201) {
    const requestId = uuid(req.body?.requestId);
    const hash = createHash('sha256').update(JSON.stringify({ path: req.path, body: req.body })).digest('hex');
    const result = await transaction(pool, async client => {
      await client.query('SELECT id FROM apartments WHERE id = $1 FOR UPDATE', [req.session.apartment.id]);
      const { rows: [saved] } = await client.query('SELECT * FROM financial_requests WHERE member_id = $1 AND request_id = $2', [req.session.member.id, requestId]);
      if (saved) {
        if (saved.payload_hash !== hash) fail(409, 'This request already saved different information. Refresh and start again.');
        return { status: saved.status, body: saved.response };
      }
      const body = await work(client);
      await client.query('INSERT INTO financial_requests VALUES ($1, $2, $3, $4, $5)', [req.session.member.id, requestId, hash, status, JSON.stringify(body)]);
      return { status, body };
    });
    res.status(result.status).json(result.body);
  }
  registerChores(app, pool, { authenticate, fail, uuid, date, participants, member, financial, textField, transaction, today, rateLimiter, chorePlanner });

  registerMoneyReports(app,pool,{authenticate,HttpError,today});

  async function balances(client, apartmentId) {
    const { rows } = await client.query(`
      SELECT m.id AS "memberId", m.display_name AS "displayName", COALESCE(sum(entries.amount),0)::bigint AS balance
      FROM members m LEFT JOIN (
        SELECT paid_by AS member_id, total_minor::bigint AS amount FROM expenses WHERE apartment_id=$1 AND voided_at IS NULL
        UNION ALL SELECT s.member_id, -s.amount_minor::bigint FROM expense_shares s JOIN expenses e ON e.id=s.expense_id WHERE e.apartment_id=$1 AND e.voided_at IS NULL
        UNION ALL SELECT from_member, amount_minor::bigint FROM settlements WHERE apartment_id=$1 AND voided_at IS NULL
        UNION ALL SELECT to_member, -amount_minor::bigint FROM settlements WHERE apartment_id=$1 AND voided_at IS NULL
      ) entries ON entries.member_id=m.id WHERE m.apartment_id=$1 GROUP BY m.id ORDER BY m.created_at, m.id`, [apartmentId]);
    return rows.map(({ balance, ...row }) => ({ ...row, balanceMinor: Number(balance) }));
  }
  async function addExpense(client, req, description, totalMinor, paidBy, shares) {
    const id = randomUUID();
    await client.query('INSERT INTO expenses (id,apartment_id,description,total_minor,paid_by,created_by) VALUES ($1,$2,$3,$4,$5,$6)', [id, req.session.apartment.id, description, totalMinor, paidBy, req.session.member.id]);
    for (const share of shares) await client.query('INSERT INTO expense_shares VALUES ($1,$2,$3)', [id, share.memberId, share.amountMinor]);
    return id;
  }
  app.get('/money', authenticate, async (req, res) => {
    const apartmentId = req.session.apartment.id;
    // A snapshot prevents a newly posted expense being shown without its balance.
    const result = await transaction(pool, async client => {
      await client.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
      const people = await balances(client, apartmentId);
      const expenses = await client.query(`SELECT e.id,e.description,e.total_minor AS "totalMinor",e.paid_by AS "paidBy",e.created_by AS "createdBy",e.created_at AS "createdAt",e.voided_at AS "voidedAt",e.voided_by AS "voidedBy",e.correction_reason AS "correctionReason",
        (SELECT json_agg(json_build_object('memberId',s.member_id,'amountMinor',s.amount_minor)) FROM expense_shares s WHERE s.expense_id=e.id) AS shares,
        COALESCE((SELECT json_agg(json_build_object('name',i.name,'amountMinor',i.amount_minor) ORDER BY i.position)
          FROM receipts r JOIN receipt_items i ON i.receipt_id=r.id WHERE r.expense_id=e.id),'[]') AS "receiptItems"
        FROM expenses e WHERE apartment_id=$1 ORDER BY created_at DESC LIMIT 100`, [apartmentId]);
      const funds = await client.query(`SELECT c.id,c.title,c.target_minor AS "targetMinor", c.created_by AS "createdBy", c.closed_at AS "closedAt",
        COALESCE((SELECT sum(amount_minor) FROM contribution_entries WHERE contribution_id=c.id AND voided_at IS NULL),0)::bigint AS contributed,
        COALESCE((SELECT json_agg(json_build_object('id',e.id,'memberId',e.member_id,'amountMinor',e.amount_minor,'voidedAt',e.voided_at,'correctionReason',e.correction_reason) ORDER BY e.created_at) FROM contribution_entries e WHERE e.contribution_id=c.id),'[]') AS entries
        FROM contributions c WHERE apartment_id=$1 ORDER BY created_at DESC`, [apartmentId]);
      const settlements = await client.query('SELECT id,from_member AS "fromMember",to_member AS "toMember",amount_minor AS "amountMinor",created_at AS "createdAt",voided_at AS "voidedAt",voided_by AS "voidedBy",correction_reason AS "correctionReason" FROM settlements WHERE apartment_id=$1 ORDER BY created_at DESC LIMIT 100', [apartmentId]);
      return { balances: people, transfers: balanceTransfers(people), expenses: expenses.rows, settlements: settlements.rows, contributions: funds.rows.map(({ contributed, ...fund }) => ({ ...fund, contributedMinor: Number(contributed) })) };
    });
    res.json(result);
  });
  app.post('/expenses', authenticate, async (req, res) => financial(req, res, async client => {
    const description = textField(req.body, 'description', 'Expense name', 120);
    const totalMinor = amount(req.body.totalMinor);
    const paidBy = await member(client, req.session.apartment.id, req.body.paidBy);
    let shares;
    if (req.body.mode === 'equal') {
      shares = equalShares(totalMinor, await participants(client, req.session.apartment.id, req.body.memberIds));
    } else if (req.body.mode === 'custom') {
      if (!Array.isArray(req.body.shares)) fail(400, 'Add each roommate’s share.');
      await participants(client, req.session.apartment.id, req.body.shares.map(s => s?.memberId));
      shares = req.body.shares;
      if (shares.some(s => !Number.isSafeInteger(s.amountMinor) || s.amountMinor < 0 || s.amountMinor > MAX_MINOR) || shares.reduce((sum, s) => sum + s.amountMinor, 0) !== totalMinor) fail(400, 'The shares must add up to the expense total.');
    } else fail(400, 'Choose equal or custom splitting.');
    return { expenseId: await addExpense(client, req, description, totalMinor, paidBy, shares) };
  }));
  app.post('/settlements', authenticate, async (req, res) => financial(req, res, async client => {
    // Either the payer records a payment, or the roommate receiving it confirms it.
    const me = req.session.member.id;
    const fromMember = req.body.fromMember === undefined ? me : await member(client, req.session.apartment.id, req.body.fromMember);
    const toMember = await member(client, req.session.apartment.id, req.body.toMember);
    if (fromMember !== me && toMember !== me) fail(403, 'You can only record payments you made or received.');
    const amountMinor = amount(req.body.amountMinor);
    const transfers = balanceTransfers(await balances(client, req.session.apartment.id));
    const debt = transfers.find(t => t.fromMember === fromMember && t.toMember === toMember);
    if (!debt || amountMinor > debt.amountMinor) fail(400, 'This amount is above your current balance. Refresh Money first.');
    const id = randomUUID();
    await client.query('INSERT INTO settlements (id,apartment_id,from_member,to_member,amount_minor) VALUES ($1,$2,$3,$4,$5)', [id, req.session.apartment.id, fromMember, toMember, amountMinor]);
    return { settlementId: id };
  }));
  app.post('/contributions', authenticate, async (req, res) => financial(req, res, async client => {
    const id = randomUUID();
    await client.query('INSERT INTO contributions (id,apartment_id,title,target_minor,created_by) VALUES ($1,$2,$3,$4,$5)', [id, req.session.apartment.id, textField(req.body, 'title', 'Fund name', 120), amount(req.body.targetMinor), req.session.member.id]);
    return { contributionId: id };
  }));
  async function openFund(client, req) {
    const { rows: [fund] } = await client.query('SELECT * FROM contributions WHERE id=$1 AND apartment_id=$2 FOR UPDATE', [uuid(req.params.id), req.session.apartment.id]);
    if (!fund) fail(404, 'This shared fund is no longer available.');
    if (fund.closed_at) fail(409, 'This shared fund has ended.');
    return fund;
  }
  // Any roommate can adjust the goal or end a collection; contributions stay recorded.
  app.patch('/contributions/:id', authenticate, async (req, res) => {
    const targetMinor = amount(req.body?.targetMinor);
    await transaction(pool, async client => {
      const fund = await openFund(client, req);
      await client.query('UPDATE contributions SET target_minor=$1 WHERE id=$2', [targetMinor, fund.id]);
    });
    res.json({ saved: true });
  });
  app.post('/contributions/:id/close', authenticate, async (req, res) => {
    await transaction(pool, async client => {
      const fund = await openFund(client, req);
      await client.query('UPDATE contributions SET closed_at=now() WHERE id=$1', [fund.id]);
    });
    res.json({ saved: true });
  });
  app.post('/contributions/:id/entries', authenticate, async (req, res) => financial(req, res, async client => {
    const fundId = (await openFund(client, req)).id;
    const id = randomUUID();
    await client.query('INSERT INTO contribution_entries (id,contribution_id,member_id,amount_minor) VALUES ($1,$2,$3,$4)', [id, fundId, req.session.member.id, amount(req.body.amountMinor)]);
    return { entryId: id };
  }));
  for (const [path,table,owner] of [['expenses','expenses','created_by'],['settlements','settlements','from_member'],['contribution-entries','contribution_entries','member_id']]) {
    app.post(`/${path}/:id/void`,authenticate,async (req,res) => financial(req,res,async client => {
      const reason = textField(req.body,'reason','Reason for correction',160);
      const id = uuid(req.params.id);
      const query = table === 'contribution_entries'
        ? 'SELECT e.* FROM contribution_entries e JOIN contributions c ON c.id=e.contribution_id WHERE e.id=$1 AND c.apartment_id=$2 FOR UPDATE OF e'
        : `SELECT * FROM ${table} WHERE id=$1 AND apartment_id=$2 FOR UPDATE`;
      const { rows:[entry] } = await client.query(query,[id,req.session.apartment.id]);
      if (!entry) fail(404,'This entry is no longer available.');
      if (entry[owner] !== req.session.member.id) fail(403,'Only the roommate who recorded this entry can undo it.');
      if (!entry.voided_at) await client.query(`UPDATE ${table} SET voided_at=now(),voided_by=$1,correction_reason=$2 WHERE id=$3`,[req.session.member.id,reason,id]);
      return { correctedId:id };
    },200));
  }

  function receiptItems(value) {
    if (!Array.isArray(value) || !value.length || value.length > 100) fail(400, 'Add between 1 and 100 receipt items.');
    const items = value.map(item => ({ name: textField(item, 'name', 'Item name', 120), amountMinor: amount(item.amountMinor) }));
    amount(items.reduce((sum, item) => sum + item.amountMinor, 0));
    return items;
  }
  function allocateReceiptDiscount(items, discountTotal) {
  if (discountTotal === 0) return items;

  const subtotal = items.reduce(
    (sum, item) => sum + item.amountMinor,
    0
  );

  const total = subtotal - discountTotal;

  if (total < items.length) {
    fail(400, 'Discount is too large to preserve positive item prices.');
  }

  const allocations = items.map((item, index) => {
    const numerator =
      BigInt(item.amountMinor) * BigInt(discountTotal);

    return {
      index,
      discount: Number(numerator / BigInt(subtotal)),
      remainder: numerator % BigInt(subtotal)
    };
  });

  let remaining = discountTotal - allocations.reduce(
    (sum, item) => sum + item.discount,
    0
  );

  const ranked = [...allocations].sort((a, b) => {
    if (a.remainder === b.remainder) {
      return a.index - b.index;
    }

    return a.remainder > b.remainder ? -1 : 1;
  });

  for (const allocation of ranked) {
    if (remaining === 0) break;

    allocation.discount++;
    remaining--;
  }

  const adjustedItems = items.map((item, index) => ({
    ...item,
    amountMinor: item.amountMinor - allocations[index].discount
  }));

  if (adjustedItems.some(item => item.amountMinor < 1)) {
    fail(400, 'A discounted item has a zero price. Review the receipt.');
  }

  return receiptItems(adjustedItems);
}
  const scanningEnabled = () => receiptReader !== readHouseholdReceipt || !!receiptProvider();
  app.get('/receipts/capabilities', authenticate, (_req, res) => res.json({ scanningEnabled: scanningEnabled(), provider: receiptReader !== readHouseholdReceipt ? 'custom' : receiptProvider() }));
  // Save exact shares for the explicitly selected participants as one retry-safe
  // transaction. Automatic saves require a readable, matching printed total.
  app.post('/receipts/quick-split', authenticate, async (req,res) => financial(req,res,async client => {
    const description=textField(req.body,'description','Receipt name',120);
    const paidBy=await member(client,req.session.apartment.id,req.body.paidBy);
    const ids=await participants(client,req.session.apartment.id,req.body.memberIds);
    const items = receiptItems(req.body.items);

const discounts = req.body.discounts ?? [];

if (!Array.isArray(discounts) || discounts.length > 100) {
  fail(400, 'Invalid receipt discounts.');
}

for (const discount of discounts) {
  if (
    !discount ||
    typeof discount.name !== 'string' ||
    !discount.name.trim() ||
    discount.name.trim().length > 120 ||
    !Number.isSafeInteger(discount.amountMinor) ||
    discount.amountMinor < 1
  ) {
    fail(400, 'Invalid receipt discount.');
  }
}

const subtotal = items.reduce(
  (sum, item) => sum + item.amountMinor,
  0
);

const discountTotal = discounts.reduce(
  (sum, discount) => sum + discount.amountMinor,
  0
);

const total = subtotal - discountTotal;

if (
  !Number.isSafeInteger(subtotal) ||
  !Number.isSafeInteger(discountTotal) ||
  !Number.isSafeInteger(total) ||
  total < 1 ||
  total > 100000000
) {
  fail(400, 'Invalid receipt total after discounts.');
}
    if(req.body.automatic===true && req.body.printedTotalMinor==null)fail(400,'Automatic splitting needs a readable printed total. Review the receipt before saving.');
    if(req.body.printedTotalMinor != null && amount(req.body.printedTotalMinor)!==total)fail(400,'The items do not match the receipt total. Review the prices before saving.');
    const adjustedItems = allocateReceiptDiscount(
  items,
  discountTotal
);

const adjustedTotal = adjustedItems.reduce(
  (sum, item) => sum + item.amountMinor,
  0
);

if (adjustedTotal !== total) {
  fail(400, 'Discount allocation does not match receipt total.');
}
    const shares=equalShares(total,ids);
    const expenseId=await addExpense(client,req,description,total,paidBy,shares);
    const receiptId=randomUUID();
    await client.query('INSERT INTO receipts (id,apartment_id,description,paid_by,created_by,expense_id) VALUES ($1,$2,$3,$4,$5,$6)',[receiptId,req.session.apartment.id,description,paidBy,req.session.member.id,expenseId]);
for (let index = 0; index < adjustedItems.length; index++) {
  await client.query(
    `INSERT INTO receipt_items
      (id, receipt_id, name, amount_minor, position)
     VALUES ($1, $2, $3, $4, $5)`,
    [
      randomUUID(),
      receiptId,
      adjustedItems[index].name,
      adjustedItems[index].amountMinor,
      index
    ]
  );
}
    return {expenseId,receiptId,totalMinor:total,shares};
  }));
  const scanName = (value, fallback) => typeof value === 'string' && value.trim() ? value.trim().slice(0, 120) : fallback;
  const scanMinor = value => typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : 0;
  function cleanScan(result) {
    const lines = Array.isArray(result?.items) ? result.items.slice(0, 100) : [];
    const items = [], discounts = [];
    for (const line of lines) {
      const value = scanMinor(line?.amountMinor);
      if (value > 0 && value <= MAX_MINOR) items.push({ name: scanName(line.name, 'Item'), amountMinor: value });
      else if (value < 0 && -value <= MAX_MINOR) discounts.push({ name: scanName(line?.name, 'Discount'), amountMinor: -value });
    }
    for (const discount of Array.isArray(result?.discounts) ? result.discounts.slice(0, 100) : []) {
      const value = Math.abs(scanMinor(discount?.amountMinor));
      if (value > 0 && value <= MAX_MINOR) discounts.push({ name: scanName(discount.name, 'Discount'), amountMinor: value });
    }
    if (!items.length) fail(422, 'No prices could be read on this receipt. Try a clearer photo or enter items manually.');
    if (items.reduce((sum, item) => sum + item.amountMinor, 0) > MAX_MINOR) fail(400, 'This receipt is over 1,000,000. Enter it manually.');
    return { items, discounts };
  }
  app.post('/receipts/scan', authenticate, rateLimiter(10, 10 * 60 * 1000), async (req, res) => {
    if (!scanningEnabled()) fail(503, 'Receipt scanning is not connected yet. You can enter items manually.');
    const image = req.body?.image;
    if (typeof image !== 'string' || image.length > 5500000 || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(image)) fail(400, 'Use a JPEG, PNG or WebP receipt photo under 4 MB.');
    let result;
    try { result = await receiptReader(image, req.session.apartment.currency); }
    catch { fail(502, 'The receipt could not be read. Try a clearer photo or enter items manually.'); }
    // The AI reads real receipts, which have minus lines (discounts, bottle deposits returned),
    // free items at 0 and smudged prices. One odd line must not reject the whole scan:
    // minus lines become discounts and zero or unreadable lines are left out. Roommates
    // still review every line, and saving checks the amounts strictly.
    const { items, discounts } = cleanScan(result);
    if (result.currency && result.currency !== req.session.apartment.currency) fail(400, `This receipt is in ${result.currency}. Your apartment uses ${req.session.apartment.currency}; enter converted prices manually.`);
    const totalMinor = Number.isSafeInteger(result.totalMinor) && result.totalMinor >= 1 && result.totalMinor <= MAX_MINOR ? result.totalMinor : null;
    const store = typeof result.store === 'string' ? result.store.trim().slice(0, 120) : '';
    res.json({
  items,
  discounts,
  totalMinor,
  currency: req.session.apartment.currency,
  ...(store ? { store } : {})
});
  });
  app.get('/receipts', authenticate, async (req, res) => {
    const { rows } = await pool.query(`SELECT r.id,r.description,r.paid_by AS "paidBy",r.created_by AS "createdBy",r.expense_id AS "expenseId",r.created_at AS "createdAt",
      COALESCE((SELECT json_agg(json_build_object('id',i.id,'name',i.name,'amountMinor',i.amount_minor,'memberIds',COALESCE((SELECT json_agg(member_id ORDER BY member_id) FROM receipt_claims WHERE item_id=i.id),'[]')) ORDER BY i.position) FROM receipt_items i WHERE i.receipt_id=r.id),'[]') AS items
      FROM receipts r WHERE apartment_id=$1 AND expense_id IS NULL ORDER BY created_at DESC`, [req.session.apartment.id]);
    res.json({ receipts: rows });
  });
  app.post('/receipts', authenticate, async (req, res) => financial(req, res, async client => {
    const description = textField(req.body, 'description', 'Receipt name', 120);
    const paidBy = await member(client, req.session.apartment.id, req.body.paidBy);
    const items = receiptItems(req.body.items);
    const id = randomUUID();
    await client.query('INSERT INTO receipts (id,apartment_id,description,paid_by,created_by) VALUES ($1,$2,$3,$4,$5)', [id, req.session.apartment.id, description, paidBy, req.session.member.id]);
    for (let i = 0; i < items.length; i++) await client.query('INSERT INTO receipt_items VALUES ($1,$2,$3,$4,$5)', [randomUUID(), id, items[i].name, items[i].amountMinor, i]);
    return { receiptId: id };
  }));
  async function lockedReceipt(client, req) {
    const { rows: [row] } = await client.query('SELECT * FROM receipts WHERE id=$1 AND apartment_id=$2 FOR UPDATE', [uuid(req.params.id), req.session.apartment.id]);
    if (!row) fail(404, 'This receipt is no longer available.');
    if (row.expense_id) fail(409, 'This receipt has already been split. Refresh Money.');
    return row;
  }
  app.patch('/receipts/:id/items/:itemId', authenticate, async (req, res) => {
    if (typeof req.body?.claimed !== 'boolean') fail(400, 'Choose whether this item is yours.');
    await transaction(pool, async client => {
      await lockedReceipt(client, req);
      const itemId = uuid(req.params.itemId);
      if (!(await client.query('SELECT 1 FROM receipt_items WHERE id=$1 AND receipt_id=$2', [itemId, req.params.id])).rowCount) fail(404, 'Receipt item not found.');
      if (req.body.claimed) await client.query('INSERT INTO receipt_claims VALUES ($1,$2) ON CONFLICT DO NOTHING', [itemId, req.session.member.id]);
      else await client.query('DELETE FROM receipt_claims WHERE item_id=$1 AND member_id=$2', [itemId, req.session.member.id]);
    });
    res.json({ saved: true });
  });
  app.post('/receipts/:id/finalize', authenticate, async (req, res) => financial(req, res, async client => {
    const receipt = await lockedReceipt(client, req);
    if (receipt.created_by !== req.session.member.id) fail(403, 'The roommate who added this receipt can finish the split.');
    const { rows: items } = await client.query('SELECT * FROM receipt_items WHERE receipt_id=$1 ORDER BY position', [receipt.id]);
    const totalMinor = items.reduce((sum, item) => sum + item.amount_minor, 0);
    let shares;
    if (req.body.mode === 'equal') shares = equalShares(totalMinor, await participants(client, req.session.apartment.id, req.body.memberIds));
    else if (req.body.mode === 'items') {
      const amounts = new Map();
      for (const item of items) {
        const { rows } = await client.query('SELECT member_id FROM receipt_claims WHERE item_id=$1 ORDER BY member_id', [item.id]);
        if (!rows.length) fail(400, 'Every item needs at least one roommate. Ask everyone to tap their dots, or split equally.');
        for (const share of equalShares(item.amount_minor, rows.map(row => row.member_id))) amounts.set(share.memberId, (amounts.get(share.memberId) ?? 0) + share.amountMinor);
      }
      shares = [...amounts].map(([memberId, amountMinor]) => ({ memberId, amountMinor }));
    } else fail(400, 'Choose items or an equal split.');
    const expenseId = await addExpense(client, req, receipt.description, totalMinor, receipt.paid_by, shares);
    await client.query('UPDATE receipts SET expense_id=$1 WHERE id=$2', [expenseId, receipt.id]);
    return { expenseId };
  }));
  app.delete('/receipts/:id', authenticate, async (req, res) => {
    await transaction(pool, async client => {
      const receipt = await lockedReceipt(client, req);
      if (receipt.created_by !== req.session.member.id) fail(403, 'Only the roommate who added this receipt can remove it.');
      await client.query('DELETE FROM receipts WHERE id=$1', [receipt.id]);
    });
    res.status(204).end();
  });
}
