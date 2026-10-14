import { useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { Avatar, Button, colors, Empty, Header, IconButton, Screen, styles } from '../../components/ui';
import { Icon } from '../../components/icon';
import { useSession } from '../../context/session';
import { useResource, useFormAction } from '../../hooks/use-resource';
import { AddChores, SwitchChoreTurn } from '../../components/chore-forms';
import { useMembers } from '../../hooks/use-members';
import { Chore, dueLabel, localDate } from '../../lib/household';

export default function Chores() {
  const { session } = useSession();
  const resource = useResource<{ chores: Chore[] }>('/chores');
  const { members, error: membersError } = useMembers();
  const [adding, setAdding] = useState(false);
  const [filter, setFilter] = useState('todo');
  const [removing, setRemoving] = useState<string>();
  const [feedback, setFeedback] = useState('');
  const [switching,setSwitching] = useState<Chore | null>(null);
  const action = useFormAction(() => resource.refresh());
  if (!session) return null;
  const chores = resource.data?.chores ?? [];
  const visible = chores.filter(c => filter === 'done' ? c.completed : !c.completed && (filter !== 'mine' || c.assignedMemberIds.includes(session.member.id)));
  const completed = chores.filter(c => c.completed).length;
  return <Screen tabs refreshing={resource.loading} onRefresh={() => { void resource.refresh(); }}>
    <Header title="Chores" apartment={session.apartment.name} subtitle="A happy home is a team effort." right={<IconButton icon="plus" label="Add chore" disabled={!members.length} onPress={() => setAdding(true)} />} />
    <View style={[styles.card, { backgroundColor: colors.lilac }]}><View style={styles.row}><View style={styles.fill}><Text style={styles.section}>{chores.length && completed === chores.length ? 'Look at you, all done!' : 'Little tasks. Big difference.'}</Text><Text style={styles.muted}>{resource.data ? `${completed} of ${chores.length} chores done` : 'Getting your shared chores…'}</Text></View><Icon name="chores" size={36} /></View></View>
    <View style={styles.chips}>{[['todo', 'To do'], ['mine', 'Mine'], ['done', 'Done']].map(([value, label]) => <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: filter === value }} onPress={() => setFilter(value)} style={[styles.chip, filter === value && styles.selectedChip]}><Text style={styles.chipText}>{label}</Text></Pressable>)}</View>
    {resource.error || membersError || action.error ? <Text style={styles.error} accessibilityRole="alert">{resource.error || membersError || action.error}</Text> : null}
    {feedback ? <Text style={styles.notice} accessibilityLiveRegion="polite">{feedback}</Text> : null}
    <View style={styles.card}>
      {!resource.data && resource.loading ? <ActivityIndicator color={colors.green} /> : visible.length ? visible.map((c, i) => {
        const assignees = members.filter(m => c.assignedMemberIds.includes(m.id));
        const overdue = !c.completed && !!c.dueDate && c.dueDate < localDate();
        return <View key={c.id} style={{ gap: 12 }}>{i ? <View style={styles.rule} /> : null}<View style={styles.row}>
          <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: c.completed, disabled: action.busy }} accessibilityLabel={`Complete ${c.title}`} disabled={action.busy} onPress={() => { void action.submit(`/chores/${c.id}`, { completed: !c.completed }, 'PATCH').then(saved => { if (saved) setFeedback(c.completed ? 'Chore moved back to To do.' : 'Chore done. Nice teamwork!'); }); }} style={{ width: 44, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}><View style={{ width: 27, height: 27, borderRadius: 9, borderWidth: 1.5, borderColor: colors.green, backgroundColor: c.completed ? colors.green : 'white', alignItems: 'center', justifyContent: 'center' }}>{c.completed ? <Icon name="check" color="white" size={18} /> : null}</View></Pressable>
          <View style={styles.fill}><Text style={[styles.label, { fontSize: 16 }, c.completed && { textDecorationLine: 'line-through', color: colors.muted }]}>{c.title}</Text><Text style={[styles.muted, overdue && { color: '#A14731' }]}>{overdue ? 'Overdue · ' : ''}{dueLabel(c.dueDate)} · {assignees.map(m=>m.displayName).join(' + ') || 'Anyone'}</Text>{c.assignmentReason ? <Text style={styles.muted}>Turn switched · {c.assignmentReason}</Text> : null}{c.repeat ? <Text style={styles.muted}>{c.repeat.active ? c.repeat.intervalMonths ? 'Repeats monthly' : c.repeat.intervalDays === 7 ? 'Repeats weekly' : c.repeat.intervalDays === 14 ? 'Repeats every two weeks' : 'Repeats daily' : 'Repeat stopped'}</Text> : null}</View>
          {assignees.length===1 ? <Avatar name={assignees[0].displayName} id={assignees[0].id} size={28} /> : assignees.length>1 ? <Text style={styles.muted}>{assignees.length} people</Text> : null}<Pressable accessibilityRole="button" accessibilityLabel={`Remove ${c.title}`} disabled={action.busy} onPress={() => setRemoving(c.id)} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Icon name="trash" size={18} color={colors.muted} /></Pressable>
        </View>{!c.completed ? <Pressable accessibilityRole="button" accessibilityLabel={`Switch turn for ${c.title}`} disabled={action.busy || !members.length} style={{minHeight:44,alignSelf:'flex-start',justifyContent:'center',paddingHorizontal:12,backgroundColor:colors.lime,borderRadius:18}} onPress={()=>setSwitching(c)}><Text style={styles.chipText}>Switch turn ↔</Text></Pressable> : null}{removing === c.id ? <><Text style={styles.muted}>{c.repeat ? 'Remove this occurrence only? The other turns stay in place.' : 'Remove this chore for everyone?'}</Text><View style={styles.row}><View style={styles.fill}><Button title="Keep it" secondary onPress={() => setRemoving(undefined)} /></View><View style={styles.fill}><Button title="Remove chore" loading={action.busy} onPress={() => { void action.submit(`/chores/${c.id}`, undefined, 'DELETE').then(saved => { if (saved) setRemoving(undefined); }); }} /></View></View>{c.repeat?.active && c.createdBy===session.member.id ? <Button title="Stop this repeating chore" secondary loading={action.busy} onPress={() => { void action.submit(`/chore-series/${c.repeat!.id}/stop`,{}).then(saved => { if (saved) { setRemoving(undefined); setFeedback('Repeat stopped. Current and completed chores stay in your list.'); } }); }} /> : null}</> : null}</View>;
      }) : resource.data ? <Empty icon="chores" title={filter === 'done' ? 'Good things take a little effort' : 'Nothing on the list'} body={filter === 'done' ? 'Completed chores will appear here.' : 'Add a chore, pick a roommate, and share the work.'} /> : <Text style={styles.muted}>Couldn’t load chores. Pull down to retry.</Text>}
    </View>
    <Button title="Add a chore" disabled={!members.length} onPress={() => setAdding(true)} />
    {switching ? <SwitchChoreTurn chore={switching} members={members} onClose={()=>setSwitching(null)} onSaved={async()=>{await resource.refresh();setFeedback('Turn switched. The usual schedule stays in place.');}} /> : null}
    {adding ? <AddChores members={members} onClose={() => setAdding(false)} onSaved={() => resource.refresh()} /> : null}
  </Screen>;
}
