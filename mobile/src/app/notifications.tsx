import { useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { Redirect, router } from 'expo-router';
import { Header, IconButton, LoadingScreen, Screen, Sheet, styles, colors, Empty, Button } from '../components/ui';
import { Icon } from '../components/icon';
import { ReminderSettings } from '../components/reminder-settings';
import { useSession } from '../context/session';
import { useResource } from '../hooks/use-resource';
import { type ReminderFeed, localDate } from '../lib/household';
import { notificationInbox } from '../lib/notification-inbox';
import { reminderDestination } from '../lib/reminder-plan';

export default function NotificationsRoute() {
  const { session, loading, restoreError } = useSession();
  if (loading) return <LoadingScreen />;
  if (!session || restoreError) return <Redirect href="/" />;
  return <NotificationInbox />;
}

function NotificationInbox() {
  const { session } = useSession();
  const resource = useResource<ReminderFeed>('/reminders');
  const [settings, setSettings] = useState(false);
  const entries = notificationInbox(resource.data ?? null, localDate());
  return <Screen refreshing={resource.loading} onRefresh={() => { void resource.refresh(); }}>
    <Header title="Notifications" apartment={session?.apartment.name} onBack={() => router.canGoBack() ? router.back() : router.replace('/(tabs)/dashboard')} right={<IconButton icon="refresh" label="Refresh notifications" disabled={resource.loading} onPress={() => { void resource.refresh(); }} />} />
    <Button title="Reminder settings" secondary onPress={() => setSettings(true)} />
    {resource.error ? <Text accessibilityRole="alert" style={styles.error}>{resource.error}</Text> : null}
    {resource.loading && !resource.data ? <ActivityIndicator color={colors.primary} /> : null}
    {resource.data ? <Text style={styles.muted}>{entries.length} {entries.length === 1 ? 'reminder' : 'reminders'}</Text> : null}
    {entries.map(entry => {
      const color = entry.status === 'Overdue' ? '#C62828' : entry.status === 'Today' ? '#B45309' : colors.primary;
      return <Pressable key={entry.key} accessibilityRole="button" accessibilityLabel={`Open notification: ${entry.title}, ${entry.status}`} onPress={() => { const target = reminderDestination(entry.route, entry.date); if(target)router.push(target); }} style={({ pressed }) => [styles.card, styles.row, { gap: 12 }, pressed && { backgroundColor: colors.lime }]}>
        <Icon name={entry.status === 'Receipt' ? 'receipt' : entry.status === 'Reminder' ? 'message' : 'chores'} color={color} />
        <View style={[styles.fill, { gap: 4 }]}><View style={[styles.row, { alignItems: 'flex-start', gap: 8 }]}><Text style={[styles.label, styles.fill]}>{entry.title}</Text><Text style={{ color, fontSize: 12, fontWeight: '700' }}>{entry.status}</Text></View><Text style={styles.muted}>{entry.detail}</Text></View>
        <Icon name="arrow" size={16} color={colors.primary} />
      </Pressable>;
    })}
    {resource.data && !entries.length ? <Empty icon="bell" title="You’re all caught up" body="Due chores, roommate reminders and receipt selections appear here." /> : null}
    {settings ? <Sheet title="Reminders" onClose={() => setSettings(false)}><ReminderSettings onOpen={() => setSettings(false)} /></Sheet> : null}
  </Screen>;
}
