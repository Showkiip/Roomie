import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { useSession } from '../../context/session';
import { useHousehold } from '../../context/household';
import { useFormAction } from '../../hooks/use-resource';
import type { Member } from '../../lib/api';
import { localDate } from '../../lib/household';
import { choreTemplates } from '../../lib/chores';
import { dateForDay, DAYS, weekdayOf, type ChoreListItem } from '../../lib/roomie';
import { Button, Chips, ErrorText, Input, Label, List, MemberAvatar, T } from './kit';
import { Glyph } from './icons';
import { C } from './theme';

const MAX = 12; // the server saves up to 12 chores at once
const todayIndex = () => DAYS.indexOf(weekdayOf(localDate()));
const dayOf = (item: ChoreListItem) => item.weekday ?? todayIndex();

function DayPill({ day, onPress, label }: { day: number; onPress?: () => void; label: string }) {
  const pill = <T size={13} weight={700} color={C.blueDeep} style={{ minWidth: 46, textAlign: 'center', paddingHorizontal: 8, paddingVertical: 6, borderRadius: 10, backgroundColor: C.blueSoft, overflow: 'hidden' }}>{DAYS[day]}</T>;
  return onPress ? <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}>{pill}</Pressable> : pill;
}

// Step 1: write the chores down, each with its day, like on paper.
export function ChoreListBody({ onAssign }: { onAssign: () => void }) {
  const { data, refresh } = useHousehold();
  const [title, setTitle] = useState('');
  const [day, setDay] = useState<string>(DAYS[todayIndex()]);
  const [confirming, setConfirming] = useState<string>();
  const add = useFormAction(async () => { await refresh(); setTitle(''); });
  const change = useFormAction(refresh);
  const remove = useFormAction(async () => { await refresh(); setConfirming(undefined); });
  const items = [...data?.choreList ?? []].sort((a, b) => dayOf(a) - dayOf(b) || a.title.localeCompare(b.title));
  const taken = new Set(items.map(i => i.title.toLowerCase()));
  const suggestions = choreTemplates.map(t => t.title).filter(t => !taken.has(t.toLowerCase()));
  const save = (value: string) => { if (value.trim()) void add.submit('/chore-list', { title: value.trim(), weekday: DAYS.indexOf(day as typeof DAYS[number]) }); };
  const del = (item: ChoreListItem) => {
    if (confirming !== item.id) { setConfirming(item.id); return; }
    void remove.submit(`/chore-list/${item.id}`, undefined, 'DELETE');
  };
  return <>
    <T size={14} color={C.muted}>Write each chore and the day it is done on.</T>
    <Input label="Chore name" placeholder="e.g. Clean kitchen" value={title} onChangeText={value => { setTitle(value); add.setError(''); }} maxLength={120} editable={!add.busy} onSubmitEditing={() => save(title)} submitBehavior="submit" />
    <Chips options={DAYS.map(d => ({ value: d, label: d }))} value={day} onChange={setDay} disabled={add.busy} />
    <Button title={title.trim() ? `Add “${title.trim()}” on ${day}` : 'Add chore'} loading={add.busy} disabled={!title.trim()} onPress={() => save(title)} />
    {add.error || change.error || remove.error ? <ErrorText>{add.error || change.error || remove.error}</ErrorText> : null}
    {suggestions.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{suggestions.map(s => <Pressable key={s} accessibilityRole="button" accessibilityLabel={`Add ${s}`} disabled={add.busy} onPress={() => save(s)}
      style={{ minHeight: 38, paddingHorizontal: 12, borderRadius: 19, borderWidth: 1, borderColor: C.blueEdge, backgroundColor: C.blueInput, justifyContent: 'center' }}><T size={14} weight={600} color={C.blueDeep}>+ {s}</T></Pressable>)}</View> : null}
    {items.length ? <><Label>Your chores · {items.length}</Label><List>{items.map(item => <View key={item.id} style={{ gap: 8, paddingVertical: 8, paddingLeft: 12, paddingRight: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40 }}>
        <DayPill day={dayOf(item)} label={`${item.title} is on ${DAYS[dayOf(item)]}. Tap for the next day`} onPress={() => { void change.submit(`/chore-list/${item.id}`, { weekday: (dayOf(item) + 1) % 7 }, 'PATCH'); }} />
        <T weight={600} style={{ flex: 1 }}>{item.title}</T>
        {!item.assigned ? <T size={12} weight={700} color={C.amberDeep} style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10, backgroundColor: C.amberSoft, overflow: 'hidden' }}>New</T> : null}
        <Pressable accessibilityRole="button" accessibilityLabel={`Delete ${item.title}`} disabled={remove.busy} onPress={() => del(item)} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Glyph name="trash" size={18} color={confirming === item.id ? C.red : C.muted} />
        </Pressable>
      </View>
      {confirming === item.id ? <View style={{ gap: 8, paddingRight: 10, paddingBottom: 4 }}>
        <T size={13} color={C.red}>Delete “{item.title}” for everyone?</T>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button title="Cancel" kind="ghost" style={{ flex: 1, minHeight: 42 }} onPress={() => setConfirming(undefined)} />
          <Button title="Delete" kind="danger" loading={remove.busy} style={{ flex: 1, minHeight: 42, borderColor: C.red }} onPress={() => del(item)} />
        </View>
      </View> : null}
    </View>)}</List><T size={12} color={C.muted}>Tap a day to change it. New days count from the next time you assign.</T></> : null}
    <Button title="Next: assign chores" kind="teal" disabled={!items.length} onPress={onAssign} />
  </>;
}

type Plan = { item: ChoreListItem; order: string[] };
const startingWith = (ids: string[], first: string) => { const i = Math.max(0, ids.indexOf(first)); return [...ids.slice(i), ...ids.slice(0, i)]; };

// Step 2: Roomie writes a name next to every chore. Each week everyone moves to the next chore.
export function AssignBody({ members, onDone }: { members: Member[]; onDone: () => void }) {
  const { session, request } = useSession();
  const { data, refresh } = useHousehold();
  const me = session!.member.id;
  const [items] = useState(() => [...data?.choreList ?? []].sort((a, b) => dayOf(a) - dayOf(b) || a.title.localeCompare(b.title)).slice(0, MAX));
  const [plan, setPlan] = useState<Plan[] | null>(null);
  const [error, setError] = useState('');
  const save = useFormAction(async () => { await refresh(); onDone(); }, true);
  const ids = members.map(m => m.id);
  const name = (id: string) => id === me ? 'You' : members.find(m => m.id === id)?.displayName ?? 'Roommate';
  const total = data?.choreList.length ?? 0;

  useEffect(() => {
    let alive = true;
    if (!items.length || ids.length < 2) return;
    request<{ assignments: { memberOrder: string[] }[] }>('/chores/distribution-preview', { method: 'POST', body: { titles: items.map(i => i.title), memberIds: ids, assignmentMode: 'rotate' } })
      .then(result => { if (alive) setPlan(items.map((item, i) => ({ item, order: result.assignments[i].memberOrder }))); })
      .catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not share the chores. Try again.'); });
    return () => { alive = false; };
    // Proposed once per opening, so tapping names is not overwritten by a refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!items.length) return <><T color={C.muted}>Write your chores on the chore list first.</T><Button title="OK" onPress={onDone} /></>;
  if (ids.length < 2) return <><T color={C.muted}>Add or invite a roommate first, so there is someone to share with.</T><Button title="OK" onPress={onDone} /></>;
  if (error) return <><ErrorText>{error}</ErrorText><Button title="Close" kind="ghost" onPress={onDone} /></>;
  if (!plan) return <ActivityIndicator color={C.blue} style={{ marginVertical: 40 }} />;
  const next = (id: string) => ids[(ids.indexOf(id) + 1) % ids.length];
  return <>
    <T size={14} color={C.muted}>Roomie shared the chores equally. Every week each chore goes to the next roommate. Tap a name to change it.</T>
    <List>{plan.map((p, index) => <Pressable key={p.item.id} accessibilityRole="button" accessibilityLabel={`${DAYS[dayOf(p.item)]} ${p.item.title}: ${name(p.order[0])}. Tap for someone else`} disabled={save.locked}
      onPress={() => setPlan(plan.map((x, i) => i === index ? { ...x, order: startingWith(ids, next(x.order[0])) } : x))}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 58, paddingHorizontal: 12 }}>
      <DayPill day={dayOf(p.item)} label={DAYS[dayOf(p.item)]} />
      <T weight={600} style={{ flex: 1 }}>{p.item.title}</T>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4, paddingLeft: 4, paddingRight: 10, borderRadius: 16, backgroundColor: C.tealSoft }}>
        <MemberAvatar members={members} id={p.order[0]} size={26} /><T size={14} weight={700} color={C.tealDeep}>{name(p.order[0])}</T>
      </View>
    </Pressable>)}</List>
    {total > items.length ? <T size={13} color={C.muted}>Only the first {MAX} chores are assigned.</T> : null}
    {save.error ? <ErrorText>{save.error}</ErrorText> : null}
    <Button title={save.uncertain ? 'Retry' : 'Save chore chart'} kind="teal" loading={save.busy} onPress={() => {
      void save.submit('/chores/plan', { replace: true, tasks: plan.map(p => ({ title: p.item.title, assignedMemberIds: p.order, assignmentMode: 'rotate', dueDate: dateForDay(DAYS[dayOf(p.item)], localDate()), intervalDays: 7, intervalMonths: 0 })) });
    }} />
  </>;
}
