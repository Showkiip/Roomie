import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { useSession } from '../context/session';
import { AppState } from 'react-native';
import { ApiError, RequestOptions, ShoppingItem } from '../lib/api';

export function useShopping() {
  const { request } = useSession();
  const [items, setItems] = useState<ShoppingItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string>();
  const active = useRef(false);
  const sequence = useRef(0);
  const writing = useRef(false);

  const refresh = useCallback(async () => {
    if (writing.current) return;
    const current = ++sequence.current;
    setLoading(true);
    setError('');
    try {
      const result = await request<{ items: ShoppingItem[] }>('/shopping');
      if (active.current && current === sequence.current) {
        setItems(result.items);
        setLoaded(true);
      }
    } catch (error) {
      if (active.current && current === sequence.current) setError(error instanceof Error ? error.message : 'The shopping list could not be loaded.');
    } finally {
      if (active.current && current === sequence.current) setLoading(false);
    }
  }, [request]);

  useFocusEffect(useCallback(() => {
    active.current = true;
    void refresh();
    const interval = setInterval(() => { if (AppState.currentState === 'active') void refresh(); }, 10000);
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') void refresh(); });
    return () => { active.current = false; sequence.current += 1; clearInterval(interval); subscription.remove(); };
  }, [refresh]));

  const write = useCallback(async (key: string, path: string, options: RequestOptions) => {
    if (writing.current) return false;
    writing.current = true;
    sequence.current += 1; // An older list response must not replace a confirmed write.
    setBusy(key);
    setLoading(false);
    setError('');
    let saved = false;
    try {
      const result = await request<{ item: ShoppingItem } | undefined>(path, options);
      if (active.current) {
        setItems(previous => result
          ? [result.item, ...previous.filter(item => item.id !== result.item.id)]
          : previous.filter(item => item.id !== key));
      }
      saved = true;
      return true;
    } catch (error) {
      if (active.current) setError(key === 'add' && error instanceof ApiError && error.status === 0
        ? 'We could not confirm the item was saved. Refresh the list before adding it again.'
        : error instanceof Error ? error.message : 'The item could not be saved. Please try again.');
      return false;
    } finally {
      writing.current = false;
      setBusy(undefined);
      if (saved && active.current) void refresh();
    }
  }, [request, refresh]);

  return {
    items, loading, loaded, error, busy, refresh,
    add: (name: string) => write('add', '/shopping', { method: 'POST', body: { name } }),
    purchase: (item: ShoppingItem) => write(item.id, `/shopping/${item.id}`, { method: 'PATCH', body: { purchased: !item.purchased } }),
    remove: (id: string) => write(id, `/shopping/${id}`, { method: 'DELETE' }),
  };
}
