import assert from 'node:assert/strict';
import test from 'node:test';
import {calendarDays,shiftCalendarMonth,calendarDateLabel} from '../src/lib/calendar.ts';

process.env.TZ='Europe/Prague';

test('calendar uses Monday-first weeks and keeps adjacent days in date order',()=>{
 const days=calendarDays('2026-10');
 assert.equal(days.length,42);assert.equal(new Set(days).size,42);
 assert.equal(days[0],'2026-09-28');assert.equal(days[3],'2026-10-01');assert.equal(days.at(-1),'2026-11-08');
 assert.equal(days.filter(day=>day.startsWith('2026-10')).length,31);
});
test('leap days and DST changes do not skip or repeat calendar dates',()=>{
 assert.equal(calendarDays('2028-02').filter(day=>day?.startsWith('2028-02')).length,29);
 for(const month of ['2026-03','2026-10']){
  const days=calendarDays(month);assert.equal(new Set(days).size,42);
  for(let i=1;i<days.length;i++){
   const before=new Date(`${days[i-1]}T12:00:00`);before.setDate(before.getDate()+1);
   assert.equal(before.getDate(),Number(days[i].slice(-2)));
  }
 }
});
test('month arrows clamp short months and cross years correctly',()=>{
 assert.equal(shiftCalendarMonth('2026-01-31',1),'2026-02-28');
 assert.equal(shiftCalendarMonth('2028-01-31',1),'2028-02-29');
 assert.equal(shiftCalendarMonth('2026-12-31',1),'2027-01-31');
 assert.equal(shiftCalendarMonth('2026-01-01',-1),'2025-12-01');
 assert.equal(shiftCalendarMonth('2026-03-30',-1),'2026-02-28');
 assert.equal(calendarDateLabel('2026-10-22'),'Thursday, 22 October 2026');
});
test('invalid dates are rejected and calendar boundary cells stay empty',()=>{
 for(const value of ['2026-02-30','2026-13-01','0000-01-01','wrong'])assert.throws(()=>shiftCalendarMonth(value,1));
 assert.throws(()=>calendarDays('2026-13'));assert.throws(()=>shiftCalendarMonth('9999-12-01',1));
 assert.equal(calendarDays('0001-01').filter(Boolean).length,42);
 assert.ok(calendarDays('9999-12').some(day=>day===null));
});
