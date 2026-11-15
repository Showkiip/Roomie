import { useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Button, Header, IconButton, Screen, Sheet, styles } from '../../components/ui';
import { HomeSectionCard, HomeStat, HomeTask } from '../../components/home-cards';
import { UpcomingChores } from '../../components/upcoming-chores';
import { ChoreDetail } from '../../components/chore-detail';
import { AddChores } from '../../components/chore-forms';
import { ReminderSettings } from '../../components/reminder-settings';
import { useSession } from '../../context/session';
import { useFormAction, useResource } from '../../hooks/use-resource';
import { useMembers } from '../../hooks/use-members';
import { usePendingActions } from '../../hooks/use-pending-actions';
import { Chore, ChoreFeed, dueLabel, localDate, type Receipt } from '../../lib/household';
import { homeChores } from '../../lib/home';
import type { ShoppingItem } from '../../lib/api';
import { useReminders } from '../../context/reminders';
import { notificationInbox } from '../../lib/notification-inbox';

export default function Dashboard() {
  const { session, notice } = useSession();
  const resource = useResource<ChoreFeed>('/chores');
  const shopping = useResource<{ items: ShoppingItem[] }>('/shopping');
  const receipts = useResource<{ receipts: Receipt[] }>('/receipts');
  const reminders = useReminders();
  const { members, error: membersError, refresh: refreshMembers } = useMembers();
  const pending = usePendingActions(async () => { await resource.refresh(); }, 'chores');
  const completion = useFormAction(async () => { await resource.refresh(); });
  const [completing, setCompleting] = useState<string>();
  const [message, setMessage] = useState('');
  const [taskFilter, setTaskFilter] = useState<'all' | 'today' | 'overdue'>('all');
  const [showAll, setShowAll] = useState(false);
  const [form, setForm] = useState<'chores' | 'reminders' | null>(null);
  const [selected, setSelected] = useState<string>();
  if (!session) return null;
  const chores = resource.data?.chores ?? [];
  const overview = homeChores(chores, session.member.id, localDate());
  const allTasks = [...overview.overdue, ...overview.today, ...overview.anytime];
  const ownOpen = chores.filter(chore => !chore.completed && !chore.deletedAt && chore.assignedMemberIds.includes(session.member.id));
  const tasks = taskFilter === 'today' ? overview.today : taskFilter === 'overdue' ? overview.overdue : allTasks;
  const selectedChore = chores.find(chore => chore.id === selected);
  const refresh = async () => { await Promise.all([resource.refresh(), shopping.refresh(), receipts.refresh(), refreshMembers()]); };
  const toBuy = shopping.data?.items.filter(item => !item.purchased);
  const highPriority = toBuy?.filter(item => item.priority === 'high').length ?? 0;
  const drafts = receipts.data?.receipts.length;
  const todayCount = chores.filter(chore => !chore.completed && !chore.deletedAt && chore.dueDate === localDate()).length;
  const nextRepeat = resource.data?.upcoming?.[0];
  const reminderEnabled = reminders.preferences.chores || reminders.preferences.receipts;
  const reminderCategories = [reminders.preferences.chores ? 'Chores' : '', reminders.preferences.receipts ? 'Receipts' : ''].filter(Boolean).join(' & ');
  const notificationCount = notificationInbox(reminders.feed, localDate()).length;
  const error = resource.error || membersError || pending.error || completion.error;
  const goToChores = () => router.navigate('/(tabs)/chores');
  const complete = async (chore: Chore) => {
    if (completion.busy) return;
    setCompleting(chore.id); setMessage('');
    const saved = await completion.submit(`/chores/${chore.id}`, { completed: true, expectedVersion: chore.version }, 'PATCH');
    if (saved) setMessage(`${chore.title} done.`);
    setCompleting(undefined);
  };
  return <Screen tabs refreshing={resource.loading || shopping.loading || receipts.loading} onRefresh={() => { void refresh(); }}>
    <Header title={`Hi, ${session.member.displayName.split(' ')[0]}`} apartment={session.apartment.name} right={<View style={[styles.row, { gap: 6 }]}><IconButton icon="calendar" label="Open chore calendar" onPress={() => router.push('/calendar')} /><View><IconButton icon="bell" label="Notifications" onPress={() => router.push('/notifications')} />{notificationCount ? <View pointerEvents="none" aria-hidden style={{ position: 'absolute', top: -4, right: -4, minWidth: 19, height: 19, paddingHorizontal: 4, borderRadius: 10, backgroundColor: '#C62828', alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: 'white', fontSize: 10, fontWeight: '700' }}>{notificationCount > 99 ? '99+' : notificationCount}</Text></View> : null}</View></View>} />
    {notice ? <Text style={styles.notice}>{notice}</Text> : null}
    {error ? <View style={styles.card}><Text style={styles.error} accessibilityRole="alert">{error}</Text><Button title="Retry" secondary onPress={() => { void refresh(); }} /></View> : null}
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
      <HomeSectionCard title="Chores" icon="chores" value={resource.data ? `${ownOpen.length} open` : '—'} detail={resource.error ? 'Couldn’t refresh. Open to retry.' : resource.data ? `${overview.overdue.length} overdue · ${overview.today.length} due today` : 'Loading your assignments…'} button="View chores" primary attention={!!overview.overdue.length} onPress={goToChores} />
      <HomeSectionCard title="Shopping" icon="shopping" value={toBuy ? `${toBuy.length} to buy` : '—'} detail={shopping.error ? 'Couldn’t refresh. Open to retry.' : toBuy ? highPriority ? `${highPriority} high priority · Buy these first` : 'Shared lists · Confirm when bought' : 'Loading shopping lists…'} button="Open shopping" attention={highPriority > 0} onPress={() => router.navigate('/(tabs)/shopping')} />
      <HomeSectionCard title="Receipts" icon="receipt" value={drafts === undefined ? '—' : `${drafts} ${drafts === 1 ? 'draft' : 'drafts'}`} detail={receipts.error ? 'Couldn’t refresh. Open to retry.' : drafts === undefined ? 'Loading shared receipts…' : drafts ? 'Waiting for item selections' : 'Receipt splits & shared balances'} button="Open receipts" onPress={() => router.navigate('/(tabs)/receipts')} />
      <HomeSectionCard title="Calendar" icon="calendar" value={resource.data ? `${todayCount} today` : '—'} detail={nextRepeat ? `Next: ${nextRepeat.title} · ${dueLabel(nextRepeat.dueDate)}` : 'Household assignments & due dates'} button="Open calendar" onPress={() => router.push('/calendar')} />
      <HomeSectionCard title="Apartment" icon="people" value={members.length ? `${members.length} ${members.length === 1 ? 'roommate' : 'roommates'}` : '—'} detail="Invite people & manage your household" button="Open apartment" onPress={() => router.navigate('/(tabs)/apartment')} />
      <HomeSectionCard title="Reminders" icon="bell" value={!reminders.ready ? '—' : reminderEnabled ? reminders.preferences.hour === 8 ? '8 am' : '6 pm' : 'Off'} detail={!reminders.ready ? 'Loading your preferences…' : reminderEnabled ? `${reminderCategories} alerts` : 'Choose your chore & receipt alerts'} button="Set reminders" onPress={() => setForm('reminders')} />
    </View>
    <View style={styles.row}><View style={styles.fill}><Button title="Add chores" disabled={!members.length || !!pending.entries.length} onPress={() => setForm('chores')} /></View><View style={styles.fill}><Button title="Scan receipt" secondary onPress={() => router.navigate('/(tabs)/receipts')} /></View></View>
    {pending.entries.length ? <Button title="Finish saved chore" secondary onPress={goToChores} /> : null}
    <View style={styles.row}><Text accessibilityRole="header" style={[styles.section, styles.fill]}>{taskFilter === 'today' ? 'Due today' : taskFilter === 'overdue' ? 'Overdue chores' : 'Your chores'}</Text><Pressable accessibilityRole="button" onPress={goToChores} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={styles.label}>View all</Text></Pressable></View>
    <View style={[styles.card, styles.row, { gap: 0, padding: 0, overflow: 'hidden' }]}>
      {([['all', 'To do', allTasks.length], ['today', 'Today', overview.today.length], ['overdue', 'Overdue', overview.overdue.length]] as const).map(([value, title, count]) => <HomeStat key={value} title={title} value={resource.data ? String(count) : '—'} selected={taskFilter === value} onPress={() => { setTaskFilter(value); setShowAll(false); }} />)}
    </View>
    {message ? <Text style={styles.muted} accessibilityLiveRegion="polite">{message}</Text> : null}
    {!resource.data && resource.loading ? <ActivityIndicator /> : null}
    {tasks.slice(0, showAll ? tasks.length : 4).map(chore => <HomeTask key={chore.id} chore={chore} onOpen={() => setSelected(chore.id)} onComplete={() => { void complete(chore); }} disabled={completion.busy || !!pending.entries.length} busy={completion.busy && completing === chore.id} />)}
    {!showAll && tasks.length > 4 ? <Pressable accessibilityRole="button" onPress={() => setShowAll(true)} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={styles.label}>Show all {tasks.length} chores</Text></Pressable> : null}
    {resource.data && !tasks.length ? <Text style={styles.muted}>{taskFilter === 'today' ? 'Nothing due today.' : taskFilter === 'overdue' ? 'No overdue chores.' : 'You’re all caught up.'}</Text> : null}
    <UpcomingChores turns={(resource.data?.upcoming ?? []).slice(0, 3)} members={members} selfId={session.member.id} />
    {overview.unassigned.length ? <><Text style={styles.section}>Anyone can help</Text>{overview.unassigned.slice(0, 2).map(chore => <HomeTask key={chore.id} chore={chore} onOpen={() => setSelected(chore.id)} onComplete={() => { void complete(chore); }} disabled={completion.busy || !!pending.entries.length} busy={completion.busy && completing === chore.id} />)}</> : null}
    {form === 'chores' ? <AddChores members={members} onClose={() => setForm(null)} onSaved={() => resource.refresh()} /> : form === 'reminders' ? <Sheet title="Reminders" onClose={() => setForm(null)}><ReminderSettings onOpen={() => setForm(null)} /></Sheet> : null}
    {selectedChore ? <ChoreDetail chore={selectedChore} members={members} onClose={() => setSelected(undefined)} onSaved={() => resource.refresh()} /> : null}
  </Screen>;
}
