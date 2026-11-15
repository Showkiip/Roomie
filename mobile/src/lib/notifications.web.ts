import type { PlannedReminder, ReminderRecord } from './reminder-plan';

type Timer = ReturnType<typeof setTimeout>;
type Destination = (route: string, memberId: string, date?: string) => void;
type BrowserRuntime = {
  now: () => number;
  permission: () => NotificationPermission;
  requestPermission: () => Promise<NotificationPermission>;
  setTimer: (callback: () => void, delay: number) => Timer;
  clearTimer: (timer: Timer) => void;
  show: (title: string, body: string, tag: string, onClick: () => void) => { close: () => void };
};

// Injectable clock and notification API keep delivery, cancellation and retry
// behavior testable without displaying notifications on the developer's device.
export function createBrowserNotificationScheduler(runtime: BrowserRuntime) {
  const pending = new Map<string, { timer: Timer; memberId: string; key: string; signature: string }>();
  const displayed = new Set<{ close: () => void }>();
  const listeners = new Set<Destination>();
  let deliveryError: Error | null = null;
  function show(memberId: string, key: string, title: string, body: string, route: string, date?: string) {
    const notification = runtime.show(title, body, `roomie:${memberId}:${key}`, () => {
      for (const listener of listeners) listener(route, memberId, date);
    });
    displayed.add(notification);
  }
  function cancel() {
    for (const item of pending.values()) runtime.clearTimer(item.timer);
    pending.clear();
    for (const notification of displayed) notification.close();
    displayed.clear();
    deliveryError = null;
  }
  return {
    allow: async () => runtime.permission() === 'granted' || await runtime.requestPermission() === 'granted',
    cancel,
    listen: (listener: Destination) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    test: async (memberId: string) => {
      if (runtime.permission() !== 'granted' && await runtime.requestPermission() !== 'granted') throw new Error('Allow notifications in your browser settings, then try again.');
      show(memberId, 'test', 'Roomie notifications are ready', 'Your chore and receipt alerts will appear here.', '/notifications');
    },
    sync: async (memberId: string, plans: PlannedReminder[], previous: ReminderRecord[]) => {
      if (runtime.permission() !== 'granted') { cancel(); return { scheduled: previous, permitted: false }; }
      if (deliveryError) { const error = deliveryError; deliveryError = null; throw error; }
      const now = runtime.now();
      const keys = new Set([...pending.values()].filter(item => item.memberId === memberId).map(item => item.key));
      const delivered = new Set(previous.filter(record => record.at <= now && !keys.has(record.key)).map(record => record.key));
      const desired = plans.filter(plan => !delivered.has(plan.key));
      const desiredKeys = new Set(desired.map(plan => plan.key));
      for (const [id, item] of pending) if (item.memberId !== memberId || !desiredKeys.has(item.key)) { runtime.clearTimer(item.timer); pending.delete(id); }
      const records = new Map(previous.map(record => [record.key, record]));
      for (const plan of desired) {
        const id = `${memberId}:${plan.key}`;
        const signature = JSON.stringify(plan);
        const old = pending.get(id);
        if (old?.signature !== signature) {
          if (old) runtime.clearTimer(old.timer);
          const deliver = () => {
            // Browser timers may be throttled in a background tab. Recheck long
            // delays instead of letting setTimeout overflow its 32-bit limit.
            const delay = plan.at - runtime.now();
            if (delay > 0) {
              const item = pending.get(id);
              if (item) item.timer = runtime.setTimer(deliver, Math.min(delay, 2147483647));
              return;
            }
            pending.delete(id);
            if (runtime.permission() === 'granted') {
              try { show(memberId, plan.key, plan.title, plan.body, plan.route, plan.date); }
              catch { deliveryError = new Error('Your browser could not display an alert. In-app reminders still work.'); }
            }
          };
          pending.set(id, { timer: runtime.setTimer(deliver, Math.min(Math.max(0, plan.at - now), 2147483647)), memberId, key: plan.key, signature });
        }
        records.set(plan.key, { key: plan.key, at: plan.at });
      }
      return { scheduled: [...records.values()].slice(-500), permitted: true };
    },
  };
}

export const notificationPlatform: 'phone' | 'browser' = 'browser';
export const notificationsSupported = typeof window !== 'undefined' && window.isSecureContext && 'Notification' in window;
const scheduler = notificationsSupported ? createBrowserNotificationScheduler({
  now: Date.now,
  permission: () => Notification.permission,
  requestPermission: () => Notification.requestPermission(),
  setTimer: (callback, delay) => setTimeout(callback, delay),
  clearTimer: timer => clearTimeout(timer),
  show: (title, body, tag, onClick) => {
    const notification = new Notification(title, { body, tag, icon: '/favicon.ico' });
    notification.onclick = () => { window.focus(); onClick(); notification.close(); };
    return notification;
  },
}) : null;
export const allowNotifications = async () => scheduler ? scheduler.allow() : false;
export const syncNotifications = async (memberId: string, plans: PlannedReminder[], previous: ReminderRecord[]) => scheduler ? scheduler.sync(memberId, plans, previous) : { scheduled: previous, permitted: false };
export const cancelRoomieNotifications = async () => { scheduler?.cancel(); };
export const notificationNavigation = (onRoute: Destination) => scheduler?.listen(onRoute) ?? (() => {});
export async function sendTestNotification(memberId: string) {
  if (!scheduler) throw new Error('Browser alerts are unavailable here. Your in-app reminders still work.');
  try { await scheduler.test(memberId); }
  catch { throw new Error('Your browser could not display an alert. Check its notification settings or use the mobile app.'); }
}
