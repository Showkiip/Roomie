import { useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { Button, colors, Empty, Field, IconButton, Progress, Screen, styles } from '../../components/ui';
import { Icon } from '../../components/icon';
import { ChoreCard } from '../../components/chore-card';
import { ChoreDetail } from '../../components/chore-detail';
import { ChoreScoreboard } from '../../components/chore-scoreboard';
import { ChoreTable } from '../../components/chore-table';
import { ChoreRoommates } from '../../components/chore-roommates';
import { AiChorePlanner } from '../../components/ai-chore-planner';
import { writeLocal } from '../../lib/draft-storage';
import { AddChores } from '../../components/chore-forms';
import { useSession } from '../../context/session';
import { useFormAction, useResource } from '../../hooks/use-resource';
import { usePendingActions } from '../../hooks/use-pending-actions';
import { useMembers } from '../../hooks/use-members';
import { Chore, ChoreFeed, localDate } from '../../lib/household';
import { canComplete, chorePlanRows } from '../../lib/chores';

export default function Chores() {
  const { session } = useSession();
  const [filter, setFilter] = useState('mine');
  const [search, setSearch] = useState('');
  const [searching, setSearching] = useState(false);
  const [adding, setAdding] = useState(false);
  const [planning, setPlanning] = useState(false);
  const [explaining, setExplaining] = useState(false);
  const [selected, setSelected] = useState<string>();
  const [completing, setCompleting] = useState<string>();
  const [savedMessage, setSavedMessage] = useState('');
  const resource = useResource<ChoreFeed>(filter === 'deleted' ? '/chores?deleted=true' : '/chores');
  const { members, error: membersError, refresh: refreshMembers } = useMembers();
  const refresh = async () => { await Promise.all([resource.refresh(), refreshMembers()]); };
  const completion = useFormAction(async () => { await resource.refresh(); });
  const pending = usePendingActions(async entry => { if (session && (entry.path === '/chores/plan' || entry.path === '/chores/batch')) await writeLocal(`roomie.draft.${session.member.id}.${entry.path === '/chores/plan' ? 'ai-chore-plan' : 'chore'}`, null); await resource.refresh(); }, 'chores');
  if (!session) return null;
  const chores = resource.data?.chores ?? [];
  const plans = chorePlanRows(chores);
  const completed = plans.filter(row => row.chore.completed).length;
  const mine = chores.filter(c => !c.completed && (c.assignedMemberIds.includes(session.member.id) || !c.assignedMemberIds.length));
  const table = filter === 'all';
  const visible = (table ? plans.map(row => row.chore) : chores).filter(c => (filter === 'deleted' ? !!c.deletedAt : !c.deletedAt && (filter === 'done' ? c.completed : filter === 'mine' ? !c.completed && (c.assignedMemberIds.includes(session.member.id) || !c.assignedMemberIds.length) : true)) && (!search || `${c.title} ${c.description} ${[...c.regularMemberIds, ...c.assignedMemberIds].map(id => members.find(m => m.id === id)?.displayName).join(' ')}`.toLowerCase().includes(search.toLowerCase())));
  const groups = filter === 'deleted' || filter === 'done' ? [{ label: filter === 'deleted' ? 'Your deleted chores' : 'Completed chores', chores: visible }] : [
    { label: 'Needs attention', chores: visible.filter(c => !c.completed && c.dueDate && c.dueDate < localDate()) },
    { label: 'Due today', chores: visible.filter(c => !c.completed && c.dueDate === localDate()) },
    { label: 'Coming up', chores: visible.filter(c => !c.completed && c.dueDate && c.dueDate > localDate()) },
    { label: 'Anytime', chores: visible.filter(c => !c.completed && !c.dueDate) },
    { label: 'Completed turns', chores: visible.filter(c => c.completed) },
  ];
  const selectedChore = chores.find(c => c.id === selected);
  const complete = async (chore: Chore) => {
    if (completion.busy) return;
    setCompleting(chore.id); setSavedMessage('');
    const saved = await completion.submit(`/chores/${chore.id}`, { completed: true, expectedVersion: chore.version }, 'PATCH');
    if (saved) setSavedMessage(`${chore.title} marked done.${chore.repeat?.active ? ' Your next turn stays on schedule.' : ''}`);
    setCompleting(undefined);
  };
  return <Screen tabs refreshing={resource.loading} onRefresh={() => { void refresh(); }} contentStyle={{ gap: 19 }}>
    <View style={styles.row}><View style={styles.fill}><Text style={styles.eyebrow}>{session.apartment.name}</Text><Text accessibilityRole="header" style={[styles.title, { fontSize: 29, marginTop: 7 }]}>Chores</Text></View><IconButton icon="refresh" label="Refresh chores" disabled={resource.loading} onPress={() => { void refresh(); }} /><IconButton icon="search" label={searching ? 'Hide search' : 'Search chores'} onPress={() => { setSearching(!searching); setSearch(''); }} /></View>
    {filter !== 'deleted' ? <View style={[styles.card, { backgroundColor: '#EFF2FF', padding: 17 }]}><View style={styles.row}><Icon name="home" /><Text style={[styles.label, styles.fill]}>Household progress</Text><Text style={styles.label}>{resource.data ? `${completed}/${plans.length}` : '—'}</Text></View><Progress value={completed} total={plans.length || 1} label="Completed current chore turns" /><Text style={styles.muted}>{resource.data ? `${mine.length} ${mine.length === 1 ? 'chore is' : 'chores are'} waiting for you.` : 'Loading your apartment plan…'}</Text><Text style={styles.muted}>Create a plan once. Weekly rotation is selected for you.</Text></View> : <Text style={styles.notice}>Your deleted chores</Text>}
    {filter === 'deleted' ? <><Text style={styles.body}>This view contains chores you deleted. Your household chores are on the main board.</Text><Button title="Back to household chores" secondary onPress={() => { setFilter('all'); setSelected(undefined); }} /></> : <>
      <Button title="+ Add chores" disabled={!members.length || !!pending.entries.length} onPress={() => setAdding(true)} />
      {resource.data?.rosterUpdate ? <ChoreRoommates update={resource.data.rosterUpdate} chores={chores} members={members} onSaved={refresh} onAdd={() => setAdding(true)} disabled={!!pending.entries.length} /> : null}
      <Button title="Plan with AI" secondary disabled={!members.length || !!pending.entries.length} onPress={() => setPlanning(true)} />
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: explaining }} onPress={() => setExplaining(!explaining)} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ color: colors.primary, fontWeight: '700' }}>{explaining ? 'Hide rotation help' : 'How recurring assignment works'}</Text></Pressable>
      {explaining ? <View style={styles.card}><Text style={styles.label}>Set up once, rotate by date</Text><Text style={styles.body}>Add chores → choose roommates → Rotate fairly → Balance automatically → choose Daily, Weekly, Every 2 weeks or Monthly → Save plan.</Text><Text style={styles.muted}>Each scheduled recurrence goes to the next selected roommate. The next turn appears when its date arrives and the app syncs. Marking a turn done or refreshing does not bring that date forward.</Text><Text style={styles.muted}>When someone joins later, review New roommates joined. Current chores stay assigned and future turns use your reviewed participants.</Text></View> : null}
    </>}
    {filter !== 'deleted' ? <><View style={[styles.row, { gap: 7 }]}>{[['all', 'Household'], ['mine', 'My chores'], ['done', 'Done']].map(([value, label]) => <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: filter === value }} onPress={() => setFilter(value)} style={[styles.chip, { flex: 1, alignItems: 'center', paddingHorizontal: 7 }, filter === value && { backgroundColor: colors.green, borderColor: colors.green }]}><Text style={[styles.chipText, filter === value && { color: 'white' }]}>{label}</Text></Pressable>)}</View><Pressable accessibilityRole="button" onPress={() => setFilter(filter === 'turns' ? 'all' : 'turns')} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ color: colors.primary, fontWeight: '700' }}>{filter === 'turns' ? '‹ Chore overview' : 'Turn history ›'}</Text></Pressable></> : null}
    {searching ? <Field label="Search chores or roommates" placeholder="Kitchen, bathroom, Alex…" value={search} onChangeText={setSearch} /> : null}
    {resource.error || membersError || pending.error ? <View style={styles.card}><Text style={styles.error} accessibilityRole="alert">{resource.error || membersError || pending.error}</Text><Button title="Refresh chores" secondary onPress={() => { void resource.refresh(); }} /></View> : null}
    {pending.entries.length ? <View style={styles.card}><Text style={styles.section}>Confirm an unfinished save</Text><Text style={styles.muted}>These requests can be retried safely without adding them twice.</Text>{pending.entries.map(entry => <Button key={entry.id} title={`Confirm ${entry.label.toLowerCase()}`} loading={pending.busy === entry.id} disabled={!!pending.busy} onPress={() => { void pending.retry(entry); }} />)}</View> : null}
    {savedMessage ? <Text style={styles.notice} accessibilityLiveRegion="polite">{savedMessage}</Text> : null}
    {completion.error ? <View style={styles.card}><Text style={styles.error} accessibilityRole="alert">{completion.error}</Text><Button title="Refresh chores" secondary onPress={() => { void refresh(); }} /></View> : null}
    {!resource.data && resource.loading ? <ActivityIndicator color={colors.green} /> : null}
    {table && visible.length ? <ChoreTable chores={chores.filter(c => visible.some(row => (row.repeat?.id ?? row.id) === (c.repeat?.id ?? c.id)))} members={members} onOpen={setSelected} /> : null}
    {!table ? groups.filter(group => group.chores.length).map(group => <View key={group.label} style={{ gap: 11 }}><View style={styles.row}><Text style={[styles.section, styles.fill]}>{group.label}</Text><Text style={styles.muted}>{group.chores.length}</Text></View>{group.chores.map(chore => <ChoreCard key={chore.id} chore={chore} members={members} memberId={session.member.id} onPress={() => setSelected(chore.id)} onComplete={!chore.completed && canComplete(chore, session.member.id) ? () => { void complete(chore); } : undefined} busy={completion.busy && completing === chore.id} disabled={completion.busy || !!pending.entries.length} />)}</View>) : null}
    {resource.data && !visible.length ? <View style={styles.card}><Empty icon={filter === 'done' ? 'check' : filter === 'deleted' ? 'restore' : 'chores'} title={search ? 'No matching chores' : filter === 'deleted' ? 'No deleted chores' : filter === 'done' ? 'No completed chores' : !chores.length ? 'No chores yet' : filter === 'mine' ? 'You’re all caught up' : chores.length ? 'All chores are done' : 'No chores yet'} body={search ? 'Try a different chore or roommate name.' : filter === 'deleted' ? 'Chores you delete can be restored here.' : filter === 'done' ? 'Mark a chore done to share the update with your roommates.' : !chores.length ? 'Add your first chores, choose roommates and save a recurring plan.' : filter === 'mine' ? 'There are no pending chores assigned to you. Open Household to see everyone’s next scheduled turn.' : chores.length ? 'Your completed chores are in Done. Add another whenever you need one.' : 'Start with the kitchen, bathroom, or taking out the trash.'} /></View> : null}
    {filter !== 'deleted' ? <><ChoreScoreboard /><Button title="Recently deleted chores" secondary onPress={() => { setFilter('deleted'); setSelected(undefined); }} /></> : null}

    {planning ? <AiChorePlanner members={members} onManual={() => { setPlanning(false); setAdding(true); }} onClose={() => setPlanning(false)} onSaved={() => resource.refresh()} /> : null}
    {adding ? <AddChores members={members} onClose={() => setAdding(false)} onSaved={() => resource.refresh()} /> : null}
    {selectedChore ? <ChoreDetail chore={selectedChore} members={members} onClose={() => setSelected(undefined)} onSaved={() => resource.refresh()} /> : null}
  </Screen>;
}
