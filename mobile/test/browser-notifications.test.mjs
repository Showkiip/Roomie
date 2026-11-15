import assert from 'node:assert/strict';
import test from 'node:test';
import { createBrowserNotificationScheduler } from '../src/lib/notifications.web.ts';

function browser(permission = 'granted') {
  let now = 1000, next = 0, requested = 0;
  const timers = new Map(), shown = [];
  const runtime = {
    now: () => now, permission: () => permission,
    requestPermission: async () => { requested++; return permission; },
    setTimer: (callback, delay) => { const id = ++next; timers.set(id, { callback, at: now + delay }); return id; },
    clearTimer: id => timers.delete(id),
    show: (title, body, tag, click) => { const item = { title, body, tag, click, closed: false }; shown.push(item); return { close: () => { item.closed = true; } }; },
  };
  return {
    scheduler: createBrowserNotificationScheduler(runtime), timers, shown, runtime,
    requested: () => requested, permission: value => { permission = value; },
    advance: duration => {
      const target = now + duration;
      for (;;) {
        const entry = [...timers].sort((a,b) => a[1].at - b[1].at).find(([, timer]) => timer.at <= target);
        if (!entry) break;
        const [id, timer] = entry; timers.delete(id); now = timer.at; timer.callback();
      }
      now = target;
    },
  };
}
const plan = (patch = {}) => ({ key: 'due:weekly:2026-11-15', kind: 'chore', title: 'Your turn today', body: 'Kitchen', at: 2000, route: '/calendar', date: '2026-11-15', ...patch });

test('browser alerts deliver once and clicks retain the member and chore date', async () => {
  const b = browser(), opened = [];
  b.scheduler.listen((...args) => opened.push(args));
  let saved = await b.scheduler.sync('alex', [plan()], []);
  saved = await b.scheduler.sync('alex', [plan()], saved.scheduled);
  assert.equal(b.timers.size, 1); assert.equal(b.requested(), 0);
  b.advance(1000); assert.equal(b.shown.length, 1); assert.equal(b.shown[0].body, 'Kitchen');
  b.shown[0].click(); assert.deepEqual(opened, [['/calendar', 'alex', '2026-11-15']]);
  await b.scheduler.sync('alex', [plan({ at: 5000 })], saved.scheduled);
  b.advance(10000); assert.equal(b.shown.length, 1);
});
test('changing time replaces the timer and completing a chore cancels its pending alert', async () => {
  const b = browser();
  let saved = await b.scheduler.sync('alex', [plan()], []);
  saved = await b.scheduler.sync('alex', [plan({ at: 4000 })], saved.scheduled);
  b.advance(1000); assert.equal(b.shown.length, 0);
  await b.scheduler.sync('alex', [], saved.scheduled);
  b.advance(5000); assert.equal(b.shown.length, 0); assert.equal(b.timers.size, 0);
});
test('permissions are requested only through an explicit action and denied alerts stay unscheduled', async () => {
  const b = browser('denied');
  const saved = await b.scheduler.sync('alex', [plan()], []);
  assert.equal(saved.permitted, false); assert.equal(b.requested(), 0);
  assert.equal(await b.scheduler.allow(), false); assert.equal(b.requested(), 1);
  await assert.rejects(b.scheduler.test('alex'), /Allow notifications/);
  assert.equal(b.shown.length, 0);
  b.permission('granted'); await b.scheduler.test('alex');
  assert.equal(b.shown.length, 1); assert.equal(b.shown[0].tag, 'roomie:alex:test');
});
test('logout closes displayed alerts and cancels scheduled work; another member never receives old timers', async () => {
  const b = browser(); await b.scheduler.test('alex');
  await b.scheduler.sync('alex', [plan()], []);
  b.scheduler.cancel(); assert.equal(b.shown[0].closed, true);
  b.advance(10000); assert.equal(b.shown.length, 1);
  await b.scheduler.sync('alex', [plan({ at: 20000 })], []);
  await b.scheduler.sync('sam', [], []);
  b.advance(10000); assert.equal(b.shown.length, 1);
});
test('long future reminders do not overflow the browser timer and failed delivery is reported safely', async () => {
  const b = browser();
  const future = 2147483647 + 5000;
  await b.scheduler.sync('alex', [plan({ at: future })], []);
  b.advance(2147483647); assert.equal(b.shown.length, 0); assert.equal(b.timers.size, 1);
  b.advance(5000); assert.equal(b.shown.length, 1);
  const failed = browser(); failed.runtime.show = () => { throw new Error('Unsupported constructor'); };
  await failed.scheduler.sync('alex', [plan()], []);
  assert.doesNotThrow(() => failed.advance(1000));
  await assert.rejects(failed.scheduler.sync('alex', [], []), /could not display an alert/);
});
