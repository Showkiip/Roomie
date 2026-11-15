import assert from 'node:assert/strict';
import { createHash,randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { after,before,beforeEach,describe,it } from 'node:test';
import pg from 'pg';
import { createApp } from '../src/app.js';
import { migrate } from '../src/migrations.js';
import { addDays,assignedMembers,recurrenceDates,rotationMember } from '../src/recurrence.js';

const schema=`roomie_everyday_test_${randomUUID().replaceAll('-','')}`;
const admin=new pg.Pool({connectionString:process.env.DATABASE_URL});
const pool=new pg.Pool({connectionString:process.env.DATABASE_URL,options:`-c search_path=${schema}`});
let server,base,david,alex,other;
let today='2026-10-13';
async function request(path,{token=david?.token,body,method=body?'POST':'GET'}={}){
 const response=await fetch(`${base}${path}`,{method,headers:{...(token?{Authorization:`Bearer ${token}`} : {}),...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
 return {status:response.status,body:response.status===204?null:await response.json()};
}
const post=(path,body,token)=>request(path,{token,body:{requestId:randomUUID(),...body}});
const expense=()=>post('/expenses',{description:'Groceries',totalMinor:3000,paidBy:alex.member.id,mode:'equal',memberIds:[david.member.id,alex.member.id]});
const weekly=(patch={})=>post('/chores',{title:'Clean kitchen',dueDate:today,intervalDays:7,rotationMemberIds:[david.member.id,alex.member.id],...patch});
const plan=(patch={})=>post('/chores/batch',{titles:['Clean kitchen','Clean washroom'],dueDate:today,intervalDays:7,rotationMemberIds:[david.member.id,alex.member.id],...patch});
const mine=async()=> (await request('/money')).body;

describe('everyday improvements with PostgreSQL',()=>{
 before(async()=>{
  await admin.query(`CREATE SCHEMA ${schema}`);
  await pool.query(await readFile(new URL('../sql/001_initial.sql',import.meta.url),'utf8'));
  await migrate(pool);
  server=createApp(pool,{maxAttempts:1000,today:()=>today}).listen(0,'127.0.0.1');
  await new Promise(resolve=>server.once('listening',resolve));base=`http://127.0.0.1:${server.address().port}`;
 });
 beforeEach(async()=>{
  today='2026-10-13';
  david=(await post('/apartments',{apartmentName:'Everyday test',displayName:'David',currency:'EUR'})).body;
  alex=(await post('/apartments/join',{inviteCode:david.apartment.inviteCode,displayName:'Alex'})).body;
  other=(await post('/apartments',{apartmentName:'Other',displayName:'Other'})).body;
 });
 after(async()=>{if(server)await new Promise(resolve=>server.close(resolve));await pool.end();await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);await admin.end();});
 it('uses calendar dates across leap years and rotates by scheduled dates',()=>{
  assert.equal(addDays('2028-02-28',1),'2028-02-29');assert.equal(addDays('2028-02-29',1),'2028-03-01');
  const series={start_date:'2026-10-13',interval_days:7,rotation_member_ids:['David','Alex']};
  assert.deepEqual(recurrenceDates(series,'2026-10-14','2026-11-03'),['2026-10-20','2026-10-27','2026-11-03']);
  assert.equal(rotationMember(series,'2026-10-20'),'Alex');assert.equal(rotationMember(series,'2026-10-27'),'David');
 });
 it('generates weekly turns once and does not skip a turn after late completion',async()=>{
  const first=(await weekly()).body.chore;assert.equal(first.assignedTo,david.member.id);
  today='2026-10-20';
  const lists=await Promise.all([request('/chores'),request('/chores'),request('/chores',{token:alex.token})]);
  assert.ok(lists.every(result=>result.body.chores.length===2));
  const second=lists[0].body.chores.find(c=>c.dueDate==='2026-10-20');assert.equal(second.assignedTo,alex.member.id);
  assert.equal((await request(`/chores/${first.id}`,{method:'PATCH',body:{completed:true}})).status,200);
  assert.equal((await request('/chores')).body.chores.find(c=>c.id===second.id).assignedTo,alex.member.id);
  assert.equal((await request(`/chores/${first.id}`,{method:'DELETE'})).status,204);
  assert.equal((await request('/chores')).body.chores.length,1);
  today='2026-10-27';assert.equal((await request('/chores')).body.chores.find(c=>c.dueDate===today).assignedTo,david.member.id);
 });
 it('shows next repeats after completion without generating future chores early',async()=>{
  const first=(await weekly()).body.chore;
  const upcoming=async()=> (await request('/chores')).body.upcoming.filter(turn=>turn.seriesId===first.repeat.id);
  const [next]=await upcoming();
  assert.deepEqual(next,{seriesId:first.repeat.id,title:first.title,dueDate:'2026-10-20',assignedMemberIds:[alex.member.id]});
  await request(`/chores/${first.id}`,{method:'PATCH',body:{completed:true,expectedVersion:first.version}});
  assert.deepEqual(await upcoming(),[next]);assert.deepEqual(await upcoming(),[next]);
  assert.equal((await request('/chores')).body.chores.length,1);
  assert.deepEqual((await request('/chores',{token:other.token})).body.upcoming,[]);
  today='2026-10-20';
  const results=await Promise.all([request('/chores'),request('/chores'),request('/chores',{token:alex.token})]);
  for(const result of results){
   assert.equal(result.body.chores.length,2);
   const due=result.body.chores.find(chore=>chore.dueDate===today);
   assert.equal(due.assignedTo,alex.member.id);assert.equal(due.completed,false);
   assert.equal(result.body.upcoming[0].dueDate,'2026-10-27');
   assert.deepEqual(result.body.upcoming[0].assignedMemberIds,[david.member.id]);
  }
 });
 it('projects daily, fortnightly and monthly repeats without moving their dates on completion',async()=>{
  today='2028-01-31';
  for(const [days,months,nextDate,after] of [[1,0,'2028-02-01','2028-02-02'],[14,0,'2028-02-14','2028-02-28'],[0,1,'2028-02-29','2028-03-31']]){
   today='2028-01-31';
   const first=(await weekly({title:`Schedule ${days}/${months}`,intervalDays:days,intervalMonths:months})).body.chore;
   await request(`/chores/${first.id}`,{method:'PATCH',body:{completed:true}});
   const preview=(await request('/chores')).body.upcoming.find(turn=>turn.seriesId===first.repeat.id);
   assert.equal(preview.dueDate,nextDate);assert.deepEqual(preview.assignedMemberIds,[alex.member.id]);
   today=nextDate;
   const feed=(await request('/chores')).body;
   const due=feed.chores.filter(chore=>chore.repeat?.id===first.repeat.id && chore.dueDate===nextDate);
   assert.equal(due.length,1);assert.equal(due[0].assignedTo,alex.member.id);
   assert.equal(feed.upcoming.find(turn=>turn.seriesId===first.repeat.id).dueDate,after);
   await request(`/chore-series/${first.repeat.id}/stop`,{body:{}});
  }
 });
 it('does not show stopped or one-time chores as next repeats',async()=>{
  await weekly({title:'One time',intervalDays:0});
  const first=(await weekly()).body.chore;
  assert.equal((await request('/chores')).body.upcoming.length,1);
  await request(`/chore-series/${first.repeat.id}/stop`,{body:{}});
  assert.deepEqual((await request('/chores')).body.upcoming,[]);
 });
 it('keeps calendar-month anchors across short months, leap years and year boundaries',()=>{
  const series={start_date:'2026-01-31',interval_days:0,interval_months:1,rotation_member_ids:['David','Alex']};
  assert.deepEqual(recurrenceDates(series,'2026-01-31','2026-04-30'),['2026-01-31','2026-02-28','2026-03-31','2026-04-30']);
  assert.deepEqual(recurrenceDates(series,'2026-02-28','2026-03-31'),['2026-02-28','2026-03-31']);
  assert.deepEqual(recurrenceDates(series,'2026-03-01','2026-03-30'),[]);
  assert.equal(rotationMember(series,'2026-02-28'),'Alex');assert.equal(rotationMember(series,'2026-03-31'),'David');
  assert.deepEqual(recurrenceDates({...series,start_date:'2027-12-31'},'2027-12-31','2028-03-31'),['2027-12-31','2028-01-31','2028-02-29','2028-03-31']);
  assert.deepEqual(assignedMembers({...series,assignment_mode:'together'},'2026-02-28'),['David','Alex']);
 });
 it('creates a monthly multi-chore plan, shares out first turns and restores the month anchor',async()=>{
  today='2026-01-31';
  const result=await plan({intervalDays:0,intervalMonths:1});assert.equal(result.status,201);
  assert.deepEqual(result.body.chores.map(c=>c.assignedMemberIds),[[david.member.id],[alex.member.id]]);
  assert.ok(result.body.chores.every(c=>c.repeat.intervalMonths===1 && c.repeat.assignmentMode==='rotate'));
  today='2026-02-28';
  const february=(await request('/chores')).body.chores.filter(c=>c.dueDate===today);
  assert.equal(february.length,2);assert.equal(february.find(c=>c.title==='Clean kitchen').assignedTo,alex.member.id);
  today='2026-03-31';
  const march=(await request('/chores')).body.chores.filter(c=>c.dueDate===today);
  assert.equal(march.length,2);assert.equal(march.find(c=>c.title==='Clean kitchen').assignedTo,david.member.id);
 });
 it('gives all selected roommates shared fortnightly chores and individual reminder feeds',async()=>{
  const created=await plan({intervalDays:14,assignmentMode:'together'});assert.equal(created.status,201);
  assert.ok(created.body.chores.every(c=>c.assignedMemberIds.length===2));
  for(const token of [david.token,alex.token]){
   const feed=(await request('/reminders',{token})).body.chores;
   assert.equal(feed.length,6);assert.ok(feed.some(c=>c.dueDate==='2026-10-27'));
  }
  today='2026-10-27';const chores=(await request('/chores')).body.chores;
  assert.equal(chores.length,4);assert.ok(chores.every(c=>c.assignedMemberIds.includes(alex.member.id) && c.assignedMemberIds.includes(david.member.id)));
 });
 it('shares one-off chores out or assigns all selected roommates together without repeats',async()=>{
  const shared=(await plan({intervalDays:0,dueDate:null})).body.chores;
  assert.deepEqual(shared.map(c=>c.assignedMemberIds),[[david.member.id],[alex.member.id]]);assert.ok(shared.every(c=>c.repeat===null && c.dueDate===null));
  const together=(await plan({intervalDays:0,assignmentMode:'together'})).body.chores;
  assert.ok(together.every(c=>c.assignedMemberIds.length===2 && c.repeat===null));
 });
 it('rejects invalid whole plans before writing chores or repeat series',async()=>{
  for(const patch of [{titles:[]},{titles:['Kitchen',' kitchen ']},{titles:['Valid',' ']},{titles:Array.from({length:21},(_,i)=>`Chore ${i}`)},{rotationMemberIds:[]},{rotationMemberIds:[other.member.id]},{rotationMemberIds:[david.member.id,david.member.id]},{assignmentMode:'bad'},{intervalDays:7,intervalMonths:1},{intervalDays:0,intervalMonths:2}])assert.equal((await plan(patch)).status,400);
  assert.equal((await request('/chores')).body.chores.length,0);
  assert.equal((await pool.query('SELECT count(*) FROM chore_series WHERE apartment_id=$1',[david.apartment.id])).rows[0].count,'0');
 });
 it('records a whole chore plan once on concurrent retries and rejects changed submissions',async()=>{
  const patch={requestId:randomUUID()};const replies=await Promise.all([plan(patch),plan(patch)]);
  assert.ok(replies.every(r=>r.status===201));assert.deepEqual(replies[0].body,replies[1].body);
  assert.equal((await request('/chores')).body.chores.length,2);
  assert.equal((await plan({...patch,titles:['Different']})).status,409);
 });
 it('switches just one unavailable roommate’s turn, audits once and moves its reminders',async()=>{
  const first=(await weekly()).body.chore;
  const body={assignedMemberIds:[alex.member.id],expectedAssignedMemberIds:first.assignedMemberIds,reason:'David is away'};
  const replies=await Promise.all([request(`/chores/${first.id}/assignment`,{method:'PATCH',body}),request(`/chores/${first.id}/assignment`,{method:'PATCH',body})]);
  assert.ok(replies.every(r=>r.status===200));assert.ok(replies.every(r=>r.body.chore.assignmentReason==='David is away' && r.body.chore.assignmentChangedBy===david.member.id));
  assert.equal((await pool.query('SELECT count(*) FROM chore_assignment_changes WHERE chore_id=$1',[first.id])).rows[0].count,'1');
  assert.ok(!(await request('/reminders')).body.chores.some(c=>c.dueDate===today));
  assert.ok((await request('/reminders',{token:alex.token})).body.chores.some(c=>c.dueDate===today));
  today='2026-10-20';assert.equal((await request('/chores')).body.chores.find(c=>c.dueDate===today).assignedTo,alex.member.id);
  today='2026-10-27';assert.equal((await request('/chores')).body.chores.find(c=>c.dueDate===today).assignedTo,david.member.id);
 });
 it('switches a turn to multiple roommates and rejects stale competing assignments',async()=>{
  const first=(await weekly()).body.chore;
  const body={assignedMemberIds:[david.member.id,alex.member.id],expectedAssignedMemberIds:first.assignedMemberIds};
  const changed=await request(`/chores/${first.id}/assignment`,{method:'PATCH',body});assert.equal(changed.status,200);assert.equal(changed.body.chore.assignedMemberIds.length,2);
  assert.equal((await request(`/chores/${first.id}/assignment`,{method:'PATCH',body:{...body,assignedMemberIds:[alex.member.id]}})).status,409);
  assert.equal((await request(`/chores/${first.id}/assignment`,{method:'PATCH',body:{...body,expectedAssignedMemberIds:changed.body.chore.assignedMemberIds,assignedMemberIds:[alex.member.id]}})).status,200);
 });
 it('enforces switch membership, expected state, unfinished status and apartment isolation',async()=>{
  const first=(await weekly()).body.chore;const body={assignedMemberIds:[alex.member.id],expectedAssignedMemberIds:first.assignedMemberIds};
  for(const patch of [{assignedMemberIds:[]},{assignedMemberIds:[other.member.id]},{assignedMemberIds:[alex.member.id,alex.member.id]},{expectedAssignedMemberIds:null},{expectedAssignedMemberIds:['bad']},{reason:''}])assert.equal((await request(`/chores/${first.id}/assignment`,{method:'PATCH',body:{...body,...patch}})).status,400);
  assert.equal((await request(`/chores/${first.id}/assignment`,{method:'PATCH',body,token:other.token})).status,404);
  await request(`/chores/${first.id}`,{method:'PATCH',body:{completed:true}});
  assert.equal((await request(`/chores/${first.id}/assignment`,{method:'PATCH',body})).status,409);
  assert.equal((await pool.query('SELECT count(*) FROM chore_assignment_changes WHERE chore_id=$1',[first.id])).rows[0].count,'0');
 });
 it('validates repeat participants, recurrence and first dates without writing',async()=>{
  for(const patch of [{intervalDays:2},{rotationMemberIds:[]},{rotationMemberIds:[david.member.id,david.member.id]},{rotationMemberIds:[other.member.id]},{dueDate:null},{dueDate:'2024-01-01'}])assert.equal((await weekly(patch)).status,400);
  assert.equal((await request('/chores')).body.chores.length,0);
 });
 it('creates only one repeating chore when its submitted request is retried concurrently',async()=>{
  const body={requestId:randomUUID(),title:'Weekly kitchen',dueDate:today,intervalDays:7,rotationMemberIds:[david.member.id,alex.member.id]};
  const replies=await Promise.all([post('/chores',body),post('/chores',body)]);
  assert.ok(replies.every(r=>r.status===201));assert.equal(replies[0].body.chore.id,replies[1].body.chore.id);
  assert.equal((await request('/chores')).body.chores.length,1);
  assert.equal((await post('/chores',{...body,title:'Different chore'})).status,409);
 });
 it('projects only the current member’s reminders and stops future repeats safely',async()=>{
  const first=(await weekly({dueDate:'2026-10-20'})).body.chore;
  const mine=(await request('/reminders')).body;
  const theirs=(await request('/reminders',{token:alex.token})).body;
  assert.equal(mine.chores[0].dueDate,'2026-10-20');assert.equal(theirs.chores[0].dueDate,'2026-10-27');
  assert.equal((await post(`/chore-series/${first.repeat.id}/stop`,{},other.token)).status,404);
  assert.equal((await post(`/chore-series/${first.repeat.id}/stop`,{},alex.token)).status,403);
  assert.equal((await post(`/chore-series/${first.repeat.id}/stop`,{})).status,200);
  assert.deepEqual((await request('/reminders')).body.chores,[]);
  today='2026-11-03';assert.deepEqual((await request('/chores')).body.chores,[]);
 });
 it('returns pending receipts as reminder data without another apartment’s data',async()=>{
  const receipt=(await post('/receipts',{description:'Food',paidBy:david.member.id,items:[{name:'Milk',amountMinor:150}]})).body.receiptId;
  assert.equal((await request('/reminders',{token:alex.token})).body.receipts[0].id,receipt);
  assert.deepEqual((await request('/reminders',{token:other.token})).body.receipts,[]);
  const item=(await request('/receipts')).body.receipts[0].items[0];
  await request(`/receipts/${receipt}/items/${item.id}`,{method:'PATCH',token:alex.token,body:{claimed:true}});
  assert.deepEqual((await request('/reminders',{token:alex.token})).body.receipts,[]);
 });
 it('undoes an expense exactly once, preserves its history and enforces ownership',async()=>{
  const id=(await expense()).body.expenseId;const body={requestId:randomUUID(),reason:'Entered twice'};
  assert.equal((await post(`/expenses/${id}/void`,body,other.token)).status,404);
  assert.equal((await post(`/expenses/${id}/void`,body,alex.token)).status,403);
  assert.equal((await post(`/expenses/${id}/void`,{reason:''})).status,400);
  const replies=await Promise.all([post(`/expenses/${id}/void`,body),post(`/expenses/${id}/void`,body)]);
  assert.ok(replies.every(r=>r.status===200));assert.deepEqual(replies[0].body,replies[1].body);
  const money=await mine();assert.ok(money.balances.every(b=>b.balanceMinor===0));
  assert.equal(money.expenses[0].totalMinor,3000);assert.ok(money.expenses[0].voidedAt);assert.equal(money.expenses[0].correctionReason,'Entered twice');
  assert.equal((await post(`/expenses/${id}/void`,{reason:'Second correction'})).status,200);
  assert.equal((await mine()).expenses[0].correctionReason,'Entered twice');
 });
 it('undoes payment and contribution entries with correct balance and fund signs',async()=>{
  await expense();const payment=(await post('/settlements',{toMember:alex.member.id,amountMinor:1500})).body.settlementId;
  assert.ok((await mine()).balances.every(b=>b.balanceMinor===0));
  assert.equal((await post(`/settlements/${payment}/void`,{reason:'Payment not made'},alex.token)).status,403);
  assert.equal((await post(`/settlements/${payment}/void`,{reason:'Payment not made'})).status,200);
  assert.equal((await mine()).balances.find(b=>b.memberId===david.member.id).balanceMinor,-1500);
  const fund=(await post('/contributions',{title:'Party',targetMinor:10000})).body.contributionId;
  const entry=(await post(`/contributions/${fund}/entries`,{amountMinor:6500})).body.entryId;
  assert.equal((await mine()).contributions[0].contributedMinor,6500);
  assert.equal((await post(`/contribution-entries/${entry}/void`,{reason:'Wrong contribution'},alex.token)).status,403);
  assert.equal((await post(`/contribution-entries/${entry}/void`,{reason:'Wrong contribution'})).status,200);
  const result=await mine();assert.equal(result.contributions[0].contributedMinor,0);assert.ok(result.contributions[0].entries[0].voidedAt);
  assert.equal(result.balances.find(b=>b.memberId===david.member.id).balanceMinor,-1500);
 });
 it('recovers the same member and balance, revokes old devices and tolerates a lost response',async()=>{
  await expense();const key=(await post('/identity/recovery',{})).body.recoveryKey;
  const stored=(await pool.query('SELECT key_hash FROM member_recovery WHERE member_id=$1',[david.member.id])).rows[0];
  assert.equal(stored.key_hash,createHash('sha256').update(key).digest('hex'));
  const body={requestId:randomUUID(),recoveryKey:key};
  const restored=await post('/identity/recover',body,null);assert.equal(restored.status,200);
  assert.equal(restored.body.member.id,david.member.id);assert.equal(restored.body.apartment.id,david.apartment.id);
  const retry=await post('/identity/recover',body,null);assert.equal(retry.body.token,restored.body.token);
  assert.equal((await request('/me')).status,401);
  assert.equal((await request('/members',{token:restored.body.token})).body.members.length,2);
  assert.equal((await request('/money',{token:restored.body.token})).body.balances.find(b=>b.memberId===david.member.id).balanceMinor,-1500);
  assert.equal((await post('/identity/recover',{recoveryKey:key},null)).status,400);
  assert.equal((await request('/me',{token:alex.token})).status,200);
 });
 it('rotates and revokes recovery keys without accepting the apartment invitation as recovery',async()=>{
  const old=(await post('/identity/recovery',{})).body.recoveryKey;
  const latest=(await post('/identity/recovery',{})).body.recoveryKey;
  assert.equal((await post('/identity/recover',{recoveryKey:old},null)).status,400);
  assert.equal((await request('/identity/recovery',{method:'DELETE'})).status,204);
  assert.equal((await post('/identity/recover',{recoveryKey:latest},null)).status,400);
  assert.equal((await post('/identity/recover',{recoveryKey:david.apartment.inviteCode},null)).status,400);
  assert.equal((await request('/me')).status,200);
 });
 it('serializes simultaneous recovery retries and retains all upgraded data',async()=>{
  const key=(await post('/identity/recovery',{})).body.recoveryKey;const body={recoveryKey:key,requestId:randomUUID()};
  const replies=await Promise.all([post('/identity/recover',body,null),post('/identity/recover',body,null)]);
  assert.ok(replies.every(r=>r.status===200));assert.equal(replies[0].body.token,replies[1].body.token);
  await migrate(pool);assert.equal((await request('/members',{token:replies[0].body.token})).body.members.length,2);
  assert.equal((await pool.query('SELECT count(*) FROM sessions WHERE member_id=$1',[david.member.id])).rows[0].count,'1');
 });
});
