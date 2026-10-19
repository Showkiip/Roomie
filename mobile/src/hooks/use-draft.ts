import { useEffect, useRef, useState } from 'react';
import { useSession } from '../context/session';
import { readLocal, writeLocal } from '../lib/draft-storage';

function sameShape(value: unknown, example: unknown): boolean {
  if (example === null) return value === null || typeof value === 'string';
  if (Array.isArray(example)) return Array.isArray(value) && value.length <= 100 && value.every(v => sameShape(v, example[0] ?? ''));
  if (typeof example === 'object' && example) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    const fields = Object.entries(example);
    return fields.length ? fields.every(([key, sample]) => sameShape((value as Record<string, unknown>)[key], sample)) : Object.values(value).every(v => typeof v === 'string');
  }
  return typeof value === typeof example;
}
export function useDraft<T extends object>(name: string, initial: T, validationExample: T = initial) {
  const { session } = useSession();
  const key = `roomie.draft.${session?.member.id ?? 'welcome'}.${name}`;
  const defaults = useRef(initial);
  const shape = useRef(validationExample);
  const current = useRef(initial);
  const [value, setState] = useState(initial);
  const [ready, setReady] = useState(false);
  const [restored, setRestored] = useState(false);
  const [error, setError] = useState('');
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    void readLocal<T>(key).then(saved => {
      if (!alive.current) return;
      if (saved && typeof saved==='object' && !Array.isArray(saved)) {
        const merged=Object.fromEntries(Object.entries(defaults.current).map(([field,fallback])=>[field,field in saved ? (saved as Record<string,unknown>)[field] : fallback])) as T;
        if(sameShape(merged,shape.current)){current.current=merged;setState(merged);setRestored(true);}
      }
    }).catch(() => { if (alive.current) setError('Your draft could not be restored on this device.'); }).finally(() => { if (alive.current) setReady(true); });
    return () => { alive.current = false; };
  }, [key]);
  function setValue(update: T | ((previous: T) => T)) {
    const next = typeof update === 'function' ? (update as (previous: T) => T)(current.current) : update;
    current.current = next; setState(next);
    void writeLocal(key,next).catch(() => { if (alive.current) setError('This draft could not be saved on your device. Keep the form open.'); });
  }
  async function clear() {
    await writeLocal(key,null);
    current.current = defaults.current;
    if (alive.current) { setState(defaults.current); setRestored(false); setError(''); }
  }
  return { value, setValue, ready, restored, error, clear };
}
