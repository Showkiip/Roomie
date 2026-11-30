import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { useSession } from '../../context/session';
import { useHousehold } from '../../context/household';
import { useFormAction } from '../../hooks/use-resource';
import type { Member } from '../../lib/api';
import { localDate, requestId } from '../../lib/household';
import { choreTemplates } from '../../lib/chores';
import { dateForDay, DAYS, weekdayOf, type ChoreListItem } from '../../lib/roomie';
import { quietestDay, REPEATS, type Repeat, spreadDays, suggestedRepeat, weekDates } from '../../lib/chore-view';
import { Button, ErrorText, Input, Label, List, MemberAvatar, T } from './kit';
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

type Request = <T>(path: string, options?: { method?: string; body?: unknown }) => Promise<T>;
const startOn = (ids: string[], first: string) => { const i = Math.max(0, ids.indexOf(first)); return [...ids.slice(i), ...ids.slice(0, i)]; };
const dueOn = (item: { weekday: number | null; repeat?: Repeat }) => item.repeat === 'daily' ? localDate() : dateForDay(DAYS[item.weekday ?? todayIndex()], localDate());

// Puts one chore on the chart straight away. A new chore goes to the fairest roommate; when only
// its day or repeat changes, whoever has it now keeps it. Turns then rotate through everyone.
async function planChore(request: Request, item: { title: string; weekday: number | null; repeat?: Repeat }, ids: string[], holder?: string) {
  let order = ids;
  if (holder && ids.includes(holder)) order = startOn(ids, holder);
  else if (ids.length > 1) order = (await request<{ assignments: { memberOrder: string[] }[] }>('/chores/distribution-preview', { method: 'POST', body: { titles: [item.title], memberIds: ids, assignmentMode: 'rotate' } })).assignments[0].memberOrder;
  const repeat = REPEATS[item.repeat ?? 'weekly'];
  await request('/chores/plan', { method: 'POST', body: { requestId: requestId(), replace: true, tasks: [{ title: item.title, assignedMemberIds: order, assignmentMode: 'rotate', dueDate: dueOn(item), intervalDays: repeat.days, intervalMonths: repeat.months }] } });
  return order[0];
}

// Add chore: type a name or tap a suggestion. Roomie picks a quiet day, how often and a fair
// roommate, and puts it on the chart at once. Tap the day or repeat to change it.
export function ChoreListBody({ onCustom, onClear }: { onCustom: () => void; onClear: () => void }) {
  const { session, request } = useSession();
  const { data, refresh } = useHousehold();
  const me = session!.member.id;
  const members = data?.members ?? [];
  const ids = members.map(m => m.id);
  const items = [...data?.choreList ?? []].sort(byDay);
  const [title, setTitle] = useState('');
  const [confirming, setConfirming] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [added, setAdded] = useState('');
  const remove = useFormAction(async () => { await refresh(); setConfirming(undefined); });
  const taken = new Set(items.map(i => i.title.toLowerCase()));
  const suggestions = choreTemplates.map(t => t.title).filter(t => !taken.has(t.toLowerCase()));
  const changes = spreadDays(items);
  const crowded = DAYS.some((_, d) => items.filter(i => repeatOf(i) !== 'daily' && dayOf(i) === d).length > Math.ceil(items.filter(i => repeatOf(i) !== 'daily').length / 7));
  const name = (id: string) => id === me ? 'you' : members.find(m => m.id === id)?.displayName ?? 'a roommate';
  // Whoever holds the next open turn of this chore.
  const holderOf = (title: string) => (data?.chores ?? []).filter(c => !c.deletedAt && !c.completed && c.title.toLowerCase() === title.toLowerCase())
    .sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? ''))[0]?.assignedMemberIds[0];

  async function run(work: () => Promise<void>) {
    setBusy(true); setError(''); setAdded('');
    try { await work(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong. Try again.'); }
    finally { await refresh(); setBusy(false); }
  }
  const save = (value: string) => {
    const clean = value.trim();
    if (!clean || busy) return;
    void run(async () => {
      const weekday = quietestDay(items, todayIndex()), repeat = suggestedRepeat(clean);
      const { item } = await request<{ item: ChoreListItem }>('/chore-list', { method: 'POST', body: { title: clean, weekday, repeat } });
      setTitle('');
      const who = await planChore(request, { ...item, repeat }, ids);
      setAdded(`${clean} · ${repeat === 'daily' ? 'every day' : `${DAYS[weekday]}, ${REPEATS[repeat].every}`} · ${name(who)}`);
    });
  };
  const change = (item: ChoreListItem, body: { weekday?: number; repeat?: Repeat }) => run(async () => {
    await request(`/chore-list/${item.id}`, { method: 'PATCH', body });
    await planChore(request, { title: item.title, weekday: body.weekday ?? dayOf(item), repeat: body.repeat ?? repeatOf(item) }, ids, holderOf(item.title));
  });
  const spread = () => run(async () => {
    for (const c of changes) {
      const item = items.find(i => i.id === c.id)!;
      await request(`/chore-list/${c.id}`, { method: 'PATCH', body: { weekday: c.weekday } });
      await planChore(request, { title: item.title, weekday: c.weekday, repeat: repeatOf(item) }, ids, holderOf(item.title));
    }
  });
  const del = (item: ChoreListItem) => {
    if (confirming !== item.id) { setConfirming(item.id); return; }
    void remove.submit(`/chore-list/${item.id}`, undefined, 'DELETE');
  };
  const unassigned = items.filter(i => !i.assigned);
  return <>
    <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
      <View style={{ flex: 1 }}><Input label="Chore name" placeholder="Add a chore" value={title} onChangeText={value => { setTitle(value); setError(''); }} maxLength={120} editable={!busy} onSubmitEditing={() => save(title)} submitBehavior="submit" /></View>
      <Button title="+ Add" loading={busy} disabled={!title.trim()} onPress={() => save(title)} style={{ paddingHorizontal: 18 }} />
    </View>
    {suggestions.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{suggestions.map(s => <Pressable key={s} accessibilityRole="button" accessibilityLabel={`Add ${s}`} disabled={busy} onPress={() => save(s)}
      style={{ minHeight: 38, paddingHorizontal: 12, borderRadius: 19, borderWidth: 1, borderColor: C.blueEdge, backgroundColor: C.blueInput, justifyContent: 'center', opacity: busy ? 0.5 : 1 }}><T size={14} weight={600} color={C.blueDeep}>+ {s}</T></Pressable>)}</View> : null}
    {added ? <T size={13} weight={700} color={C.tealDeep}>Added: {added}</T> : null}
    {error || remove.error ? <ErrorText>{error || remove.error}</ErrorText> : null}
    {items.length ? <><Label>Your chores · {items.length}</Label><List>{items.map(item => <View key={item.id} style={{ gap: 8, paddingVertical: 8, paddingLeft: 12, paddingRight: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40 }}>
        <Pill text={dayText(item)} tone="blue" label={`${item.title} is on ${dayText(item)}. Tap for the next day`} onPress={repeatOf(item) === 'daily' || busy ? undefined : () => { void change(item, { weekday: (dayOf(item) + 1) % 7 }); }} />
        <T weight={600} style={{ flex: 1 }}>{item.title}</T>
        <Pill text={REPEATS[repeatOf(item)].label} tone="teal" label={`${item.title} is ${REPEATS[repeatOf(item)].every}. Tap to change`} onPress={busy ? undefined : () => { void change(item, { repeat: repeatKeys[(order[repeatOf(item)] + 1) % repeatKeys.length] }); }} />
        <Pressable accessibilityRole="button" accessibilityLabel={`Delete ${item.title}`} disabled={remove.busy} onPress={() => del(item)} style={{ width: 40, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Glyph name="trash" size={18} color={confirming === item.id ? C.red : C.muted} />
        </Pressable>
      </View>
      {confirming === item.id ? <View style={{ flexDirection: 'row', gap: 8, paddingRight: 10, paddingBottom: 4 }}>
        <Button title="Cancel" kind="ghost" style={{ flex: 1, minHeight: 42 }} onPress={() => setConfirming(undefined)} />
        <Button title={`Delete for everyone`} kind="danger" loading={remove.busy} style={{ flex: 1, minHeight: 42, borderColor: C.red }} onPress={() => del(item)} />
      </View> : null}
    </View>)}</List>
    {unassigned.length ? <Button title={`Put ${unassigned.length} chore${unassigned.length > 1 ? 's' : ''} on the chart`} kind="teal" loading={busy} onPress={() => { void run(async () => { for (const i of unassigned) await planChore(request, { title: i.title, weekday: dayOf(i), repeat: repeatOf(i) }, ids); }); }} /> : null}
    {crowded && changes.length ? <Button title="Spread days evenly" kind="ghost" loading={busy} onPress={() => { void spread(); }} /> : null}</> : null}
    <Button title="Pick the day and person yourself" kind="link" disabled={busy} onPress={onCustom} />
    {items.length ? <Button title="Remove all from the chart" kind="danger" disabled={busy} onPress={onClear} /> : null}
  </>;
}

type Plan = { item: ChoreListItem; order: string[]; first: string };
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
    <T size={13} color={C.muted}>Balanced across roommates · turns rotate each time</T>
    <List>{plan.map((p, index) => <Pressable key={p.item.id} accessibilityRole="button" accessibilityLabel={`${dayText(p.item)} ${p.item.title}: ${name(p.order[0])}. Tap for someone else`} disabled={save.locked}
      onPress={() => setPlan(plan.map((x, i) => i === index ? { ...x, order: startOn(ids, next(x.order[0])) } : x))}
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
