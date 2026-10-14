import { createHash, randomUUID } from 'node:crypto';
import { balanceTransfers, equalShares, MAX_MINOR } from './money.js';
import { readReceipt } from './receipt-reader.js';
import { addDays, recurrenceDates, assignedMembers } from './recurrence.js';

export function registerHousehold(app, pool, { authenticate, HttpError, textField, transaction, rateLimiter, receiptReader = readReceipt, today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Prague' }).format(new Date()) }) {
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
    if (!(await client.query('SELECT 1 FROM members WHERE id = $1 AND apartment_id = $2', [id, apartmentId])).rowCount) fail(400, 'Choose a roommate from your apartment.');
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
  const choreFrom = row => ({ id: row.id, title: row.title, assignedTo: row.assigned_to, dueDate: row.due_date, completed: row.completed, createdBy: row.created_by, createdAt: row.created_at, assignedMemberIds: row.assigned_member_ids, assignmentChangedBy: row.assignment_changed_by, assignmentChangedAt: row.assignment_changed_at, assignmentReason: row.assignment_reason,
    repeat: row.series_id ? { id: row.series_id, intervalDays: row.interval_days, intervalMonths: row.interval_months, assignmentMode: row.assignment_mode, rotationMemberIds: row.rotation_member_ids, active: row.series_active } : null });
  const choreSelect = `SELECT c.*, to_char(c.due_date,'YYYY-MM-DD') AS due_date, s.interval_days, s.interval_months, s.assignment_mode, s.rotation_member_ids, s.active AS series_active
    FROM chores c LEFT JOIN chore_series s ON s.id=c.series_id`;
  async function generateChores(client, apartmentId) {
    const { rows: series } = await client.query(`SELECT *,to_char(start_date,'YYYY-MM-DD') AS start_date,to_char(generated_through,'YYYY-MM-DD') AS generated_through
      FROM chore_series WHERE apartment_id=$1 AND active ORDER BY id FOR UPDATE`, [apartmentId]);
    for (const s of series) {
      const dates = recurrenceDates(s, addDays(s.generated_through, 1), today());
      for (const due of dates) await client.query(`INSERT INTO chores (id,apartment_id,title,assigned_to,due_date,created_by,series_id,assigned_member_ids)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (series_id,due_date) WHERE series_id IS NOT NULL DO NOTHING`, [randomUUID(), apartmentId, s.title, assignedMembers(s, due)[0], due, s.created_by, s.id, assignedMembers(s,due)]);
      if (dates.length) await client.query('UPDATE chore_series SET generated_through=$1 WHERE id=$2', [dates.at(-1), s.id]);
    }
  }
  app.get('/chores', authenticate, async (req, res) => {
    const { rows } = await transaction(pool, async client => {
      await generateChores(client, req.session.apartment.id);
      return client.query(`${choreSelect} WHERE c.apartment_id=$1 ORDER BY c.completed,c.due_date NULLS LAST,c.created_at DESC`, [req.session.apartment.id]);
    });
    res.json({ chores: rows.map(choreFrom) });
  });
  async function createChores(client,req,titles,batch=false) {
    const apartmentId=req.session.apartment.id;
    const due=date(req.body.dueDate);
    const intervalDays=req.body.intervalDays ?? 0;
    const intervalMonths=req.body.intervalMonths ?? 0;
    const mode=req.body.assignmentMode ?? 'rotate';
    if(![0,1,7,14].includes(intervalDays) || ![0,1].includes(intervalMonths) || (intervalMonths && intervalDays) || !['rotate','together'].includes(mode))fail(400,'Choose weekly, every two weeks, monthly or once, with rotating or shared work.');
    const repeating=!!(intervalDays || intervalMonths);
    let selected=[];
    if(req.body.rotationMemberIds!==undefined && (repeating || batch))selected=await participants(client,apartmentId,req.body.rotationMemberIds);
    else if(req.body.assignedMemberIds!==undefined){
      if(!Array.isArray(req.body.assignedMemberIds))fail(400,'Choose valid roommates.');
      if(req.body.assignedMemberIds.length)selected=await participants(client,apartmentId,req.body.assignedMemberIds);
    }
    else if(req.body.assignedTo!=null)selected=[await member(client,apartmentId,req.body.assignedTo)];
    if(batch && !selected.length)fail(400,'Choose at least one roommate.');
    if(repeating && (!due || due<addDays(today(),-365) || due>addDays(today(),365) || !selected.length))fail(400,'Repeating chores need a first date within one year and at least one roommate.');
    const ids=[];
    for(let i=0;i<titles.length;i++){
      const title=titles[i];const offset=mode==='rotate' && selected.length ? i%selected.length : 0;
      const rotation=[...selected.slice(offset),...selected.slice(0,offset)];
      const assignees=(mode==='together' || (!repeating && !batch)) ? rotation : rotation.slice(0,1);
      let seriesId=null;
      if(repeating){
        seriesId=randomUUID();
        await client.query(`INSERT INTO chore_series (id,apartment_id,title,start_date,interval_days,rotation_member_ids,generated_through,created_by,interval_months,assignment_mode)
          VALUES ($1,$2,$3,$4,$5,$6,$4,$7,$8,$9)`,[seriesId,apartmentId,title,due,intervalDays,rotation,req.session.member.id,intervalMonths,mode]);
      }
      const id=randomUUID();ids.push(id);
      await client.query('INSERT INTO chores (id,apartment_id,title,assigned_to,due_date,created_by,series_id,assigned_member_ids) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',[id,apartmentId,title,assignees[0]??null,due,req.session.member.id,seriesId,assignees]);
    }
    await generateChores(client,apartmentId);
    const {rows}=await client.query(`${choreSelect} WHERE c.id=ANY($1::uuid[])`,[ids]);
    const chores=ids.map(id=>choreFrom(rows.find(row=>row.id===id)));
    return batch ? {chores} : {chore:chores[0]};
  }
  app.post('/chores',authenticate,async(req,res)=>{
    const title=textField(req.body,'title','Chore name',120);
    const work=client=>createChores(client,req,[title]);
    if(req.body.requestId!==undefined)return financial(req,res,work);
    res.status(201).json(await transaction(pool,work));
  });
  app.post('/chores/batch',authenticate,async(req,res)=>{
    if(!Array.isArray(req.body?.titles) || !req.body.titles.length || req.body.titles.length>20)fail(400,'Choose between 1 and 20 chores.');
    const titles=req.body.titles.map(title=>textField({title},'title','Chore name',120));
    if(new Set(titles.map(title=>title.toLowerCase())).size!==titles.length)fail(400,'Select each chore only once.');
    return financial(req,res,client=>createChores(client,req,titles,true));
  });
  app.patch('/chores/:id/assignment',authenticate,async(req,res)=>{
    const result=await transaction(pool,async client=>{
      const {rows:[chore]}=await client.query('SELECT * FROM chores WHERE id=$1 AND apartment_id=$2 FOR UPDATE',[uuid(req.params.id),req.session.apartment.id]);
      if(!chore)fail(404,'This chore is no longer available.');
      if(chore.completed)fail(409,'Reopen this chore before switching its roommates.');
      const selected=await participants(client,req.session.apartment.id,req.body?.assignedMemberIds);
      const same=(a,b)=>JSON.stringify([...a].sort())===JSON.stringify([...b].sort());
      if(!Array.isArray(req.body?.expectedAssignedMemberIds) || req.body.expectedAssignedMemberIds.length>100 || new Set(req.body.expectedAssignedMemberIds).size!==req.body.expectedAssignedMemberIds.length)fail(400,'Refresh this chore before switching its roommates.');
      for(const id of req.body.expectedAssignedMemberIds)uuid(id);
      if(!same(chore.assigned_member_ids,selected)){
        if(!same(chore.assigned_member_ids,req.body.expectedAssignedMemberIds))fail(409,'Another roommate already switched this turn. Refresh the chore and try again.');
        const reason=typeof req.body.reason==='string' ? req.body.reason.trim() : 'Roommate unavailable';
        if(!reason || reason.length>160)fail(400,'Add a short reason of up to 160 characters.');
        await client.query('INSERT INTO chore_assignment_changes (id,chore_id,from_member_ids,to_member_ids,changed_by,reason) VALUES ($1,$2,$3,$4,$5,$6)',[randomUUID(),chore.id,chore.assigned_member_ids,selected,req.session.member.id,reason]);
        await client.query('UPDATE chores SET assigned_to=$1,assigned_member_ids=$2,assignment_changed_by=$3,assignment_changed_at=now(),assignment_reason=$4 WHERE id=$5',[selected[0],selected,req.session.member.id,reason,chore.id]);
      }
      const {rows:[updated]}=await client.query(`${choreSelect} WHERE c.id=$1`,[chore.id]);
      return {chore:choreFrom(updated)};
    });
    res.json(result);
  });
  app.patch('/chores/:id', authenticate, async (req, res) => {
    if (typeof req.body?.completed !== 'boolean') fail(400, 'Completed must be true or false.');
    const result = await transaction(pool, async client => {
      const updated = await client.query('UPDATE chores SET completed=$1 WHERE id=$2 AND apartment_id=$3', [req.body.completed, uuid(req.params.id), req.session.apartment.id]);
      if (!updated.rowCount) fail(404, 'This chore is no longer available.');
      return client.query(`${choreSelect} WHERE c.id=$1`, [req.params.id]);
    });
    res.json({ chore: choreFrom(result.rows[0]) });
  });
  app.delete('/chores/:id', authenticate, async (req, res) => {
    const result = await pool.query('DELETE FROM chores WHERE id = $1 AND apartment_id = $2', [uuid(req.params.id), req.session.apartment.id]);
    if (!result.rowCount) fail(404, 'This chore is no longer available.');
    res.status(204).end();
  });
  app.post('/chore-series/:id/stop', authenticate, async (req, res) => {
    const result = await transaction(pool, async client => {
      const { rows: [series] } = await client.query('SELECT * FROM chore_series WHERE id=$1 AND apartment_id=$2 FOR UPDATE', [uuid(req.params.id), req.session.apartment.id]);
      if (!series) fail(404, 'This repeating chore is no longer available.');
      if (series.created_by !== req.session.member.id) fail(403, 'The roommate who created this chore can stop its repeat.');
      await client.query('UPDATE chore_series SET active=false WHERE id=$1', [series.id]);
      await client.query('DELETE FROM chores WHERE series_id=$1 AND due_date > $2 AND NOT completed', [series.id, today()]);
      return { saved: true };
    });
    res.json(result);
  });
  app.get('/reminders', authenticate, async (req, res) => {
    const result = await transaction(pool, async client => {
      await generateChores(client, req.session.apartment.id);
      const end = addDays(today(), 30);
      const { rows: chores } = await client.query(`SELECT id,series_id,title,to_char(due_date,'YYYY-MM-DD') AS due_date FROM chores
        WHERE apartment_id=$1 AND $2=ANY(assigned_member_ids) AND NOT completed AND due_date BETWEEN $3 AND $4`, [req.session.apartment.id,req.session.member.id,today(),end]);
      const reminders = new Map(chores.map(c => {
        const key = c.series_id ? `${c.series_id}:${c.due_date}` : c.id;
        return [key, { key, title: c.title, dueDate: c.due_date }];
      }));
      const { rows: series } = await client.query(`SELECT *,to_char(start_date,'YYYY-MM-DD') AS start_date,to_char(generated_through,'YYYY-MM-DD') AS generated_through FROM chore_series WHERE apartment_id=$1 AND active`, [req.session.apartment.id]);
      for (const s of series) for (const due of recurrenceDates(s, addDays(s.generated_through,1),end,31)) {
        if (due >= today() && assignedMembers(s,due).includes(req.session.member.id)) {
          const key = `${s.id}:${due}`; reminders.set(key,{ key,title:s.title,dueDate:due });
        }
      }
      const { rows: receipts } = await client.query(`SELECT r.id,r.description,r.created_at AS "createdAt" FROM receipts r WHERE r.apartment_id=$1 AND r.expense_id IS NULL
        AND EXISTS (SELECT 1 FROM receipt_items i WHERE i.receipt_id=r.id AND NOT EXISTS (SELECT 1 FROM receipt_claims c WHERE c.item_id=i.id AND c.member_id=$2))`, [req.session.apartment.id,req.session.member.id]);
      return { chores:[...reminders.values()].sort((a,b) => a.dueDate.localeCompare(b.dueDate)), receipts };
    });
    res.json(result);
  });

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
        (SELECT json_agg(json_build_object('memberId',s.member_id,'amountMinor',s.amount_minor)) FROM expense_shares s WHERE s.expense_id=e.id) AS shares
        FROM expenses e WHERE apartment_id=$1 ORDER BY created_at DESC LIMIT 100`, [apartmentId]);
      const funds = await client.query(`SELECT c.id,c.title,c.target_minor AS "targetMinor", c.created_by AS "createdBy",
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
    const fromMember = req.session.member.id;
    const toMember = await member(client, req.session.apartment.id, req.body.toMember);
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
  app.post('/contributions/:id/entries', authenticate, async (req, res) => financial(req, res, async client => {
    const fundId = uuid(req.params.id);
    if (!(await client.query('SELECT 1 FROM contributions WHERE id=$1 AND apartment_id=$2', [fundId, req.session.apartment.id])).rowCount) fail(404, 'This shared fund is no longer available.');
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
  const scanningEnabled = () => receiptReader !== readReceipt || !!process.env.OPENAI_API_KEY;
  app.get('/receipts/capabilities', authenticate, (_req, res) => res.json({ scanningEnabled: scanningEnabled() }));
  app.post('/receipts/scan', authenticate, rateLimiter(10, 10 * 60 * 1000), async (req, res) => {
    if (!scanningEnabled()) fail(503, 'Receipt scanning is not connected yet. You can enter items manually.');
    const image = req.body?.image;
    if (typeof image !== 'string' || image.length > 5500000 || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(image)) fail(400, 'Use a JPEG, PNG or WebP receipt photo under 4 MB.');
    let result;
    try { result = await receiptReader(image, req.session.apartment.currency); }
    catch { fail(502, 'The receipt could not be read. Try a clearer photo or enter items manually.'); }
    const items = receiptItems(result.items);
    if (result.currency && result.currency !== req.session.apartment.currency) fail(400, `This receipt is in ${result.currency}. Your apartment uses ${req.session.apartment.currency}; enter converted prices manually.`);
    const totalMinor = result.totalMinor == null ? null : amount(result.totalMinor);
    res.json({ items, totalMinor, currency: req.session.apartment.currency });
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
