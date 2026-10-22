import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {after,before,beforeEach,afterEach,describe,it} from 'node:test';
import pg from 'pg';
import {createApp} from '../src/app.js';
import {migrate} from '../src/migrations.js';
import {equalShares} from '../src/money.js';

const schema=`roomie_ai_${randomUUID().replaceAll('-','')}`;
const admin=new pg.Pool({connectionString:process.env.DATABASE_URL});
const pool=new pg.Pool({connectionString:process.env.DATABASE_URL,options:`-c search_path=${schema}`});
let server,base,alex,sam,lee,other,proposal,context,providerError;
async function request(path,{body,method=body?'POST':'GET',token=alex?.token}={}){
 const res=await fetch(`${base}${path}`,{method,headers:{...(token?{Authorization:`Bearer ${token}`} : {}),...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
 return {status:res.status,body:res.status===204?null:await res.json()};
}
const post=(path,body,token)=>request(path,{body:{requestId:randomUUID(),...body},token});
const receipt=(patch={})=>({description:'Weekly groceries',paidBy:alex.member.id,memberIds:[alex.member.id,sam.member.id,lee.member.id],items:[{name:'Milk',amountMinor:75},{name:'Bread',amountMinor:25}],printedTotalMinor:100,...patch});
const count=async(table)=>Number((await pool.query(`SELECT count(*) FROM ${table} WHERE apartment_id=$1`,[alex.apartment.id])).rows[0].count);

describe('AI-assisted household workflows',{concurrency:false},()=>{
 before(async()=>{await admin.query(`CREATE SCHEMA ${schema}`);await migrate(pool);});
 beforeEach(async()=>{
  context=null;providerError=false;proposal=null;
  server=createApp(pool,{maxAttempts:1000,today:()=> '2026-10-19',receiptReader:async(_image,currency)=>({currency,totalMinor:9001,items:[{name:'Party food',amountMinor:9001}]}),chorePlanner:async value=>{context=value;if(providerError)throw Error('Provider secret must stay private');return proposal??{summary:'A weekly kitchen plan for review.',tasks:[{title:'Clean kitchen',steps:['Wipe counters.','Clean the sink.'],assignedKeys:[value.members[0].key],dueDate:'2026-10-19',repeat:'weekly'}]};}}).listen(0,'127.0.0.1');
  await new Promise(resolve=>server.once('listening',resolve));base=`http://127.0.0.1:${server.address().port}`;
  alex=(await post('/apartments',{apartmentName:'AI home',displayName:'Alex'})).body;
  sam=(await post('/apartments/join',{displayName:'Sam',inviteCode:alex.apartment.inviteCode})).body;
  lee=(await post('/apartments/join',{displayName:'Lee',inviteCode:alex.apartment.inviteCode})).body;
  other=(await post('/apartments',{apartmentName:'Other',displayName:'Other'})).body;
 });
 afterEach(async()=>{await new Promise(resolve=>server.close(resolve));});
 after(async()=>{await pool.end();await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);await admin.end();});
 it('previews AI chores without writing or leaking another apartment into the prompt',async()=>{
  assert.equal((await request('/chores/ai/capabilities')).body.enabled,true);
  const result=await request('/chores/ai/plan',{body:{prompt:'Alex kitchen saaf kare har Monday'}});
  assert.equal(result.status,200);assert.equal(result.body.tasks[0].title,'Clean kitchen');assert.equal(result.body.tasks[0].intervalDays,7);
  assert.match(result.body.tasks[0].description,/Clean the sink/);assert.equal(await count('chores'),0);
  assert.equal(context.members.length,3);assert.ok(context.members.every(m=>!('id' in m)));assert.ok(!JSON.stringify(context).includes(other.member.id));
  assert.equal((await request('/chores/ai/plan',{body:{prompt:'  '}})).status,400);
  assert.equal((await request('/chores/ai/plan',{body:{prompt:'Plan'},token:null})).status,401);
 });
 it('rejects malformed AI output and sanitized provider failures without creating tasks',async()=>{
  for(const bad of [null,{}, {summary:'Bad',tasks:[]},{summary:'Bad',tasks:[{title:'Kitchen',steps:['Wipe'],assignedKeys:['outsider'],dueDate:'2026-10-19',repeat:'weekly'}]},{summary:'Bad',tasks:[{title:'Kitchen',steps:['Wipe'],assignedKeys:['roommate_1'],dueDate:'2026-02-30',repeat:'weekly'}]}]){
   proposal=bad??{};assert.equal((await request('/chores/ai/plan',{body:{prompt:'Plan chores'}})).status,502);
  }
  providerError=true;const failed=await request('/chores/ai/plan',{body:{prompt:'Plan chores'}});
  assert.equal(failed.status,429); // Five preceding attempts used this request window.
  assert.equal(await count('chores'),0);
 });
 it('does not expose raw provider errors',async()=>{
  providerError=true;const result=await request('/chores/ai/plan',{body:{prompt:'Plan chores'}});
  assert.equal(result.status,502);assert.ok(!result.body.error.includes('secret'));
 });
 it('atomically confirms reviewed tasks with distinct assignments and exact retry protection',async()=>{
  const tasks=[{title:'Kitchen',description:'Wipe the sink.',assignedMemberIds:[alex.member.id],dueDate:'2026-10-19',intervalDays:7,assignmentMode:'together'},{title:'Trash',description:'Replace the bag.',assignedMemberIds:[sam.member.id],dueDate:'2026-10-20',intervalDays:0,assignmentMode:'together'}];
  const body={requestId:randomUUID(),tasks};const replies=await Promise.all([post('/chores/plan',body),post('/chores/plan',body)]);
  assert.ok(replies.every(r=>r.status===201));assert.deepEqual(replies[0].body,replies[1].body);assert.equal(await count('chores'),2);
  assert.deepEqual(replies[0].body.chores.map(c=>c.assignedMemberIds),[[alex.member.id],[sam.member.id]]);
  assert.equal((await post('/chores/plan',{...body,tasks:[{...tasks[0],title:'Changed'}]})).status,409);
 });
 it('rolls back an entire reviewed plan if a later assignment belongs to another apartment',async()=>{
  const tasks=[{title:'Kitchen',assignedMemberIds:[alex.member.id]},{title:'Trash',assignedMemberIds:[other.member.id]}];
  assert.equal((await post('/chores/plan',{tasks})).status,400);assert.equal(await count('chores'),0);
  assert.equal((await post('/chores/plan',{tasks:[]})).status,400);
 });
 it('saves reviewed receipt items and a three-person equal split in one transaction',async()=>{
  const result=await post('/receipts/quick-split',receipt());assert.equal(result.status,201);
  assert.deepEqual(result.body.shares,equalShares(100,[alex.member.id,sam.member.id,lee.member.id]));
  assert.equal(result.body.shares.reduce((sum,s)=>sum+s.amountMinor,0),100);
  assert.equal(await count('expenses'),1);assert.equal(await count('receipts'),1);
  const money=(await request('/money')).body;assert.equal(money.balances.reduce((sum,b)=>sum+b.balanceMinor,0),0);
  assert.deepEqual(money.expenses[0].receiptItems,[{name:'Milk',amountMinor:75},{name:'Bread',amountMinor:25}]);
  assert.equal((await request('/receipts')).body.receipts.length,0);
  assert.equal((await request('/money',{token:other.token})).body.expenses.length,0);
 });
 it('records only one expense and receipt on concurrent retries and rejects altered retries',async()=>{
  const body={requestId:randomUUID(),...receipt()};const replies=await Promise.all([post('/receipts/quick-split',body),post('/receipts/quick-split',body)]);
  assert.ok(replies.every(r=>r.status===201));assert.deepEqual(replies[0].body,replies[1].body);
  assert.equal(await count('expenses'),1);assert.equal(await count('receipts'),1);
  assert.equal((await post('/receipts/quick-split',{...body,description:'Changed'})).status,409);
 });
 it('rejects invalid participants, payers, items and total mismatches without financial writes',async()=>{
  for(const patch of [{memberIds:[]},{memberIds:[other.member.id]},{paidBy:other.member.id},{items:[]},{items:[{name:'',amountMinor:100}]},{items:[{name:'Milk',amountMinor:-1}]},{printedTotalMinor:101}])assert.equal((await post('/receipts/quick-split',receipt(patch))).status,400);
  assert.equal(await count('expenses'),0);assert.equal(await count('receipts'),0);
 });
 it('supports a reviewed subset and a payer outside that subset',async()=>{
  const result=await post('/receipts/quick-split',receipt({memberIds:[sam.member.id,lee.member.id]}));
  assert.equal(result.status,201);assert.equal(result.body.shares.length,2);assert.ok(!result.body.shares.some(s=>s.memberId===alex.member.id));
  const money=(await request('/money')).body;assert.equal(money.balances.find(b=>b.memberId===alex.member.id).balanceMinor,100);
 });
 it('automatically splits a scanned party receipt three ways in a five-person household, once',async()=>{
  const absent=[];
  for(const displayName of ['Jules','Robin'])absent.push((await post('/apartments/join',{displayName,inviteCode:alex.apartment.inviteCode})).body);
  const scanned=await post('/receipts/scan',{image:'data:image/jpeg;base64,YQ=='});
  assert.equal(scanned.status,200);assert.equal(await count('expenses'),0);
  const body=receipt({requestId:randomUUID(),description:'Friday party',items:scanned.body.items,printedTotalMinor:scanned.body.totalMinor,automatic:true});
  const replies=await Promise.all([post('/receipts/quick-split',body),post('/receipts/quick-split',body)]);
  assert.ok(replies.every(r=>r.status===201));assert.deepEqual(replies[0].body,replies[1].body);
  const shares=equalShares(9001,body.memberIds);
  assert.deepEqual(replies[0].body.shares,shares);assert.equal(await count('expenses'),1);assert.equal(await count('receipts'),1);
  for(const roommate of [alex,sam,lee,...absent]){
   const money=(await request('/money',{token:roommate.token})).body;
   assert.deepEqual(money.expenses[0].shares.sort((a,b)=>a.memberId.localeCompare(b.memberId)),shares);
   const own=money.balances.find(b=>b.memberId===roommate.member.id).balanceMinor;
   const share=shares.find(s=>s.memberId===roommate.member.id)?.amountMinor??0;
   assert.equal(own,roommate.member.id===alex.member.id?9001-share:share ? -share : 0);
  }
  assert.equal((await request('/receipts')).body.receipts.length,0);
 });
 it('requires a readable matching printed total for automatic saves and permits manual corrections',async()=>{
  for(const printedTotalMinor of [null,undefined,99,0,-1])assert.equal((await post('/receipts/quick-split',receipt({automatic:true,printedTotalMinor}))).status,400);
  assert.equal(await count('expenses'),0);assert.equal(await count('receipts'),0);
  assert.equal((await post('/receipts/quick-split',receipt({automatic:false,printedTotalMinor:null}))).status,201);
 });
 it('shares noticeboard posts only within the apartment and enforces author controls',async()=>{
  const saved=await post('/noticeboard',{body:'Recycling is collected on Friday.'});assert.equal(saved.status,201);
  const n=saved.body.note;assert.equal((await request('/noticeboard',{token:sam.token})).body.notes[0].id,n.id);
  assert.equal((await request('/noticeboard',{token:other.token})).body.notes.length,0);
  const body={body:'Saturday now.',expectedVersion:n.version};
  assert.equal((await request(`/noticeboard/${n.id}`,{method:'PATCH',body,token:sam.token})).status,403);
  assert.equal((await request(`/noticeboard/${n.id}`,{method:'PATCH',body,token:other.token})).status,404);
  assert.equal((await request(`/noticeboard/${n.id}`,{method:'PATCH',body})).status,200);
  assert.equal((await request(`/noticeboard/${n.id}`,{method:'PATCH',body})).status,409);
  assert.equal((await request(`/noticeboard/${n.id}`,{method:'DELETE',body:{expectedVersion:2}})).status,204);
 });
 it('deduplicates noticeboard posts and validates their text',async()=>{
  const body={requestId:randomUUID(),body:'Thank you for cleaning the kitchen!'};
  const replies=await Promise.all([post('/noticeboard',body),post('/noticeboard',body)]);assert.ok(replies.every(r=>r.status===201));assert.equal(await count('apartment_notes'),1);
  assert.equal((await post('/noticeboard',{...body,body:'Different'})).status,409);
  assert.equal((await post('/noticeboard',{body:' '})).status,400);
 });
});
