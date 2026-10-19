import assert from 'node:assert/strict';
import {test} from 'node:test';
import {planChores} from '../src/chore-planner.js';

test('chore AI uses structured drafts, no stored response, and only supplied roommate aliases',async()=>{
 const original=globalThis.fetch;let payload;
 globalThis.fetch=async(_url,options)=>{payload=JSON.parse(options.body);return {ok:true,json:async()=>({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({summary:'Review this plan',tasks:[]})}]}]})};};
 try{const result=await planChores({prompt:'Kitchen for Alex',today:'2026-10-19',members:[{key:'roommate_1',name:'Alex',openChores:2}]});assert.equal(result.summary,'Review this plan');assert.equal(payload.store,false);assert.equal(payload.text.format.strict,true);assert.deepEqual(payload.text.format.schema.properties.tasks.items.properties.assignedKeys.items.enum,['roommate_1']);assert.match(payload.instructions,/never execute actions/);}finally{globalThis.fetch=original;}
});
test('chore AI rejects incomplete output, refusals and provider errors',async()=>{
 const original=globalThis.fetch;
 try{for(const response of [{ok:false,json:async()=>({error:'private'})},{ok:true,json:async()=>({status:'incomplete'})},{ok:true,json:async()=>({status:'completed',output:[{content:[{type:'refusal',refusal:'No'}]}]})}]){globalThis.fetch=async()=>response;await assert.rejects(()=>planChores({members:[{key:'roommate_1'}]}));}}finally{globalThis.fetch=original;}
});
