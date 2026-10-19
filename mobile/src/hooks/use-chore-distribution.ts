import { useEffect, useState } from 'react';
import { useSession } from '../context/session';

export type ChoreDistribution = {
  assignments: { title: string; memberId: string; nextMemberId: string; points: number; memberOrder: string[] }[];
  loads: { memberId: string; count: number; added: number; points: number }[];
  version: string;
};

export function useChoreDistribution(titles: string[], memberIds: string[], enabled: boolean, options: { assignmentMode: 'fixed' | 'rotate'; balanceAssignments: boolean; chorePoints: number[] }) {
  const { request } = useSession();
  const key = JSON.stringify({ titles, memberIds, ...options });
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ key: string; revision: number; data?: ChoreDistribution; error?: string }>();
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const timer = setTimeout(() => {
      void request<ChoreDistribution>('/chores/distribution-preview', { method: 'POST', body: JSON.parse(key) })
        .then(data => { if (alive) setResult({ key, revision, data }); })
        .catch(error => { if (alive) setResult({ key, revision, error: error instanceof Error ? error.message : 'Could not preview assignments.' }); });
    }, 200);
    return () => { alive = false; clearTimeout(timer); };
  }, [key, enabled, revision, request]);
  const current = result?.key === key && result.revision === revision ? result : undefined;
  return { data: current?.data, error: current?.error, loading: enabled && !current, refresh: () => setRevision(value => value + 1) };
}
