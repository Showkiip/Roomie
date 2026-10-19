import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useSession } from '../context/session';
import { ApiError, RequestOptions } from '../lib/api';
import { requestId } from '../lib/household';
import { changePending } from '../lib/draft-storage';

export function useResource<T>(path: string) {
  const { request } = useSession();
  const [data, setData] = useState<T>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const active = useRef(false);
  const sequence = useRef(0);
  const refreshing = useRef(false);
  const refresh = useCallback(async (silent = false) => {
    if (silent && refreshing.current) return;
    refreshing.current = true;
    const current = ++sequence.current;
    if (!silent) setLoading(true);
    try {
      const result = await request<T>(path);
      if (active.current && current === sequence.current) { setData(result); setError(''); }
    } catch (e) {
      if (active.current && current === sequence.current) setError(e instanceof Error ? e.message : 'Could not refresh. Try again.');
    } finally {
      refreshing.current = false;
      if (active.current && current === sequence.current) setLoading(false);
    }
  }, [path, request]);
  useFocusEffect(useCallback(() => {
    active.current = true;
    void refresh();
    const interval = setInterval(() => { if (AppState.currentState === 'active') void refresh(true); }, 10000);
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') void refresh(true); });
    return () => { active.current = false; sequence.current += 1; clearInterval(interval); subscription.remove(); };
  }, [refresh]));
  return { data, loading, error, refresh };
}

export function useFormAction(onSaved: () => void | Promise<void>, financial = false) {
  const { request, session } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [uncertain, setUncertain] = useState(false);
  const running = useRef(false);
  const retry = useRef<{ path: string; options: RequestOptions } | null>(null);
  async function submit(path: string, body?: Record<string, unknown>, method = 'POST') {
    if (running.current) return false;
    running.current = true;
    setBusy(true); setError('');
    const operation = retry.current ?? { path, options: { method, body: financial ? { ...body, requestId: requestId() } : body } };
    let confirmed = false;
    const id = financial ? (operation.options.body as { requestId: string }).requestId : '';
    try {
      if (financial && session) {
        const payload = operation.options.body as Record<string, unknown>;
        await changePending(session.member.id,{ id,path:operation.path,options:operation.options,label: String(payload.title || (operation.path.startsWith('/shopping') ? payload.name || 'Shopping entry' : operation.path.startsWith('/events') ? 'Household plan' : operation.path.startsWith('/noticeboard') ? 'Apartment note' : operation.path.startsWith('/chores') ? operation.path.endsWith('/comments') ? 'Chore comment' : operation.path.endsWith('/remind') ? 'Chore reminder' : 'Chore plan' : payload.description ?? (operation.path.includes('void') ? 'Money correction' : operation.path.includes('settlements') ? 'Payment' : operation.path.includes('contributions') ? 'Contribution' : 'Receipt split'))) });
      }
      await request(operation.path, operation.options);
      confirmed = true;
      await onSaved();
      if (financial && session) await changePending(session.member.id,id);
      retry.current = null; setUncertain(false);
      return true;
    } catch (e) {
      const unknown = financial && (confirmed || (e instanceof ApiError && (e.status === 0 || e.status >= 500)));
      if (unknown) {
        retry.current = operation;
        setUncertain(true);
        setError('We couldn’t confirm the save. Retry this same entry safely; it will only be recorded once.');
      } else {
        if (financial && session) await changePending(session.member.id,id).catch(() => undefined);
        retry.current = null; setUncertain(false); setError(e instanceof Error ? e.message : 'Could not save. Try again.');
      }
      return false;
    } finally { running.current = false; setBusy(false); }
  }
  return { busy, error, setError, uncertain, locked: busy || uncertain, submit };
}
