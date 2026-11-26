import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { useSession } from '../../context/session';
import { useHousehold } from '../../context/household';
import { useFormAction } from '../../hooks/use-resource';
import type { CalendarChore, Chore, ChoreCalendarFeed } from '../../lib/household';
import { localDate } from '../../lib/household';
import { canComplete } from '../../lib/chores';
import { chartDays, leftOver, monthsOf, REPEATS, type Repeat, weekDates } from '../../lib/chore-view';
import { ChoreEditor } from '../../components/roomie/chore-editor';
import { ManualChoreBody } from '../../components/roomie/chore-add';
import { AssignBody, ChoreListBody } from '../../components/roomie/chore-list';
import { MonthChart } from '../../components/roomie/month-chart';
import { Button, ErrorText, Label, MemberAvatar, Page, Popup, T, Title } from '../../components/roomie/kit';
import { Glyph } from '../../components/roomie/icons';
import { C } from '../../components/roomie/theme';

const dayName = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' });

export default function Chores() {
  const { session, request } = useSession();
  const { data, refresh } = useHousehold();
  // 0 = this week, 1 = next week, 2 = month calendar
  const [week, setWeek] = useState(0);
  const [onlyMine, setOnlyMine] = useState(false);
  const [picked, setPicked] = useState(localDate());
  const [entries, setEntries] = useState<Record<string, CalendarChore[]>>({});
  const [loadError, setLoadError] = useState('');
  const [editing, setEditing] = useState<Chore | null>(null);
  const [popup, setPopup] = useState<'list' | 'assign' | 'manual' | 'clear' | null>(null);
  const clear = useFormAction(async () => { await refresh(); setPopup(null); });
  const toggle = useFormAction(refresh);
  const today = localDate();
  const dates = week === 2 ? [picked] : weekDates(today, week);
  const months = monthsOf(dates).join(',');

  // The calendar includes future turns that are not created yet, so the chart can show next week.
  useEffect(() => {
    let alive = true;
    Promise.all(months.split(',').map(month => request<ChoreCalendarFeed>(`/chores/calendar?month=${month}`)))
      .then(feeds => { if (alive) { setEntries(Object.fromEntries(feeds.map(f => [f.month, f.entries]))); setLoadError(''); } })
      .catch(e => { if (alive) setLoadError(e instanceof Error ? e.message : 'Could not load the chore chart.'); });
    return () => { alive = false; };
  }, [months, request, data]);

  if (!session) return null;
  const me = session.member.id;
  const members = data?.members ?? [];
  const name = (id: string) => id === me ? 'You' : members.find(m => m.id === id)?.displayName ?? 'Roommate';
  const loaded = months.split(',').every(m => entries[m]);
  const mine = (ids: string[]) => !onlyMine || ids.includes(me);
  const shown = Object.values(entries).flat().filter(e => mine(e.assignedMemberIds));
  const days = chartDays(dates, shown, members);
  const monthEntries = shown.filter(e => e.dueDate.startsWith(picked.slice(0, 7)));
  const all = week === 2 ? monthEntries : days.flatMap(d => d.entries);
  const late = week === 0 ? leftOver(data?.chores ?? [], dates[0]).filter(c => mine(c.assignedMemberIds)) : [];
  const waiting = data?.choreList.filter(i => !i.assigned).length ?? 0;
  const every = (title: string) => { const r = data?.choreList.find(i => i.title.toLowerCase() === title.toLowerCase())?.repeat as Repeat | undefined; return r && r !== 'weekly' ? REPEATS[r].every : ''; };
  const noteOf = (chore: Chore | null, title: string) => chore?.handover ? 'hands over when done' : every(title);
  const tick = (chore: Chore) => { void toggle.submit(`/chores/${chore.id}`, { completed: !chore.completed, expectedVersion: chore.version }, 'PATCH'); };

  return <Page>
    <Title>Chores</Title>
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <Step number="1" title="Chore list" detail="Write chores and days" onPress={() => setPopup('list')} />
      <Step number="2" title="Assign" detail="Roomie shares them" onPress={() => setPopup('assign')} />
    </View>
    <Button title="+ Add a chore yourself" kind="ghost" onPress={() => setPopup('manual')} />
    {waiting ? <Pressable accessibilityRole="button" accessibilityLabel={`Assign ${waiting} new chores`} onPress={() => setPopup('assign')} style={{ padding: 14, borderRadius: 16, borderWidth: 1, borderColor: C.amberEdge, backgroundColor: C.amberSoft }}>
      <T size={14} weight={700}>{waiting} new chore{waiting > 1 ? 's are' : ' is'} not on the chart yet. Tap to assign.</T>
    </Pressable> : null}

    <View style={{ flexDirection: 'row', gap: 8 }}>{[['Everyone', false], ['Only mine', true]].map(([label, value]) => {
      const on = onlyMine === value;
      return <Pressable key={String(label)} accessibilityRole="button" accessibilityLabel={`Show ${label}`} accessibilityState={{ selected: on }} aria-selected={on} onPress={() => setOnlyMine(value as boolean)}
        style={{ flex: 1, minHeight: 40, borderRadius: 20, borderWidth: 1.5, borderColor: on ? C.blue : C.line, backgroundColor: on ? C.blue : C.white, alignItems: 'center', justifyContent: 'center' }}>
        <T size={14} weight={700} color={on ? C.white : C.ink}>{label}</T>
      </Pressable>;
    })}</View>
    <View accessibilityRole="tablist" style={{ flexDirection: 'row', padding: 4, borderRadius: 14, backgroundColor: C.hairline }}>{['This week', 'Next week', 'Month'].map((label, i) => {
      const on = week === i;
      return <Pressable key={label} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: on }} aria-selected={on} onPress={() => setWeek(i)}
        style={{ flex: 1, minHeight: 42, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? C.white : 'transparent' }}>
        <T size={14} weight={700} color={on ? C.blueDeep : C.muted}>{label}</T>
      </Pressable>;
    })}</View>
    {toggle.error || loadError ? <ErrorText>{toggle.error || loadError}</ErrorText> : null}
    {loaded && all.length ? <T size={14} weight={600} color={C.muted}>{onlyMine ? 'Your chores: ' : ''}{all.filter(e => e.completed).length} of {all.length} done{week === 2 ? ' this month' : ''}</T> : null}

    {week === 2 && loaded ? <>
      <MonthChart selected={picked} today={today} entries={monthEntries} members={members} me={me} onSelect={setPicked} />
      <View style={{ borderRadius: 18, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, overflow: 'hidden' }}>
        <T size={13} weight={800} color={picked === today ? C.blue : C.muted} style={{ paddingHorizontal: 14, paddingTop: 12, paddingBottom: 4, textTransform: 'uppercase', letterSpacing: 0.6 }}>{dayName(picked)}{picked === today ? ' · today' : ''}</T>
        {days[0].entries.length ? days[0].entries.map(entry => <Line key={entry.key} title={entry.title} note={noteOf(entry.chore, entry.title)} ids={entry.assignedMemberIds} done={entry.completed} members={members} name={name} me={me}
          chore={entry.chore} canTick={!!entry.chore && canComplete(entry.chore, me)} busy={toggle.busy} onTick={tick} onOpen={setEditing} />)
          : <T size={14} color={C.muted} style={{ paddingHorizontal: 14, paddingBottom: 14 }}>{onlyMine ? 'Nothing for you this day.' : 'No chores this day.'}</T>}
      </View>
    </> : null}
    {week === 2 ? null : !loaded && !loadError ? <ActivityIndicator color={C.blue} style={{ marginVertical: 30 }} /> : loaded && !all.length ? <View style={{ alignItems: 'center', gap: 8, padding: 28, borderRadius: 22, borderWidth: 1, borderColor: C.line, backgroundColor: C.white }}>
      <T size={18} weight={700}>{onlyMine ? 'Nothing for you this week' : 'The chart is empty'}</T>
      <T size={14} color={C.muted} style={{ textAlign: 'center' }}>{onlyMine ? 'Switch to Everyone to see the whole apartment.' : '1. Write your chores on the chore list.\n2. Tap Assign.'}</T>
    </View> : loaded ? <View style={{ borderRadius: 18, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, overflow: 'hidden' }}>
      {days.map((day, index) => {
        const isToday = day.date === today;
        return <View key={day.date} style={{ borderTopWidth: index ? 1 : 0, borderTopColor: C.hairline, backgroundColor: isToday ? '#F5F9FF' : C.white }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingTop: 12, paddingBottom: day.entries.length ? 4 : 12 }}>
            <T size={13} weight={800} color={isToday ? C.blue : C.muted} style={{ textTransform: 'uppercase', letterSpacing: 0.6 }}>{dayName(day.date)}</T>
            {isToday ? <T size={11} weight={800} color={C.white} style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8, backgroundColor: C.blue, overflow: 'hidden' }}>TODAY</T> : null}
            {!day.entries.length ? <T size={13} color="#A0A8B4" style={{ marginLeft: 'auto' }}>No chores</T> : null}
          </View>
          {day.entries.map(entry => <Line key={entry.key} title={entry.title} note={noteOf(entry.chore, entry.title)} ids={entry.assignedMemberIds} done={entry.completed} members={members} name={name} me={me}
            chore={entry.chore} canTick={!!entry.chore && canComplete(entry.chore, me)} busy={toggle.busy} onTick={tick} onOpen={setEditing} />)}
        </View>;
      })}
    </View> : null}
    {week === 2 && !loaded && !loadError ? <ActivityIndicator color={C.blue} style={{ marginVertical: 30 }} /> : null}
    {loaded && all.length && week !== 2 ? <T size={12} color={C.muted}>Tick a chore when it is done. Each time a chore comes round, it moves to the next roommate.</T> : null}

    {late.length ? <View style={{ gap: 8 }}>
      <Label>Not done last week · {late.length}</Label>
      <View style={{ borderRadius: 18, borderWidth: 1, borderColor: '#F4C7C0', backgroundColor: C.white, overflow: 'hidden' }}>
        {late.map(chore => <Line key={chore.id} title={`${chore.title} · ${dayName(chore.dueDate!)}`} ids={chore.assignedMemberIds} done={false} members={members} name={name} me={me}
          chore={chore} canTick={canComplete(chore, me)} busy={toggle.busy} onTick={tick} onOpen={setEditing} />)}
      </View>
    </View> : null}

    {loaded && (all.length || late.length) ? <Button title="Remove all assigned chores" kind="danger" onPress={() => { clear.setError(''); setPopup('clear'); }} /> : null}

    {editing ? <Popup title="Edit chore" onClose={() => setEditing(null)}><ChoreEditor chore={editing} members={members} onDone={() => setEditing(null)} /></Popup> : null}
    {popup ? <Popup title={popup === 'list' ? 'Chore list' : popup === 'clear' ? 'Remove all assigned chores?' : popup === 'manual' ? 'Add a chore' : 'Assign chores'} onClose={() => setPopup(null)}>
      {popup === 'list' ? <ChoreListBody onAssign={() => setPopup('assign')} /> : popup === 'assign' ? <AssignBody members={members} onDone={() => setPopup(null)} /> : popup === 'manual' ? <ManualChoreBody members={members} onDone={() => setPopup(null)} /> : <>
        <T color={C.muted}>The chore chart is cleared for everyone. Your chore list stays, so you can assign again. Finished chores stay in history.</T>
        {clear.error ? <ErrorText>{clear.error}</ErrorText> : null}
        <Button title="Yes, remove all" kind="danger" loading={clear.busy} style={{ borderColor: C.red }} onPress={() => { void clear.submit('/chores/clear'); }} />
        <Button title="Cancel" kind="ghost" disabled={clear.busy} onPress={() => setPopup(null)} />
      </>}
    </Popup> : null}
  </Page>;
}

// One line of the chart: "[avatar] Kim — Take out trash  [✓]".
function Line({ title, note = '', ids, done, members, name, me, chore, canTick, busy, onTick, onOpen }: { title: string; note?: string; ids: string[]; done: boolean; members: { id: string; displayName: string; apartmentId: string; createdAt: string }[]; name: (id: string) => string; me: string; chore: Chore | null; canTick: boolean; busy: boolean; onTick: (chore: Chore) => void; onOpen: (chore: Chore) => void }) {
  const mine = ids.includes(me);
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingLeft: 14, paddingRight: 8 }}>
    <Pressable accessibilityRole="button" accessibilityLabel={`${title}, ${ids.map(name).join(', ') || 'anyone'}`} disabled={!chore} onPress={() => chore && onOpen(chore)} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 }}>
      {ids[0] ? <MemberAvatar members={members} id={ids[0]} size={30} /> : null}
      <View style={{ flex: 1 }}>
        <T size={15} weight={mine ? 800 : 700} color={mine ? C.blueDeep : C.ink}>{ids.length ? ids.map(name).join(', ') : 'Anyone'}</T>
        <T size={14} color={done ? C.muted : C.ink} style={done ? { textDecorationLine: 'line-through' } : undefined}>{title}{note ? <T size={12} color={C.tealDeep}>{`  · ${note}`}</T> : null}</T>
      </View>
    </Pressable>
    {chore ? <Pressable accessibilityRole="checkbox" accessibilityLabel={`Done: ${title}`} accessibilityState={{ checked: done, disabled: !canTick || busy }} aria-checked={done} disabled={!canTick || busy} onPress={() => onTick(chore)}
      style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: canTick ? 1 : 0.35 }}>
      <View style={{ width: 28, height: 28, borderRadius: 9, borderWidth: 2, borderColor: done ? C.teal : C.blueEdge, backgroundColor: done ? C.teal : C.white, alignItems: 'center', justifyContent: 'center' }}>
        {done ? <Glyph name="check" size={16} color={C.white} width={3} /> : null}
      </View>
    </Pressable> : <View style={{ width: 44 }} />}
  </View>;
}

function Step({ number, title, detail, onPress }: { number: string; title: string; detail: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress} style={({ pressed }) => ({ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 16, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, opacity: pressed ? 0.8 : 1 })}>
    <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: C.blue, alignItems: 'center', justifyContent: 'center' }}><T size={14} weight={800} color={C.white}>{number}</T></View>
    <View style={{ flex: 1 }}><T size={15} weight={700}>{title}</T><T size={12} color={C.muted}>{detail}</T></View>
  </Pressable>;
}
