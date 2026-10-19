import { useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { Button, colors, Empty, Field, IconButton, Progress, Screen, styles } from '../../components/ui';
import { Icon } from '../../components/icon';
import { ChoreCard } from '../../components/chore-card';
import { ChoreDetail } from '../../components/chore-detail';
import { ChoreScoreboard } from '../../components/chore-scoreboard';
import { ChoreTable } from '../../components/chore-table';
import { AiChorePlanner } from '../../components/ai-chore-planner';
import { writeLocal } from '../../lib/draft-storage';
import { AddChores } from '../../components/chore-forms';
import { useSession } from '../../context/session';
import { useResource } from '../../hooks/use-resource';
import { usePendingActions } from '../../hooks/use-pending-actions';
import { useMembers } from '../../hooks/use-members';
import { ChoreFeed, localDate } from '../../lib/household';
import { chorePlanRows } from '../../lib/chores';

export default function Chores() {
  const { session } = useSession();
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [searching, setSearching] = useState(false);
  const [adding, setAdding] = useState(false);
  const [planning, setPlanning] = useState(false);
  const [selected, setSelected] = useState<string>();
  const resource = useResource<ChoreFeed>(filter === 'deleted' ? '/chores?deleted=true' : '/chores');
  const { members, error: membersError } = useMembers();
  const pending = usePendingActions(async entry => { if (session && (entry.path === '/chores/plan' || entry.path === '/chores/batch')) await writeLocal(`roomie.draft.${session.member.id}.${entry.path === '/chores/plan' ? 'ai-chore-plan' : 'chore'}`, null); await resource.refresh(); }, 'chores');
  if (!session) return null;
  const chores = resource.data?.chores ?? [];
  const completed = chores.filter(c => c.completed).length;
  const mine = chores.filter(c => !c.completed && (c.assignedMemberIds.includes(session.member.id) || !c.assignedMemberIds.length));
  const table = filter === 'all' || filter === 'mine';
  const visible = (table ? chorePlanRows(chores).map(row => row.chore) : chores).filter(c => (filter === 'deleted' ? !!c.deletedAt : !c.deletedAt && (filter === 'done' ? c.completed : !table || filter !== 'mine' || c.regularMemberIds.includes(session.member.id) || c.assignedMemberIds.includes(session.member.id) || !c.assignedMemberIds.length)) && (!search || `${c.title} ${c.description} ${[...c.regularMemberIds, ...c.assignedMemberIds].map(id => members.find(m => m.id === id)?.displayName).join(' ')}`.toLowerCase().includes(search.toLowerCase())));
  const groups = filter === 'deleted' || filter === 'done' ? [{ label: filter === 'deleted' ? 'Your deleted chores' : 'Completed chores', chores: visible }] : [
    { label: 'Needs attention', chores: visible.filter(c => c.dueDate && c.dueDate < localDate()) },
    { label: 'Due today', chores: visible.filter(c => c.dueDate === localDate()) },
    { label: 'Coming up', chores: visible.filter(c => c.dueDate && c.dueDate > localDate()) },
    { label: 'Anytime', chores: visible.filter(c => !c.dueDate) },
  ];
  const selectedChore = chores.find(c => c.id === selected);
  return <Screen tabs refreshing={resource.loading} onRefresh={() => { void resource.refresh(); }} contentStyle={{ gap: 19 }}>
    <View style={styles.row}><View style={styles.fill}><Text style={styles.eyebrow}>{session.apartment.name}</Text><Text accessibilityRole="header" style={[styles.title, { fontSize: 29, marginTop: 7 }]}>Our chore plan</Text><Text style={[styles.muted, { marginTop: 5 }]}>Share the jobs. Take turns fairly.</Text></View><IconButton icon="search" label={searching ? 'Hide search' : 'Search chores'} onPress={() => { setSearching(!searching); setSearch(''); }} /></View>
    {filter !== 'deleted' ? <View style={[styles.card, { backgroundColor: '#EFF2FF', padding: 17 }]}><View style={styles.row}><Icon name="home" /><Text style={[styles.label, styles.fill]}>A home you care for together</Text><Text style={styles.label}>{resource.data ? `${completed}/${chores.length}` : '—'}</Text></View><Progress value={completed} total={chores.length || 1} label="Completed apartment chores" /><Text style={styles.muted}>{resource.data ? `${mine.length} ${mine.length === 1 ? 'chore is' : 'chores are'} waiting for you.` : 'Loading your apartment plan…'}</Text></View> : <Text style={styles.notice}>Only chores you created appear here. Restore any of them with their original history.</Text>}
    <View style={styles.row}><View style={styles.fill}><Button title="+ Add chores" disabled={!members.length || !!pending.entries.length} onPress={() => setAdding(true)} /></View><IconButton icon={filter === 'deleted' ? 'back' : 'restore'} label={filter === 'deleted' ? 'Back to chore board' : 'Recently deleted chores'} onPress={() => { setFilter(filter === 'deleted' ? 'all' : 'deleted'); setSelected(undefined); }} /></View>
    <Button title="✦ Suggest a chore plan with AI" secondary disabled={!members.length || !!pending.entries.length} onPress={() => setPlanning(true)} />
    {filter !== 'deleted' ? <><View style={[styles.row, { gap: 7 }]}>{[['all', 'Household'], ['mine', 'My chores'], ['done', 'Done']].map(([value, label]) => <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: filter === value }} onPress={() => setFilter(value)} style={[styles.chip, { flex: 1, alignItems: 'center', paddingHorizontal: 7 }, filter === value && { backgroundColor: colors.green, borderColor: colors.green }]}><Text style={[styles.chipText, filter === value && { color: 'white' }]}>{label}</Text></Pressable>)}</View><Pressable accessibilityRole="button" onPress={() => setFilter(filter === 'turns' ? 'all' : 'turns')} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ color: colors.primary, fontWeight: '700' }}>{filter === 'turns' ? '‹ Back to household table' : 'View every turn & unfinished history ›'}</Text></Pressable></> : null}
    {searching ? <Field label="Search chores or roommates" placeholder="Kitchen, bathroom, Alex…" value={search} onChangeText={setSearch} /> : null}
    {resource.error || membersError || pending.error ? <View style={styles.card}><Text style={styles.error} accessibilityRole="alert">{resource.error || membersError || pending.error}</Text><Button title="Refresh chores" secondary onPress={() => { void resource.refresh(); }} /></View> : null}
    {pending.entries.length ? <View style={styles.card}><Text style={styles.section}>Confirm an unfinished save</Text><Text style={styles.muted}>These requests can be retried safely without adding them twice.</Text>{pending.entries.map(entry => <Button key={entry.id} title={`Confirm ${entry.label.toLowerCase()}`} loading={pending.busy === entry.id} disabled={!!pending.busy} onPress={() => { void pending.retry(entry); }} />)}</View> : null}
    {!resource.data && resource.loading ? <ActivityIndicator color={colors.green} /> : null}
    {table && visible.length ? <ChoreTable chores={chores.filter(c => visible.some(row => (row.repeat?.id ?? row.id) === (c.repeat?.id ?? c.id)))} members={members} onOpen={setSelected} /> : null}
    {!table ? groups.filter(group => group.chores.length).map(group => <View key={group.label} style={{ gap: 11 }}><View style={styles.row}><Text style={[styles.section, styles.fill]}>{group.label}</Text><Text style={styles.muted}>{group.chores.length}</Text></View>{group.chores.map(chore => <ChoreCard key={chore.id} chore={chore} members={members} memberId={session.member.id} onPress={() => setSelected(chore.id)} />)}</View>) : null}
    {resource.data && !visible.length ? <View style={styles.card}><Empty icon={filter === 'done' ? 'check' : filter === 'deleted' ? 'restore' : 'chores'} title={search ? 'No matching chores' : filter === 'deleted' ? 'No deleted chores' : filter === 'done' ? 'Your teamwork will show here' : filter === 'mine' ? 'You’re all caught up' : chores.length ? 'All chores are done' : 'Make your first chore plan'} body={search ? 'Try a different chore or roommate name.' : filter === 'deleted' ? 'Chores you delete can be restored here.' : filter === 'done' ? 'Mark a chore done to share the update with your roommates.' : filter === 'mine' ? 'There are no pending chores assigned to you.' : chores.length ? 'Your completed chores are in Done. Add another whenever you need one.' : 'Start with the kitchen, bathroom, or taking out the trash.'} /></View> : null}
    {filter !== 'deleted' ? <ChoreScoreboard /> : null}
    <Text style={[styles.muted, { textAlign: 'center' }]}>Open a chore to mark it done, leave a comment, or send a gentle reminder.</Text>
    {planning ? <AiChorePlanner members={members} onManual={() => { setPlanning(false); setAdding(true); }} onClose={() => setPlanning(false)} onSaved={() => resource.refresh()} /> : null}
    {adding ? <AddChores members={members} onClose={() => setAdding(false)} onSaved={() => resource.refresh()} /> : null}
    {selectedChore ? <ChoreDetail chore={selectedChore} members={members} onClose={() => setSelected(undefined)} onSaved={() => resource.refresh()} /> : null}
  </Screen>;
}
