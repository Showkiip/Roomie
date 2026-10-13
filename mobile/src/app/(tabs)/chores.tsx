import { useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { Avatar, Button, colors, Empty, Field, Header, IconButton, MemberPicker, Screen, Sheet, styles } from '../../components/ui';
import { Icon } from '../../components/icon';
import { useSession } from '../../context/session';
import { useResource, useFormAction } from '../../hooks/use-resource';
import { useDraft } from '../../hooks/use-draft';
import { DateField } from '../../components/date-field';
import { useMembers } from '../../hooks/use-members';
import { Chore, dueLabel, localDate } from '../../lib/household';
import type { Member } from '../../lib/api';

function AddChore({ members, onClose, onSaved }: { members: Member[]; onClose: () => void; onSaved: () => Promise<void> }) {
  const draft = useDraft('chore',{title:'',assignedTo:null as string | null,dueDate:'',intervalDays:0,rotationMemberIds:members.map(m => m.id)});
  const { title,assignedTo,dueDate,intervalDays,rotationMemberIds } = draft.value;
  const update = (patch: Partial<typeof draft.value>) => draft.setValue(current => ({...current,...patch}));
  const action = useFormAction(async () => { await onSaved(); await draft.clear(); onClose(); },true);
  const disabled = action.locked || !draft.ready;
  const names = rotationMemberIds.map(id => members.find(m => m.id === id)?.displayName ?? 'Roommate');
  return <Sheet title="A little task" onClose={onClose} busy={action.locked}>
    {draft.restored ? <Text style={styles.notice}>Your unfinished chore is ready to continue.</Text> : null}
    <Field label="Chore name" placeholder="e.g. Clean the kitchen" value={title} onChangeText={title => update({title})} maxLength={120} editable={!disabled} />
    <View style={styles.chips}>{['Clean kitchen','Take out bins','Vacuum living room','Clean bathroom'].map(suggestion => <Pressable key={suggestion} accessibilityRole="button" accessibilityLabel={`Use chore ${suggestion}`} disabled={disabled} style={styles.chip} onPress={() => update({title:suggestion})}><Text style={styles.chipText}>{suggestion}</Text></Pressable>)}</View>
    <Text style={styles.label}>How often?</Text>
    <View style={styles.chips}>{([[0,'Just once'],[7,'Every week'],[14,'Every two weeks'],[1,'Every day']] as const).map(([days,label]) => <Pressable key={days} accessibilityRole="button" accessibilityState={{selected:intervalDays===days}} disabled={disabled} style={[styles.chip,intervalDays===days && styles.selectedChip]} onPress={() => update({intervalDays:days,...(days && !dueDate ? {dueDate:localDate()} : {})})}><Text style={styles.chipText}>{label}</Text></Pressable>)}</View>
    {intervalDays ? <>
      <Text style={styles.label}>Take turns with</Text>
      <MemberPicker members={members} selected={rotationMemberIds} multiple disabled={disabled} onSelect={id => { if (id) update({rotationMemberIds:rotationMemberIds.includes(id) ? rotationMemberIds.filter(x => x!==id) : [...rotationMemberIds,id]}); }} />
      {rotationMemberIds.length > 1 ? <><Text style={styles.label}>Who starts?</Text><MemberPicker members={members.filter(m => rotationMemberIds.includes(m.id))} selected={rotationMemberIds.slice(0,1)} disabled={disabled} onSelect={id => { if (id) update({rotationMemberIds:[id,...rotationMemberIds.filter(x => x!==id)]}); }} /></> : null}
      <Text style={styles.notice}>{names.length ? `${names.join(' → ')}${names.length>1 ? ` → ${names[0]}` : ''}` : 'Choose at least one roommate.'}</Text>
      <Text style={styles.muted}>Turns follow the scheduled dates, even if someone finishes late. Each occurrence has its own checkbox.</Text>
    </> : <><Text style={styles.label}>Who’s taking this one?</Text><MemberPicker members={members} selected={assignedTo ? [assignedTo] : []} onSelect={assignedTo => update({assignedTo})} unassigned disabled={disabled} /></>}
    <DateField label={intervalDays ? 'First due date' : 'Due date (optional)'} value={dueDate} onChange={dueDate => update({dueDate})} required={!!intervalDays} disabled={disabled} />
    <Pressable style={styles.chip} accessibilityRole="button" disabled={disabled} onPress={() => update({dueDate:localDate()})}><Text style={styles.chipText}>Make it today</Text></Pressable>
    {action.error || draft.error ? <Text style={styles.error} accessibilityRole="alert">{action.error || draft.error}</Text> : null}
    <Button title={action.uncertain ? 'Retry the same chore' : 'Add chore'} disabled={!draft.ready || (!action.uncertain && (!title.trim() || (!!intervalDays && (!dueDate || !rotationMemberIds.length))))} loading={action.busy} onPress={() => { void action.submit('/chores',{title,assignedTo,dueDate:dueDate||null,intervalDays,rotationMemberIds}); }} />
    <Button title="Discard chore draft" secondary disabled={disabled} onPress={() => { void draft.clear().then(onClose).catch(() => action.setError('Could not clear this draft.')); }} />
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
    <Header title="Chores" apartment={session.apartment.name} subtitle="A happy home is a team effort." right={<IconButton icon="plus" label="Add chore" disabled={!members.length} onPress={() => setAdding(true)} />} />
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
          <View style={styles.fill}><Text style={[styles.label, { fontSize: 16 }, c.completed && { textDecorationLine: 'line-through', color: colors.muted }]}>{c.title}</Text><Text style={[styles.muted, overdue && { color: '#A14731' }]}>{overdue ? 'Overdue · ' : ''}{dueLabel(c.dueDate)} · {assignee?.displayName ?? 'Anyone'}</Text>{c.repeat ? <Text style={styles.muted}>{c.repeat.active ? c.repeat.intervalDays === 7 ? 'Repeats weekly' : c.repeat.intervalDays === 14 ? 'Repeats every two weeks' : 'Repeats daily' : 'Repeat stopped'}</Text> : null}</View>
          {assignee ? <Avatar name={assignee.displayName} id={assignee.id} size={28} /> : null}<Pressable accessibilityRole="button" accessibilityLabel={`Remove ${c.title}`} disabled={action.busy} onPress={() => setRemoving(c.id)} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Icon name="trash" size={18} color={colors.muted} /></Pressable>
        </View>{removing === c.id ? <><Text style={styles.muted}>{c.repeat ? 'Remove this occurrence only? The other turns stay in place.' : 'Remove this chore for everyone?'}</Text><View style={styles.row}><View style={styles.fill}><Button title="Keep it" secondary onPress={() => setRemoving(undefined)} /></View><View style={styles.fill}><Button title="Remove chore" loading={action.busy} onPress={() => { void action.submit(`/chores/${c.id}`, undefined, 'DELETE').then(saved => { if (saved) setRemoving(undefined); }); }} /></View></View>{c.repeat?.active && c.createdBy===session.member.id ? <Button title="Stop this repeating chore" secondary loading={action.busy} onPress={() => { void action.submit(`/chore-series/${c.repeat!.id}/stop`,{}).then(saved => { if (saved) { setRemoving(undefined); setFeedback('Repeat stopped. Current and completed chores stay in your list.'); } }); }} /> : null}</> : null}</View>;
      }) : resource.data ? <Empty icon="chores" title={filter === 'done' ? 'Good things take a little effort' : 'Nothing on the list'} body={filter === 'done' ? 'Completed chores will appear here.' : 'Add a chore, pick a roommate, and share the work.'} /> : <Text style={styles.muted}>Couldn’t load chores. Pull down to retry.</Text>}
    </View>
    <Button title="Add a chore" disabled={!members.length} onPress={() => setAdding(true)} />
    {adding ? <AddChore members={members} onClose={() => setAdding(false)} onSaved={() => resource.refresh()} /> : null}
  </Screen>;
}
