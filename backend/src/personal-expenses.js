import {randomUUID} from 'node:crypto';
import {dateOnly} from './recurrence.js';
import {sharedWrite,validId} from './shared-write.js';
import {csvCell} from './money-reports.js';

export function registerPersonalExpenses(app,pool,deps){
  const {authenticate,HttpError,textField,transaction}=deps;
  const select=`SELECT id,description,amount_minor AS "amountMinor",to_char(spent_on,'YYYY-MM-DD') AS date,notes,version FROM personal_expenses`;
  function fields(body){
    const description=textField(body,'description','Expense name',120);
    if(!Number.isSafeInteger(body.amountMinor) || body.amountMinor<1 || body.amountMinor>100000000)throw new HttpError(400,'Enter a positive amount up to 1,000,000.');
    if(!dateOnly(body.date))throw new HttpError(400,'Choose a valid expense date.');
    const notes=body.notes??'';if(typeof notes!=='string' || notes.trim().length>500)throw new HttpError(400,'Keep notes to 500 characters.');
    return [description,body.amountMinor,body.date,notes.trim()];
  }
  function month(req){const value=req.query.month;if(typeof value!=='string' || !/^\d{4}-\d{2}$/.test(value) || !dateOnly(`${value}-01`))throw new HttpError(400,'Choose a month as YYYY-MM.');return `${value}-01`;}
  async function entries(req){return (await pool.query(`${select} WHERE member_id=$1 AND spent_on >= $2::date AND spent_on < ($2::date+interval '1 month') ORDER BY spent_on DESC,created_at DESC,id LIMIT 10001`,[req.session.member.id,month(req)])).rows;}
  app.get('/personal-expenses',authenticate,async(req,res)=>{
    const rows=await entries(req);if(rows.length>10000)throw new HttpError(413,'This month contains too many entries.');res.json({month:req.query.month,expenses:rows,totalMinor:rows.reduce((sum,e)=>sum+e.amountMinor,0)});
  });
  app.get('/personal-expenses/export',authenticate,async(req,res)=>{
    const rows=await entries(req);if(rows.length>10000)throw new HttpError(413,'This month contains too many entries.');
    const csv=[['Date','Description','Amount','Currency','Notes'].map(csvCell).join(','),...rows.map(e=>[e.date,e.description,(e.amountMinor/100).toFixed(2),req.session.apartment.currency,e.notes].map(csvCell).join(','))].join('\r\n');res.json({filename:`roomie-personal-${req.query.month}.csv`,csv});
  });
  app.post('/personal-expenses',authenticate,async(req,res)=>{
    const values=fields(req.body);res.status(201).json(await sharedWrite(pool,req,deps,async client=>{const id=randomUUID();await client.query('INSERT INTO personal_expenses (id,member_id,description,amount_minor,spent_on,notes) VALUES ($1,$2,$3,$4,$5,$6)',[id,req.session.member.id,...values]);return {expense:(await client.query(`${select} WHERE id=$1`,[id])).rows[0]};}));
  });
  async function own(client,req){const {rows:[row]}=await client.query('SELECT * FROM personal_expenses WHERE id=$1 AND member_id=$2 FOR UPDATE',[validId(req.params.id,HttpError),req.session.member.id]);if(!row)throw new HttpError(404,'This personal expense is no longer available.');if(req.body?.expectedVersion!==row.version)throw new HttpError(409,'This expense changed. Reopen it before saving.');return row;}
  app.patch('/personal-expenses/:id',authenticate,async(req,res)=>{const values=fields(req.body);res.json(await transaction(pool,async client=>{const row=await own(client,req);await client.query('UPDATE personal_expenses SET description=$1,amount_minor=$2,spent_on=$3,notes=$4,version=version+1 WHERE id=$5',[...values,row.id]);return {expense:(await client.query(`${select} WHERE id=$1`,[row.id])).rows[0]};}));});
  app.delete('/personal-expenses/:id',authenticate,async(req,res)=>{await transaction(pool,async client=>{const row=await own(client,req);await client.query('DELETE FROM personal_expenses WHERE id=$1',[row.id]);});res.status(204).end();});
}
