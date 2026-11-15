import { useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Button, colors, Empty, Field, IconButton, Screen, styles } from '../../components/ui';
import { ChoreCard } from '../../components/chore-card';
import { ChoreDetail } from '../../components/chore-detail';
import { ChoreScoreboard } from '../../components/chore-scoreboard';
import { UpcomingChores } from '../../components/upcoming-chores';
import { ChoreTable } from '../../components/chore-table';
import { ChoreRoommates } from '../../components/chore-roommates';
import { AiChorePlanner } from '../../components/ai-chore-planner';
import { writeLocal } from '../../lib/draft-storage';
import { AddChores, EditChore } from '../../components/chore-forms';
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
  const [options, setOptions] = useState(false);
  const [selected, setSelected] = useState<string>();
  const [editing, setEditing] = useState<string>();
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
  const editingChore = chores.find(c => c.id === editing);
  const complete = async (chore: Chore) => {
    if (completion.busy) return;
    setCompleting(chore.id); setSavedMessage('');
    const saved = await completion.submit(`/chores/${chore.id}`, { completed: true, expectedVersion: chore.version }, 'PATCH');
    if (saved) setSavedMessage(`${chore.title} done.`);
    setCompleting(undefined);
  };
  return <Screen tabs refreshing={resource.loading} onRefresh={() => { void refresh(); }} contentStyle={{ gap: 19 }}>
    <View style={styles.row}><View style={styles.fill}><Text style={styles.eyebrow}>{session.apartment.name}</Text><Text accessibilityRole="header" style={[styles.title, { fontSize: 29, marginTop: 7 }]}>Chores</Text></View><IconButton icon="refresh" label="Refresh chores" disabled={resource.loading} onPress={() => { void refresh(); }} /><IconButton icon="search" label={searching ? 'Hide search' : 'Search chores'} onPress={() => { setSearching(!searching); setSearch(''); }} /></View>
    <Button title="Open calendar" secondary onPress={() => router.push('/calendar')} />
    {filter === 'deleted' ? <Button title="Back to chores" secondary onPress={() => { setFilter('mine'); setSelected(undefined); }} /> : <>
      <Button title="Add chores" disabled={!members.length || !!pending.entries.length} onPress={() => setAdding(true)} />
      <Text style={styles.muted}>{table ? `${visible.length} assigned chores` : filter === 'done' ? `${visible.length} completed turns` : `${mine.length} to do`}</Text>
    </>}
    {filter !== 'deleted' ? <><View style={[styles.row, { gap: 7 }]}>{[['all', 'All chores'], ['mine', 'My chores'], ['done', 'Done']].map(([value, label]) => <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: filter === value }} onPress={() => setFilter(value)} style={[styles.chip, { flex: 1, alignItems: 'center', paddingHorizontal: 7 }, filter === value && { backgroundColor: colors.green, borderColor: colors.green }]}><Text style={[styles.chipText, filter === value && { color: 'white' }]}>{label}</Text></Pressable>)}</View></> : null}
    {searching ? <Field label="Search chores or roommates" placeholder="Kitchen, bathroom, Alex…" value={search} onChangeText={setSearch} /> : null}
    {resource.error || membersError || pending.error ? <View style={styles.card}><Text style={styles.error} accessibilityRole="alert">{resource.error || membersError || pending.error}</Text><Button title="Refresh chores" secondary onPress={() => { void resource.refresh(); }} /></View> : null}
    {pending.entries.length ? <View style={styles.card}><Text style={styles.section}>Finish saved changes</Text>{pending.entries.map(entry => <Button key={entry.id} title={`Confirm ${entry.label.toLowerCase()}`} loading={pending.busy === entry.id} disabled={!!pending.busy} onPress={() => { void pending.retry(entry); }} />)}</View> : null}
    {savedMessage ? <Text style={styles.notice} accessibilityLiveRegion="polite">{savedMessage}</Text> : null}
    {completion.error ? <View style={styles.card}><Text style={styles.error} accessibilityRole="alert">{completion.error}</Text><Button title="Refresh chores" secondary onPress={() => { void refresh(); }} /></View> : null}
    {!resource.data && resource.loading ? <ActivityIndicator color={colors.green} /> : null}
    {table && visible.length ? <ChoreTable chores={chores.filter(c => visible.some(row => (row.repeat?.id ?? row.id) === (c.repeat?.id ?? c.id)))} members={members} memberId={session.member.id} onOpen={setSelected} onEdit={setEditing} disabled={!!pending.entries.length} /> : null}
    {!table ? groups.filter(group => group.chores.length).map(group => <View key={group.label} style={{ gap: 11 }}><View style={styles.row}><Text style={[styles.section, styles.fill]}>{group.label}</Text><Text style={styles.muted}>{group.chores.length}</Text></View>{group.chores.map(chore => <ChoreCard key={chore.id} chore={chore} members={members} memberId={session.member.id} onPress={() => setSelected(chore.id)} onComplete={!chore.completed && canComplete(chore, session.member.id) ? () => { void complete(chore); } : undefined} busy={completion.busy && completing === chore.id} disabled={completion.busy || !!pending.entries.length} />)}</View>) : null}
    {resource.data && !visible.length ? <View style={styles.card}><Empty icon="chores" title={search ? 'No matches' : filter === 'deleted' ? 'No deleted chores' : filter === 'done' ? 'Nothing completed yet' : !chores.length ? 'No chores yet' : 'All caught up'} /></View> : null}
    {filter === 'all' || filter === 'mine' ? <UpcomingChores turns={(resource.data?.upcoming ?? []).filter(turn => (!search || turn.title.toLowerCase().includes(search.toLowerCase())) && (filter === 'all' || turn.assignedMemberIds.includes(session.member.id) || chores.some(chore => chore.repeat?.id === turn.seriesId && (chore.createdBy === session.member.id || chore.regularMemberIds.includes(session.member.id)))))} members={members} selfId={session.member.id} /> : null}
    {filter !== 'deleted' ? <>
      {resource.data?.rosterUpdate ? <ChoreRoommates update={resource.data.rosterUpdate} chores={chores} members={members} onSaved={refresh} onAdd={() => setAdding(true)} disabled={!!pending.entries.length} /> : null}
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: options }} onPress={() => setOptions(!options)} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={styles.label}>{options ? 'Fewer options' : 'More options'}</Text></Pressable>
      {options ? <>
        <Button title="Turn history" secondary onPress={() => setFilter('turns')} />
        <Button title="Recently deleted" secondary onPress={() => { setFilter('deleted'); setSelected(undefined); }} />
        <Button title="AI chore planner" secondary disabled={!members.length || !!pending.entries.length} onPress={() => setPlanning(true)} />
        <ChoreScoreboard />
      </> : null}
    </> : null}

    {planning ? <AiChorePlanner members={members} onManual={() => { setPlanning(false); setAdding(true); }} onClose={() => setPlanning(false)} onSaved={() => resource.refresh()} /> : null}
    {adding ? <AddChores members={members} onClose={() => setAdding(false)} onSaved={() => resource.refresh()} /> : null}
    {editingChore ? <EditChore chore={editingChore} members={members} onClose={() => setEditing(undefined)} onSaved={refresh} /> : null}
    {selectedChore ? <ChoreDetail chore={selectedChore} members={members} onClose={() => setSelected(undefined)} onSaved={() => resource.refresh()} /> : null}
  </Screen>;
}
