import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useSession } from './session';
import type { Member, Session, ShoppingItem } from '../lib/api';
import type { ChoreFeed, Money, Receipt } from '../lib/household';
import { subscribeHousehold } from '../lib/household-events';
import { type ChoreListItem, householdNews, partyFund, Snapshot } from '../lib/roomie';

type HouseholdValue = {
  data: Snapshot | undefined;
  error: string;
  refresh: () => Promise<void>;
  toast: { id: number; text: string } | null;
  burst: { id: number; count: number } | null;
  say: (text: string) => void;
  // Shows our own change straight away, before the server's copy comes back.
  patch: (change: (current: Snapshot) => Snapshot) => void;
};
// Unique across sign-ins, so an announcement is never mistaken for an earlier one.
let announcements = 0;
const nextId = () => ++announcements;
const HouseholdContext = createContext<HouseholdValue | null>(null);

// One shared copy of the apartment for the main screens. It polls so roommates' changes appear.
export function HouseholdProvider({ children }: { children: React.ReactNode }) {
  const { session, request, updateApartment } = useSession();
  const me = session?.member.id;
  const [data, setData] = useState<Snapshot>();
  const [error, setError] = useState('');
  const [toast, setToast] = useState<HouseholdValue['toast']>(null);
  const [burst, setBurst] = useState<HouseholdValue['burst']>(null);
  const latest = useRef<Snapshot | undefined>(undefined);
  const sequence = useRef(0);
  const inFlight = useRef(0);

  // quiet: the change is our own, so there is nothing to announce.
  const load = useCallback(async (quiet: boolean) => {
    if (!me) return;
    const current = ++sequence.current;
    inFlight.current += 1;
    try {
      const [home, people, chores, shopping, money, receipts, choreList] = await Promise.all([
        request<Session>('/me'), request<{ members: Member[] }>('/members'), request<ChoreFeed>('/chores'),
        request<{ items: ShoppingItem[] }>('/shopping'), request<Money>('/money'), request<{ receipts: Receipt[] }>('/receipts'),
        // An older server has no chore list yet.
        request<{ items: ChoreListItem[] }>('/chore-list').catch(() => ({ items: [] })),
      ]);
      if (current !== sequence.current) return;
      const next: Snapshot = { currency: home.apartment.currency, members: people.members, chores: chores.chores, choreList: choreList.items, items: shopping.items, money, receipts: receipts.receipts };
      const previous = latest.current;
      latest.current = next;
      setData(next); setError('');
      updateApartment(home.apartment);
      if (!previous) return;
      const news = quiet ? [] : householdNews(previous, next, me);
      if (news.length) setToast({ id: nextId(), text: news[news.length - 1] });
      // Confetti on every phone when someone chips in, with a bigger burst at the goal.
      const fund = partyFund(next.money.contributions);
      const before = fund && previous.money.contributions.find(f => f.id === fund.id);
      if (fund && fund.contributedMinor > (before?.contributedMinor ?? fund.contributedMinor)) {
        const reached = fund.contributedMinor >= fund.targetMinor && before!.contributedMinor < fund.targetMinor;
        setBurst({ id: nextId(), count: reached ? 120 : 40 });
        if (reached) setToast({ id: nextId(), text: 'Party chip-in goal reached! Time to party.' });
      }
    } catch (e) {
      if (current === sequence.current) setError(e instanceof Error ? e.message : 'Could not refresh. Try again.');
    } finally { inFlight.current -= 1; }
  }, [me, request, updateApartment]);

  const refresh = useCallback(() => load(true), [load]);
  const say = useCallback((text: string) => setToast({ id: nextId(), text }), []);
  const patch = useCallback((change: (current: Snapshot) => Snapshot) => {
    if (!latest.current) return;
    latest.current = change(latest.current);
    setData(latest.current);
  }, []);

  useEffect(() => {
    const poll = () => {
      // A poll must not overtake a refresh that a screen is waiting for.
      if (inFlight.current || AppState.currentState !== 'active') return;
      void load(false);
    };
    const first = setTimeout(() => { void load(false); }, 0);
    const interval = setInterval(poll, 5000);
    const state = AppState.addEventListener('change', value => { if (value === 'active') poll(); });
    const unsubscribe = subscribeHousehold(() => { void load(true); });
    return () => { sequence.current += 1; clearTimeout(first); clearInterval(interval); state.remove(); unsubscribe(); };
  }, [load]);

  const value = useMemo(() => ({ data, error, refresh, toast, burst, say, patch }), [data, error, refresh, toast, burst, say, patch]);
  return <HouseholdContext.Provider value={value}>{children}</HouseholdContext.Provider>;
}

export function useHousehold() {
  const context = useContext(HouseholdContext);
  if (!context) throw new Error('useHousehold requires HouseholdProvider');
  return context;
}
