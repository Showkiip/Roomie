import { useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { Avatar, Button, colors, Empty, Field, Header, IconButton, MemberPicker, Screen, Sheet, styles } from '../../components/ui';
import { Icon } from '../../components/icon';
import { useSession } from '../../context/session';
import { useResource, useFormAction } from '../../hooks/use-resource';
import { useMembers } from '../../hooks/use-members';
import { Chore, dueLabel, localDate } from '../../lib/household';
import type { Member } from '../../lib/api';

function AddChore({ members, onClose, onSaved }: { members: Member[]; onClose: () => void; onSaved: () => Promise<void> }) {
  const [title, setTitle] = useState('');
  const [assignedTo, setAssignedTo] = useState<string | null>(null);
  const [dueDate, setDueDate] = useState('');
  const action = useFormAction(async () => { await onSaved(); onClose(); });
  return <Sheet title="A little task" onClose={onClose} busy={action.busy}>
    <Field label="Chore name" placeholder="e.g. Clean the kitchen" value={title} onChangeText={setTitle} maxLength={120} editable={!action.busy} />
    <Text style={styles.label}>Who’s taking this one?</Text><MemberPicker members={members} selected={assignedTo ? [assignedTo] : []} onSelect={setAssignedTo} unassigned disabled={action.busy} />
    <Field label="Due date (optional)" placeholder="YYYY-MM-DD" value={dueDate} onChangeText={setDueDate} maxLength={10} editable={!action.busy} />
    <Pressable style={styles.chip} accessibilityRole="button" disabled={action.busy} onPress={() => setDueDate(localDate())}><Text style={styles.chipText}>Make it today</Text></Pressable>
    {action.error ? <Text style={styles.error} accessibilityRole="alert">{action.error}</Text> : null}
    <Button title="Add chore" disabled={!title.trim()} loading={action.busy} onPress={() => { void action.submit('/chores', { title, assignedTo, dueDate: dueDate || null }); }} />
  </Sheet>;
}

export default function Chores() {
  const { session } = useSession();
  const resource = useResource<{ chores: Chore[] }>('/chores');
  const { members, error: membersError } = useMembers();
  const [adding, setAdding] = useState(false);
  const [filter, setFilter] = useState('todo');
  const [removing, setRemoving] = useState<string>();
  const [feedback, setFeedback] = useState('');
  const action = useFormAction(() => resource.refresh());
  if (!session) return null;
  const chores = resource.data?.chores ?? [];
  const visible = chores.filter(c => filter === 'done' ? c.completed : !c.completed && (filter !== 'mine' || c.assignedTo === session.member.id));
  const completed = chores.filter(c => c.completed).length;
  return <Screen tabs refreshing={resource.loading} onRefresh={() => { void resource.refresh(); }}>
    <Header title="Chores" apartment={session.apartment.name} subtitle="A happy home is a team effort." right={<IconButton icon="plus" label="Add chore" onPress={() => setAdding(true)} />} />
    <View style={[styles.card, { backgroundColor: colors.lilac }]}><View style={styles.row}><View style={styles.fill}><Text style={styles.section}>{chores.length && completed === chores.length ? 'Look at you, all done!' : 'Little tasks. Big difference.'}</Text><Text style={styles.muted}>{resource.data ? `${completed} of ${chores.length} chores done` : 'Getting your shared chores…'}</Text></View><Icon name="chores" size={36} /></View></View>
    <View style={styles.chips}>{[['todo', 'To do'], ['mine', 'Mine'], ['done', 'Done']].map(([value, label]) => <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: filter === value }} onPress={() => setFilter(value)} style={[styles.chip, filter === value && styles.selectedChip]}><Text style={styles.chipText}>{label}</Text></Pressable>)}</View>
    {resource.error || membersError || action.error ? <Text style={styles.error} accessibilityRole="alert">{resource.error || membersError || action.error}</Text> : null}
    {feedback ? <Text style={styles.notice} accessibilityLiveRegion="polite">{feedback}</Text> : null}
    <View style={styles.card}>
      {!resource.data && resource.loading ? <ActivityIndicator color={colors.green} /> : visible.length ? visible.map((c, i) => {
        const assignee = members.find(m => m.id === c.assignedTo);
        const overdue = !c.completed && !!c.dueDate && c.dueDate < localDate();
        return <View key={c.id} style={{ gap: 12 }}>{i ? <View style={styles.rule} /> : null}<View style={styles.row}>
          <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: c.completed, disabled: action.busy }} accessibilityLabel={`Complete ${c.title}`} disabled={action.busy} onPress={() => { void action.submit(`/chores/${c.id}`, { completed: !c.completed }, 'PATCH').then(saved => { if (saved) setFeedback(c.completed ? 'Chore moved back to To do.' : 'Chore done. Nice teamwork!'); }); }} style={{ width: 44, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}><View style={{ width: 27, height: 27, borderRadius: 9, borderWidth: 1.5, borderColor: colors.green, backgroundColor: c.completed ? colors.green : 'white', alignItems: 'center', justifyContent: 'center' }}>{c.completed ? <Icon name="check" color="white" size={18} /> : null}</View></Pressable>
          <View style={styles.fill}><Text style={[styles.label, { fontSize: 16 }, c.completed && { textDecorationLine: 'line-through', color: colors.muted }]}>{c.title}</Text><Text style={[styles.muted, overdue && { color: '#A14731' }]}>{overdue ? 'Overdue · ' : ''}{dueLabel(c.dueDate)} · {assignee?.displayName ?? 'Anyone'}</Text></View>
          {assignee ? <Avatar name={assignee.displayName} id={assignee.id} size={28} /> : null}<Pressable accessibilityRole="button" accessibilityLabel={`Remove ${c.title}`} disabled={action.busy} onPress={() => setRemoving(c.id)} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Icon name="trash" size={18} color={colors.muted} /></Pressable>
        </View>{removing === c.id ? <><Text style={styles.muted}>Remove this chore for everyone?</Text><View style={styles.row}><View style={styles.fill}><Button title="Keep it" secondary onPress={() => setRemoving(undefined)} /></View><View style={styles.fill}><Button title="Remove chore" loading={action.busy} onPress={() => { void action.submit(`/chores/${c.id}`, undefined, 'DELETE').then(saved => { if (saved) setRemoving(undefined); }); }} /></View></View></> : null}</View>;
      }) : resource.data ? <Empty icon="chores" title={filter === 'done' ? 'Good things take a little effort' : 'Nothing on the list'} body={filter === 'done' ? 'Completed chores will appear here.' : 'Add a chore, pick a roommate, and share the work.'} /> : <Text style={styles.muted}>Couldn’t load chores. Pull down to retry.</Text>}
    </View>
    <Button title="Add a chore" onPress={() => setAdding(true)} />
    {adding ? <AddChore members={members} onClose={() => setAdding(false)} onSaved={() => resource.refresh()} /> : null}
  </Screen>;
}
