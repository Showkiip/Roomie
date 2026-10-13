import AsyncStorage from '@react-native-async-storage/async-storage';
import type { RequestOptions } from './api';

const queues = new Map<string, Promise<unknown>>();
const listeners = new Set<() => void>();
export async function readLocal<T>(key: string): Promise<T | null> {
  await queues.get(key)?.catch(() => undefined);
  const raw = await AsyncStorage.getItem(key);
  return raw ? JSON.parse(raw) as T : null;
}
export function writeLocal(key: string, value: unknown): Promise<void> {
  const next = (queues.get(key) ?? Promise.resolve()).catch(() => undefined).then(() => value === null ? AsyncStorage.removeItem(key) : AsyncStorage.setItem(key, JSON.stringify(value)));
  queues.set(key, next);
  return next;
}
export type PendingAction = { id: string; path: string; options: RequestOptions; label: string };
const pendingKey = (memberId: string) => `roomie.pending.${memberId}`;
export async function readPending(memberId: string): Promise<PendingAction[]> {
  const entries = await readLocal<PendingAction[]>(pendingKey(memberId));
  return Array.isArray(entries) ? entries.filter(e => typeof e?.id === 'string' && typeof e.path === 'string' && e.options?.method === 'POST' && typeof e.options.body === 'object') : [];
}
// Serialize read-modify-write operations, including clear-after-confirmation.
let pendingQueue: Promise<unknown> = Promise.resolve();
export function changePending(memberId: string, action: PendingAction | string): Promise<void> {
  const change = pendingQueue.catch(() => undefined).then(async () => {
    const entries = (await readPending(memberId)).filter(e => e.id !== (typeof action === 'string' ? action : action.id));
    if (typeof action !== 'string') entries.push(action);
    await writeLocal(pendingKey(memberId), entries.length ? entries : null);
    for (const listener of listeners) listener();
  });
  pendingQueue = change;
  return change;
}
export function subscribePending(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
