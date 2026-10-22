import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {after,before,beforeEach,describe,it} from 'node:test';
import pg from 'pg';
import {createApp} from '../src/app.js';
import {migrate} from '../src/migrations.js';
import {csvCell} from '../src/money-reports.js';

const schema=`roomie_tools_${randomUUID().replaceAll('-','')}`;
const admin=new pg.Pool({connectionString:process.env.DATABASE_URL});
const pool=new pg.Pool({connectionString:process.env.DATABASE_URL,options:`-c search_path=${schema}`});
let server,base,alex,sam,lee,other,day;
async function request(path,{body,method=body?'POST':'GET',token=alex?.token}={}){
  const response=await fetch(`${base}${path}`,{method,headers:{...(token?{Authorization:`Bearer ${token}`} : {}),...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
  return {status:response.status,body:response.status===204?null:await response.json()};
}
const post=(path,body,token)=>request(path,{body:{requestId:randomUUID(),...body},token});
const patch=(path,body,token)=>request(path,{body,method:'PATCH',token});
const members=()=>[alex.member.id,sam.member.id,lee.member.id];
async function rotation(extra={}){
  const input={titles:['Kitchen','Bathroom','Trash'],memberIds:members(),assignmentMode:'rotate',balanceAssignments:false,chorePoints:[3,3,1],...extra};
  const plan=await post('/chores/distribution-preview',input);assert.equal(plan.status,200);
  return post('/chores/batch',{...input,rotationMemberIds:input.memberIds,autoAssign:true,distributionVersion:plan.body.version,intervalDays:7,dueDate:day});
}
const createItem=(extra={})=>post('/shopping',{name:'Milk',quantity:'2 bottles',notes:'Oat milk, unsweetened',...extra});
const createEvent=(extra={})=>post('/events',{title:'Boiler inspection',date:day,time:'18:30',location:'At home',description:'Please leave the cupboard clear.',...extra});
const expense=(extra={})=>post('/expenses',{description:'Groceries',totalMinor:100,paidBy:alex.member.id,mode:'equal',memberIds:members(),...extra});

describe('fair rotation and household tools',{concurrency:false},()=>{
  before(async()=>{await admin.query(`CREATE SCHEMA ${schema}`);await migrate(pool);server=createApp(pool,{maxAttempts:1000,today:()=>day}).listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));base=`http://127.0.0.1:${server.address().port}`;});
  beforeEach(async()=>{
    day='2026-10-19';
    alex=(await post('/apartments',{apartmentName:'Our home',displayName:'Alex'})).body;
    sam=(await post('/apartments/join',{inviteCode:alex.apartment.inviteCode,displayName:'Sam'})).body;
    lee=(await post('/apartments/join',{inviteCode:alex.apartment.inviteCode,displayName:'Lee'})).body;
    other=(await post('/apartments',{apartmentName:'Other home',displayName:'Other'})).body;
  });
  after(async()=>{if(server)await new Promise(resolve=>server.close(resolve));await pool.end();await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);await admin.end();});
  it('rotates each chore through every roommate once per cycle and reports the next scheduled owner',async()=>{
    const saved=await rotation();assert.equal(saved.status,201);
    const kitchen=saved.body.chores[0];assert.equal(kitchen.assignedTo,alex.member.id);assert.equal(kitchen.points,3);
    assert.deepEqual(kitchen.nextTurn,{dueDate:'2026-10-26',assignedMemberIds:[sam.member.id]});
    day='2026-11-09';
    const turns=(await request('/chores')).body.chores.filter(c=>c.repeat.id===kitchen.repeat.id).sort((a,b)=>a.dueDate.localeCompare(b.dueDate));
    assert.deepEqual(turns.map(c=>c.assignedTo),[...members(),alex.member.id]);
    await patch(`/chores/${kitchen.id}`,{completed:true});
    const repeated=(await request('/chores')).body.chores.filter(c=>c.repeat.id===kitchen.repeat.id);assert.equal(repeated.length,4);
    assert.equal(repeated.find(c=>c.dueDate===day).assignedTo,alex.member.id);
  });
  it('honors custom participant order and validates effort weights before writing',async()=>{
    const result=await rotation({memberIds:[lee.member.id,alex.member.id,sam.member.id]});assert.equal(result.status,201);
    assert.deepEqual(result.body.chores.map(c=>c.assignedTo),[lee.member.id,alex.member.id,sam.member.id]);
    for(const chorePoints of [[0,1,1],[11,1,1],[1.2,1,1],[1],['3',1,1]])assert.equal((await post('/chores/distribution-preview',{titles:['A','B','C'],memberIds:members(),chorePoints})).status,400);
  });
  it('balances heavier new chores against estimated existing responsibilities',async()=>{
    const p=(await post('/chores/distribution-preview',{titles:['Heavy'],memberIds:[alex.member.id],chorePoints:[8]})).body;
    assert.equal((await post('/chores/batch',{titles:['Heavy'],rotationMemberIds:[alex.member.id],assignmentMode:'fixed',chorePoints:[8],autoAssign:true,distributionVersion:p.version,intervalDays:7,dueDate:day})).status,201);
    const next=(await post('/chores/distribution-preview',{titles:['Kitchen','Bathroom'],memberIds:members(),chorePoints:[3,3],assignmentMode:'rotate'})).body;
    assert.deepEqual(next.assignments.map(c=>c.memberId),[sam.member.id,lee.member.id]);
  });
  it('updates roster/order from a selected turn, reanchors rotation and preserves completed history and cover',async()=>{
    const kitchen=(await rotation()).body.chores[0];
    await patch(`/chores/${kitchen.id}`,{completed:true});
    day='2026-10-26';const current=(await request('/chores')).body.chores.find(c=>c.repeat.id===kitchen.repeat.id && !c.completed);
    await patch(`/chores/${current.id}/assignment`,{assignedMemberIds:[alex.member.id],expectedAssignedMemberIds:current.assignedMemberIds,reason:'Sam is sick'});
    const body={title:'Kitchen routine',description:'Sink and counters',assignmentMode:'rotate',assignedMemberIds:[lee.member.id,sam.member.id],points:5,fromChoreId:current.id,expectedVersion:current.repeat.version};
    assert.equal((await patch(`/chore-series/${current.repeat.id}/plan`,body,sam.token)).status,403);
    assert.equal((await patch(`/chore-series/${current.repeat.id}/plan`,body)).status,200);
    assert.equal((await patch(`/chore-series/${current.repeat.id}/plan`,body)).status,409);
    let all=(await request('/chores')).body.chores;
    const old=all.find(c=>c.id===kitchen.id),covered=all.find(c=>c.id===current.id);
    assert.equal(old.points,3);assert.equal(old.title,'Kitchen');assert.deepEqual(covered.regularMemberIds,[lee.member.id]);assert.deepEqual(covered.assignedMemberIds,[alex.member.id]);
    assert.deepEqual(covered.nextTurn,{dueDate:'2026-11-02',assignedMemberIds:[sam.member.id]});
    day='2026-11-09';all=(await request('/chores')).body.chores.filter(c=>c.repeat.id===kitchen.repeat.id);
    assert.equal(all.find(c=>c.dueDate==='2026-11-02').assignedTo,sam.member.id);assert.equal(all.find(c=>c.dueDate===day).assignedTo,lee.member.id);
  });
  it('converts a fixed plan into a rotation without restarting its calendar',async()=>{
    const fixed=(await post('/chores',{title:'Kitchen',dueDate:day,intervalDays:7,assignmentMode:'fixed',rotationMemberIds:[alex.member.id]})).body.chore;
    const result=await patch(`/chore-series/${fixed.repeat.id}/plan`,{title:fixed.title,assignedMemberIds:members(),assignmentMode:'rotate',fromChoreId:fixed.id,expectedVersion:fixed.repeat.version});assert.equal(result.status,200);
    assert.equal((await request('/chores')).body.chores[0].nextTurn.assignedMemberIds[0],sam.member.id);
  });
  it('credits completed effort once to actual assignees, reverses reopened/deleted turns and scopes the scorecard',async()=>{
    const c=(await rotation()).body.chores[0];await patch(`/chores/${c.id}/assignment`,{assignedMemberIds:[sam.member.id],expectedAssignedMemberIds:c.assignedMemberIds,reason:'Cover'});
    await patch(`/chores/${c.id}`,{completed:true});await patch(`/chores/${c.id}`,{completed:true});
    await pool.query('UPDATE chores SET completed_at=$1 WHERE id=$2',[`${day}T12:00:00Z`,c.id]);
    let score=(await request('/chores/workload')).body;assert.equal(score.members.find(m=>m.memberId===sam.member.id).completedPoints,3);assert.equal(score.members.find(m=>m.memberId===alex.member.id).completedPoints,0);
    assert.equal((await request('/chores/workload',{token:other.token})).body.members.length,1);
    await patch(`/chores/${c.id}`,{completed:false});score=(await request('/chores/workload')).body;assert.ok(score.members.every(m=>m.completedPoints===0));
  });
  it('creates shared tagged lists and atomically deduplicates item/list creation',async()=>{
    const listBody={requestId:randomUUID(),name:'Hardware',tag:'repairs'};
    const lists=await Promise.all([post('/shopping-lists',listBody),post('/shopping-lists',listBody)]);assert.ok(lists.every(r=>r.status===201));assert.equal(lists[0].body.list.id,lists[1].body.list.id);
    const itemBody={requestId:randomUUID(),listId:lists[0].body.list.id};
    const added=await Promise.all([createItem(itemBody),createItem(itemBody)]);assert.ok(added.every(r=>r.status===201));assert.equal(added[0].body.item.id,added[1].body.item.id);
    const feed=(await request('/shopping',{token:sam.token})).body;assert.equal(feed.items.length,1);assert.equal(feed.lists.length,2);assert.equal(feed.items[0].notes,'Oat milk, unsweetened');
    assert.equal((await createItem({...itemBody,name:'Different'})).status,409);
  });
  it('allows shared item editing/moving with conflict checks and prevents cross-apartment list references',async()=>{
    const list=(await post('/shopping-lists',{name:'Groceries'})).body.list;
    const item=(await createItem()).body.item;
    const body={name:'Almond milk',quantity:'1 litre',notes:'Unsweetened',listId:list.id,expectedVersion:item.version};
    const changed=await patch(`/shopping/${item.id}/details`,body,sam.token);assert.equal(changed.status,200);assert.equal(changed.body.item.listId,list.id);
    assert.equal((await patch(`/shopping/${item.id}/details`,body)).status,409);
    const externalList=(await request('/shopping',{token:other.token})).body.lists[0];
    assert.equal((await createItem({listId:externalList.id})).status,404);
    assert.equal((await patch(`/shopping/${item.id}/details`,{...body,expectedVersion:changed.body.item.version},other.token)).status,404);
    assert.equal((await createItem({notes:'x'.repeat(501)})).status,400);
  });
  it('keeps custom item order and rejects replaying a stale move',async()=>{
    const a=(await createItem({name:'A'})).body.item,b=(await createItem({name:'B'})).body.item;
    const move={direction:'up',expectedVersion:b.version};assert.equal((await post(`/shopping/${b.id}/move`,move)).status,200);
    assert.deepEqual((await request('/shopping')).body.items.map(i=>i.id),[b.id,a.id]);
    assert.equal((await post(`/shopping/${b.id}/move`,move)).status,409);
  });
  it('protects list ownership and does not delete lists containing items',async()=>{
    const list=(await post('/shopping-lists',{name:'Hardware'})).body.list;
    const body={name:'Repairs',tag:'home',expectedVersion:list.version};
    assert.equal((await patch(`/shopping-lists/${list.id}`,body,sam.token)).status,403);
    assert.equal((await patch(`/shopping-lists/${list.id}`,body,other.token)).status,404);
    await createItem({listId:list.id});
    assert.equal((await request(`/shopping-lists/${list.id}`,{method:'DELETE',body:{expectedVersion:list.version}})).status,409);
    const defaultList=(await request('/shopping')).body.lists.find(l=>l.isDefault);
    assert.equal((await request(`/shopping-lists/${defaultList.id}`,{method:'DELETE',body:{expectedVersion:defaultList.version}})).status,400);
  });
  it('pins author-owned notices and shares apartment-scoped conversations with safe reply retries',async()=>{
    const note=(await post('/noticeboard',{body:'Bin day Friday'})).body.note;
    assert.equal((await patch(`/noticeboard/${note.id}/pin`,{pinned:true,expectedVersion:note.version},sam.token)).status,403);
    assert.equal((await patch(`/noticeboard/${note.id}/pin`,{pinned:true,expectedVersion:note.version})).status,200);
    const body={requestId:randomUUID(),body:'Thanks for checking.'};
    const replies=await Promise.all([post(`/noticeboard/${note.id}/replies`,body,sam.token),post(`/noticeboard/${note.id}/replies`,body,sam.token)]);assert.ok(replies.every(r=>r.status===201));
    assert.equal((await request(`/noticeboard/${note.id}/replies`)).body.replies.length,1);
    const reply=replies[0].body.reply;
    assert.equal((await request(`/noticeboard/${note.id}/replies`,{token:other.token})).status,404);
    assert.equal((await request(`/noticeboard/${note.id}/replies/${reply.id}`,{method:'DELETE'})).status,403);
    assert.equal((await request(`/noticeboard/${note.id}/replies/${reply.id}`,{method:'DELETE',token:sam.token})).status,204);
    assert.equal((await request('/noticeboard')).body.notes[0].pinned,true);
  });
  it('creates a household plan once, shares explicit RSVP states and enforces creator edits',async()=>{
    const requestId=randomUUID();const responses=await Promise.all([createEvent({requestId}),createEvent({requestId})]);assert.ok(responses.every(r=>r.status===201));assert.equal(responses[0].body.event.id,responses[1].body.event.id);
    const event=responses[0].body.event;
    assert.equal((await patch(`/events/${event.id}/response`,{response:'going'},sam.token)).status,200);
    await patch(`/events/${event.id}/response`,{response:'going'},sam.token);await patch(`/events/${event.id}/response`,{response:'maybe'},sam.token);
    assert.deepEqual((await request('/events')).body.events[0].responses,[{memberId:sam.member.id,response:'maybe'}]);
    const body={title:'Updated plan',date:day,expectedVersion:event.version};
    assert.equal((await patch(`/events/${event.id}`,body,sam.token)).status,403);assert.equal((await patch(`/events/${event.id}`,body,other.token)).status,404);
    assert.equal((await patch(`/events/${event.id}`,body)).status,200);assert.equal((await patch(`/events/${event.id}`,body)).status,409);
    assert.equal((await request('/events',{token:other.token})).body.events.length,0);
  });
  it('validates event dates/times and rejects outsiders RSVPing or deleting plans',async()=>{
    for(const extra of [{date:'2026-02-30'},{date:'0000-01-01'},{time:'25:00'},{time:'9:30'},{description:'x'.repeat(1001)}])assert.equal((await createEvent(extra)).status,400);
    const event=(await createEvent()).body.event;
    assert.equal((await patch(`/events/${event.id}/response`,{response:'going'},other.token)).status,404);
    assert.equal((await patch(`/events/${event.id}/response`,{response:'invalid'})).status,400);
    assert.equal((await request(`/events/${event.id}`,{method:'DELETE',body:{expectedVersion:event.version},token:sam.token})).status,403);
    assert.equal((await request(`/events/${event.id}`,{method:'DELETE',body:{expectedVersion:event.version}})).status,204);
  });
  it('loads calendar events for exactly one month, ordered by date and time and isolated by apartment',async()=>{
    for(const extra of [{title:'Last day',date:'2026-10-31'},{title:'Evening',date:'2026-10-01',time:'20:00'},{title:'Morning',date:'2026-10-01',time:'09:00'},{title:'Previous month',date:'2026-09-30'},{title:'Next month',date:'2026-11-01'}])assert.equal((await createEvent(extra)).status,201);
    const result=await request('/events?month=2026-10');assert.equal(result.status,200);assert.equal(result.body.month,'2026-10');
    assert.deepEqual(result.body.events.map(e=>e.title),['Morning','Evening','Last day']);
    assert.deepEqual((await request('/events?month=2026-10',{token:other.token})).body.events,[]);
    assert.equal((await request('/events?month=2026-12')).body.events.length,0);
    for(const month of ['2026-13','2026-1','0000-01','bad'])assert.equal((await request(`/events?month=${month}`)).status,400);
    assert.equal((await request('/events?month=2026-10&month=2026-11')).status,400);
    assert.equal((await request('/events?month=2026-10',{token:null})).status,401);
  });
  it('does not hide calendar events behind the legacy 200-event list limit',async()=>{
    await pool.query("INSERT INTO household_events (id,apartment_id,created_by,title,event_date) SELECT gen_random_uuid(),$1,$2,'Calendar event '||i,DATE '2026-10-01' FROM generate_series(1,205) i",[alex.apartment.id,alex.member.id]);
    assert.equal((await request('/events?month=2026-10')).body.events.length,205);
    assert.equal((await request('/events')).body.events.length,200);
  });
  it('reports a selected month with exact personal shares, excluding voided spending and other apartments',async()=>{
    const first=(await expense()).body.expenseId;const second=(await expense({totalMinor:200,description:'Previous month'})).body.expenseId;const third=(await expense({totalMinor:300,description:'Voided'})).body.expenseId;
    await pool.query("UPDATE expenses SET created_at='2026-10-19T12:00:00Z' WHERE id=ANY($1::uuid[])",[[first,third]]);
    await pool.query("UPDATE expenses SET created_at='2026-09-19T12:00:00Z' WHERE id=$1",[second]);
    await post(`/expenses/${third}/void`,{reason:'Duplicate'});
    const report=await request('/money/report?month=2026-10');assert.equal(report.status,200);assert.equal(report.body.totalMinor,100);assert.equal(report.body.expenseCount,1);
    const share=report.body.entries.find(e=>e.id===first).yourShareMinor;assert.ok(share===33 || share===34);assert.equal(report.body.yourShareMinor,share);
    assert.equal((await request('/money/report?month=2026-09')).body.totalMinor,200);
    assert.equal((await request('/money/report?month=2026-10',{token:other.token})).body.totalMinor,0);
    for(const month of ['2026-13','0000-01','2026-1','2026-10-01'])assert.equal((await request(`/money/report?month=${month}`)).status,400);
  });
  it('exports reviewed expense shares and correction status with proper CSV/formula escaping',async()=>{
    const id=(await expense({description:'=HYPERLINK("evil")'})).body.expenseId;await pool.query("UPDATE expenses SET created_at='2026-10-19T12:00:00Z' WHERE id=$1",[id]);
    const result=await request('/money/export?month=2026-10');assert.equal(result.status,200);assert.equal(result.body.filename,'roomie-2026-10.csv');assert.ok(result.body.csv.includes('"\'=HYPERLINK(""evil"")"'));assert.ok(result.body.csv.includes('Alex:'));
    assert.equal(csvCell('a,b\nc'), '"a,b\nc"');assert.equal(csvCell('  +SUM(A1)'), '"\'  +SUM(A1)"');
    const foreign=(await request('/money/export?month=2026-10',{token:other.token})).body.csv;assert.ok(!foreign.includes('HYPERLINK'));
  });
  it('keeps personal spending private, separate from debts, and safe on repeated creation',async()=>{
    const body={requestId:randomUUID(),description:'My lunch',amountMinor:1250,date:day,notes:'Personal purchase'};
    const replies=await Promise.all([post('/personal-expenses',body),post('/personal-expenses',body)]);assert.ok(replies.every(r=>r.status===201));
    const entry=replies[0].body.expense;assert.equal(entry.id,replies[1].body.expense.id);
    const feed=(await request('/personal-expenses?month=2026-10')).body;assert.equal(feed.totalMinor,1250);assert.equal(feed.expenses.length,1);
    assert.equal((await request('/personal-expenses?month=2026-10',{token:sam.token})).body.totalMinor,0);
    assert.equal((await request('/money/report?month=2026-10')).body.totalMinor,0);assert.ok((await request('/money')).body.balances.every(m=>m.balanceMinor===0));
    const update={...body,amountMinor:1350,expectedVersion:entry.version};
    assert.equal((await patch(`/personal-expenses/${entry.id}`,update,sam.token)).status,404);
    assert.equal((await patch(`/personal-expenses/${entry.id}`,update)).status,200);assert.equal((await patch(`/personal-expenses/${entry.id}`,update)).status,409);
    assert.ok((await request('/personal-expenses/export?month=2026-10')).body.csv.includes('My lunch'));
    assert.ok(!(await request('/money/export?month=2026-10')).body.csv.includes('My lunch'));
  });
  it('shares shopping photos within the apartment, versions replacement/removal and deletes them with the parent',async()=>{
    const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aV0cAAAAASUVORK5CYII=';
    const item=(await createItem()).body.item,path=`/attachments/shopping/${item.id}`;
    assert.deepEqual((await request(path)).body,{image:null,version:0});
    assert.equal((await patch(path,{image,expectedVersion:0},sam.token)).status,200);
    assert.deepEqual((await request(path)).body,{image,version:1});
    assert.equal((await request(path,{token:other.token})).status,404);
    assert.equal((await patch(path,{image,expectedVersion:0})).status,409);
    assert.equal((await patch(path,{image:null,expectedVersion:1})).status,200);
    assert.deepEqual((await request(path)).body,{image:null,version:2});
    assert.equal((await patch(path,{image,expectedVersion:0})).status,409);
    assert.equal((await patch(path,{image,expectedVersion:2})).status,200);
    await request(`/shopping/${item.id}`,{method:'DELETE'});
    assert.equal((await request(path)).status,404);assert.equal((await pool.query('SELECT count(*) FROM household_photos WHERE shopping_item_id=$1',[item.id])).rows[0].count,'0');
  });
  it('limits shared-expense photo changes to creators and personal-photo access to the owner',async()=>{
    const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aV0cAAAAASUVORK5CYII=';
    const id=(await expense()).body.expenseId,path=`/attachments/expense/${id}`;
    assert.equal((await patch(path,{image,expectedVersion:0},sam.token)).status,403);
    assert.equal((await patch(path,{image,expectedVersion:0})).status,200);assert.equal((await request(path,{token:sam.token})).body.image,image);
    const personal=(await post('/personal-expenses',{description:'Private photo',amountMinor:100,date:day})).body.expense,privatePath=`/attachments/personal/${personal.id}`;
    assert.equal((await patch(privatePath,{image,expectedVersion:0})).status,200);
    assert.equal((await request(privatePath,{token:sam.token})).status,404);assert.equal((await patch(privatePath,{image,expectedVersion:1},sam.token)).status,404);
    await request(`/personal-expenses/${personal.id}`,{method:'DELETE',body:{expectedVersion:personal.version}});
    assert.equal((await request(privatePath)).status,404);
  });
  it('rejects malformed and oversized attachments without storing a photo',async()=>{
    const item=(await createItem()).body.item,path=`/attachments/shopping/${item.id}`;
    for(const image of ['https://example.com/a.png','data:image/svg+xml;base64,PHN2Zz4=','data:image/png;base64,aGVsbG8=','data:image/jpeg;base64,'+'A'.repeat(1025001)])assert.equal((await patch(path,{image,expectedVersion:0})).status,400);
    assert.equal((await request(path)).body.image,null);
    for(const extra of [{amountMinor:0},{date:'2026-02-30'},{notes:'x'.repeat(501)}])assert.equal((await post('/personal-expenses',{description:'Private',amountMinor:100,date:day,...extra})).status,400);
  });
  it('uses Prague month boundaries and exports payment/contribution corrections too',async()=>{
    const id=(await expense()).body.expenseId;await pool.query("UPDATE expenses SET created_at='2026-10-31T23:30:00Z' WHERE id=$1",[id]);
    assert.equal((await request('/money/report?month=2026-10')).body.totalMinor,0);assert.equal((await request('/money/report?month=2026-11')).body.totalMinor,100);
    const money=(await request('/money')).body,share=money.expenses[0].shares.find(s=>s.memberId===sam.member.id).amountMinor;
    const payment=await post('/settlements',{toMember:alex.member.id,amountMinor:share},sam.token);assert.equal(payment.status,201);
    const fund=(await post('/contributions',{title:'Home supplies',targetMinor:1000})).body;
    const contribution=await post(`/contributions/${fund.contributionId}/entries`,{amountMinor:500},sam.token);assert.equal(contribution.status,201);
    await pool.query("UPDATE settlements SET created_at='2026-10-19T12:00:00Z' WHERE id=$1",[payment.body.settlementId]);
    await pool.query("UPDATE contribution_entries SET created_at='2026-10-19T12:00:00Z' WHERE contribution_id=$1",[fund.contributionId]);
    assert.equal((await post(`/settlements/${payment.body.settlementId}/void`,{reason:'Wrong payment'},sam.token)).status,200);
    const exported=(await request('/money/export?month=2026-10')).body.csv;
    assert.ok(exported.includes('"Payment"'));assert.ok(exported.includes('"Contribution"'));assert.ok(exported.includes('"Voided"'));assert.ok(exported.includes('Wrong payment'));
  });
});
