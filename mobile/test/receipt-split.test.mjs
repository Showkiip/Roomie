import assert from 'node:assert/strict';
import test from 'node:test';
import {equalReceiptShares,receiptSplitPayload} from '../src/lib/receipt-split.ts';

test('equal receipt splits account for every cent and do not depend on selection order',()=>{
 for(const total of [1,2,100,1234,99999999])for(let count=1;count<=8;count++){
  const ids=Array.from({length:count},(_,i)=>`person${i}`);const shares=equalReceiptShares(total,ids);
  assert.equal(shares.reduce((sum,s)=>sum+s.amountMinor,0),total);
  assert.ok(Math.max(...shares.map(s=>s.amountMinor))-Math.min(...shares.map(s=>s.amountMinor))<=1);
  assert.deepEqual(shares,equalReceiptShares(total,[...ids].reverse()));
 }
});

const household=['alex','sam','lee','jules','robin'];
const party=(patch={})=>({description:'Friday party',paidBy:'alex',memberIds:['alex','sam','lee'],items:[{name:'Party food',amountMinor:9001}],printedTotalMinor:9001,...patch});

test('automatic party split charges only the three selected roommates out of five',()=>{
 const payload=receiptSplitPayload(party(),household,true);
 assert.equal(payload.automatic,true);
 const shares=equalReceiptShares(payload.printedTotalMinor,payload.memberIds);
 assert.deepEqual(shares,[{memberId:'alex',amountMinor:3001},{memberId:'lee',amountMinor:3000},{memberId:'sam',amountMinor:3000}]);
 assert.ok(!shares.some(s=>['jules','robin'].includes(s.memberId)));
 assert.deepEqual(receiptSplitPayload(party({paidBy:'jules'}),household,true).memberIds,['alex','sam','lee']);
});

test('automatic scanning pauses for missing or mismatched totals and unreadable items',()=>{
 for(const patch of [{printedTotalMinor:null},{printedTotalMinor:9000},{items:[]},{items:[{name:'?',amountMinor:NaN}]},{items:[{name:'',amountMinor:9001}]},{items:[{name:'Food',amountMinor:100000001}]}]){
  assert.throws(()=>receiptSplitPayload(party(patch),household,true));
 }
 // Manual correction can save without a printed total, but never a mismatch.
 assert.equal(receiptSplitPayload(party({printedTotalMinor:null}),household).automatic,false);
 assert.throws(()=>receiptSplitPayload(party({printedTotalMinor:9000}),household));
});

test('neither scan nor manual entry silently adds household members or the payer',()=>{
 for(const automatic of [true,false]){
  for(const patch of [{memberIds:[]},{memberIds:['alex','alex']},{memberIds:['outsider']},{paidBy:'outsider'}])assert.throws(()=>receiptSplitPayload(party(patch),household,automatic));
  assert.deepEqual(receiptSplitPayload(party({memberIds:['sam']}),household,automatic).memberIds,['sam']);
 }
});
test('invalid totals and no participants cannot produce a misleading split',()=>{
 for(const total of [0,-1,1.5,NaN,100000001])assert.deepEqual(equalReceiptShares(total,['a','b']),[]);
 assert.deepEqual(equalReceiptShares(100,[]),[]);
 assert.deepEqual(equalReceiptShares(100,['b','a','a']),[{memberId:'a',amountMinor:50},{memberId:'b',amountMinor:50}]);
});
