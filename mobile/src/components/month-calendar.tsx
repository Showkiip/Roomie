import { Pressable, Text, View } from 'react-native';
import { calendarDateLabel, calendarDays, shiftCalendarMonth } from '../lib/calendar';
import { localDate } from '../lib/household';
import { colors, IconButton, styles } from './ui';

type EventDate = { date: string; label?: string; color?: string; accessibilityLabel?: string };

export function MonthCalendar({ selected, events, onSelect, itemName = 'event', onOpenDate }: { selected: string; events: EventDate[]; onSelect: (date: string) => void; itemName?: string; onOpenDate?: () => void }) {
  const month = selected.slice(0, 7);
  const today = localDate();
  const byDate = new Map<string, EventDate[]>();
  const labelled = events.some(event => event.label);
  for (const event of events) byDate.set(event.date, [...(byDate.get(event.date) ?? []), event]);
  return <View style={{ gap: 12 }}>
    <View style={[styles.row, { gap: 6 }]}>
      <IconButton icon="back" label="Previous month" disabled={month === '0001-01'} onPress={() => onSelect(shiftCalendarMonth(selected, -1))} />
      <Text accessibilityRole="header" style={[styles.section, styles.fill, { textAlign: 'center' }]}>{new Date(`${month}-01T12:00:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</Text>
      <IconButton icon="arrow" label="Next month" disabled={month === '9999-12'} onPress={() => onSelect(shiftCalendarMonth(selected, 1))} />
    </View>
    <View style={{ flexDirection: 'row' }}>{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((label, index) => <Text key={index} style={[styles.muted, { width: '14.285714%', textAlign: 'center', fontSize: 11, fontWeight: '700' }]}>{label}</Text>)}</View>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>{calendarDays(month).map((date, index) => {
      if (!date) return <View key={index} style={{ width: '14.285714%', height: labelled ? 60 : 52 }} />;
      const active = date === selected;
      const entries = byDate.get(date) ?? [];
      const count = entries.length;
      const currentMonth = date.startsWith(month);
      return <View key={date} style={{ width: '14.285714%', padding: 2 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={`${calendarDateLabel(date)}, ${count} ${itemName}${count === 1 ? '' : 's'}${entries.length ? `. ${entries.map(entry => entry.accessibilityLabel ?? entry.label ?? '').filter(Boolean).join('; ')}` : ''}`}
          accessibilityState={{ selected: active }} aria-selected={active} onPress={() => { onSelect(date); onOpenDate?.(); }}
          style={({ pressed }) => ({ width: '100%', minHeight: labelled ? 56 : 48, backgroundColor: pressed ? colors.lime : 'transparent', alignItems: 'center', justifyContent: 'flex-start', paddingTop: 2, gap: 2 })}>
          <View style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: active ? colors.primary : date === today ? colors.lime : 'transparent' }}><Text style={{ fontSize: 15, fontWeight: active || date === today ? '800' : '500', color: active ? colors.white : date === today ? colors.primary : currentMonth ? colors.ink : '#92928E' }}>{Number(date.slice(-2))}</Text></View>
          {labelled ? <View style={{ minHeight: 24, width: '100%', paddingHorizontal: 1 }}>
            {entries.slice(0, 2).map((entry, index) => <Text key={index} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} style={{ fontSize: 10, lineHeight: 12, fontWeight: '700', textAlign: 'center', color: entry.color ?? colors.primary }}>{entry.label}</Text>)}
            {count > 2 ? <Text style={{ fontSize: 9, lineHeight: 10, textAlign: 'center', color: colors.muted }}>+{count - 2}</Text> : null}
          </View> : <View style={{ height: 4, flexDirection: 'row', gap: 3 }}>{Array.from({ length: Math.min(count, 3) }, (_, dot) => <View key={dot} style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: colors.primary }} />)}</View>}
        </Pressable>
      </View>;
    })}</View>
    <View style={[styles.row, { borderBottomWidth: 1, borderBottomColor: colors.line, paddingBottom: 4 }]}><Text style={[styles.muted, styles.fill]}>{events.length} {itemName}{events.length === 1 ? '' : 's'} this month</Text><Pressable accessibilityRole="button" accessibilityLabel="Today" onPress={() => onSelect(today)} style={{ minHeight: 44, paddingHorizontal: 10, justifyContent: 'center' }}><Text style={[styles.label, { color: colors.primary }]}>Today</Text></Pressable></View>
  </View>;
}
