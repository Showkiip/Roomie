import { Pressable, View } from 'react-native';
import type { Member } from '../../lib/api';
import type { CalendarChore } from '../../lib/household';
import { calendarDays, shiftCalendarMonth } from '../../lib/calendar';
import { T } from './kit';
import { Glyph } from './icons';
import { C, memberColors } from './theme';

const cell = '14.285714%';

// A month of chores: each day shows who has something to do, coloured like their avatar.
export function MonthChart({ selected, today, entries, members, me, onSelect }: { selected: string; today: string; entries: CalendarChore[]; members: Member[]; me: string; onSelect: (date: string) => void }) {
  const month = selected.slice(0, 7);
  const byDate = new Map<string, CalendarChore[]>();
  for (const entry of entries) byDate.set(entry.dueDate, [...byDate.get(entry.dueDate) ?? [], entry]);
  const color = (id: string) => memberColors[Math.max(0, members.findIndex(m => m.id === id)) % memberColors.length];
  const title = new Date(`${month}-01T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return <View style={{ gap: 10, padding: 12, borderRadius: 18, borderWidth: 1, borderColor: C.line, backgroundColor: C.white }}>
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <Arrow label="Previous month" flip onPress={() => onSelect(shiftCalendarMonth(selected, -1))} />
      <T size={17} weight={800} accessibilityRole="header" style={{ flex: 1, textAlign: 'center' }}>{title}</T>
      <Arrow label="Next month" onPress={() => onSelect(shiftCalendarMonth(selected, 1))} />
    </View>
    <View style={{ flexDirection: 'row' }}>{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <T key={i} size={12} weight={700} color={C.muted} style={{ width: cell, textAlign: 'center' }}>{d}</T>)}</View>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>{calendarDays(month).map((date, index) => {
      if (!date) return <View key={index} style={{ width: cell, height: 58 }} />;
      const inMonth = date.startsWith(month), list = inMonth ? byDate.get(date) ?? [] : [];
      const on = date === selected, isToday = date === today;
      const people = [...new Set(list.flatMap(e => e.assignedMemberIds))];
      const open = list.filter(e => !e.completed).length;
      return <Pressable key={date} accessibilityRole="button" accessibilityState={{ selected: on }} aria-selected={on}
        accessibilityLabel={`${date}, ${list.length ? `${list.length} chore${list.length > 1 ? 's' : ''}${open ? `, ${open} not done` : ', all done'}` : 'no chores'}`}
        onPress={() => onSelect(date)} style={{ width: cell, height: 58, alignItems: 'center', paddingTop: 3, gap: 3, borderRadius: 12, backgroundColor: on ? C.blueSoft : 'transparent' }}>
        <View style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: isToday ? C.blue : 'transparent' }}>
          <T size={14} weight={on || isToday ? 800 : 500} color={isToday ? C.white : inMonth ? C.ink : '#B4BBC6'}>{Number(date.slice(-2))}</T>
        </View>
        <View style={{ flexDirection: 'row', gap: 2 }}>
          {people.slice(0, 3).map(id => <View key={id} style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: color(id)[2], borderWidth: id === me ? 1.5 : 0, borderColor: C.ink }} />)}
          {people.length > 3 ? <T size={9} weight={700} color={C.muted}>+</T> : null}
        </View>
        {list.length && !open ? <Glyph name="check" size={10} color={C.teal} width={3} /> : null}
      </Pressable>;
    })}</View>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>{members.map(m => <View key={m.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
      <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: color(m.id)[2] }} /><T size={12} color={C.muted}>{m.id === me ? 'You' : m.displayName}</T>
    </View>)}</View>
  </View>;
}

function Arrow({ label, onPress, flip = false }: { label: string; onPress: () => void; flip?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: C.soft, alignItems: 'center', justifyContent: 'center', transform: flip ? [{ rotate: '180deg' }] : undefined }}>
    <Glyph name="chevron" size={20} color={C.ink} width={2.5} />
  </Pressable>;
}
