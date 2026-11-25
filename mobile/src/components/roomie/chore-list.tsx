import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { useSession } from '../../context/session';
import { useHousehold } from '../../context/household';
import { useFormAction } from '../../hooks/use-resource';
import type { Member } from '../../lib/api';
import { localDate } from '../../lib/household';
import { choreTemplates } from '../../lib/chores';
import { dateForDay, DAYS, weekdayOf, type ChoreListItem } from '../../lib/roomie';
import { quietestDay, REPEATS, type Repeat, spreadDays, suggestedRepeat, weekDates } from '../../lib/chore-view';
import { Button, Chips, ErrorText, Input, Label, List, MemberAvatar, T } from './kit';
import { Glyph } from './icons';
import { C } from './theme';

const MAX = 12; // the server saves up to 12 chores at once
const todayIndex = () => DAYS.indexOf(weekdayOf(localDate()));
const dayOf = (item: ChoreListItem) => item.weekday ?? todayIndex();
const repeatOf = (item: ChoreListItem): Repeat => item.repeat ?? 'weekly';
const order = { daily: 0, weekly: 1, fortnightly: 2, monthly: 3 };
const repeatKeys = Object.keys(REPEATS) as Repeat[];
const byDay = (a: ChoreListItem, b: ChoreListItem) => (repeatOf(a) === 'daily' ? -1 : dayOf(a)) - (repeatOf(b) === 'daily' ? -1 : dayOf(b)) || a.title.localeCompare(b.title);

function Pill({ text, tone, onPress, label }: { text: string; tone: 'blue' | 'teal'; onPress?: () => void; label: string }) {
  const [color, background] = tone === 'blue' ? [C.blueDeep, C.blueSoft] : [C.tealDeep, C.tealSoft];
  const pill = <T size={12} weight={700} color={color} style={{ minWidth: 44, textAlign: 'center', paddingHorizontal: 8, paddingVertical: 6, borderRadius: 10, backgroundColor: background, overflow: 'hidden' }}>{text}</T>;
  return onPress ? <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}>{pill}</Pressable> : pill;
}
const dayText = (item: ChoreListItem) => repeatOf(item) === 'daily' ? 'Daily' : DAYS[dayOf(item)];

// Step 1: write the chores down with how often and on which day, like on paper.
export function ChoreListBody({ onAssign }: { onAssign: () => void }) {
  const { request } = useSession();
  const { data, refresh } = useHousehold();
  const items = [...data?.choreList ?? []].sort(byDay);
  const [title, setTitle] = useState('');
  const [pickedDay, setPickedDay] = useState<string>();
  const [pickedRepeat, setPickedRepeat] = useState<Repeat>();
  const [confirming, setConfirming] = useState<string>();
  const [spreading, setSpreading] = useState(false);
  const [spreadError, setSpreadError] = useState('');
  const add = useFormAction(async () => { await refresh(); setTitle(''); setPickedDay(undefined); setPickedRepeat(undefined); });
  const change = useFormAction(refresh);
  const remove = useFormAction(async () => { await refresh(); setConfirming(undefined); });
  // Until someone chooses, the day is the least busy one and the repeat follows the chore name.
  const day = pickedDay ?? DAYS[quietestDay(items, todayIndex())];
  const repeat = pickedRepeat ?? suggestedRepeat(title);
  const taken = new Set(items.map(i => i.title.toLowerCase()));
  const suggestions = choreTemplates.map(t => t.title).filter(t => !taken.has(t.toLowerCase()));
  const changes = spreadDays(items);
  const crowded = DAYS.some((_, d) => items.filter(i => repeatOf(i) !== 'daily' && dayOf(i) === d).length > Math.ceil(items.filter(i => repeatOf(i) !== 'daily').length / 7));
  const save = (value: string, how = repeat) => { if (value.trim()) void add.submit('/chore-list', { title: value.trim(), weekday: DAYS.indexOf(day as typeof DAYS[number]), repeat: how }); };
  const del = (item: ChoreListItem) => {
    if (confirming !== item.id) { setConfirming(item.id); return; }
    void remove.submit(`/chore-list/${item.id}`, undefined, 'DELETE');
  };
  async function spread() {
    setSpreading(true); setSpreadError('');
    try { for (const c of changes) await request(`/chore-list/${c.id}`, { method: 'PATCH', body: { weekday: c.weekday } }); }
    catch (e) { setSpreadError(e instanceof Error ? e.message : 'Could not change the days.'); }
    finally { await refresh(); setSpreading(false); }
  }
  return <>
    <T size={14} color={C.muted}>Write each chore, how often it is done, and its day. Roomie picks the least busy day for you.</T>
    <Input label="Chore name" placeholder="e.g. Clean toilet" value={title} onChangeText={value => { setTitle(value); add.setError(''); }} maxLength={120} editable={!add.busy} onSubmitEditing={() => save(title)} submitBehavior="submit" />
    {title.trim() ? <>
      <Label>How often</Label>
      <Chips options={repeatKeys.map(r => ({ value: r, label: REPEATS[r].label }))} value={repeat} onChange={value => setPickedRepeat(value as Repeat)} disabled={add.busy} />
      {repeat !== 'daily' ? <><Label>Day</Label><Chips options={DAYS.map(d => ({ value: d, label: d }))} value={day} onChange={setPickedDay} disabled={add.busy} /></> : null}
    </> : null}
    <Button title={title.trim() ? `Add “${title.trim()}” · ${repeat === 'daily' ? 'daily' : `${REPEATS[repeat].every} on ${day}`}` : 'Add chore'} loading={add.busy} disabled={!title.trim()} onPress={() => save(title)} />
    {add.error || change.error || remove.error || spreadError ? <ErrorText>{add.error || change.error || remove.error || spreadError}</ErrorText> : null}
    {suggestions.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{suggestions.map(s => <Pressable key={s} accessibilityRole="button" accessibilityLabel={`Add ${s}`} disabled={add.busy} onPress={() => save(s, suggestedRepeat(s))}
      style={{ minHeight: 38, paddingHorizontal: 12, borderRadius: 19, borderWidth: 1, borderColor: C.blueEdge, backgroundColor: C.blueInput, justifyContent: 'center' }}><T size={14} weight={600} color={C.blueDeep}>+ {s}</T></Pressable>)}</View> : null}
    {items.length ? <><Label>Your chores · {items.length}</Label><List>{items.map(item => <View key={item.id} style={{ gap: 8, paddingVertical: 8, paddingLeft: 12, paddingRight: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40 }}>
        <Pill text={dayText(item)} tone="blue" label={`${item.title} is on ${dayText(item)}. Tap for the next day`} onPress={repeatOf(item) === 'daily' ? undefined : () => { void change.submit(`/chore-list/${item.id}`, { weekday: (dayOf(item) + 1) % 7 }, 'PATCH'); }} />
        <View style={{ flex: 1 }}>
          <T weight={600}>{item.title}</T>
          {!item.assigned ? <T size={12} weight={700} color={C.amberDeep}>New · not on the chart yet</T> : null}
        </View>
        <Pill text={REPEATS[repeatOf(item)].label} tone="teal" label={`${item.title} is ${REPEATS[repeatOf(item)].every}. Tap to change`} onPress={() => { void change.submit(`/chore-list/${item.id}`, { repeat: repeatKeys[(order[repeatOf(item)] + 1) % repeatKeys.length] }, 'PATCH'); }} />
        <Pressable accessibilityRole="button" accessibilityLabel={`Delete ${item.title}`} disabled={remove.busy} onPress={() => del(item)} style={{ width: 40, height: 44, alignItems: 'center', justifyContent: 'center' }}>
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
    </View>)}</List>
    <T size={12} color={C.muted}>Tap the day or the blue-green label to change it. Changes count the next time you assign.</T>
    {crowded && changes.length ? <Button title={`Spread days evenly (${changes.length} change${changes.length > 1 ? 's' : ''})`} kind="ghost" loading={spreading} onPress={() => { void spread(); }} /> : null}</> : null}
    <Button title="Next: assign chores" kind="teal" disabled={!items.length || spreading} onPress={onAssign} />
  </>;
}

type Plan = { item: ChoreListItem; order: string[]; first: string };
const startingWith = (ids: string[], first: string) => { const i = Math.max(0, ids.indexOf(first)); return [...ids.slice(i), ...ids.slice(0, i)]; };
const firstDate = (item: ChoreListItem) => repeatOf(item) === 'daily' ? localDate() : dateForDay(DAYS[dayOf(item)], localDate());
const shortDate = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

// Step 2: Roomie writes a name next to every chore. Each week everyone moves to the next chore.
export function AssignBody({ members, onDone }: { members: Member[]; onDone: () => void }) {
  const { session, request } = useSession();
  const { data, refresh } = useHousehold();
  const me = session!.member.id;
  const [items] = useState(() => [...data?.choreList ?? []].sort(byDay).slice(0, MAX));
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
      .then(result => {
        if (!alive) return;
        // Roomie balances the chores for this week. A chore whose day has already passed starts
        // next week, so it begins one roommate further on and stays in step with the others.
        const sunday = weekDates(localDate())[6];
        setPlan(items.map((item, i) => {
          const order = result.assignments[i].memberOrder, first = firstDate(item);
          return { item, first, order: first > sunday ? [...order.slice(1), order[0]] : order };
        }));
      })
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
    <T size={14} color={C.muted}>Roomie shared the chores equally. Each time a chore comes round, it goes to the next roommate, so the work stays fair over the weeks. Tap a name to change it.</T>
    <List>{plan.map((p, index) => <Pressable key={p.item.id} accessibilityRole="button" accessibilityLabel={`${dayText(p.item)} ${p.item.title}: ${name(p.order[0])}. Tap for someone else`} disabled={save.locked}
      onPress={() => setPlan(plan.map((x, i) => i === index ? { ...x, order: startingWith(ids, next(x.order[0])) } : x))}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 58, paddingHorizontal: 12 }}>
      <Pill text={dayText(p.item)} tone="blue" label={dayText(p.item)} />
      <View style={{ flex: 1 }}><T weight={600}>{p.item.title}</T><T size={12} color={C.muted}>{REPEATS[repeatOf(p.item)].every} · first {shortDate(p.first)}</T></View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4, paddingLeft: 4, paddingRight: 10, borderRadius: 16, backgroundColor: C.tealSoft }}>
        <MemberAvatar members={members} id={p.order[0]} size={26} /><T size={14} weight={700} color={C.tealDeep}>{name(p.order[0])}</T>
      </View>
    </Pressable>)}</List>
    {total > items.length ? <T size={13} color={C.muted}>Only the first {MAX} chores are assigned.</T> : null}
    {save.error ? <ErrorText>{save.error}</ErrorText> : null}
    <Button title={save.uncertain ? 'Retry' : 'Save chore chart'} kind="teal" loading={save.busy} onPress={() => {
      void save.submit('/chores/plan', { replace: true, tasks: plan.map(p => ({ title: p.item.title, assignedMemberIds: p.order, assignmentMode: 'rotate', dueDate: p.first, intervalDays: REPEATS[repeatOf(p.item)].days, intervalMonths: REPEATS[repeatOf(p.item)].months })) });
    }} />
  </>;
}
