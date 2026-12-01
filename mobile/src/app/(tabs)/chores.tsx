import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { useSession } from '../../context/session';
import { useHousehold } from '../../context/household';
import { useFormAction } from '../../hooks/use-resource';
import type { Member } from '../../lib/api';
import type { CalendarChore, Chore, ChoreCalendarFeed } from '../../lib/household';
import { localDate } from '../../lib/household';
import { canComplete } from '../../lib/chores';
import { chartDays, leftOver, monthsOf, REPEATS, type Repeat, weekDates } from '../../lib/chore-view';
import { ChoreEditor } from '../../components/roomie/chore-editor';
import { AssignChoreBody, ChoreListBody } from '../../components/roomie/chore-list';
import { MonthChart } from '../../components/roomie/month-chart';
import { ErrorText, MemberAvatar, Page, Popup, T, Title } from '../../components/roomie/kit';
import { Glyph } from '../../components/roomie/icons';
import { C } from '../../components/roomie/theme';

const dayName = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' });
// Every date of the month that `day` is in.
const monthDates = (day: string) => {
  const [y, m] = day.split('-').map(Number), days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: days }, (_, i) => `${day.slice(0, 8)}${String(i + 1).padStart(2, '0')}`);
};
const RANGES = ['This week', 'Next week', 'Month'] as const;
type Row = { key: string; title: string; ids: string[]; done: boolean; chore: Chore | null };

export default function Chores() {
  const { session, request } = useSession();
  const { data, refresh } = useHousehold();
  const [range, setRange] = useState(0);
  // The day picked on the month calendar.
  const [picked, setPicked] = useState(localDate());
  const [onlyMine, setOnlyMine] = useState(false);
  const [entries, setEntries] = useState<Record<string, CalendarChore[]>>({});
  const [loadError, setLoadError] = useState('');
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [editing, setEditing] = useState<Chore | null>(null);
  // Add chore (the list), Assign (the list, to pick a chore) or assigning one chore.
  const [popup, setPopup] = useState<{ step: 'add' | 'list' } | { step: 'assign'; title: string } | null>(null);
  // A chore whose delete button was tapped once; the second tap deletes it.
  const [deleting, setDeleting] = useState('');
  // Ticks and deletes show at once; the server's copy follows in the background.
  const remove = useFormAction(() => { setDeleting(''); void refresh(); });
  const toggle = useFormAction(() => { void refresh(); });
  const edit = (change: (entry: CalendarChore) => CalendarChore | null) =>
    setEntries(all => Object.fromEntries(Object.entries(all).map(([m, list]) => [m, list.map(change).filter((e): e is CalendarChore => !!e)])));
  const today = localDate();
  const dates = range === 2 ? monthDates(picked) : weekDates(today, range);
  const months = monthsOf(dates).join(',');

  // The calendar includes future turns that are not created yet, so the chart can show next week.
  useEffect(() => {
    let alive = true;
    Promise.all(months.split(',').map(month => request<ChoreCalendarFeed>(`/chores/calendar?month=${month}`)))
      .then(feeds => { if (alive) { setEntries(Object.fromEntries(feeds.map(f => [f.month, f.entries]))); setLoadError(''); } })
      .catch(e => { if (alive) setLoadError(e instanceof Error ? e.message : 'Could not load the chores.'); });
    return () => { alive = false; };
  }, [months, request, data]);

  if (!session) return null;
  const me = session.member.id;
  const members = data?.members ?? [];
  const name = (id: string) => id === me ? 'You' : members.find(m => m.id === id)?.displayName ?? 'Roommate';
  const loaded = months.split(',').every(m => entries[m]);
  const mine = (ids: string[]) => !onlyMine || ids.includes(me);
  const shown = Object.values(entries).flat().filter(e => mine(e.assignedMemberIds));
  const groups = chartDays(dates, shown, members).filter(d => d.entries.length);
  const late = range === 0 ? leftOver(data?.chores ?? [], dates[0]).filter(c => mine(c.assignedMemberIds)) : [];
  const firstOpen = (groups.find(g => g.date >= today) ?? groups[0])?.date;
  const every = (title: string) => { const r = data?.choreList.find(i => i.title.toLowerCase() === title.toLowerCase())?.repeat as Repeat | undefined; return r && r !== 'weekly' ? REPEATS[r].every : ''; };
  const noteOf = (chore: Chore | null, title: string) => chore?.handover ? 'hands over when done' : every(title);
  const tick = (chore: Chore) => {
    if (toggle.busy) return;
    edit(e => e.chore?.id === chore.id ? { ...e, completed: !chore.completed, chore: { ...chore, completed: !chore.completed } } : e);
    void toggle.submit(`/chores/${chore.id}`, { completed: !chore.completed, expectedVersion: chore.version }, 'PATCH').then(ok => { if (!ok) edit(e => e.chore?.id === chore.id ? { ...e, completed: chore.completed, chore } : e); });
  };
  // A newly assigned chore goes on the chart before the calendar reloads.
  const placed = (chore: Chore) => {
    setPopup({ step: 'add' });
    const month = chore.dueDate?.slice(0, 7);
    if (!month || !entries[month]) return;
    const entry: CalendarChore = { key: chore.id, title: chore.title, dueDate: chore.dueDate!, assignedMemberIds: chore.assignedMemberIds, completed: false, projected: false, chore };
    setEntries(all => ({ ...all, [month]: [...(all[month] ?? []).filter(e => e.key !== entry.key), entry] }));
  };

  const del = (chore: Chore) => {
    if (deleting !== chore.id) { setDeleting(chore.id); return; }
    const before = entries;
    edit(e => e.title.toLowerCase() === chore.title.toLowerCase() && !e.completed ? null : e);
    void remove.submit('/chores/remove', { title: chore.title }).then(ok => { if (!ok) setEntries(before); });
  };
  const row = ({ key, ...r }: Row) => <ChoreRow key={key} {...r} note={noteOf(r.chore, r.title)} members={members} name={name}
    canTick={!!r.chore && canComplete(r.chore, me)} busy={toggle.busy || remove.busy} onTick={tick} onOpen={setEditing}
    confirming={!!r.chore && deleting === r.chore.id} onDelete={del} />;

  return <Page compact>
    <Title size={22}>Chores</Title>
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <TopCard title="Add chore" icon="plus" onPress={() => setPopup({ step: 'add' })} />
    </View>
    <Seg label="Show" options={['Everyone', 'Mine']} value={onlyMine ? 1 : 0} onChange={i => setOnlyMine(i === 1)} />
    <Seg label="Time" options={RANGES} value={range} onChange={setRange} />
    {toggle.error || remove.error || loadError ? <ErrorText>{toggle.error || remove.error || loadError}</ErrorText> : null}

    {range === 2 && loaded ? <>
      <MonthChart selected={picked} today={today} entries={shown} members={members} me={me} onSelect={setPicked} />
      {(() => {
        const day = chartDays([picked], shown, members)[0].entries;
        return <DayGroup label={dayName(picked)} today={picked === today} isOpen onToggle={() => undefined} left={day.filter(e => !e.completed).length} empty={!day.length}>
          {day.length ? day.map(e => row({ key: e.key, title: e.title, ids: e.assignedMemberIds, done: e.completed, chore: e.chore }))
            : <T size={14} color={C.muted} style={{ padding: 14 }}>{onlyMine ? 'Nothing for you this day.' : 'No chores this day.'}</T>}
        </DayGroup>;
      })()}
    </> : !loaded && !loadError ? <ActivityIndicator color={C.blue} style={{ marginVertical: 30 }} /> : loaded && !groups.length && !late.length ? <Card>
      <T size={15} color={C.muted} style={{ padding: 28, textAlign: 'center' }}>No chores</T>
    </Card> : <View style={{ gap: 10 }}>
      {late.length ? <DayGroup label="Not done yet" isOpen={open.late ?? true} onToggle={() => setOpen({ ...open, late: !(open.late ?? true) })} left={late.length} late>
        {late.map(c => row({ key: c.id, title: c.title, ids: c.assignedMemberIds, done: false, chore: c }))}
      </DayGroup> : null}
      {groups.map(g => {
        const isOpen = open[g.date] ?? g.date === firstOpen;
        return <DayGroup key={g.date} label={dayName(g.date)} today={g.date === today} past={g.date < today} isOpen={isOpen} onToggle={() => setOpen({ ...open, [g.date]: !isOpen })}
          left={g.entries.filter(e => !e.completed).length}>
          {g.entries.map(e => row({ key: e.key, title: e.title, ids: e.assignedMemberIds, done: e.completed, chore: e.chore }))}
        </DayGroup>;
      })}
    </View>}

    {editing ? <Popup title="Edit chore" onClose={() => setEditing(null)}><ChoreEditor chore={editing} members={members} onDone={() => setEditing(null)} /></Popup> : null}
    {popup ? <Popup title={popup.step === 'add' ? 'Add chore' : popup.step === 'list' ? 'Assign chores' : `Assign: ${popup.step === 'assign' ? popup.title : ''}`} onClose={() => setPopup(null)}>
      {popup.step === 'assign' ? <AssignChoreBody key={popup.title} title={popup.title} onDone={placed} />
        : <ChoreListBody adding={popup.step === 'add'} onAssign={title => setPopup({ step: 'assign', title })} />}
    </Popup> : null}
  </Page>;
}

function Card({ children, style }: { children: React.ReactNode; style?: object }) {
  return <View style={[{ borderRadius: 18, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, overflow: 'hidden' }, style]}>{children}</View>;
}

// One day of the chart, folded open or shut: "Monday 1 Dec [Today] [2 to do]  ⌄".
function DayGroup({ label, today = false, past = false, late = false, empty = false, isOpen, onToggle, left, children }: { label: string; today?: boolean; past?: boolean; late?: boolean; empty?: boolean; isOpen: boolean; onToggle: () => void; left: number; children: React.ReactNode }) {
  const done = left === 0;
  return <Card style={[past && { opacity: 0.7 }, late && { borderColor: '#F4C7C0' }]}>
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}, ${done ? 'all done' : `${left} to do`}`} accessibilityState={{ expanded: isOpen }} aria-expanded={isOpen} onPress={onToggle}
      style={{ minHeight: 42, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <T size={14} weight={700} color={late ? C.red : C.ink} style={{ flexShrink: 1 }}>{label}</T>
      {today ? <Badge text="Today" background={C.blue} color={C.white} /> : null}
      {empty ? null : done ? <Badge text="Done" background={C.blue} color={C.white} /> : <Badge text={`${left} to do`} background={C.blueSoft} color={C.blueDeep} />}
      <View style={{ flex: 1 }} />
      <View style={{ transform: [{ rotate: isOpen ? '0deg' : '-90deg' }] }}><Glyph name="down" size={18} color={C.muted} width={2.5} /></View>
    </Pressable>
    {isOpen ? <View style={{ borderTopWidth: 1, borderTopColor: C.hairline }}>{Array.isArray(children)
      ? children.map((child, i) => <View key={i} style={i ? { borderTopWidth: 1, borderTopColor: C.hairline } : undefined}>{child}</View>) : children}</View> : null}
  </Card>;
}

function Badge({ text, background, color }: { text: string; background: string; color: string }) {
  return <T size={11} weight={700} color={color} style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, backgroundColor: background, overflow: 'hidden' }}>{text}</T>;
}

// One chore: "[avatar] Take out trash / Kim   [✓]". Tap the name to edit it.
function ChoreRow({ title, note, ids, done, members, name, chore, canTick, busy, onTick, onOpen, confirming, onDelete }: Omit<Row, "key"> & { note: string; members: Member[]; name: (id: string) => string; canTick: boolean; busy: boolean; onTick: (chore: Chore) => void; onOpen: (chore: Chore) => void; confirming: boolean; onDelete: (chore: Chore) => void }) {
  const who = ids.length ? ids.map(name).join(', ') : 'Anyone';
  const doneBy = done && chore?.completedBy && !ids.includes(chore.completedBy) ? ` · done by ${name(chore.completedBy)}` : '';
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingVertical: 4, paddingLeft: 12, paddingRight: 6 }}>
    {ids[0] ? <MemberAvatar members={members} id={ids[0]} size={30} /> : <View style={{ width: 30 }} />}
    <Pressable accessibilityRole="button" accessibilityLabel={`${title}, ${who}. Edit`} disabled={!chore} onPress={() => chore && onOpen(chore)} style={{ flex: 1, gap: 1, paddingVertical: 4 }}>
      <T size={14} weight={600} color={done ? C.muted : C.ink} style={done ? { textDecorationLine: 'line-through' } : undefined}>{title}</T>
      <T size={12} weight={600} color={C.muted}>{who}{doneBy}{note ? ` · ${note}` : ''}</T>
    </Pressable>
    {chore ? <Pressable accessibilityRole="checkbox" accessibilityLabel={`Done: ${title}`} accessibilityState={{ checked: done, disabled: !canTick || busy }} aria-checked={done} disabled={!canTick || busy} onPress={() => onTick(chore)}
      style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: canTick ? 1 : 0.35 }}>
      <View style={{ width: 24, height: 24, borderRadius: 8, borderWidth: 2, borderColor: done ? C.blue : '#8DB4F7', backgroundColor: done ? C.blue : C.white, alignItems: 'center', justifyContent: 'center' }}>
        {done ? <Glyph name="check" size={14} color={C.white} width={3} /> : null}
      </View>
    </Pressable> : <View style={{ width: 44 }} />}
    {chore ? <Pressable accessibilityRole="button" accessibilityLabel={confirming ? `Confirm delete ${title}` : `Delete ${title}`} disabled={busy} onPress={() => onDelete(chore)}
      style={{ minWidth: 36, height: 44, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', opacity: busy ? 0.5 : 1 }}>
      {confirming ? <T size={12} weight={700} color={C.red}>Delete?</T> : <Glyph name="trash" size={17} color={C.muted} />}
    </Pressable> : null}
  </View>;
}

// The two main buttons: blue bars with a small white icon and white text.
function TopCard({ title, icon, onPress }: { title: string; icon: 'plus'; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress}
    style={({ pressed }) => ({ flex: 1, height: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 12, borderRadius: 14, backgroundColor: C.blue, opacity: pressed ? 0.85 : 1, transform: [{ scale: pressed ? 0.96 : 1 }] })}>
    <Glyph name={icon} size={16} color={C.white} width={2.6} />
    <T size={15} weight={700} color={C.white}>{title}</T>
  </Pressable>;
}

// A row of options in a grey track; the chosen one is white with blue text.
function Seg<V extends number>({ label, options, value, onChange }: { label: string; options: readonly string[]; value: V | number; onChange: (value: V) => void }) {
  return <View accessibilityRole="tablist" accessibilityLabel={label} style={{ flexDirection: 'row', padding: 4, borderRadius: 12, backgroundColor: C.hairline }}>{options.map((text, i) => {
    const on = value === i;
    return <Pressable key={text} accessibilityRole="tab" accessibilityLabel={text} accessibilityState={{ selected: on }} aria-selected={on} onPress={() => onChange(i as V)}
      style={[{ flex: 1, height: 34, borderRadius: 9, alignItems: 'center', justifyContent: 'center' }, on && { backgroundColor: C.white, shadowColor: C.ink, shadowOpacity: 0.12, shadowRadius: 2, shadowOffset: { width: 0, height: 1 }, elevation: 1 }]}>
      <T size={14} weight={600} color={on ? C.blueDeep : C.muted}>{text}</T>
    </Pressable>;
  })}</View>;
}
