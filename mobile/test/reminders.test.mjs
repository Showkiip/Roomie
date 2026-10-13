import assert from 'node:assert/strict';
import test from 'node:test';
import {eligibleReminders,planReminders} from '../src/lib/reminder-plan.ts';
import {parseRecoveryKey} from '../src/lib/recovery.ts';
const feed={chores:[{key:'weekly:2026-10-20',title:'Kitchen',dueDate:'2026-10-20'}],receipts:[{id:'receipt1',description:'Groceries',createdAt:'2026-10-18T10:00:00Z'}]};
test('plans local calendar reminders and respects each preference',()=>{
 const now=new Date('2026-10-18T12:00:00');
 assert.deepEqual(planReminders(feed,{chores:false,receipts:false,hour:18},now),[]);
 const plans=planReminders(feed,{chores:true,receipts:true,hour:18},now);
 assert.equal(plans.length,2);const chore=plans.find(p=>p.kind==='chore');
 assert.equal(new Date(chore.at).getDate(),19);assert.equal(new Date(chore.at).getHours(),18);
 assert.equal(chore.route,'/(tabs)/chores');assert.equal(plans.find(p=>p.kind==='receipt').route,'/(tabs)/money');
});
test('does not notify about past chores or exceed device scheduling limits',()=>{
 assert.equal(planReminders(feed,{chores:true,receipts:false,hour:18},new Date('2026-10-21T12:00:00')).length,0);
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
