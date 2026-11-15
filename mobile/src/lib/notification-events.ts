const listeners = new Set<() => void>();

export function notificationOpened() {
  for (const listener of listeners) listener();
}

export function subscribeNotificationOpen(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
