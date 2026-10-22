import { useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Avatar, Button, colors, Header, IconButton, Progress, Screen, Sheet, styles } from '../../components/ui';
import { Icon } from '../../components/icon';
import { ChoreCard } from '../../components/chore-card';
import { ChoreDetail } from '../../components/chore-detail';
import { AddChores } from '../../components/chore-forms';
import { AiChorePlanner } from '../../components/ai-chore-planner';
import { ReceiptSplitForm } from '../../components/receipt-split-form';
import { ReminderSettings } from '../../components/reminder-settings';
import { useSession } from '../../context/session';
import { useReminders } from '../../context/reminders';
import { useResource } from '../../hooks/use-resource';
import { useMembers } from '../../hooks/use-members';
import { usePendingActions } from '../../hooks/use-pending-actions';
import { ChoreFeed, localDate } from '../../lib/household';
import { activityLabel, activityTime } from '../../lib/chores';

function weekDates() {
  return Array.from({ length: 7 }, (_, i) => {
    const date = new Date(`${localDate()}T12:00:00`);
    date.setDate(date.getDate() + i);
    return { key: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`, day: date.toLocaleDateString('en-GB', { weekday: 'short' }), number: date.getDate() };
  });
}

export default function Dashboard() {
  const { session, notice } = useSession();
  const resource = useResource<ChoreFeed>('/chores');
  const { members, error: membersError, refresh: refreshMembers } = useMembers();
  const { feed } = useReminders();
  const pending = usePendingActions(async () => { await resource.refresh(); }, 'chores');
  const moneyPending = usePendingActions(async () => {}, 'money');
  const [form, setForm] = useState<'manual' | 'ai-chores' | 'receipt' | 'reminders' | null>(null);
  const [selected, setSelected] = useState<string>();
  const [day, setDay] = useState(localDate());
  if (!session) return null;
  const chores = resource.data?.chores ?? [];
  const active = chores.filter(c => !c.completed);
  const mine = active.filter(c => c.assignedMemberIds.includes(session.member.id) || !c.assignedMemberIds.length);
  const due = mine.filter(c => day === localDate() ? !c.dueDate || c.dueDate <= day : c.dueDate === day);
  const completed = chores.filter(c => c.completed).length;
  const selectedChore = chores.find(c => c.id === selected);
  const refresh = async () => { await Promise.all([resource.refresh(), refreshMembers()]); };
  const close = () => setForm(null);
  const error = resource.error || membersError || pending.error || moneyPending.error;
  return <Screen tabs refreshing={resource.loading} onRefresh={() => { void refresh(); }}>
    <Header title={`Hi, ${session.member.displayName.split(' ')[0]}`} apartment={session.apartment.name}
      right={<View style={[styles.row,{gap:8}]}><IconButton icon="calendar" label="Open calendar" onPress={() => router.navigate('/(tabs)/events')} /><IconButton icon="bell" label="Reminder settings" onPress={() => setForm('reminders')} /></View>} />
    <Text style={styles.muted}>{new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</Text>
    {notice ? <Text style={styles.notice}>{notice}</Text> : null}
    {error ? <View style={styles.card}><Text style={styles.error} accessibilityRole="alert">{error}</Text><Button title="Retry" secondary onPress={() => { void refresh(); }} /></View> : null}
    {pending.entries.length || moneyPending.entries.length ? <View style={styles.card}><Text style={styles.label}>Unfinished save</Text><Button title="Review saved entry" secondary onPress={() => router.navigate(pending.entries.length ? '/(tabs)/chores' : '/(tabs)/money')} /></View> : null}
    <View style={{ borderRadius: 26, backgroundColor: colors.ink, padding: 22, gap: 18 }}>
      <View style={styles.row}><View style={styles.fill}><Text style={{ color: '#C2CCED', fontSize: 13 }}>Your open chores</Text><Text style={{ fontSize: 44, fontWeight: '800', color: 'white', marginTop: 5 }}>{resource.data ? mine.length : '—'}</Text></View>
        <View style={{ width: 64, height: 64, borderRadius: 22, backgroundColor: '#2D3D63', alignItems: 'center', justifyContent: 'center' }}><Icon name="chores" size={32} color="#CED7FF" /></View>
      </View>
      <Progress value={completed} total={chores.length || 1} label="Household progress" />
      <Text style={{ color: '#C2CCED', fontSize: 12 }}>{completed} of {chores.length} household chores complete</Text>
    </View>
    <Text style={styles.section}>Quick actions</Text>
    <View style={{ gap: 10 }}>
      <View style={[styles.row, { gap: 10 }]}>
        <QuickAction title="Add chores" icon="plus" tint={colors.lime} disabled={!members.length || !!pending.entries.length} onPress={() => setForm('manual')} />
        <QuickAction title="Smart receipt" icon="receipt" tint={colors.lilac} disabled={!members.length || !!moneyPending.entries.length} onPress={() => setForm('receipt')} />
      </View>
      <View style={[styles.row, { gap: 10 }]}>
        <QuickAction title="Shared expenses" icon="money" tint={colors.peach} onPress={() => router.navigate('/(tabs)/money')} />
        <QuickAction title="Shopping list" icon="shopping" tint="#E6F4F0" onPress={() => router.navigate('/(tabs)/shopping')} />
      </View>
    </View>
    {feed?.nudges?.slice(0, 2).map(nudge => <Pressable key={nudge.id} accessibilityRole="button" accessibilityLabel={`Open reminder for ${nudge.choreTitle}`} onPress={() => setSelected(nudge.choreId)} style={[styles.card, { backgroundColor: colors.peach, gap: 6 }]}><Text style={styles.label}>{nudge.displayName} reminded you</Text><Text style={styles.body}>{nudge.choreTitle}</Text></Pressable>)}
    <View style={styles.row}><Text style={[styles.section, styles.fill]}>Your week</Text><Pressable accessibilityRole="button" accessibilityLabel="View all chores" onPress={() => router.navigate('/(tabs)/chores')} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={[styles.label, { color: colors.primary }]}>View all</Text></Pressable></View>
    <View style={[styles.row, { gap: 5 }]}>{weekDates().map(date => <Pressable key={date.key} accessibilityRole="button" accessibilityLabel={`Show your chores for ${date.day} ${date.number}`} accessibilityState={{ selected: day === date.key }} onPress={() => setDay(date.key)} style={{ flex: 1, paddingVertical: 12, borderRadius: 15, alignItems: 'center', gap: 8, backgroundColor: day === date.key ? colors.primary : 'white', borderWidth: 1, borderColor: day === date.key ? colors.primary : colors.line }}>
      <Text style={{ fontSize: 10, fontWeight: '600', color: day === date.key ? 'white' : colors.muted }}>{date.day}</Text><Text style={{ fontSize: 18, fontWeight: '700', color: day === date.key ? 'white' : colors.ink }}>{date.number}</Text><View style={{ height: 4, width: 4, borderRadius: 2, backgroundColor: mine.some(c => c.dueDate === date.key) ? day === date.key ? 'white' : colors.primary : 'transparent' }} />
    </Pressable>)}</View>
    <View style={{ gap: 11 }}>{due.length ? due.slice(0, 4).map(chore => <ChoreCard key={chore.id} chore={chore} members={members} memberId={session.member.id} onPress={() => setSelected(chore.id)} />) : resource.data ? <View style={[styles.card, styles.row]}><View style={{ padding: 11, borderRadius: 14, backgroundColor: '#E6F4F0' }}><Icon name="check" color="#2F8270" /></View><Text style={styles.label}>No chores due {day === localDate() ? 'today' : 'this day'}</Text></View> : <ActivityIndicator color={colors.primary} />}</View>
    <View style={styles.row}><Text style={[styles.section, styles.fill]}>Roommates</Text><Button title="AI plan" secondary disabled={!members.length || !!pending.entries.length} onPress={() => setForm('ai-chores')} /></View>
    <View style={styles.card}>{members.map((member, index) => <View key={member.id} style={{ gap: 13 }}>{index ? <View style={styles.rule} /> : null}<View style={styles.row}><Avatar name={member.displayName} id={member.id} size={36} /><Text style={[styles.label, styles.fill]}>{member.displayName}{member.id === session.member.id ? ' · You' : ''}</Text><Text style={styles.muted}>{active.filter(c => c.assignedMemberIds.includes(member.id)).length} chores</Text></View></View>)}{members.length === 1 ? <Button title="Invite roommates" secondary onPress={() => router.navigate('/(tabs)/apartment')} /> : null}</View>
    {resource.data?.activity.length ? <><Text style={styles.section}>Recent activity</Text><View style={styles.card}>{resource.data.activity.slice(0, 3).map((item, index) => <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={`Open ${item.choreTitle}`} onPress={() => setSelected(item.choreId)} style={{ gap: 5, paddingVertical: 5 }}>{index ? <View style={styles.rule} /> : null}<Text style={styles.label}>{item.displayName} {activityLabel(item)}</Text><Text style={styles.muted}>{item.choreTitle} · {activityTime(item.createdAt)}</Text></Pressable>)}</View></> : null}
    {form === 'manual' ? <AddChores members={members} onClose={close} onSaved={() => resource.refresh()} /> : form === 'ai-chores' ? <AiChorePlanner members={members} onManual={() => setForm('manual')} onClose={close} onSaved={() => resource.refresh()} /> : form === 'receipt' ? <ReceiptSplitForm members={members} onClose={close} onSaved={async () => {}} /> : form === 'reminders' ? <Sheet title="Reminders" onClose={close}><ReminderSettings choresOnly /></Sheet> : null}
    {selectedChore ? <ChoreDetail chore={selectedChore} members={members} onClose={() => setSelected(undefined)} onSaved={() => resource.refresh()} /> : null}
  </Screen>;
}

function QuickAction({ title, icon, tint, onPress, disabled = false }: { title: string; icon: React.ComponentProps<typeof Icon>['name']; tint: string; onPress: () => void; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.card, styles.fill, { padding: 16, gap: 12 }, disabled && styles.disabled, pressed && { borderColor: colors.primary }]}>
    <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: tint, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} size={22} /></View><Text style={styles.label}>{title}</Text>
  </Pressable>;
}
