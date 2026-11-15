import { useState } from 'react';
import { Pressable, Switch, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Button, colors, styles } from './ui';
import { useReminders } from '../context/reminders';
import { dueLabel, localDate } from '../lib/household';
import { planReminders } from '../lib/reminder-plan';

export function ReminderSettings({ choresOnly = false, onOpen }: { choresOnly?: boolean; onOpen?: () => void }) {
  const { preferences, ready, supported, platform, feed, error, busy, testing, test, update } = useReminders();
  const [message, setMessage] = useState('');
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
    <Text style={styles.muted}>{supported ? platform === 'browser' ? 'Browser alerts while Roomie is open.' : 'Phone alerts · Open Roomie to sync changes.' : 'In-app reminders here. Phone alerts are available in the mobile app.'}</Text>
    {supported ? <Button title="Test notification" secondary loading={testing} disabled={!ready || busy} onPress={() => { setMessage(''); void test().then(sent => { if(sent)setMessage(platform === 'phone' ? 'Test alert in 5 seconds.' : 'Test alert sent.'); }); }} /> : null}
    {message ? <Text style={styles.muted} accessibilityLiveRegion="polite">{message}</Text> : null}
    {chores.length ? <View style={styles.card}><Text style={styles.section}>Needs attention</Text>{chores.slice(0, 4).map(chore => <Pressable key={chore.key} accessibilityRole="button" accessibilityLabel={`View reminder for ${chore.title}`} onPress={() => { onOpen?.(); router.push({ pathname: '/calendar', params: { date: chore.dueDate } }); }} style={[styles.row, { minHeight: 44 }]}><Text style={[styles.label, styles.fill]}>{chore.title}</Text><Text style={{ color: chore.dueDate < today ? '#C62828' : '#B45309', fontSize: 12 }}>{chore.dueDate < today ? 'Overdue' : 'Today'}</Text></Pressable>)}</View> : null}
    {preview.length ? <View style={styles.card}><Text style={styles.section}>{supported ? 'Next alerts' : 'Reminder preview'}</Text>{preview.map(item => <View key={item.key} style={{ gap: 3 }}><Text style={styles.label}>{item.body}</Text><Text style={styles.muted}>{item.title} · {new Date(item.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</Text></View>)}</View> : null}
    {preferences.chores && feed && !feed.chores.length ? <Text style={styles.muted}>No pending chores assigned to you.</Text> : null}
    {!preferences.chores && !preferences.receipts && feed?.chores.length ? <Text style={styles.muted}>Next chore: {feed.chores[0].title} · {dueLabel(feed.chores[0].dueDate)}</Text> : null}
    {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
  </View>;
}
