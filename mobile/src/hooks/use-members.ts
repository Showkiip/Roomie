import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { useSession } from '../context/session';
import { Member } from '../lib/api';
import { AppState } from 'react-native';

export function useMembers() {
  const { request } = useSession();
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const active = useRef(false);
  const sequence = useRef(0);

  const refresh = useCallback(async () => {
    const current = ++sequence.current;
    setLoading(true);
    setError('');
    try {
      const result = await request<{ members: Member[] }>('/members');
      if (active.current && current === sequence.current) setMembers(result.members);
    } catch (error) {
      if (active.current && current === sequence.current) setError(error instanceof Error ? error.message : 'Roommates could not be loaded.');
    } finally {
      if (active.current && current === sequence.current) setLoading(false);
    }
  }, [request]);

  useFocusEffect(useCallback(() => {
    active.current = true;
    void refresh();
    const interval = setInterval(() => { if (AppState.currentState === 'active') void refresh(); }, 10000);
    return () => { active.current = false; sequence.current += 1; clearInterval(interval); };
  }, [refresh]));

  return { members, loading, error, refresh };
}
