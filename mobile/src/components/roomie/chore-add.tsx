import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { useSession } from '../../context/session';
import { useHousehold } from '../../context/household';
import { useFormAction } from '../../hooks/use-resource';
import type { Member } from '../../lib/api';
import { localDate, type ChoreCalendarFeed } from '../../lib/household';
import { calendarDays, shiftCalendarMonth } from '../../lib/calendar';
import { Button, Chips, ErrorText, Input, Label, MemberAvatar, T } from './kit';
import { Glyph } from './icons';
import { C } from './theme';

// How long a roommate keeps a repeating chore before it moves to the next one.
const TURNS = [
  { days: 1, label: '1 day', every: 'a day later' },
  { days: 7, label: '1 week', every: 'a week later' },
  { days: 14, label: '2 weeks', every: '2 weeks later' },
  { days: 28, label: '4 weeks', every: '4 weeks later' },
] as const;
const cell = '14.285714%';

const shift = (date: string, days: number) => {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
};
const longDate = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const shortDate = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });

// A chore someone writes and assigns themselves, instead of letting Roomie share the list out.
// With "moves to the next roommate", the next turn appears only when this one is ticked done.
// A chore can only go on a day it is free, so two roommates never hold the same chore at once.
export function ManualChoreBody({ members, onDone }: { members: Member[]; onDone: () => void }) {
  const { session, request } = useSession();
  const { refresh } = useHousehold();
  const me = session!.member.id;
  const today = localDate();
  const [title, setTitle] = useState('');
  const [order, setOrder] = useState<string[]>([me]);
  const [picked, setPicked] = useState<string | null>(null);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [repeats, setRepeats] = useState(false);
  const [everyDays, setEveryDays] = useState<number>(7);
  const [feeds, setFeeds] = useState<Record<string, ChoreCalendarFeed['entries']>>({});
  const [hint, setHint] = useState('');
  const save = useFormAction(async () => { await refresh(); onDone(); }, true);
  const name = (id: string) => id === me ? 'You' : members.find(m => m.id === id)?.displayName ?? 'Roommate';
  const turn = TURNS.find(t => t.days === everyDays) ?? TURNS[1];
  const clean = title.trim();

  // The chart's own feed, so a day is also taken by a repeating turn that is still to come.
  useEffect(() => {
    if (feeds[month]) return;
    let alive = true;
    request<ChoreCalendarFeed>(`/chores/calendar?month=${month}`)
      .then(feed => { if (alive) setFeeds(current => ({ ...current, [month]: feed.entries })); })
      .catch(() => { if (alive) setFeeds(current => ({ ...current, [month]: [] })); });
    return () => { alive = false; };
  }, [month, feeds, request]);

  // Every day this chore is already on, and who has it there.
  const taken = useMemo(() => {
    const map = new Map<string, string[]>();
    if (!clean) return map;
    for (const entry of Object.values(feeds).flat()) {
      if (entry.title.toLowerCase() !== clean.toLowerCase()) continue;
      map.set(entry.dueDate, [...map.get(entry.dueDate) ?? [], ...entry.assignedMemberIds]);
    }
    return map;
  }, [feeds, clean]);

  // Naming a chore can take the chosen day away, so the day in use falls back to the first
  // free one rather than silently staying on a day this chore already sits on.
  const firstFree = useMemo(() => Array.from({ length: 120 }, (_, i) => shift(today, i)).find(date => !taken.has(date)) ?? today, [taken, today]);
  const usable = (date: string | null) => !!date && date >= today && !taken.has(date);
  const day = usable(picked) ? picked! : firstFree;
  const movedFrom = picked && !usable(picked) ? picked : null;

  const loading = !feeds[month];
  const ready = !!clean && order.length > 0 && usable(day);

  function toggle(id: string) {
    save.setError(''); setHint('');
    setOrder(order.includes(id) ? order.filter(x => x !== id) : [...order, id]);
  }
  function pick(date: string) {
    const holders = taken.get(date);
    if (holders) { setHint(`${clean} is already on ${shortDate(date)} for ${[...new Set(holders)].map(name).join(', ') || 'a roommate'}. Pick a free day.`); return; }
    if (date < today) { setHint('That day has already gone. Pick today or later.'); return; }
    setHint(''); save.setError(''); setPicked(date);
  }
  function add() {
    if (!ready) return;
    void save.submit('/chores/manual', { title: clean, memberIds: order, dueDate: day, repeats, ...(repeats ? { everyDays } : {}) });
  }

  // Plain words for exactly what will happen, so nobody is surprised by a chore appearing.
  const summary = !order.length ? 'Choose who does this chore.'
    : !repeats ? `${order.map(name).join(' and ')} ${order.length > 1 || order[0] === me ? 'do' : 'does'} it on ${shortDate(day)}, once.`
      : order.length > 1 ? `${name(order[0])} start${order[0] === me ? '' : 's'} on ${shortDate(day)}. Once it is ticked done, ${name(order[1])} get${order[1] === me ? '' : 's'} it ${turn.every} on the first free day, then the next roommate, round and round.`
        : `${name(order[0])} get${order[0] === me ? '' : 's'} it again ${turn.every}, each time it is ticked done.`;

  return <>
    <T size={14} color={C.muted}>Write a chore and choose who does it yourself. Roomie does not share this one out.</T>
    <Input label="Chore name" placeholder="e.g. Clean the kitchen" value={title} onChangeText={value => { setTitle(value); save.setError(''); setHint(''); }}
      maxLength={120} editable={!save.busy} onSubmitEditing={add} submitBehavior="submit" />

    <Label>{repeats ? 'Who does it, in turn' : 'Who does it'}</Label>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{members.map(member => {
      const position = order.indexOf(member.id);
      const on = position >= 0;
      return <Pressable key={member.id} accessibilityRole="checkbox" accessibilityLabel={name(member.id)}
        accessibilityState={{ checked: on, disabled: save.busy }} aria-checked={on} disabled={save.busy} onPress={() => toggle(member.id)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingLeft: 6, paddingRight: 12, borderRadius: 22, borderWidth: 2, borderColor: on ? C.teal : C.line, backgroundColor: on ? C.tealSoft : C.white }}>
        <MemberAvatar members={members} id={member.id} size={30} />
        <T size={14} weight={700} color={on ? C.tealDeep : C.ink}>{name(member.id)}</T>
        {on && repeats && order.length > 1 ? <T size={11} weight={800} color={C.white} style={{ minWidth: 18, textAlign: 'center', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 9, backgroundColor: C.teal, overflow: 'hidden' }}>{position + 1}</T> : null}
      </Pressable>;
    })}</View>
    {repeats && order.length > 1 ? <T size={12} color={C.muted}>Tap to add or remove. The numbers are the order of turns.</T> : null}

    <Label>Which day</Label>
    <View style={{ gap: 8, padding: 12, borderRadius: 18, borderWidth: 1, borderColor: C.line, backgroundColor: C.white }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Arrow label="Previous month" flip disabled={month <= today.slice(0, 7)} onPress={() => setMonth(shiftCalendarMonth(`${month}-01`, -1).slice(0, 7))} />
        <T size={16} weight={800} style={{ flex: 1, textAlign: 'center' }}>{new Date(`${month}-01T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</T>
        <Arrow label="Next month" onPress={() => setMonth(shiftCalendarMonth(`${month}-01`, 1).slice(0, 7))} />
      </View>
      <View style={{ flexDirection: 'row' }}>{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <T key={i} size={12} weight={700} color={C.muted} style={{ width: cell, textAlign: 'center' }}>{d}</T>)}</View>
      {loading ? <ActivityIndicator color={C.blue} style={{ marginVertical: 24 }} /> : <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>{calendarDays(month).map((date, index) => {
        if (!date || !date.startsWith(month)) return <View key={index} style={{ width: cell, height: 44 }} />;
        const busy = taken.has(date), past = date < today, on = date === day;
        return <Pressable key={date} accessibilityRole="button" accessibilityState={{ selected: on, disabled: save.busy }} aria-selected={on} disabled={save.busy}
          accessibilityLabel={`${longDate(date)}${busy ? `, already has ${clean}` : past ? ', already gone' : ''}`} onPress={() => pick(date)}
          style={{ width: cell, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? C.blue : busy ? C.soft : 'transparent', borderWidth: date === today && !on ? 1.5 : 0, borderColor: C.blueEdge }}>
            <T size={14} weight={on ? 800 : 500} color={on ? C.white : busy || past ? '#B4BBC6' : C.ink}
              style={busy ? { textDecorationLine: 'line-through' } : undefined}>{Number(date.slice(-2))}</T>
          </View>
        </Pressable>;
      })}</View>}
      <T size={12} color={C.muted}>{clean ? `Crossed-out days already have “${clean}”. Each roommate's turn gets its own day.` : 'Name the chore to see which days it is already on.'}</T>
    </View>
    {movedFrom ? <T size={13} weight={600} color={C.amberDeep}>“{clean}” is already on {shortDate(movedFrom)}, so {shortDate(day)} is used instead.</T> : null}
    {hint ? <T size={13} weight={600} color={C.amberDeep}>{hint}</T> : null}

    <Label>Repeat</Label>
    <Chips options={[{ value: 'once', label: 'Just once' }, { value: 'handover', label: 'Moves to the next roommate' }]}
      value={repeats ? 'handover' : 'once'} onChange={value => { setRepeats(value === 'handover'); save.setError(''); setHint(''); }} disabled={save.busy} />
    {repeats ? <>
      <Label>Next turn starts</Label>
      <Chips options={TURNS.map(t => ({ value: String(t.days), label: t.label }))} value={String(everyDays)} onChange={value => setEveryDays(Number(value))} disabled={save.busy} tone="amber" />
    </> : null}

    <View style={{ padding: 12, borderRadius: 14, borderWidth: 1, borderColor: repeats ? C.tealEdge : C.line, backgroundColor: repeats ? C.tealSoft : C.soft }}>
      <T size={13} weight={600} color={repeats ? C.tealDeep : C.muted}>{summary}</T>
    </View>
    {save.error ? <ErrorText>{save.error}</ErrorText> : null}
    <Button title={save.uncertain ? 'Retry' : `Add chore on ${shortDate(day)}`} kind="teal" loading={save.busy} disabled={!ready} onPress={add} />
  </>;
}

function Arrow({ label, onPress, flip = false, disabled = false }: { label: string; onPress: () => void; flip?: boolean; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: C.soft, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.4 : 1, transform: flip ? [{ rotate: '180deg' }] : undefined }}>
    <Glyph name="chevron" size={20} color={C.ink} width={2.5} />
  </Pressable>;
}
