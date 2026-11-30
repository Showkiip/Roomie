import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useSession } from '../../context/session';
import { useHousehold } from '../../context/household';
import { localDate, requestId } from '../../lib/household';
import { choreTemplates } from '../../lib/chores';
import { dateForDay, DAYS, weekdayOf, type ChoreListItem } from '../../lib/roomie';
import { quietestDay, REPEATS, type Repeat, suggestedRepeat, weekDates } from '../../lib/chore-view';
import { ErrorText, Input, List, T } from './kit';
import { Glyph } from './icons';
import { C } from './theme';

const MAX = 12; // the server saves up to 12 chores at once
const todayIndex = () => DAYS.indexOf(weekdayOf(localDate()));
export const dayOf = (item: ChoreListItem) => item.weekday ?? todayIndex();
export const repeatOf = (item: ChoreListItem): Repeat => item.repeat ?? 'weekly';
const byDay = (a: ChoreListItem, b: ChoreListItem) => (repeatOf(a) === 'daily' ? -1 : dayOf(a)) - (repeatOf(b) === 'daily' ? -1 : dayOf(b)) || a.title.localeCompare(b.title);

export type Request = <T>(path: string, options?: { method?: string; body?: unknown }) => Promise<T>;
const startOn = (ids: string[], first: string) => { const i = Math.max(0, ids.indexOf(first)); return [...ids.slice(i), ...ids.slice(0, i)]; };
const dueOn = (item: { weekday: number | null; repeat?: Repeat }) => item.repeat === 'daily' ? localDate() : dateForDay(DAYS[item.weekday ?? todayIndex()], localDate());
const preview = (request: Request, titles: string[], ids: string[]) =>
  request<{ assignments: { memberOrder: string[] }[] }>('/chores/distribution-preview', { method: 'POST', body: { titles, memberIds: ids, assignmentMode: 'rotate' } });
const task = (title: string, order: string[], dueDate: string, repeat: Repeat) =>
  ({ title, assignedMemberIds: order, assignmentMode: 'rotate', dueDate, intervalDays: REPEATS[repeat].days, intervalMonths: REPEATS[repeat].months });

// Puts one chore on the chart straight away. A new chore goes to the fairest roommate; when only
// its day or repeat changes, `holder` keeps it. Turns then rotate through everyone.
export async function planChore(request: Request, item: { title: string; weekday: number | null; repeat?: Repeat }, ids: string[], holder?: string) {
  let order = ids;
  if (holder && ids.includes(holder)) order = startOn(ids, holder);
  else if (ids.length > 1) order = (await preview(request, [item.title], ids)).assignments[0].memberOrder;
  await request('/chores/plan', { method: 'POST', body: { requestId: requestId(), replace: true, tasks: [task(item.title, order, dueOn(item), item.repeat ?? 'weekly')] } });
  return order[0];
}

// Assign: shares every chore fairly between everyone, and turns rotate each time.
// A chore whose day has passed this week starts next week, one roommate further on.
export async function assignAll(request: Request, list: ChoreListItem[], ids: string[]) {
  const items = [...list].sort(byDay).slice(0, MAX);
  const result = await preview(request, items.map(i => i.title), ids);
  const sunday = weekDates(localDate())[6];
  const tasks = items.map((item, i) => {
    const order = result.assignments[i].memberOrder, first = dueOn({ weekday: dayOf(item), repeat: repeatOf(item) });
    return task(item.title, first > sunday ? [...order.slice(1), order[0]] : order, first, repeatOf(item));
  });
  await request('/chores/plan', { method: 'POST', body: { requestId: requestId(), replace: true, tasks } });
}

const repeatKeys = ['weekly', 'fortnightly', 'monthly', 'daily'] as const;
const dayText = (item: ChoreListItem) => repeatOf(item) === 'daily' ? 'Daily' : DAYS[dayOf(item)];

// Add chore: type a name or tap a suggestion. It goes on the chosen day (a quiet one to start
// with) and to the fairest roommate. Tap a chore's day or repeat to change it.
export function ChoreListBody({ onAssign }: { onAssign: () => Promise<boolean> }) {
  const { session, request } = useSession();
  const { data, refresh, say } = useHousehold();
  const me = session!.member.id;
  const members = data?.members ?? [];
  const ids = members.map(m => m.id);
  const items = [...data?.choreList ?? []].sort(byDay);
  const [title, setTitle] = useState('');
  const [pickDay, setPickDay] = useState(() => quietestDay(items, todayIndex()));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const taken = new Set(items.map(i => i.title.toLowerCase()));
  const suggestions = choreTemplates.map(t => t.title).filter(t => !taken.has(t.toLowerCase()));
  const name = (id?: string) => !id ? 'Not assigned' : id === me ? 'You' : members.find(m => m.id === id)?.displayName ?? 'Roommate';
  // Whoever holds the next open turn of this chore.
  const holderOf = (text: string) => (data?.chores ?? []).filter(c => !c.deletedAt && !c.completed && c.title.toLowerCase() === text.toLowerCase())
    .sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? ''))[0]?.assignedMemberIds[0];

  async function run(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setError('');
    try { await work(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong. Try again.'); }
    finally { await refresh(); setBusy(false); }
  }
  const save = (value: string) => {
    const clean = value.trim();
    if (!clean) return;
    void run(async () => {
      const repeat = suggestedRepeat(clean);
      const { item } = await request<{ item: ChoreListItem }>('/chore-list', { method: 'POST', body: { title: clean, weekday: pickDay, repeat } });
      setTitle('');
      const who = await planChore(request, { ...item, repeat }, ids);
      say(`Added: ${clean} · ${repeat === 'daily' ? 'Daily' : DAYS[pickDay]} · ${name(who)}`);
    });
  };
  const change = (item: ChoreListItem, body: { weekday?: number; repeat?: Repeat }) => void run(async () => {
    await request(`/chore-list/${item.id}`, { method: 'PATCH', body });
    await planChore(request, { title: item.title, weekday: body.weekday ?? dayOf(item), repeat: body.repeat ?? repeatOf(item) }, ids, holderOf(item.title));
  });
  const remove = (item: ChoreListItem) => void run(async () => { await request(`/chore-list/${item.id}`, { method: 'DELETE' }); });
  const assign = () => { setBusy(true); void onAssign().finally(() => setBusy(false)); };

  return <>
    <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
      <View style={{ flex: 1 }}><Input label="Chore name" placeholder="Add a chore" value={title} onChangeText={value => { setTitle(value); setError(''); }} maxLength={120} editable={!busy} onSubmitEditing={() => save(title)} submitBehavior="submit"
        style={{ minHeight: 42, height: 42, fontSize: 14, paddingHorizontal: 14, borderRadius: 12 }} /></View>
      <Pressable accessibilityRole="button" accessibilityLabel="Add" disabled={busy} onPress={() => save(title)}
        style={({ pressed }) => ({ height: 42, paddingHorizontal: 14, borderRadius: 12, backgroundColor: C.blue, justifyContent: 'center', opacity: busy ? 0.5 : pressed ? 0.85 : 1 })}>
        <T size={14} weight={700} color={C.white}>+ Add</T>
      </Pressable>
    </View>
    <View accessibilityRole="radiogroup" accessibilityLabel="Day" style={{ flexDirection: 'row', gap: 4 }}>{DAYS.map((d, i) => {
      const on = pickDay === i;
      return <Pressable key={d} accessibilityRole="radio" accessibilityLabel={d} accessibilityState={{ checked: on }} aria-checked={on} onPress={() => setPickDay(i)}
        style={{ flex: 1, height: 36, borderRadius: 10, borderWidth: 1, borderColor: on ? C.blue : C.line, backgroundColor: on ? C.blue : C.white, alignItems: 'center', justifyContent: 'center' }}>
        <T size={13} weight={600} color={on ? C.white : C.muted}>{d}</T>
      </Pressable>;
    })}</View>
    {suggestions.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{suggestions.map(t => <Pressable key={t} accessibilityRole="button" accessibilityLabel={`Add ${t}`} disabled={busy} onPress={() => save(t)}
      style={{ height: 34, paddingHorizontal: 12, borderRadius: 17, borderWidth: 1, borderColor: C.blueEdge, backgroundColor: C.blueInput, justifyContent: 'center', opacity: busy ? 0.5 : 1 }}><T size={13} weight={600} color={C.blueDeep}>+ {t}</T></Pressable>)}</View> : null}
    {error ? <ErrorText>{error}</ErrorText> : null}
    {items.length ? <List>{items.map(item => <View key={item.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, paddingVertical: 4, paddingLeft: 10, paddingRight: 4 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Day: ${dayText(item)}, tap to change`} disabled={busy || repeatOf(item) === 'daily'} onPress={() => change(item, { weekday: (dayOf(item) + 1) % 7 })}
        style={{ width: 44, height: 30, borderRadius: 8, backgroundColor: C.blueSoft, alignItems: 'center', justifyContent: 'center' }}>
        <T size={12} weight={700} color={C.blueDeep}>{dayText(item)}</T>
      </Pressable>
      <View style={{ flex: 1 }}>
        <T size={14} weight={600}>{item.title}</T>
        <T size={12} color={C.muted}>{name(holderOf(item.title))}</T>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={`${REPEATS[repeatOf(item)].label}, tap to change`} disabled={busy} onPress={() => change(item, { repeat: repeatKeys[(repeatKeys.indexOf(repeatOf(item)) + 1) % repeatKeys.length] })}
        style={{ height: 30, paddingHorizontal: 8, borderRadius: 8, backgroundColor: C.blueSoft, justifyContent: 'center' }}>
        <T size={12} weight={600} color={C.blueDeep}>{REPEATS[repeatOf(item)].label}</T>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${item.title}`} disabled={busy} onPress={() => remove(item)} style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}>
        <Glyph name="trash" size={18} color={C.muted} />
      </Pressable>
    </View>)}</List> : null}
    {items.length ? <Pressable accessibilityRole="button" accessibilityLabel="Assign chores" disabled={busy} onPress={assign}
      style={({ pressed }) => ({ height: 44, borderRadius: 12, backgroundColor: C.blue, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, opacity: busy ? 0.5 : pressed ? 0.85 : 1 })}>
      <Glyph name="shuffle" size={20} color={C.white} width={2.4} />
      <T size={15} weight={700} color={C.white}>Assign chores</T>
    </Pressable> : null}
  </>;
}
