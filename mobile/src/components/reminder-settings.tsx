import { Pressable, Switch, Text, View } from 'react-native';
import { colors, styles } from './ui';
import { useReminders } from '../context/reminders';
import { dueLabel, localDate } from '../lib/household';
import { planReminders } from '../lib/reminder-plan';

export function ReminderSettings({ choresOnly = false }: { choresOnly?: boolean }) {
  const { preferences, ready, supported, feed, error, busy, update } = useReminders();
  const today = localDate();
  const chores = preferences.chores ? feed?.chores.filter(chore => chore.dueDate <= today) ?? [] : [];
  const preview = feed ? planReminders(feed, { ...preferences, ...(choresOnly ? { receipts: false } : {}) }).slice(0, 3) : [];
  return <View style={{ gap: 16 }}>
    {([['chores', 'Chore reminders'], ...(!choresOnly ? [['receipts', 'Receipt reminders']] : [])] as ['chores' | 'receipts', string][]).map(([key, label]) => <View key={key} style={styles.row}>
      <Text style={[styles.label, styles.fill]}>{label}</Text>
      <Switch accessibilityLabel={label} value={preferences[key]} disabled={!ready || busy} onValueChange={value => { void update({ [key]: value }); }} trackColor={{ false: '#DDE5EE', true: colors.primary }} />
    </View>)}
    {preferences.chores || (!choresOnly && preferences.receipts) ? <>
      <Text style={styles.label}>Reminder time</Text>
      <View style={styles.chips}>{([[8, '8 am'], [18, '6 pm']] as const).map(([hour, label]) => <Pressable key={hour} accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked: preferences.hour === hour, disabled: !ready || busy }} aria-checked={preferences.hour === hour} disabled={!ready || busy} onPress={() => { void update({ hour }); }} style={[styles.chip, preferences.hour === hour && styles.selectedChip]}><Text style={styles.chipText}>{label}</Text></Pressable>)}</View>
      {preferences.chores ? <Text style={styles.muted}>Day before · Due day · Overdue follow-ups</Text> : null}
    </> : null}
    <Text style={styles.muted}>{supported ? 'Phone alerts · Open Roomie to sync changes.' : 'In-app reminders here. Phone alerts are available in the mobile app.'}</Text>
    {chores.length ? <View style={styles.card}><Text style={styles.section}>Needs attention</Text>{chores.slice(0, 4).map(chore => <View key={chore.key} style={styles.row}><Text style={[styles.label, styles.fill]}>{chore.title}</Text><Text style={{ color: chore.dueDate < today ? '#C62828' : '#B45309', fontSize: 12 }}>{chore.dueDate < today ? 'Overdue' : 'Today'}</Text></View>)}</View> : null}
    {preview.length ? <View style={styles.card}><Text style={styles.section}>{supported ? 'Next alerts' : 'Reminder preview'}</Text>{preview.map(item => <View key={item.key} style={{ gap: 3 }}><Text style={styles.label}>{item.body}</Text><Text style={styles.muted}>{item.title} · {new Date(item.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</Text></View>)}</View> : null}
    {preferences.chores && feed && !feed.chores.length ? <Text style={styles.muted}>No pending chores assigned to you.</Text> : null}
    {!preferences.chores && !preferences.receipts && feed?.chores.length ? <Text style={styles.muted}>Next chore: {feed.chores[0].title} · {dueLabel(feed.chores[0].dueDate)}</Text> : null}
    {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
  </View>;
}
