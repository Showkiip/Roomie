import assert from 'node:assert/strict';
import test from 'node:test';
import {equalReceiptShares} from '../src/lib/receipt-split.ts';

test('equal receipt splits account for every cent and do not depend on selection order',()=>{
 for(const total of [1,2,100,1234,99999999])for(let count=1;count<=8;count++){
  const ids=Array.from({length:count},(_,i)=>`person${i}`);const shares=equalReceiptShares(total,ids);
  assert.equal(shares.reduce((sum,s)=>sum+s.amountMinor,0),total);
  assert.ok(Math.max(...shares.map(s=>s.amountMinor))-Math.min(...shares.map(s=>s.amountMinor))<=1);
  assert.deepEqual(shares,equalReceiptShares(total,[...ids].reverse()));
 }
});
test('invalid totals and no participants cannot produce a misleading split',()=>{
 for(const total of [0,-1,1.5,NaN,100000001])assert.deepEqual(equalReceiptShares(total,['a','b']),[]);
 assert.deepEqual(equalReceiptShares(100,[]),[]);
 assert.deepEqual(equalReceiptShares(100,['b','a','a']),[{memberId:'a',amountMinor:50},{memberId:'b',amountMinor:50}]);
});
