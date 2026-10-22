import { Pressable, Text, View } from 'react-native';
import { calendarDateLabel, calendarDays, shiftCalendarMonth } from '../lib/calendar';
import { localDate } from '../lib/household';
import { Button, colors, IconButton, styles } from './ui';

type EventDate = { date: string };
export function MonthCalendar({ selected, events, onSelect }: { selected: string; events: EventDate[]; onSelect: (date: string) => void }) {
  const month = selected.slice(0, 7);
  const today = localDate();
  const counts = new Map<string, number>();
  for (const event of events) counts.set(event.date, (counts.get(event.date) ?? 0) + 1);
  return <View style={[styles.card, { padding: 14, gap: 14 }]}>
    <View style={[styles.row, { gap: 6 }]}>
      <IconButton icon="back" label="Previous month" disabled={month === '0001-01'} onPress={() => onSelect(shiftCalendarMonth(selected, -1))} />
      <Text accessibilityRole="header" style={[styles.section, styles.fill, { textAlign: 'center' }]}>{new Date(`${month}-01T12:00:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</Text>
      <IconButton icon="arrow" label="Next month" disabled={month === '9999-12'} onPress={() => onSelect(shiftCalendarMonth(selected, 1))} />
    </View>
    <View style={{ flexDirection: 'row' }}>{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((label, index) => <Text key={index} style={[styles.muted, { width: '14.285714%', textAlign: 'center', fontSize: 11, fontWeight: '700' }]}>{label}</Text>)}</View>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>{calendarDays(month).map((date, index) => {
      if (!date) return <View key={index} style={{ width: '14.285714%', height: 52 }} />;
      const active = date === selected;
      const count = counts.get(date) ?? 0;
      const currentMonth = date.startsWith(month);
      return <View key={date} style={{ width: '14.285714%', padding: 2 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={`${calendarDateLabel(date)}, ${count} ${count === 1 ? 'event' : 'events'}`}
          accessibilityState={{ selected: active }} aria-selected={active} onPress={() => onSelect(date)}
          style={({ pressed }) => ({ minHeight: 48, borderRadius: 14, borderWidth: 1, borderColor: date === today ? colors.primary : 'transparent', backgroundColor: active ? colors.primary : pressed ? colors.lime : 'transparent', alignItems: 'center', justifyContent: 'center', gap: 5 })}>
          <Text style={{ fontSize: 16, fontWeight: active || date === today ? '800' : '500', color: active ? 'white' : currentMonth ? colors.ink : '#A2AABA' }}>{Number(date.slice(-2))}</Text>
          <View style={{ height: 4, flexDirection: 'row', gap: 3 }}>{Array.from({ length: Math.min(count, 3) }, (_, dot) => <View key={dot} style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: active ? 'white' : colors.primary }} />)}</View>
        </Pressable>
      </View>;
    })}</View>
    <View style={styles.row}><View style={[styles.row, styles.fill, { gap: 6 }]}><View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: colors.primary }} /><Text style={styles.muted}>{events.length} {events.length === 1 ? 'event' : 'events'}</Text></View><Button title="Today" secondary onPress={() => onSelect(today)} /></View>
  </View>;
}
