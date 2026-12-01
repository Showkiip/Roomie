import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useSession } from '../../context/session';
import { useHousehold } from '../../context/household';
import { localDate, requestId, type Chore } from '../../lib/household';
import { choreTemplates } from '../../lib/chores';
import { dateForDay, DAYS, weekdayOf, type ChoreListItem } from '../../lib/roomie';
import { REPEATS, type Repeat } from '../../lib/chore-view';
import { ErrorText, Input, Label, List, MemberAvatar, T } from './kit';
import { calendarWeeks, shiftCalendarMonth } from '../../lib/calendar';
import { Glyph } from './icons';
import { C } from './theme';

const todayIndex = () => DAYS.indexOf(weekdayOf(localDate()));
export const dayOf = (item: ChoreListItem) => item.weekday ?? todayIndex();
export const repeatOf = (item: ChoreListItem): Repeat => item.repeat ?? 'weekly';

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

const longDate = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const shortDate = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

// Step 1, Add chore: write the chores on the list. Nothing is assigned yet.
export function ChoreListBody({ adding, onAssign }: { adding: boolean; onAssign: (title: string) => void }) {
  const { session, request } = useSession();
  const { data, refresh, patch } = useHousehold();
  const items = data?.choreList ?? [];
  const [title, setTitle] = useState('');
  const [confirming, setConfirming] = useState('');
  const [error, setError] = useState('');
  const taken = new Set(items.map(i => i.title.toLowerCase()));
  const suggestions = choreTemplates.map(t => t.title).filter(t => !taken.has(t.toLowerCase()));
  // The list changes on screen at once; the server's copy follows in the background.
  async function run(work: () => Promise<unknown>, undo: () => void) {
    setError('');
    try { await work(); } catch (e) { undo(); setError(e instanceof Error ? e.message : 'Something went wrong. Try again.'); }
    finally { void refresh(); }
  }
  const save = (value: string) => {
    const clean = value.trim();
    if (!clean) return;
    if (taken.has(clean.toLowerCase())) { setError(`"${clean}" is already on the chore list.`); return; }
    const temp: ChoreListItem = { id: `new-${requestId()}`, title: clean, createdBy: session!.member.id, assigned: false, weekday: null, repeat: 'weekly' };
    setTitle('');
    patch(d => ({ ...d, choreList: [...d.choreList, temp] }));
    void run(async () => {
      const { item } = await request<{ item: ChoreListItem }>('/chore-list', { method: 'POST', body: { title: clean, weekday: null, repeat: 'weekly' } });
      patch(d => ({ ...d, choreList: d.choreList.map(i => i.id === temp.id ? item : i) }));
    }, () => { patch(d => ({ ...d, choreList: d.choreList.filter(i => i.id !== temp.id) })); setTitle(clean); });
  };
  const remove = (item: ChoreListItem) => {
    if (confirming !== item.id) { setConfirming(item.id); return; }
    setConfirming('');
    patch(d => ({ ...d, choreList: d.choreList.filter(i => i.id !== item.id) }));
    void run(() => request(`/chore-list/${item.id}`, { method: 'DELETE' }), () => patch(d => ({ ...d, choreList: [...d.choreList, item] })));
  };
  const open = items.filter(i => !i.assigned).length;
  const me = session!.member.id;
  const name = (id: string) => id === me ? 'You' : data?.members.find(m => m.id === id)?.displayName ?? 'Roommate';
  // Who has the next open turn of a chore, and when.
  const turnOf = (text: string) => (data?.chores ?? []).filter(c => !c.deletedAt && !c.completed && c.title.toLowerCase() === text.toLowerCase())
    .sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? ''))[0];
  return <>
    {adding ? <>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <View style={{ flex: 1 }}><Input label="Chore name" placeholder="Add a chore" value={title} onChangeText={value => { setTitle(value); setError(''); }} maxLength={120} onSubmitEditing={() => save(title)} submitBehavior="submit"
          style={{ minHeight: 42, height: 42, fontSize: 14, paddingHorizontal: 14, borderRadius: 12 }} /></View>
        <Pressable accessibilityRole="button" accessibilityLabel="Add" onPress={() => save(title)}
          style={({ pressed }) => ({ height: 42, paddingHorizontal: 14, borderRadius: 12, backgroundColor: C.blue, justifyContent: 'center', opacity: pressed ? 0.85 : 1 })}>
          <T size={14} weight={700} color={C.white}>+ Add</T>
        </Pressable>
      </View>
      {suggestions.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{suggestions.map(t => <Pressable key={t} accessibilityRole="button" accessibilityLabel={`Add ${t}`} onPress={() => save(t)}
        style={{ height: 34, paddingHorizontal: 12, borderRadius: 17, borderWidth: 1, borderColor: C.blueEdge, backgroundColor: C.blueInput, justifyContent: 'center' }}><T size={13} weight={600} color={C.blueDeep}>+ {t}</T></Pressable>)}</View> : null}
    </> : null}
    {error ? <ErrorText>{error}</ErrorText> : null}
    {items.length ? <>
      <Label>Chore list · {open ? `${open} to assign` : 'all assigned'}</Label>
      <List>{items.map(item => <View key={item.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 52, paddingVertical: 4, paddingLeft: 14, paddingRight: 4 }}>
        <View style={{ flex: 1 }}>
          <T size={14} weight={600}>{item.title}</T>
          <T size={12} weight={600} color={item.assigned ? C.tealDeep : C.amberDeep}>{(() => {
            const turn = item.assigned ? turnOf(item.title) : undefined;
            return !item.assigned ? 'Not assigned yet' : turn ? `${turn.assignedMemberIds.map(name).join(', ')}${turn.dueDate ? ` · ${shortDate(turn.dueDate)}` : ''}` : 'Assigned';
          })()}</T>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={`Assign ${item.title}`} disabled={item.id.startsWith('new-')} onPress={() => onAssign(item.title)}
          style={({ pressed }) => ({ height: 34, paddingHorizontal: 14, borderRadius: 10, backgroundColor: item.assigned ? C.blueSoft : C.blue, justifyContent: 'center', opacity: pressed ? 0.85 : 1 })}>
          <T size={13} weight={700} color={item.assigned ? C.blueDeep : C.white}>Assign</T>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={confirming === item.id ? `Confirm delete ${item.title}` : `Delete ${item.title}`} disabled={item.id.startsWith('new-')} onPress={() => remove(item)}
          style={{ minWidth: 40, height: 40, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' }}>
          {confirming === item.id ? <T size={12} weight={700} color={C.red}>Delete?</T> : <Glyph name="trash" size={18} color={C.muted} />}
        </Pressable>
      </View>)}</List>
    </> : <T size={14} color={C.muted} style={{ textAlign: 'center', paddingVertical: 12 }}>{adding ? 'Add the chores your apartment needs.' : 'No chores on the list yet. Tap Add chore first.'}</T>}
  </>;
}

// Step 2, Assign: pick the date on the calendar and who does this chore.
export function AssignChoreBody({ title: clean, onDone }: { title: string; onDone: (chore: Chore) => void }) {
  const { session, request } = useSession();
  const { data, refresh, say, patch } = useHousehold();
  const me = session!.member.id;
  const today = localDate();
  const members = data?.members ?? [];
  const [who, setWho] = useState<string[]>([]);
  const [day, setDay] = useState(today);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const name = (id: string) => id === me ? 'You' : members.find(m => m.id === id)?.displayName ?? 'Roommate';
  const ready = !!clean && who.length > 0 && day >= today && !busy;
  const flip = (id: string) => { setError(''); setWho(who.includes(id) ? who.filter(x => x !== id) : [...who, id]); };

  const add = () => {
    if (!ready) return;
    setBusy(true); setError('');
    void (async () => {
      try {
        const { chore } = await request<{ chore: Chore }>('/chores/manual', { method: 'POST', body: { title: clean, memberIds: who, dueDate: day, repeats: false } });
        // Show it on the chart and the list now; the full refresh follows in the background.
        patch(d => ({ ...d, chores: [...d.chores, chore], choreList: d.choreList.map(i => i.title.toLowerCase() === clean.toLowerCase() ? { ...i, assigned: true } : i) }));
        say(`Assigned: ${clean} · ${shortDate(day)} · ${who.map(name).join(', ')}`);
        onDone(chore);
        void refresh();
      } catch (e) { setError(e instanceof Error ? e.message : 'Could not add the chore. Try again.'); setBusy(false); }
    })();
  };

  return <>
    <Label>Who</Label>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{members.map(m => {
      const on = who.includes(m.id);
      return <Pressable key={m.id} accessibilityRole="checkbox" accessibilityLabel={name(m.id)} accessibilityState={{ checked: on }} aria-checked={on} disabled={busy} onPress={() => flip(m.id)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 8, height: 42, paddingLeft: 5, paddingRight: 12, borderRadius: 21, borderWidth: 2, borderColor: on ? C.blue : C.line, backgroundColor: on ? C.blueSoft : C.white }}>
        <MemberAvatar members={members} id={m.id} size={28} />
        <T size={14} weight={700} color={on ? C.blueDeep : C.ink}>{name(m.id)}</T>
      </Pressable>;
    })}</View>

    <Label>Date</Label>
    <View style={{ gap: 6, padding: 10, borderRadius: 16, borderWidth: 1, borderColor: C.line, backgroundColor: C.white }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Arrow label="Previous month" flip disabled={month <= today.slice(0, 7)} onPress={() => setMonth(shiftCalendarMonth(`${month}-01`, -1).slice(0, 7))} />
        <T size={15} weight={700} style={{ flex: 1, textAlign: 'center' }}>{new Date(`${month}-01T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</T>
        <Arrow label="Next month" onPress={() => setMonth(shiftCalendarMonth(`${month}-01`, 1).slice(0, 7))} />
      </View>
      <View style={{ flexDirection: 'row' }}>{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <T key={i} size={12} weight={700} color={C.muted} style={{ flex: 1, textAlign: 'center' }}>{d}</T>)}</View>
      <View>{calendarWeeks(month).map((week, row) => <View key={row} style={{ flexDirection: 'row' }}>{week.map((date, index) => {
        if (!date || !date.startsWith(month)) return <View key={index} style={{ flex: 1, height: 40 }} />;
        const past = date < today, on = date === day;
        return <Pressable key={date} accessibilityRole="button" accessibilityLabel={`${longDate(date)}${past ? ', already gone' : ''}`} accessibilityState={{ selected: on, disabled: past }} aria-selected={on}
          disabled={past || busy} onPress={() => { setDay(date); setError(''); }} style={{ flex: 1, height: 40, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? C.blue : 'transparent', borderWidth: date === today && !on ? 1.5 : 0, borderColor: C.blueEdge }}>
            <T size={14} weight={on ? 700 : 500} color={on ? C.white : past ? '#B4BBC6' : C.ink}>{Number(date.slice(-2))}</T>
          </View>
        </Pressable>;
      })}</View>)}</View>
    </View>

    {error ? <ErrorText>{error}</ErrorText> : null}
    <Pressable accessibilityRole="button" accessibilityLabel="Assign chore" accessibilityState={{ disabled: !ready }} disabled={!ready} onPress={add}
      style={({ pressed }) => ({ height: 48, borderRadius: 14, backgroundColor: C.blue, alignItems: 'center', justifyContent: 'center', opacity: !ready ? 0.45 : pressed ? 0.85 : 1 })}>
      <T size={16} weight={700} color={C.white}>{busy ? 'Assigning…' : !who.length ? 'Choose who' : `Assign · ${shortDate(day)}`}</T>
    </Pressable>
  </>;
}

function Arrow({ label, onPress, flip = false, disabled = false }: { label: string; onPress: () => void; flip?: boolean; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: C.soft, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.4 : 1, transform: flip ? [{ rotate: '180deg' }] : undefined }}>
    <Glyph name="chevron" size={18} color={C.ink} width={2.5} />
  </Pressable>;
}
