import { randomUUID } from 'node:crypto';
import { addDays, recurrenceDates, assignedMembers, periodIndex } from './recurrence.js';
import { planChores } from './chore-planner.js';
import { distributeChores } from './chore-distribution.js';
import { choreRosterPreview, nextRosterDate, rosterOffset } from './chore-roster.js';

export function registerChores(app, pool, { authenticate, fail, uuid, date, participants, member, financial, textField, transaction, today, rateLimiter, chorePlanner = planChores }) {
  function nextTurn(row) {
    if(!row.series_id || !row.series_active || !row.due_date)return null;
    const series={...row,start_date:row.start_date};
    const [due]=recurrenceDates(series,addDays(row.due_date,1),addDays(row.due_date,366),1);
    return due ? {dueDate:due,assignedMemberIds:assignedMembers(series,due)} : null;
  }
  const choreFrom = row => ({ id: row.id, title: row.title, assignedTo: row.assigned_to, dueDate: row.due_date, completed: row.completed, createdBy: row.created_by, createdAt: row.created_at, assignedMemberIds: row.assigned_member_ids, assignmentChangedBy: row.assignment_changed_by, assignmentChangedAt: row.assignment_changed_at, assignmentReason: row.assignment_reason,
    regularMemberIds: row.regular_member_ids, points:row.points, nextTurn:nextTurn(row), description: row.description, completedBy: row.completed_by, completedAt: row.completed_at, deletedAt: row.deleted_at, version: row.version,
    handover: row.handover_member_ids ? { memberIds: row.handover_member_ids, everyDays: row.handover_days } : null,
    repeat: row.series_id ? { id: row.series_id, title: row.series_title, description: row.series_description, points:row.series_points, intervalDays: row.interval_days, intervalMonths: row.interval_months, assignmentMode: row.assignment_mode, rotationMemberIds: row.rotation_member_ids, active: row.series_active, version: row.series_version, nextDueDate: row.series_active ? nextRosterDate(row, today()) ?? null : null } : null });
  const choreSelect = `SELECT c.*, to_char(c.due_date,'YYYY-MM-DD') AS due_date, to_char(s.start_date,'YYYY-MM-DD') AS start_date, to_char(s.generated_through,'YYYY-MM-DD') AS generated_through, s.rotation_offset, s.interval_days, s.interval_months, s.assignment_mode, s.rotation_member_ids, s.active AS series_active, s.version AS series_version, s.title AS series_title, s.description AS series_description, s.points AS series_points
    FROM chores c LEFT JOIN chore_series s ON s.id=c.series_id`;
  const activitySelect = `SELECT a.id, a.chore_id AS "choreId", c.title AS "choreTitle", a.member_id AS "memberId",
    m.display_name AS "displayName", a.kind, a.message, a.created_at AS "createdAt"
    FROM chore_activity a JOIN chores c ON c.id=a.chore_id JOIN members m ON m.id=a.member_id`;
  const note = value => {
    if (value === undefined) return '';
    if (typeof value !== 'string' || value.trim().length > 500) fail(400, 'Keep your note to 500 characters.');
    return value.trim();
  };
  async function activity(client, req, choreId, kind, message = '', targets = []) {
    await client.query(`INSERT INTO chore_activity (id,chore_id,member_id,kind,message,target_member_ids)
      VALUES ($1,$2,$3,$4,$5,$6)`, [randomUUID(),choreId,req.session.member.id,kind,message,targets]);
  }
  async function lockChore(client, req, deleted = false) {
    await client.query('SELECT id FROM apartments WHERE id=$1 FOR UPDATE', [req.session.apartment.id]);
    const { rows: [chore] } = await client.query("SELECT *,to_char(due_date,'YYYY-MM-DD') AS due_date FROM chores WHERE id=$1 AND apartment_id=$2 FOR UPDATE", [uuid(req.params.id),req.session.apartment.id]);
    if (!chore || (!deleted && chore.deleted_at)) fail(404, 'This chore is no longer available. Refresh the list.');
    return chore;
  }
  function creator(req, chore) {
    if (chore.created_by !== req.session.member.id) fail(403, 'Only the roommate who created this chore can edit, delete or restore it.');
  }
  function checkVersion(req, chore) {
    if (req.body?.expectedVersion !== undefined && req.body.expectedVersion !== chore.version) fail(409, 'This chore changed. Close it and reopen the latest version before saving.');
  }
  const resultChore = async (client, id) => ({ chore: choreFrom((await client.query(`${choreSelect} WHERE c.id=$1`,[id])).rows[0]) });
  const pointsValue=value=>{if(!Number.isInteger(value) || value<1 || value>10)fail(400,'Choose effort points from 1 to 10.');return value;};
  // from: keep open turns due before this date (a new rotation starting then replaces the rest).
  async function removeChoreTitle(client, req, title, from = null) {
    const apartmentId = req.session.apartment.id;
    const { rows: series } = await client.query('UPDATE chore_series SET active=false,version=version+1 WHERE apartment_id=$1 AND active AND lower(title)=lower($2) RETURNING id', [apartmentId, title]);
    const { rows: turns } = await client.query(`UPDATE chores SET deleted_at=now(),version=version+1 WHERE apartment_id=$1 AND deleted_at IS NULL AND NOT completed
      AND (lower(title)=lower($2) OR series_id=ANY($3::uuid[])) AND ($4::date IS NULL OR due_date IS NULL OR due_date >= $4::date) RETURNING id`, [apartmentId, title, series.map(s => s.id), from]);
    for (const turn of turns) await activity(client, req, turn.id, 'deleted');
    return turns.length + series.length;
  }
  async function rosterPreview(client, req) {
    const { rows: series } = await client.query(`SELECT *,to_char(start_date,'YYYY-MM-DD') AS start_date,to_char(generated_through,'YYYY-MM-DD') AS generated_through
      FROM chore_series WHERE apartment_id=$1 AND created_by=$2 AND active ORDER BY id`, [req.session.apartment.id, req.session.member.id]);
    const { rows: members } = await client.query('SELECT id,created_at FROM members WHERE apartment_id=$1 AND removed_at IS NULL ORDER BY created_at,id', [req.session.apartment.id]);
    return { series, preview: choreRosterPreview(series, members, today()) };
  }
  async function updateFutureTurns(client, req, series, effectiveFrom) {
    const { rows: turns } = await client.query("SELECT *,to_char(due_date,'YYYY-MM-DD') AS due_date FROM chores WHERE series_id=$1 AND due_date >= $2 AND NOT completed AND deleted_at IS NULL ORDER BY chores.due_date FOR UPDATE", [series.id, effectiveFrom]);
    for (const turn of turns) {
      const regular = assignedMembers(series, turn.due_date);
      const covered = JSON.stringify([...turn.assigned_member_ids].sort()) !== JSON.stringify([...turn.regular_member_ids].sort());
      const actual = covered ? turn.assigned_member_ids : regular;
      await client.query('UPDATE chores SET title=$1,description=$2,regular_member_ids=$3,assigned_member_ids=$4,assigned_to=$5,points=$6,version=version+1 WHERE id=$7', [series.title, series.description, regular, actual, actual[0] ?? null, series.points, turn.id]);
      await activity(client, req, turn.id, 'updated', 'Regular chore plan updated. Any temporary cover stays for this turn.');
    }
  }
  function distributionOptions(body,titles){
    const assignmentMode=body.assignmentMode??'fixed';
    if(!['fixed','rotate'].includes(assignmentMode) || (body.balanceAssignments!==undefined && typeof body.balanceAssignments!=='boolean'))fail(400,'Choose automatic or custom fixed/rotating assignments.');
    const values=body.chorePoints??titles.map(()=>body.points??1);
    if(!Array.isArray(values) || values.length!==titles.length)fail(400,'Give each chore valid effort points.');
    return {assignmentMode,balanceAssignments:body.balanceAssignments??true,points:values.map(pointsValue)};
  }
  async function generateChores(client, apartmentId) {
    const { rows: series } = await client.query(`SELECT *,to_char(start_date,'YYYY-MM-DD') AS start_date,to_char(generated_through,'YYYY-MM-DD') AS generated_through
      FROM chore_series WHERE apartment_id=$1 AND active ORDER BY id FOR UPDATE`, [apartmentId]);
    for (const s of series) {
      const dates = recurrenceDates(s, addDays(s.generated_through, 1), today());
      for (const due of dates) await client.query(`INSERT INTO chores (id,apartment_id,title,assigned_to,due_date,created_by,series_id,assigned_member_ids,description,regular_member_ids,points)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$8,$10) ON CONFLICT (series_id,due_date) WHERE series_id IS NOT NULL DO NOTHING`, [randomUUID(), apartmentId, s.title, assignedMembers(s, due)[0], due, s.created_by, s.id, assignedMembers(s,due),s.description,s.points]);
      if (dates.length) await client.query('UPDATE chore_series SET generated_through=$1 WHERE id=$2', [dates.at(-1), s.id]);
    }
  }
  async function upcomingTurns(client, apartmentId) {
    const { rows } = await client.query(`SELECT *,to_char(start_date,'YYYY-MM-DD') AS start_date,
      to_char(generated_through,'YYYY-MM-DD') AS generated_through
      FROM chore_series WHERE apartment_id=$1 AND active`, [apartmentId]);
    return rows.flatMap(series => {
      const from = addDays(series.generated_through > today() ? series.generated_through : today(), 1);
      const [dueDate] = recurrenceDates(series, from, addDays(from, 366), 1);
      return dueDate ? [{ seriesId: series.id, title: series.title, dueDate, assignedMemberIds: assignedMembers(series, dueDate) }] : [];
    }).sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.title.localeCompare(b.title) || a.seriesId.localeCompare(b.seriesId));
  }
  app.get('/chores', authenticate, async (req, res) => {
    const result = await transaction(pool, async client => {
      await client.query('SELECT id FROM apartments WHERE id=$1 FOR UPDATE',[req.session.apartment.id]);
      await generateChores(client, req.session.apartment.id);
      const deleted = req.query.deleted === 'true';
      const { rows } = await client.query(`${choreSelect} WHERE c.apartment_id=$1 AND ${deleted ? 'c.deleted_at IS NOT NULL AND c.created_by=$2' : 'c.deleted_at IS NULL'} ORDER BY c.completed,c.due_date NULLS LAST,c.created_at DESC`, deleted ? [req.session.apartment.id,req.session.member.id] : [req.session.apartment.id]);
      const { rows: recentActivity } = await client.query(`${activitySelect} WHERE c.apartment_id=$1 AND c.deleted_at IS NULL ORDER BY a.created_at DESC,a.id DESC LIMIT 12`,[req.session.apartment.id]);
      return { chores: rows.map(choreFrom), activity: recentActivity, ...(!deleted ? { upcoming: await upcomingTurns(client, req.session.apartment.id), rosterUpdate: (await rosterPreview(client, req)).preview } : {}) };
    });
    res.json(result);
  });
  app.get('/chores/calendar', authenticate, async (req, res) => {
    const month = req.query.month;
    if (typeof month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month.startsWith('0000')) fail(400, 'Choose a month as YYYY-MM.');
    const start = `${month}-01`;
    const last = new Date(`${start}T12:00:00Z`);
    last.setUTCMonth(last.getUTCMonth() + 1);
    last.setUTCDate(0);
    const end = last.toISOString().slice(0, 10);
    res.json(await transaction(pool, async client => {
      const apartmentId = req.session.apartment.id;
      await client.query('SELECT id FROM apartments WHERE id=$1 FOR UPDATE', [apartmentId]);
      await generateChores(client, apartmentId);
      const { rows } = await client.query(`${choreSelect} WHERE c.apartment_id=$1 AND c.due_date BETWEEN $2::date AND $3::date ORDER BY c.due_date,c.title,c.id`, [apartmentId, start, end]);
      const entries = new Map();
      for (const row of rows) {
        const key = row.series_id ? `${row.series_id}:${row.due_date}` : row.id;
        entries.set(key, row.deleted_at ? null : { key, title: row.title, dueDate: row.due_date, assignedMemberIds: row.assigned_member_ids, completed: row.completed, projected: false, chore: choreFrom(row) });
      }
      const { rows: series } = await client.query(`SELECT *,to_char(start_date,'YYYY-MM-DD') AS start_date FROM chore_series WHERE apartment_id=$1 AND active`, [apartmentId]);
      for (const plan of series) for (const dueDate of recurrenceDates(plan, start, end, 31)) {
        const key = `${plan.id}:${dueDate}`;
        if (!entries.has(key)) entries.set(key, { key, title: plan.title, dueDate, assignedMemberIds: assignedMembers(plan, dueDate), completed: false, projected: true, chore: null });
      }
      return { month, today: today(), entries: [...entries.values()].filter(Boolean).sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.title.localeCompare(b.title) || a.key.localeCompare(b.key)) };
    }));
  });
  async function createChores(client,req,titles,batch=false) {
    const apartmentId=req.session.apartment.id;
    await client.query('SELECT id FROM apartments WHERE id=$1 FOR UPDATE',[apartmentId]);
    const due=date(req.body.dueDate);
    const description=note(req.body.description);
    const intervalDays=req.body.intervalDays ?? 0;
    const intervalMonths=req.body.intervalMonths ?? 0;
    const mode=req.body.assignmentMode ?? (req.body.autoAssign?'fixed':'rotate');
    if(![0,1,7,14].includes(intervalDays) || ![0,1].includes(intervalMonths) || (intervalMonths && intervalDays) || !['rotate','together','fixed'].includes(mode))fail(400,'Choose a valid frequency and fixed, rotating or shared assignments.');
    const repeating=!!(intervalDays || intervalMonths);
    let selected=[];
    if(req.body.rotationMemberIds!==undefined && (repeating || batch))selected=await participants(client,apartmentId,req.body.rotationMemberIds);
    else if(req.body.assignedMemberIds!==undefined){
      if(!Array.isArray(req.body.assignedMemberIds))fail(400,'Choose valid roommates.');
      if(req.body.assignedMemberIds.length)selected=await participants(client,apartmentId,req.body.assignedMemberIds);
    }
    else if(req.body.assignedTo!=null)selected=[await member(client,apartmentId,req.body.assignedTo)];
    if(batch && !selected.length)fail(400,'Choose at least one roommate.');
    if(mode==='fixed' && !selected.length)fail(400,'Choose a regular roommate.');
    if(repeating && (!due || due<addDays(today(),-365) || due>addDays(today(),365) || !selected.length))fail(400,'Repeating chores need a first date within one year and at least one roommate.');
    const pointValues=req.body.chorePoints??titles.map(()=>req.body.points??1);
    if(!Array.isArray(pointValues) || pointValues.length!==titles.length)fail(400,'Give each chore valid effort points.');
    pointValues.forEach(pointsValue);
    let distribution;
    if(req.body.autoAssign === true){
      if(!batch || !['fixed','rotate'].includes(mode))fail(400,'Automatic distribution uses fixed or rotating assignments.');
      distribution=await distributeChores(client,apartmentId,titles,selected,distributionOptions(req.body,titles));
      if(req.body.distributionVersion!==distribution.version)fail(409,'The household workload changed. Refresh the assignment preview and review it before saving.');
    }
    const ids=[];
    for(let i=0;i<titles.length;i++){
      const title=titles[i];const offset=(mode==='rotate' || mode==='fixed') && selected.length ? i%selected.length : 0;
      const ordered=distribution?.assignments[i].memberOrder??[...selected.slice(offset),...selected.slice(0,offset)];
      const rotation=mode==='fixed' ? [distribution?.assignments[i].memberId ?? ordered[0]] : ordered;
      const assignees=(mode==='together' || (!repeating && !batch)) ? rotation : rotation.slice(0,1);
      let seriesId=null;
      if(repeating){
        seriesId=randomUUID();
        await client.query(`INSERT INTO chore_series (id,apartment_id,title,start_date,interval_days,rotation_member_ids,generated_through,created_by,interval_months,assignment_mode,points)
          VALUES ($1,$2,$3,$4,$5,$6,$4,$7,$8,$9,$10)`,[seriesId,apartmentId,title,due,intervalDays,rotation,req.session.member.id,intervalMonths,mode,pointValues[i]]);
      }
      const id=randomUUID();ids.push(id);
      await client.query('INSERT INTO chores (id,apartment_id,title,assigned_to,due_date,created_by,series_id,assigned_member_ids,description,regular_member_ids,points) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$8,$10)',[id,apartmentId,title,assignees[0]??null,due,req.session.member.id,seriesId,assignees,description,pointValues[i]]);
      if(seriesId)await client.query('UPDATE chore_series SET description=$1 WHERE id=$2',[description,seriesId]);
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
  // A day is taken when that chore is already on the chart for it, whoever has it.
  async function dayTaken(client, apartmentId, title, due, exclude = null) {
    const { rowCount } = await client.query(
      `SELECT 1 FROM chores WHERE apartment_id=$1 AND lower(title)=lower($2) AND due_date=$3::date AND deleted_at IS NULL AND ($4::uuid IS NULL OR id<>$4)`,
      [apartmentId, title, due, exclude]);
    return rowCount > 0;
  }
  // A chore a roommate writes and assigns themselves. Without a handover it happens once.
  // With one, the next roommate in the chosen order gets it only when this turn is ticked done.
  async function createManualChore(client, req) {
    const apartmentId = req.session.apartment.id;
    await client.query('SELECT id FROM apartments WHERE id=$1 FOR UPDATE', [apartmentId]);
    const title = textField(req.body, 'title', 'Chore name', 120);
    const description = note(req.body.description);
    const due = date(req.body.dueDate);
    if (!due) fail(400, 'Choose the day this chore is due.');
    const memberIds = await participants(client, apartmentId, req.body.memberIds);
    if (memberIds.length > 20) fail(400, 'Choose at most 20 roommates for one chore.');
    const points = pointsValue(req.body.points ?? 1);
    const repeats = req.body.repeats ?? false;
    if (typeof repeats !== 'boolean') fail(400, 'Choose whether this chore repeats.');
    let everyDays = null;
    if (repeats) {
      everyDays = req.body.everyDays;
      if (!Number.isInteger(everyDays) || everyDays < 1 || everyDays > 365) fail(400, 'Choose from 1 to 365 days until the next roommate gets this chore.');
    }
    if (await dayTaken(client, apartmentId, title, due)) fail(409, `"${title}" is already on the chart for ${due}. Choose a day it is free.`);
    // One roommate at a time while it hands over; a one-off can be shared by everyone chosen.
    const assignees = repeats ? memberIds.slice(0, 1) : memberIds;
    const id = randomUUID();
    await client.query(`INSERT INTO chores (id,apartment_id,title,assigned_to,due_date,created_by,assigned_member_ids,description,regular_member_ids,points,handover_member_ids,handover_days)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$7,$9,$10,$11)`,
      [id, apartmentId, title, assignees[0], due, req.session.member.id, assignees, description, points, repeats ? memberIds : null, everyDays]);
    return resultChore(client, id);
  }
  app.post('/chores/manual', authenticate, async (req, res) => {
    const work = client => createManualChore(client, req);
    if (req.body?.requestId !== undefined) return financial(req, res, work);
    res.status(201).json(await transaction(pool, work));
  });
  // The next roommate gets a handover chore only once this turn is done. Reopening the turn
  // takes the follow-up back, so nobody keeps a chore they were handed by mistake.
  async function moveHandover(client, req, chore, completed) {
    if (!completed) {
      await client.query('DELETE FROM chores WHERE handover_from=$1 AND NOT completed', [chore.id]);
      return;
    }
    const order = chore.handover_member_ids;
    // An unknown assignee (temporary cover) starts the order again rather than skipping ahead.
    const next = order[(order.indexOf(chore.assigned_to) + 1) % order.length];
    const base = chore.due_date && chore.due_date > today() ? chore.due_date : today();
    let due = addDays(base, chore.handover_days);
    for (let i = 0; i < 366 && await dayTaken(client, chore.apartment_id, chore.title, due, chore.id); i += 1) due = addDays(due, 1);
    const id = randomUUID();
    const { rowCount } = await client.query(`INSERT INTO chores (id,apartment_id,title,assigned_to,due_date,created_by,assigned_member_ids,description,regular_member_ids,points,handover_member_ids,handover_days,handover_from)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$7,$9,$10,$11,$12)
      ON CONFLICT (handover_from) WHERE handover_from IS NOT NULL DO NOTHING`,
      [id, chore.apartment_id, chore.title, next, due, chore.created_by, [next], chore.description, chore.points, order, chore.handover_days, chore.id]);
    if (rowCount) await activity(client, req, id, 'assignment', `Next turn after "${chore.title}" was done.`, [next]);
  }
  const batchTitles=body=>{
    if(!Array.isArray(body?.titles) || !body.titles.length || body.titles.length>20)fail(400,'Choose between 1 and 20 chores.');
    const titles=body.titles.map(title=>textField({title},'title','Chore name',120));
    if(new Set(titles.map(title=>title.toLowerCase())).size!==titles.length)fail(400,'Select each chore only once.');
    return titles;
  };
  app.post('/chores/distribution-preview',authenticate,async(req,res)=>{
    const titles=batchTitles(req.body);
    res.json(await transaction(pool,async client=>{
      await client.query('SELECT id FROM apartments WHERE id=$1 FOR UPDATE',[req.session.apartment.id]);
      const selected=await participants(client,req.session.apartment.id,req.body.memberIds);
      return distributeChores(client,req.session.apartment.id,titles,selected,distributionOptions(req.body,titles));
    }));
  });
  app.post('/chores/batch',authenticate,async(req,res)=>{
    const titles=batchTitles(req.body);
    return financial(req,res,client=>createChores(client,req,titles,true));
  });
  app.post('/chores/rotation-roster', authenticate, async (req, res) => financial(req, res, async client => {
    const { series, preview } = await rosterPreview(client, req);
    if (req.body.version !== preview.version) fail(409, 'The roommates or chore plans changed. Refresh chores and review the future rotation again.');
    const plans = preview.plans.filter(plan => plan.assignmentMode === 'rotate');
    if (!plans.length) fail(409, 'No rotating plans need new roommates. You can assign chores manually.');
    for (const plan of plans) {
      const original = series.find(item => item.id === plan.seriesId);
      const offset = rosterOffset(original, plan.effectiveFrom, plan.memberIds.length);
      const updated = { ...original, rotation_member_ids: plan.memberIds, rotation_offset: offset };
      await client.query('UPDATE chore_series SET rotation_member_ids=$1,rotation_offset=$2,version=version+1 WHERE id=$3', [plan.memberIds, offset, plan.seriesId]);
      await updateFutureTurns(client, req, updated, plan.effectiveFrom);
      const { rows: [turn] } = await client.query('SELECT id FROM chores WHERE series_id=$1 AND deleted_at IS NULL ORDER BY due_date DESC LIMIT 1', [plan.seriesId]);
      if (turn) await activity(client, req, turn.id, 'updated', `New roommates added to the rotation from ${plan.effectiveFrom}. Current assignments stay the same.`);
    }
    return { updatedPlans: plans.length };
  }));
  const plannerEnabled=()=>chorePlanner!==planChores || !!process.env.OPENAI_API_KEY;
  app.get('/chores/ai/capabilities',authenticate,(_req,res)=>res.json({enabled:plannerEnabled()}));
  app.post('/chores/ai/plan',authenticate,rateLimiter(5,10*60*1000),async(req,res)=>{
    if(!plannerEnabled())fail(503,'AI planning is not connected yet. You can still add chores manually.');
    const prompt=textField(req.body,'prompt','Your chore request',1500);
    const {rows}=await pool.query(`SELECT m.id,m.display_name,count(c.id)::int AS open_chores FROM members m
      LEFT JOIN chores c ON c.apartment_id=m.apartment_id AND m.id=ANY(c.assigned_member_ids) AND NOT c.completed AND c.deleted_at IS NULL
      WHERE m.apartment_id=$1 AND m.removed_at IS NULL GROUP BY m.id ORDER BY m.created_at,m.id`,[req.session.apartment.id]);
    const members=rows.map((m,i)=>({key:`roommate_${i+1}`,name:m.display_name,openChores:m.open_chores}));
    let proposal;
    try{proposal=await chorePlanner({prompt,today:today(),members});}catch{fail(502,'AI could not make a plan. Try again or add chores manually.');}
    // Validate provider output as untrusted data before showing a draft. Neither
    // inference nor this endpoint can write chores or grant creator permissions.
    try{
      if(!proposal || typeof proposal.summary!=='string' || proposal.summary.length>600 || !Array.isArray(proposal.tasks) || !proposal.tasks.length || proposal.tasks.length>12)throw Error();
      const names=new Set();
      const tasks=proposal.tasks.map(task=>{
        const title=textField(task,'title','Chore name',120);
        if(names.has(title.toLowerCase()))throw Error();names.add(title.toLowerCase());
        if(!Array.isArray(task.steps) || task.steps.length>5 || !task.steps.length || task.steps.some(s=>typeof s!=='string' || !s.trim()))throw Error();
        const description=note(task.steps.map(s=>`• ${s.trim()}`).join('\n'));
        if(!Array.isArray(task.assignedKeys) || !task.assignedKeys.length || new Set(task.assignedKeys).size!==task.assignedKeys.length)throw Error();
        const assignedMemberIds=task.assignedKeys.map(key=>{const index=members.findIndex(m=>m.key===key);if(index<0)throw Error();return rows[index].id;});
        const dueDate=date(task.dueDate);
        const frequencies={none:[0,0],daily:[1,0],weekly:[7,0],fortnightly:[14,0],monthly:[0,1]};
        if(!Object.hasOwn(frequencies,task.repeat) || (task.repeat!=='none' && !dueDate) || (dueDate && (dueDate<addDays(today(),-365) || dueDate>addDays(today(),365))))throw Error();
        const [intervalDays,intervalMonths]=frequencies[task.repeat];
        return {title,description,assignedMemberIds,dueDate,intervalDays,intervalMonths,assignmentMode:assignedMemberIds.length===1?'fixed':'together'};
      });
      res.json({summary:proposal.summary,tasks});
    }catch{fail(502,'AI returned an incomplete plan. Try a clearer request or add chores manually.');}
  });
  app.post('/chores/plan',authenticate,async(req,res)=>financial(req,res,async client=>{
    if(!Array.isArray(req.body?.tasks) || !req.body.tasks.length || req.body.tasks.length>12)fail(400,'Choose between 1 and 12 chores.');
    if(req.body.replace!==undefined && typeof req.body.replace!=='boolean')fail(400,'Choose whether to replace the current rotation.');
    const titles=req.body.tasks.map(task=>textField(task,'title','Chore name',120).toLowerCase());
    if(new Set(titles).size!==titles.length)fail(400,'Select each chore only once.');
    // A new rotation takes over from its first day; open turns before then still need doing.
    if(req.body.replace)for(const task of req.body.tasks)await removeChoreTitle(client,req,task.title.trim(),date(task.dueDate));
    const chores=[];
    for(const task of req.body.tasks){
      const title=textField(task,'title','Chore name',120);
      if(task.assignmentMode==='fixed' && (!Array.isArray(task.assignedMemberIds) || task.assignedMemberIds.length!==1))fail(400,'Each fixed chore needs one regular roommate.');
      const body={...task,rotationMemberIds:task.assignedMemberIds};
      const result=await createChores(client,{...req,session:req.session,body},[title],true);
      chores.push(...result.chores);
    }
    return {chores};
  }));
  app.patch('/chores/:id/assignment',authenticate,async(req,res)=>{
    const result=await transaction(pool,async client=>{
      const chore=await lockChore(client,req);
      creator(req,chore);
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
        await client.query('UPDATE chores SET assigned_to=$1,assigned_member_ids=$2,assignment_changed_by=$3,assignment_changed_at=now(),assignment_reason=$4,version=version+1 WHERE id=$5',[selected[0],selected,req.session.member.id,reason,chore.id]);
        await activity(client,req,chore.id,'assignment',reason);
      }
      const {rows:[updated]}=await client.query(`${choreSelect} WHERE c.id=$1`,[chore.id]);
      return {chore:choreFrom(updated)};
    });
    res.json(result);
  });
  app.patch('/chores/:id', authenticate, async (req, res) => {
    if (typeof req.body?.completed !== 'boolean') fail(400, 'Completed must be true or false.');
    const result = await transaction(pool, async client => {
      const chore=await lockChore(client,req);
      checkVersion(req,chore);
      if(chore.created_by!==req.session.member.id && chore.assigned_member_ids.length && !chore.assigned_member_ids.includes(req.session.member.id)) fail(403,'Only an assigned roommate or the creator can mark this chore done or reopen it.');
      const message=note(req.body.comment);
      if(chore.completed!==req.body.completed){
        await client.query('UPDATE chores SET completed=$1,completed_by=$2,completed_at=CASE WHEN $1 THEN now() ELSE NULL END,version=version+1 WHERE id=$3',[req.body.completed,req.body.completed?req.session.member.id:null,chore.id]);
        await activity(client,req,chore.id,req.body.completed?'completed':'reopened',message);
        if(chore.handover_member_ids)await moveHandover(client,req,chore,req.body.completed);
      }
      return resultChore(client,chore.id);
    });
    res.json(result);
  });
  app.patch('/chores/:id/details', authenticate, async(req,res)=>{
    res.json(await transaction(pool,async client=>{
      const chore=await lockChore(client,req);creator(req,chore);checkVersion(req,chore);
      const title=textField(req.body,'title','Chore name',120);
      const description=note(req.body.description);
      const due=date(req.body.dueDate);
      const points=pointsValue(req.body.points??chore.points);
      if(chore.completed && points!==chore.points)fail(409,'Completed turns keep their recorded effort points.');
      if(chore.series_id && due!==chore.due_date)fail(400,'The date of a repeating turn stays fixed. Stop the repeat and create a new plan to change its schedule.');
      const assignees=await participants(client,req.session.apartment.id,req.body.assignedMemberIds);
      await client.query('UPDATE chores SET title=$1,description=$2,due_date=$3,assigned_to=$4,assigned_member_ids=$5,regular_member_ids=$5,assignment_changed_by=NULL,assignment_changed_at=NULL,assignment_reason=NULL,version=version+1 WHERE id=$6',[title,description,due,assignees[0],assignees,chore.id]);
      await client.query('UPDATE chores SET points=$1 WHERE id=$2',[points,chore.id]);
      await activity(client,req,chore.id,'updated');
      return resultChore(client,chore.id);
    }));
  });
  app.delete('/chores/:id', authenticate, async (req, res) => {
    await transaction(pool,async client=>{
      const chore=await lockChore(client,req,true);creator(req,chore);checkVersion(req,chore);
      if(!chore.deleted_at){
        await client.query('UPDATE chores SET deleted_at=now(),version=version+1 WHERE id=$1',[chore.id]);
        await activity(client,req,chore.id,'deleted');
      }
    });
    res.status(204).end();
  });
  app.post('/chores/:id/restore',authenticate,async(req,res)=>{
    res.json(await transaction(pool,async client=>{
      const chore=await lockChore(client,req,true);creator(req,chore);checkVersion(req,chore);
      if(chore.deleted_at){
        await client.query('UPDATE chores SET deleted_at=NULL,version=version+1 WHERE id=$1',[chore.id]);
        await activity(client,req,chore.id,'restored');
      }
      return resultChore(client,chore.id);
    }));
  });
  app.get('/chores/:id/activity',authenticate,async(req,res)=>{
    const {rows:[chore]}=await pool.query('SELECT * FROM chores WHERE id=$1 AND apartment_id=$2',[uuid(req.params.id),req.session.apartment.id]);
    if(!chore || (chore.deleted_at && chore.created_by!==req.session.member.id))fail(404,'This chore is no longer available.');
    const {rows}=await pool.query(`${activitySelect} WHERE a.chore_id=$1 ORDER BY a.created_at DESC,a.id DESC LIMIT 100`,[chore.id]);
    res.json({activity:rows.reverse()});
  });
  app.post('/chores/:id/comments',authenticate,async(req,res)=>financial(req,res,async client=>{
    const chore=await lockChore(client,req);
    const message=note(req.body.message);
    if(!message)fail(400,'Write a comment first.');
    await activity(client,req,chore.id,'comment',message);
    return {saved:true};
  }));
  app.post('/chores/:id/remind',authenticate,async(req,res)=>financial(req,res,async client=>{
    const chore=await lockChore(client,req);
    if(chore.completed)fail(409,'This chore is already done. Leave a comment if something still needs attention.');
    const targets=chore.assigned_member_ids.filter(id=>id!==req.session.member.id);
    if(!targets.length)fail(400,'Reminders are for chores assigned to another roommate.');
    const {rowCount}=await client.query("SELECT 1 FROM chore_activity WHERE chore_id=$1 AND kind='reminder' AND created_at>now()-interval '24 hours'",[chore.id]);
    if(rowCount)fail(429,'This chore already has a reminder from the last 24 hours. You can still leave a comment.');
    await activity(client,req,chore.id,'reminder',note(req.body.message)||'A friendly reminder when you have a moment.',targets);
    return {saved:true};
  }));
  app.get('/chores/workload',authenticate,async(req,res)=>{
    const {rows}=await pool.query(`SELECT m.id AS "memberId",m.display_name AS "displayName",
      COALESCE(sum(c.points::numeric / GREATEST(cardinality(c.assigned_member_ids),1)),0)::float AS "completedPoints",
      count(c.id)::int AS "completedTurns"
      FROM members m LEFT JOIN chores c ON c.apartment_id=m.apartment_id AND c.completed AND c.deleted_at IS NULL
      AND c.completed_at >= $2::date AND c.completed_at < ($3::date+interval '1 day')
      AND (m.id=ANY(c.assigned_member_ids) OR (cardinality(c.assigned_member_ids)=0 AND c.completed_by=m.id))
      WHERE m.apartment_id=$1 GROUP BY m.id ORDER BY m.created_at,m.id`,[req.session.apartment.id,addDays(today(),-29),today()]);
    res.json({members:rows,from:addDays(today(),-29),to:today()});
  });
  app.patch('/chore-series/:id/plan',authenticate,async(req,res)=>{
    res.json(await transaction(pool,async client=>{
      await client.query('SELECT id FROM apartments WHERE id=$1 FOR UPDATE',[req.session.apartment.id]);
      const {rows:[series]}=await client.query("SELECT *,to_char(start_date,'YYYY-MM-DD') AS start_date,to_char(generated_through,'YYYY-MM-DD') AS generated_through FROM chore_series WHERE id=$1 AND apartment_id=$2 FOR UPDATE",[uuid(req.params.id),req.session.apartment.id]);
      if(!series)fail(404,'This chore plan is no longer available.');
      creator(req,series);
      if(!series.active)fail(409,'This chore plan has stopped. Add a new plan to restart.');
      if(req.body.expectedVersion!==series.version)fail(409,'This regular plan changed. Reopen it before saving.');
      const title=textField(req.body,'title','Chore name',120);
      const description=note(req.body.description);
      const mode=req.body.assignmentMode??series.assignment_mode;
      if(!['fixed','rotate','together'].includes(mode))fail(400,'Choose fixed, rotating or shared assignments.');
      const selected=await participants(client,req.session.apartment.id,req.body.assignedMemberIds);
      if(mode==='fixed' && selected.length!==1)fail(400,'Choose one regular roommate for a fixed chore.');
      const points=pointsValue(req.body.points??series.points);
      const intervalDays=req.body.intervalDays ?? series.interval_days;
      const intervalMonths=req.body.intervalMonths ?? series.interval_months;
      if(!((intervalMonths===0 && [1,7,14].includes(intervalDays)) || (intervalMonths===1 && intervalDays===0)))fail(400,'Choose daily, weekly, every two weeks or monthly.');
      const nextDue=nextRosterDate(series,today());
      const requestedDue=req.body.nextDueDate===undefined ? nextDue : date(req.body.nextDueDate);
      const reschedule=intervalDays!==series.interval_days || intervalMonths!==series.interval_months || requestedDue!==nextDue;
      if(reschedule){
        // Materialize all due turns before moving the schedule anchor so missed
        // chores, completed history and temporary cover retain their dates.
        let remaining;
        do {
          await generateChores(client,req.session.apartment.id);
          const {rows:[caughtUp]}=await client.query("SELECT *,to_char(start_date,'YYYY-MM-DD') AS start_date,to_char(generated_through,'YYYY-MM-DD') AS generated_through FROM chore_series WHERE id=$1",[series.id]);
          remaining=recurrenceDates(caughtUp,addDays(caughtUp.generated_through,1),today(),1).length;
        } while(remaining);
        const {rows:[last]}=await client.query("SELECT to_char(max(due_date),'YYYY-MM-DD') AS due_date FROM chores WHERE series_id=$1",[series.id]);
        if(!requestedDue || requestedDue<=today() || (last.due_date && requestedDue<=last.due_date) || requestedDue>addDays(today(),365))fail(400,`Choose a next date after ${last.due_date && last.due_date>today() ? last.due_date : today()} and within one year. Existing turns keep their dates.`);
        if(req.body.fromNextTurn)fail(400,'Edit the regular schedule to change its frequency.');
        await client.query('UPDATE chore_series SET title=$1,description=$2,rotation_member_ids=$3,assignment_mode=$4,rotation_offset=0,points=$5,interval_days=$6,interval_months=$7,start_date=$8,generated_through=$9,version=version+1 WHERE id=$10',[title,description,selected,mode,points,intervalDays,intervalMonths,requestedDue,addDays(requestedDue,-1),series.id]);
        const {rows:[turn]}=await client.query('SELECT id FROM chores WHERE series_id=$1 AND deleted_at IS NULL ORDER BY due_date DESC LIMIT 1',[series.id]);
        if(turn)await activity(client,req,turn.id,'updated',`Schedule changed from ${requestedDue}. Existing turns keep their dates and assignments.`);
        return {saved:true};
      }
      let effectiveFrom=series.start_date;
      if(req.body.fromNextTurn !== undefined && typeof req.body.fromNextTurn !== 'boolean') fail(400, 'Choose when the plan changes begin.');
      if(req.body.fromNextTurn){
        effectiveFrom=nextRosterDate(series,today());
        if(req.body.expectedNextDueDate!==effectiveFrom)fail(409,'The next turn changed. Refresh chores and review the plan again.');
      } else if(req.body.fromChoreId!==undefined){
        const {rows:[turn]}=await client.query("SELECT *,to_char(due_date,'YYYY-MM-DD') AS due_date FROM chores WHERE id=$1 AND series_id=$2 AND deleted_at IS NULL",[uuid(req.body.fromChoreId),series.id]);
        if(!turn)fail(404,'This turn is no longer available.');
        effectiveFrom=turn.due_date;
      }
      if(effectiveFrom<series.start_date)effectiveFrom=series.start_date;
      // The first member in the custom order owns the effective turn, even when
      // the series began months ago or the number of participating roommates changed.
      const index=periodIndex(series,effectiveFrom);
      const offset=((-(index%selected.length))+selected.length)%selected.length;
      const updated={...series,title,description,rotation_member_ids:selected,assignment_mode:mode,rotation_offset:offset,points};
      await client.query('UPDATE chore_series SET title=$1,description=$2,rotation_member_ids=$3,assignment_mode=$4,rotation_offset=$5,points=$6,version=version+1 WHERE id=$7',[title,description,selected,mode,offset,points,series.id]);
      await updateFutureTurns(client,req,updated,effectiveFrom);
      return {saved:true};
    }));
  });
  app.post('/chore-series/:id/stop', authenticate, async (req, res) => {
    const result = await transaction(pool, async client => {
      await client.query('SELECT id FROM apartments WHERE id=$1 FOR UPDATE',[req.session.apartment.id]);
      const { rows: [series] } = await client.query('SELECT * FROM chore_series WHERE id=$1 AND apartment_id=$2 FOR UPDATE', [uuid(req.params.id), req.session.apartment.id]);
      if (!series) fail(404, 'This repeating chore is no longer available.');
      if (series.created_by !== req.session.member.id) fail(403, 'The roommate who created this chore can stop its repeat.');
      await client.query('UPDATE chore_series SET active=false,version=version+1 WHERE id=$1', [series.id]);
      await client.query('UPDATE chores SET deleted_at=now(),version=version+1 WHERE series_id=$1 AND due_date > $2 AND NOT completed AND deleted_at IS NULL', [series.id, today()]);
      return { saved: true };
    });
    res.json(result);
  });
  // A chore counts as assigned while it repeats, or while a one-off turn is still open.
  app.get('/chore-list', authenticate, async (req, res) => {
    const { rows } = await pool.query(`SELECT l.id,l.title,l.created_by AS "createdBy",l.weekday,l.repeat,
      EXISTS (SELECT 1 FROM chore_series s WHERE s.apartment_id=l.apartment_id AND s.active AND lower(s.title)=lower(l.title))
      OR EXISTS (SELECT 1 FROM chores c WHERE c.apartment_id=l.apartment_id AND c.series_id IS NULL AND NOT c.completed AND c.deleted_at IS NULL AND lower(c.title)=lower(l.title)) AS assigned
      FROM chore_list_items l WHERE l.apartment_id=$1 ORDER BY l.created_at,l.id`, [req.session.apartment.id]);
    res.json({ items: rows });
  });
  const weekdayField = value => {
    if (value == null) return null;
    if (!Number.isInteger(value) || value < 0 || value > 6) fail(400, 'Choose a day from Monday to Sunday.');
    return value;
  };
  const repeatField = value => {
    if (!['daily', 'weekly', 'fortnightly', 'monthly'].includes(value)) fail(400, 'Choose daily, weekly, every 2 weeks or monthly.');
    return value;
  };
  app.post('/chore-list', authenticate, async (req, res) => {
    const title = textField(req.body, 'title', 'Chore name', 120);
    const weekday = weekdayField(req.body.weekday);
    const repeat = repeatField(req.body.repeat ?? 'weekly');
    const item = await transaction(pool, async client => {
      await client.query('SELECT id FROM apartments WHERE id=$1 FOR UPDATE', [req.session.apartment.id]);
      if ((await client.query('SELECT 1 FROM chore_list_items WHERE apartment_id=$1 AND lower(title)=lower($2)', [req.session.apartment.id, title])).rowCount) fail(409, `"${title}" is already on the chore list.`);
      const { rows: [row] } = await client.query('INSERT INTO chore_list_items (id,apartment_id,title,created_by,weekday,repeat) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id,title,created_by AS "createdBy",weekday,repeat', [randomUUID(), req.session.apartment.id, title, req.session.member.id, weekday, repeat]);
      return { ...row, assigned: false };
    });
    res.status(201).json({ item });
  });
  // Changing the day or how often applies the next time chores are assigned. Fields left out stay as they are.
  app.patch('/chore-list/:id', authenticate, async (req, res) => {
    const body = req.body ?? {};
    const weekday = 'weekday' in body ? weekdayField(body.weekday) : undefined;
    const repeat = body.repeat === undefined ? undefined : repeatField(body.repeat);
    if (weekday === undefined && repeat === undefined) fail(400, 'Choose a day or how often.');
    const { rowCount } = await pool.query(`UPDATE chore_list_items SET weekday=CASE WHEN $1 THEN $2::smallint ELSE weekday END, repeat=COALESCE($3,repeat)
      WHERE id=$4 AND apartment_id=$5`, [weekday !== undefined, weekday ?? null, repeat ?? null, uuid(req.params.id), req.session.apartment.id]);
    if (!rowCount) fail(404, 'This chore is no longer on the list.');
    res.json({ saved: true });
  });
  // Deleting a chore removes it for everyone: from the list, its repeats and its open turns.
  app.delete('/chore-list/:id', authenticate, async (req, res) => {
    await transaction(pool, async client => {
      await client.query('SELECT id FROM apartments WHERE id=$1 FOR UPDATE', [req.session.apartment.id]);
      const { rows: [item] } = await client.query('DELETE FROM chore_list_items WHERE id=$1 AND apartment_id=$2 RETURNING title', [uuid(req.params.id), req.session.apartment.id]);
      if (!item) fail(404, 'This chore is no longer on the list.');
      await removeChoreTitle(client, req, item.title);
    });
    res.status(204).end();
  });
  // Clears the chore chart: stops every repeat and removes open turns. Finished turns and the list stay.
  app.post('/chores/clear', authenticate, async (req, res) => {
    const removed = await transaction(pool, async client => {
      const apartmentId = req.session.apartment.id;
      await client.query('SELECT id FROM apartments WHERE id=$1 FOR UPDATE', [apartmentId]);
      await client.query('UPDATE chore_series SET active=false,version=version+1 WHERE apartment_id=$1 AND active', [apartmentId]);
      const { rowCount } = await client.query('UPDATE chores SET deleted_at=now(),version=version+1 WHERE apartment_id=$1 AND deleted_at IS NULL AND NOT completed', [apartmentId]);
      return rowCount;
    });
    res.json({ removed });
  });
  app.post('/chores/remove', authenticate, async (req, res) => {
    const title = textField(req.body, 'title', 'Chore name', 120);
    const removed = await transaction(pool, async client => {
      await client.query('SELECT id FROM apartments WHERE id=$1 FOR UPDATE', [req.session.apartment.id]);
      await client.query('DELETE FROM chore_list_items WHERE apartment_id=$1 AND lower(title)=lower($2)', [req.session.apartment.id, title]);
      return removeChoreTitle(client, req, title);
    });
    if (!removed) fail(404, 'This chore is no longer available.');
    res.json({ removed });
  });
  app.get('/reminders', authenticate, async (req, res) => {
    const result = await transaction(pool, async client => {
      await client.query('SELECT id FROM apartments WHERE id=$1 FOR UPDATE',[req.session.apartment.id]);
      await generateChores(client, req.session.apartment.id);
      const end = addDays(today(), 30);
      const { rows: chores } = await client.query(`SELECT id,series_id,title,to_char(due_date,'YYYY-MM-DD') AS due_date FROM chores
        WHERE apartment_id=$1 AND $2=ANY(assigned_member_ids) AND NOT completed AND deleted_at IS NULL AND due_date<=$3`, [req.session.apartment.id,req.session.member.id,end]);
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
      const {rows:nudges}=await client.query(`${activitySelect} WHERE c.apartment_id=$1 AND c.deleted_at IS NULL AND NOT c.completed
        AND a.kind='reminder' AND $2=ANY(a.target_member_ids) AND $2=ANY(c.assigned_member_ids) AND a.created_at>now()-interval '7 days'
        ORDER BY a.created_at DESC LIMIT 20`,[req.session.apartment.id,req.session.member.id]);
      return { chores:[...reminders.values()].sort((a,b) => a.dueDate.localeCompare(b.dueDate)), receipts, nudges };
    });
    res.json(result);
  });

}
