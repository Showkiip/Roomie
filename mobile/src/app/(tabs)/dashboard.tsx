import { useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Avatar, Button, colors, Header, IconButton, Screen, Sheet, styles } from '../../components/ui';
import { Icon } from '../../components/icon';
import { HomeAction, HomeStat, HomeTask } from '../../components/home-cards';
import { ChoreDetail } from '../../components/chore-detail';
import { AddChores } from '../../components/chore-forms';
import { AiChorePlanner } from '../../components/ai-chore-planner';
import { ReminderSettings } from '../../components/reminder-settings';
import { useSession } from '../../context/session';
import { useReminders } from '../../context/reminders';
import { useFormAction, useResource } from '../../hooks/use-resource';
import { useMembers } from '../../hooks/use-members';
import { usePendingActions } from '../../hooks/use-pending-actions';
import { Chore, ChoreFeed, localDate } from '../../lib/household';
import { activityLabel, activityTime } from '../../lib/chores';
import { homeChores } from '../../lib/home';

type TaskFilter = 'today' | 'overdue' | 'anytime';

export default function Dashboard() {
  const { session, notice } = useSession();
  const resource = useResource<ChoreFeed>('/chores');
  const { members, loading: membersLoading, error: membersError, refresh: refreshMembers } = useMembers();
  const { feed } = useReminders();
  const pending = usePendingActions(async () => { await resource.refresh(); }, 'chores');
  const completion = useFormAction(async () => { await resource.refresh(); });
  const [completing, setCompleting] = useState<string>();
  const [savedMessage, setSavedMessage] = useState('');
  const [form, setForm] = useState<'manual' | 'ai-chores' | 'reminders' | null>(null);
  const [selected, setSelected] = useState<string>();
  const [taskFilter, setTaskFilter] = useState<TaskFilter>('today');
  if (!session) return null;

  const today = localDate();
  const chores = resource.data?.chores ?? [];
  const overview = homeChores(chores, session.member.id, today);
  const tasks = overview[taskFilter];
  const selectedChore = chores.find(chore => chore.id === selected);
  const loaded = !!resource.data;
  const close = () => setForm(null);
  const refresh = async () => { await Promise.all([resource.refresh(), refreshMembers()]); };
  const error = resource.error || membersError || pending.error;
  const goToChores = () => router.navigate('/(tabs)/chores');
  const goToApartment = () => router.navigate('/(tabs)/apartment');
  const complete = async (chore: Chore) => {
    if (completion.busy) return;
    setCompleting(chore.id); setSavedMessage('');
    const saved = await completion.submit(`/chores/${chore.id}`, { completed: true, expectedVersion: chore.version }, 'PATCH');
    if (saved) setSavedMessage(`${chore.title} marked done.`);
    setCompleting(undefined);
  };
  const weekRange = `${new Date(`${overview.week.start}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} – today`;

  return <Screen tabs refreshing={resource.loading} onRefresh={() => { void refresh(); }}>
    <Header title={`Hi, ${session.member.displayName.split(' ')[0]}`} apartment={session.apartment.name}
      right={<IconButton icon="bell" label="Reminder settings" onPress={() => setForm('reminders')} />} />
    <Text style={[styles.muted, { marginTop: -10 }]}>{new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</Text>
    {notice ? <Text style={styles.notice}>{notice}</Text> : null}
    {error ? <View style={styles.card}><Text style={styles.error} accessibilityRole="alert">{error}</Text><Text style={styles.muted}>Some information could not refresh. Previously loaded details may be out of date.</Text><Button title="Retry home updates" secondary onPress={() => { void refresh(); }} /></View> : null}
    {pending.entries.length ? <View style={styles.card}><Text style={styles.label}>Unfinished chore save</Text><Button title="Review saved entry" secondary onPress={goToChores} /></View> : null}

    <View style={{ gap: 10 }}>
      <View style={[styles.row, { alignItems: 'stretch', gap: 10 }]}>
        <HomeStat title="Roommates" value={members.length ? String(members.length) : '—'} detail="Including you" icon="people" onPress={goToApartment} />
        <HomeStat title="Due today" value={loaded ? String(overview.today.length) : '—'} detail="Assigned to you" icon="chores" tone="blue" onPress={() => setTaskFilter('today')} />
      </View>
      <View style={[styles.row, { alignItems: 'stretch', gap: 10 }]}>
        <HomeStat title="Overdue" value={loaded ? String(overview.overdue.length) : '—'} detail="Your late chores" icon="calendar" tone={overview.overdue.length ? 'orange' : 'plain'} onPress={() => setTaskFilter('overdue')} />
        <HomeStat title="Done this week" value={loaded ? String(overview.week.completed) : '—'} detail="Household chores" icon="check" onPress={goToChores} />
      </View>
    </View>

    <View style={{ gap: 12 }}>
      <SectionTitle title="Your tasks" action="View all" onPress={goToChores} />
      <View style={[styles.chips, { gap: 7 }]}>{(['today', 'overdue', 'anytime'] as const).map(filter => <Pressable key={filter} accessibilityRole="button" accessibilityState={{ selected: taskFilter === filter }}
        accessibilityLabel={`Show ${filter} tasks`} onPress={() => setTaskFilter(filter)} style={[styles.chip, { borderRadius: 14 }, taskFilter === filter && styles.selectedChip]}>
        <Text style={[styles.chipText, taskFilter === filter && { color: colors.primary }]}>{filter === 'today' ? 'Today' : filter === 'overdue' ? 'Overdue' : 'Anytime'}{loaded ? ` · ${overview[filter].length}` : ''}</Text>
      </Pressable>)}</View>
      {savedMessage ? <Text accessibilityLiveRegion="polite" style={{ color: '#26735F', fontSize: 13 }}>{savedMessage}</Text> : null}
      {completion.error ? <View style={{ gap: 8 }}><Text style={styles.error} accessibilityRole="alert">{completion.error}</Text><Button title="Refresh tasks" secondary onPress={() => { void resource.refresh(); }} /></View> : null}
      {!loaded ? <LoadingBlock failed={!!resource.error} label="Loading your tasks…" /> : tasks.length ? <>
        {tasks.slice(0, 3).map(chore => <HomeTask key={chore.id} chore={chore} onOpen={() => setSelected(chore.id)} onComplete={() => { void complete(chore); }} disabled={completion.busy || !!pending.entries.length} busy={completion.busy && completing === chore.id} />)}
        {tasks.length > 3 ? <TextLink title={`View all ${tasks.length} ${taskFilter} tasks`} onPress={goToChores} /> : null}
      </> : <View style={[styles.card, { gap: 8 }]}>
        <View style={styles.row}><View style={{ backgroundColor: colors.lime, padding: 10, borderRadius: 13 }}><Icon name={taskFilter === 'overdue' ? 'check' : 'chores'} /></View><Text style={[styles.label, styles.fill]}>{taskFilter === 'today' ? 'No chores due today' : taskFilter === 'overdue' ? 'No overdue chores' : 'No undated chores'}</Text></View>
        <Text style={styles.muted}>{taskFilter === 'today' ? 'Your upcoming assignments are in Chores.' : taskFilter === 'overdue' ? 'Your assigned chores are up to date.' : 'Tasks without a due date will appear here.'}</Text>
        {taskFilter === 'today' && overview.overdue.length ? <TextLink title={`Review ${overview.overdue.length} overdue ${overview.overdue.length === 1 ? 'chore' : 'chores'}`} onPress={() => setTaskFilter('overdue')} /> : null}
      </View>}
    </View>

    <View style={{ gap: 12 }}><Text accessibilityRole="header" style={styles.section}>Quick actions</Text>
      <View style={[styles.row, { alignItems: 'stretch', gap: 8 }]}>
        <HomeAction title="Add chore" icon="plus" disabled={!members.length || !!pending.entries.length} onPress={() => setForm('manual')} />
        <HomeAction title="AI receipt" icon="receipt" onPress={() => router.navigate('/(tabs)/receipts')} />
        <HomeAction title="Shopping" icon="shopping" onPress={() => router.navigate('/(tabs)/shopping')} />
        <HomeAction title="Invite" icon="people" onPress={goToApartment} />
      </View>
    </View>

    <View style={[styles.card, { backgroundColor: colors.lilac }]}>
      <View style={styles.row}><Icon name="chores" /><Text style={[styles.section, styles.fill]}>Plan once. Take turns.</Text></View>
      <Text style={styles.body}>Set up a recurring chore and Roomie assigns each scheduled turn. Choose daily, weekly, every two weeks or monthly.</Text>
      <Button title="Set up recurring chores" disabled={!members.length || !!pending.entries.length} onPress={() => setForm('manual')} />
    </View>

    {feed?.nudges?.slice(0, 2).map(nudge => <Pressable key={nudge.id} accessibilityRole="button" accessibilityLabel={`Open reminder for ${nudge.choreTitle}`} onPress={() => setSelected(nudge.choreId)} style={[styles.card, { backgroundColor: colors.lime, gap: 6 }]}><Text style={styles.label}>{nudge.displayName} reminded you</Text><Text style={styles.body}>{nudge.choreTitle}</Text></Pressable>)}

    {overview.unassigned.length ? <View style={{ gap: 12 }}><SectionTitle title="Anyone can help" action="View all" onPress={goToChores} /><Text style={[styles.muted, { marginTop: -6 }]}>These chores aren’t assigned to a roommate.</Text>
      {overview.unassigned.slice(0, 2).map(chore => <HomeTask key={chore.id} chore={chore} onOpen={() => setSelected(chore.id)} onComplete={() => { void complete(chore); }} disabled={completion.busy || !!pending.entries.length} busy={completion.busy && completing === chore.id} />)}
      {overview.unassigned.length > 2 ? <TextLink title={`View all ${overview.unassigned.length} unassigned chores`} onPress={goToChores} /> : null}
    </View> : null}

    <View style={{ gap: 12 }}>
      <SectionTitle title="Your household" action="Manage" onPress={goToApartment} />
      <View style={styles.card}>
        <View style={[styles.row, { alignItems: 'flex-start' }]}><View style={styles.fill}><Text style={styles.section}>{session.apartment.name}</Text><Text style={[styles.muted, { marginTop: 4 }]}>{members.length ? `${members.length} ${members.length === 1 ? 'roommate' : 'roommates'} · one shared home` : 'Your shared home'}</Text></View><View style={{ padding: 10, backgroundColor: colors.lime, borderRadius: 14 }}><Icon name="home" size={24} /></View></View>
        {members.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>{members.slice(0, 5).map(member => <View key={member.id} style={{ width: 48, alignItems: 'center', gap: 5 }}><Avatar name={member.displayName} id={member.id} size={38} /><Text style={[styles.muted, { fontSize: 11, textAlign: 'center' }]} numberOfLines={1}>{member.id === session.member.id ? 'You' : member.displayName.split(' ')[0]}</Text></View>)}{members.length > 5 ? <Pressable accessibilityRole="button" accessibilityLabel="View all roommates" onPress={goToApartment} style={{ width: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}><Text style={styles.label}>+{members.length - 5}</Text></Pressable> : null}</View> : <Text style={styles.muted}>{membersLoading ? 'Loading roommates…' : 'Roommates could not be loaded.'}</Text>}
        <TextLink title="Invite a roommate" onPress={goToApartment} />
        <View style={styles.rule} />
        <View style={[styles.row, { alignItems: 'flex-start' }]}><View style={styles.fill}><Text style={styles.label}>This week so far</Text><Text style={styles.muted}>{weekRange}</Text></View>{loaded && overview.week.total > 0 ? <Text style={{ color: '#26735F', fontWeight: '700', fontSize: 20 }}>{Math.round(overview.week.completed / overview.week.total * 100)}%</Text> : null}</View>
        {!loaded ? <Text style={styles.muted}>Weekly progress is unavailable.</Text> : overview.week.total ? <>
          <View accessibilityRole="progressbar" accessibilityLabel="Household chores due this week through today" accessibilityValue={{ min: 0, max: overview.week.total, now: overview.week.completed }} style={{ height: 8, borderRadius: 4, backgroundColor: '#E7EFEB', overflow: 'hidden' }}><View style={{ height: 8, borderRadius: 4, backgroundColor: '#32816A', width: `${overview.week.completed / overview.week.total * 100}%` }} /></View>
          <Text style={styles.muted}>{overview.week.completed} of {overview.week.total} household chores due so far completed.</Text>
        </> : <Text style={styles.muted}>No household chores scheduled from Monday through today.</Text>}
        <TextLink title="Plan chores together" onPress={() => setForm('ai-chores')} disabled={!members.length || !!pending.entries.length} />
      </View>
    </View>

    <View style={{ gap: 12 }}><SectionTitle title="Recent activity" action="Chores" onPress={goToChores} />
      <View style={styles.card}>{resource.data?.activity.length ? resource.data.activity.slice(0, 3).map((item, index) => <View key={item.id} style={{ gap: 12 }}>{index ? <View style={styles.rule} /> : null}<Pressable accessibilityRole="button" accessibilityLabel={`Open ${item.choreTitle}`} onPress={() => setSelected(item.choreId)} style={[styles.row, { minHeight: 48, alignItems: 'flex-start' }]}><Avatar name={item.displayName} id={item.memberId} size={32} /><View style={[styles.fill, { gap: 4 }]}><Text style={styles.label}>{item.displayName} {activityLabel(item)}</Text><Text style={styles.muted}>{item.choreTitle} · {activityTime(item.createdAt)}</Text></View></Pressable></View>) : <Text style={styles.muted}>{loaded ? 'Chore updates from your roommates will appear here.' : 'Activity is not available yet.'}</Text>}</View>
    </View>

    {form === 'manual' ? <AddChores members={members} onClose={close} onSaved={() => resource.refresh()} /> : form === 'ai-chores' ? <AiChorePlanner members={members} onManual={() => setForm('manual')} onClose={close} onSaved={() => resource.refresh()} /> : form === 'reminders' ? <Sheet title="Reminders" onClose={close}><ReminderSettings /></Sheet> : null}
    {selectedChore ? <ChoreDetail chore={selectedChore} members={members} onClose={() => setSelected(undefined)} onSaved={() => resource.refresh()} /> : null}
  </Screen>;
}

function SectionTitle({ title, action, onPress }: { title: string; action: string; onPress: () => void }) {
  return <View style={styles.row}><Text accessibilityRole="header" style={[styles.section, styles.fill]}>{title}</Text><TextLink title={action} onPress={onPress} /></View>;
}

function TextLink({ title, onPress, disabled = false }: { title: string; onPress: () => void; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={({ pressed }) => [{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' }, (disabled || pressed) && { opacity: 0.5 }]}><Text style={[styles.label, { color: colors.primary }]}>{title}</Text></Pressable>;
}

function LoadingBlock({ failed, label }: { failed: boolean; label: string }) {
  return <View style={[styles.card, styles.row]}>{failed ? <Text style={styles.muted}>Tasks could not be loaded. Tap Retry home updates above.</Text> : <><ActivityIndicator color={colors.primary} /><Text style={styles.muted}>{label}</Text></>}</View>;
}
