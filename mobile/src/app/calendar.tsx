import { useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { MonthCalendar } from '../components/month-calendar';
import { ChoreDetail } from '../components/chore-detail';
import { Button, colors, Empty, Header, IconButton, LoadingScreen, Screen, Sheet, styles } from '../components/ui';
import { useMembers } from '../hooks/use-members';
import { useFormAction, useResource } from '../hooks/use-resource';
import { useSession } from '../context/session';
import { type Chore, type ChoreCalendarFeed, localDate } from '../lib/household';
import { calendarDateLabel } from '../lib/calendar';
import { calendarChoreStatus } from '../lib/chore-calendar';
import { memberLabel } from '../lib/member-label';
import { validReminderDate } from '../lib/reminder-plan';
import { useReminders } from '../context/reminders';
import { ReminderSettings } from '../components/reminder-settings';
import { canComplete } from '../lib/chores';

const statusColors = { Overdue: '#C62828', Today: '#B45309', Upcoming: '#1A73E8', Done: '#2E7D32' };
const rank = { Overdue: 0, Today: 1, Upcoming: 2, Done: 3 };

export default function CalendarRoute() {
  const { session, loading, restoreError } = useSession();
  const { date } = useLocalSearchParams<{ date?: string }>();
  const reminderDate = validReminderDate(date);
  const initialDate = reminderDate ?? localDate();
  if (loading) return <LoadingScreen />;
  if (!session || restoreError) return <Redirect href="/" />;
  return <ChoreCalendar key={initialDate} initialDate={initialDate} openDay={!!reminderDate} />;
}

function ChoreCalendar({ initialDate, openDay }: { initialDate: string; openDay: boolean }) {
  const { session } = useSession();
  const { members, error: membersError, refresh: refreshMembers } = useMembers();
  const [selectedDate, setSelectedDate] = useState(initialDate);
  const [showReminders, setShowReminders] = useState(false);
  const reminders = useReminders();
  const [mine, setMine] = useState(false);
  const [selectedKey, setSelectedKey] = useState<string>();
  const [showDay, setShowDay] = useState(openDay);
  const [completing, setCompleting] = useState<string>();
  const [message, setMessage] = useState('');
  const month = selectedDate.slice(0, 7);
  const resource = useResource<ChoreCalendarFeed>(`/chores/calendar?month=${month}`);
  const current = resource.data?.month === month ? resource.data : undefined;
  const refresh = async () => { await Promise.all([resource.refresh(), refreshMembers()]); };
  const completion = useFormAction(refresh);
  if (!session) return null;
  const today = current?.today ?? localDate();
  const names = (ids: string[]) => ids.map(id => memberLabel(members, id, session.member.id)).join(' + ') || 'Anyone';
  const entries = (current?.entries ?? []).filter(entry => !mine || entry.assignedMemberIds.includes(session.member.id)).sort((a, b) => rank[calendarChoreStatus(a, today)] - rank[calendarChoreStatus(b, today)] || a.title.localeCompare(b.title));
  const overdueReminders = reminders.feed?.chores.filter(chore => chore.dueDate < today).length ?? 0;
  const todayReminders = reminders.feed?.chores.filter(chore => chore.dueDate === today).length ?? 0;
  const onDay = entries.filter(entry => entry.dueDate === selectedDate);
  const selected = current?.entries.find(entry => entry.key === selectedKey)?.chore;
  const error = resource.error || membersError;
  const complete = async (chore: Chore) => {
    if (completion.busy) return;
    setCompleting(chore.id); setMessage('');
    const saved = await completion.submit(`/chores/${chore.id}`, { completed: true, expectedVersion: chore.version }, 'PATCH');
    if (saved) setMessage(`${chore.title} done.`);
    setCompleting(undefined);
  };
  const agenda = <View style={{ gap: 4 }}>
    {onDay.map(entry => {
      const status = calendarChoreStatus(entry, today);
      const chore = entry.chore;
      const content = <><View style={[styles.row, { alignItems: 'flex-start', gap: 8 }]}><Text style={[styles.label, styles.fill]}>{entry.title}</Text><Text style={{ color: statusColors[status], fontWeight: '700', fontSize: 12 }}>{status}</Text></View><Text style={{ color: statusColors[status], fontSize: 13 }}>{names(entry.assignedMemberIds)}</Text>{entry.projected ? <Text style={styles.muted}>Scheduled</Text> : null}</>;
      return <View key={entry.key} style={[styles.row, { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.line, alignItems: 'center' }]}>
        {chore ? <Pressable accessibilityRole="button" accessibilityLabel={`Open ${entry.title}, ${names(entry.assignedMemberIds)}, ${status}`} onPress={() => setSelectedKey(entry.key)} style={[styles.fill, { minHeight: 44, gap: 5, justifyContent: 'center' }]}>{content}</Pressable> : <View style={[styles.fill, { gap: 5 }]}>{content}</View>}
        {chore && !entry.completed && canComplete(chore, session.member.id) ? <Pressable accessibilityRole="button" accessibilityLabel={`Mark ${entry.title} done`} accessibilityState={{ disabled: completion.busy, busy: completing === chore.id }} disabled={completion.busy} onPress={() => { void complete(chore); }} style={{ minHeight: 44, minWidth: 56, alignItems: 'center', justifyContent: 'center', opacity: completion.busy ? 0.5 : 1 }}>{completing === chore.id ? <ActivityIndicator color={colors.primary} /> : <Text style={[styles.label, { color: colors.primary }]}>Done</Text>}</Pressable> : null}
      </View>;
    })}
    {current && !onDay.length ? <Empty icon="calendar" title="No chores this day" /> : null}
    {message ? <Text style={styles.muted} accessibilityLiveRegion="polite">{message}</Text> : null}
    {completion.error ? <Text style={styles.error} accessibilityRole="alert">{completion.error}</Text> : null}
  </View>;
  return <Screen refreshing={resource.loading} onRefresh={() => { void refresh(); }} contentStyle={{ paddingHorizontal: 14, gap: 14 }}>
    <Header title="Calendar" apartment={session.apartment.name} onBack={() => router.canGoBack() ? router.back() : router.replace('/(tabs)/chores')} right={<View style={[styles.row, { gap: 4 }]}><IconButton icon="bell" label="Chore reminders" onPress={() => setShowReminders(true)} /><IconButton icon="refresh" label="Refresh calendar" disabled={resource.loading} onPress={() => { void refresh(); }} /></View>} />
    {reminders.preferences.chores ? <Pressable accessibilityRole="button" accessibilityLabel="Edit chore reminders" onPress={() => setShowReminders(true)} style={{ minHeight: 44, gap: 4, justifyContent: 'center' }}><Text style={styles.muted}>Reminders on · {reminders.preferences.hour === 8 ? '8 am' : '6 pm'}</Text>{overdueReminders || todayReminders ? <Text accessibilityLiveRegion="polite" style={{ fontSize: 13, color: overdueReminders ? '#C62828' : '#B45309' }}>{overdueReminders} overdue · {todayReminders} due today</Text> : null}</Pressable> : null}
    <View style={styles.chips}>{([[false, 'Everyone'], [true, 'My chores']] as const).map(([value, label]) => <Pressable key={String(label)} accessibilityRole="button" accessibilityLabel={String(label)} accessibilityState={{ selected: mine === value }} onPress={() => setMine(Boolean(value))} style={[styles.chip, mine === value && styles.selectedChip]}><Text style={styles.chipText}>{label}</Text></Pressable>)}</View>
    <View style={[styles.chips, { gap: 12 }]}>{Object.entries(statusColors).map(([label, color]) => <View key={label} style={[styles.row, { gap: 4 }]}><View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color }} /><Text style={[styles.muted, { color, fontSize: 11 }]}>{label}</Text></View>)}</View>
    {error ? <View style={styles.card}><Text style={styles.error} accessibilityRole="alert">{error}</Text><Button title="Retry calendar" secondary onPress={() => { void refresh(); }} /></View> : null}
    {resource.loading && !current ? <ActivityIndicator color={colors.primary} /> : null}
    <MonthCalendar selected={selectedDate} itemName="chore" events={entries.map(entry => ({ date: entry.dueDate, label: entry.assignedMemberIds.map(id => memberLabel(members, id)).join(' + ') || 'Anyone', color: statusColors[calendarChoreStatus(entry, today)], accessibilityLabel: `${entry.title}, ${names(entry.assignedMemberIds)}, ${calendarChoreStatus(entry, today)}` }))} onSelect={date => { setSelectedDate(date); setSelectedKey(undefined); }} onOpenDate={() => setShowDay(true)} />
    {!showDay && !selected ? <View style={{ gap: 6 }}><View style={styles.row}><Text accessibilityRole="header" style={[styles.section, styles.fill]}>{new Date(`${selectedDate}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}</Text><Text style={styles.muted}>{onDay.length} {onDay.length === 1 ? 'chore' : 'chores'}</Text></View>{agenda}</View> : null}
    {showDay && !selected && !showReminders ? <Sheet title={calendarDateLabel(selectedDate)} onClose={() => setShowDay(false)}>
    {agenda}
    </Sheet> : null}
    {showReminders ? <Sheet title="Reminders" onClose={() => setShowReminders(false)}><ReminderSettings choresOnly onOpen={() => setShowReminders(false)} /></Sheet> : null}
    {selected ? <ChoreDetail chore={selected} members={members} onClose={() => setSelectedKey(undefined)} onSaved={refresh} /> : null}
  </Screen>;
}
