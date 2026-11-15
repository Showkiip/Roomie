import assert from 'node:assert/strict';
import test from 'node:test';
import {eligibleReminders,planReminders,reminderDestination,validReminderDate} from '../src/lib/reminder-plan.ts';
import {parseRecoveryKey} from '../src/lib/recovery.ts';
const feed={chores:[{key:'weekly:2026-10-20',title:'Kitchen',dueDate:'2026-10-20'}],receipts:[{id:'receipt1',description:'Groceries',createdAt:'2026-10-18T10:00:00Z'}]};
test('plans local calendar reminders and respects each preference',()=>{
 const now=new Date('2026-10-18T12:00:00');
 assert.deepEqual(planReminders(feed,{chores:false,receipts:false,hour:18},now),[]);
 const plans=planReminders(feed,{chores:true,receipts:true,hour:18},now);
 assert.equal(plans.length,6);const chore=plans.find(p=>p.kind==='chore');
 assert.equal(new Date(chore.at).getDate(),19);assert.equal(new Date(chore.at).getHours(),18);
 assert.equal(chore.route,'/calendar');assert.equal(chore.date,'2026-10-20');assert.equal(plans.find(p=>p.kind==='receipt').route,'/(tabs)/receipts');
});
test('follows up unfinished past chores without exceeding device scheduling limits',()=>{
 const late=planReminders(feed,{chores:true,receipts:false,hour:18},new Date('2026-10-21T12:00:00'));
 assert.equal(late.length,3);assert.ok(late.every(p=>p.key.startsWith('followup:')));
 assert.equal(new Date(late[0].at).getDate(),21);assert.equal(new Date(late[0].at).getHours(),18);
 const many={chores:Array.from({length:100},(_,i)=>({key:`${i}`,title:'Task',dueDate:'2026-10-20'})),receipts:[]};
 assert.equal(planReminders(many,{chores:true,receipts:false,hour:18},new Date('2026-10-18T12:00:00')).length,40);
});
test('recovery parsing requires a private secret rather than an apartment invitation',()=>{
 const key=`ROOMIE-${'a'.repeat(43)}`;assert.equal(parseRecoveryKey(` ${key} `),key);
 for(const value of ['BRNO42','ABC123DEF456','ROOMIE-short',`https://example.com/${key}`,`${key}\nextra`])assert.equal(parseRecoveryKey(value),null);
});
test('reminders are not repeated after delivery and can be rescheduled before their due time',()=>{
 const plan={key:'chore:weekly',kind:'chore',title:'Kitchen',body:'Clean kitchen',at:2000,route:'/(tabs)/chores'};
 assert.deepEqual(eligibleReminders([plan],[{key:plan.key,at:500}],new Set(),1000),[]);
 assert.deepEqual(eligibleReminders([plan],[{key:plan.key,at:1500}],new Set(),1000),[plan]);
 assert.deepEqual(eligibleReminders([plan],[{key:plan.key,at:500}],new Set([plan.key]),1000),[plan]);
});

test('roommate reminders respect opt-in and use stable delivery identifiers',()=>{
 const nudged={chores:[],receipts:[],nudges:[{id:'n1',displayName:'Sam',choreTitle:'Kitchen',message:'Please check the sink.'}]};
 const now=new Date('2026-10-21T12:00:00');
 assert.equal(planReminders(nudged,{chores:false,receipts:false,hour:18},now).length,0);
 const [plan]=planReminders(nudged,{chores:true,receipts:false,hour:18},now);
 assert.equal(plan.key,'nudge:n1');assert.equal(plan.at,now.getTime()+5000);
 assert.match(plan.body,/Kitchen/);assert.equal(plan.route,'/(tabs)/chores');
 assert.deepEqual(eligibleReminders([plan],[{key:plan.key,at:now.getTime()-1000}],new Set(),now.getTime()),[]);
});
test('follow-ups cross calendar boundaries and disappear with completed chores',()=>{
 const now=new Date('2026-12-31T19:00:00');
 const plans=planReminders({chores:[{key:'c',title:'Kitchen',dueDate:'2026-12-30'}],receipts:[]},{chores:true,receipts:false,hour:18},now);
 assert.equal(new Date(plans[0].at).getFullYear(),2027);assert.equal(new Date(plans[0].at).getMonth(),0);assert.equal(new Date(plans[0].at).getDate(),1);
 assert.deepEqual(planReminders({chores:[],receipts:[]},{chores:true,receipts:false,hour:18},now),[]);
});

test('schedules both the day before and the due day at the chosen time',()=>{
 const now=new Date('2026-10-18T12:00:00');
 for(const hour of [8,18]){
  const plans=planReminders(feed,{chores:true,receipts:false,hour},now);
  const before=plans.find(plan=>plan.key==='chore:weekly:2026-10-20');
  const due=plans.find(plan=>plan.key==='due:weekly:2026-10-20');
  assert.equal(new Date(before.at).getDate(),19);assert.equal(new Date(due.at).getDate(),20);
  assert.equal(new Date(before.at).getHours(),hour);assert.equal(new Date(due.at).getHours(),hour);
  assert.deepEqual(reminderDestination(due.route,due.date),{pathname:'/calendar',params:{date:'2026-10-20'}});
  assert.equal(new Set(plans.map(plan=>plan.key)).size,plans.length);
 }
});
test('does not replay past pre-turn alerts, and disabling or completing clears the plan',()=>{
 const preferences={chores:true,receipts:false,hour:18};
 const plans=planReminders(feed,preferences,new Date('2026-10-19T19:00:00'));
 assert.ok(!plans.some(plan=>plan.key==='chore:weekly:2026-10-20'));
 assert.ok(plans.some(plan=>plan.key==='due:weekly:2026-10-20'));
 assert.deepEqual(planReminders(feed,{...preferences,chores:false}),[]);
 assert.deepEqual(planReminders({chores:[],receipts:[]},preferences),[]);
 const late=planReminders(feed,preferences,new Date('2026-10-21T12:00:00'));
 assert.ok(late.every(plan=>plan.title==='Overdue chore' && plan.date==='2026-10-20' && plan.route==='/calendar'));
});
test('notification destinations allow only Roomie screens and valid calendar dates',()=>{
 assert.deepEqual(reminderDestination('/calendar','2028-02-29'),{pathname:'/calendar',params:{date:'2028-02-29'}});
 for(const date of ['2026-02-30','0000-01-01','next week',['2026-10-20'],null]){
  assert.equal(validReminderDate(date),undefined);
  assert.deepEqual(reminderDestination('/calendar',date),{pathname:'/calendar'});
 }
 assert.equal(reminderDestination('/(tabs)/money'),'/(tabs)/receipts');
 assert.equal(reminderDestination('/(tabs)/chores'),'/(tabs)/chores');
 assert.equal(reminderDestination('/notifications'),'/notifications');
 for(const route of ['https://example.com','/create','/calendar?date=bad',null])assert.equal(reminderDestination(route),null);
});
test('reminder clock times survive a daylight-saving boundary and recurring turns keep their dates',()=>{
 const chores={chores:[{key:'daily:2026-10-25',title:'Kitchen',dueDate:'2026-10-25'},{key:'daily:2026-10-26',title:'Kitchen',dueDate:'2026-10-26'}],receipts:[]};
 const plans=planReminders(chores,{chores:true,receipts:false,hour:8},new Date('2026-10-23T12:00:00'));
 const due=plans.filter(plan=>plan.key.startsWith('due:'));
 assert.equal(due.length,2);assert.deepEqual(due.map(plan=>plan.date),['2026-10-25','2026-10-26']);
 assert.ok(due.every(plan=>new Date(plan.at).getHours()===8));
});
