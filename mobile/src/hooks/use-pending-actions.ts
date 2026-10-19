import { useCallback, useEffect, useState } from 'react';
import { useSession } from '../context/session';
import { changePending, PendingAction, readPending, subscribePending } from '../lib/draft-storage';
import { ApiError } from '../lib/api';

export function usePendingActions(onSaved: (entry: PendingAction) => Promise<void>, scope: 'chores' | 'money' | 'board' | 'shopping' | 'events' | 'personal' = 'money') {
  const { session,request } = useSession();
  const [entries,setEntries] = useState<PendingAction[]>([]);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState<string>();
  const memberId = session?.member.id;
  useEffect(() => {
    let alive = true;
    const load = () => { if (memberId) void readPending(memberId).then(result => { if (alive) setEntries(result.filter(entry => scope === 'money' ? !['/chores','/noticeboard','/shopping','/events','/personal-expenses'].some(prefix=>entry.path.startsWith(prefix)) : entry.path.startsWith(scope === 'board' ? '/noticeboard' : scope === 'personal' ? '/personal-expenses' : `/${scope}`))); }).catch(() => { if (alive) setError('Saved entries could not be loaded. Try reopening this screen.'); }); };
    load(); const unsubscribe = subscribePending(load);
    return () => { alive=false; unsubscribe(); };
  },[memberId,scope]);
  const retry = useCallback(async (entry: PendingAction) => {
    if (!memberId || busy) return;
    setBusy(entry.id); setError('');
    try {
      await request(entry.path,entry.options);
      await onSaved(entry);
      await changePending(memberId,entry.id);
    } catch (e) {
      if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 401) await changePending(memberId,entry.id).catch(() => undefined);
      setError(e instanceof Error ? e.message : 'Could not confirm this entry. Try again.');
    } finally { setBusy(undefined); }
  },[memberId,busy,request,onSaved]);
  return { entries,error,busy,retry };
}
