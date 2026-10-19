import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Avatar, Button, colors, Field, MemberPicker, Sheet, styles } from './ui';
import { Icon } from './icon';
import { DateField } from './date-field';
import { useDraft } from '../hooks/use-draft';
import { useFormAction } from '../hooks/use-resource';
import { ChoreDistribution, useChoreDistribution } from '../hooks/use-chore-distribution';
import { useSession } from '../context/session';
import type { Member } from '../lib/api';
import { Chore, dueLabel, localDate } from '../lib/household';
import { choreTemplates, orderForChoreTurn } from '../lib/chores';

type Props = { members: Member[]; onClose: () => void; onSaved: () => Promise<void> };

export function RoommateOrder({ids,members,disabled,onChange}:{ids:string[];members:Member[];disabled:boolean;onChange:(ids:string[])=>void}){
  function move(index:number,delta:number){const next=[...ids];[next[index],next[index+delta]]=[next[index+delta],next[index]];onChange(next);}
  return <View style={styles.card}><Text style={styles.label}>Roommate order</Text>{ids.map((id,index)=><View key={id} style={styles.row}><Text style={[styles.body,styles.fill]}>{index+1}. {members.find(m=>m.id===id)?.displayName??'Roommate'}</Text>{[-1,1].map(delta=><Pressable key={delta} accessibilityRole="button" accessibilityLabel={`Move ${members.find(m=>m.id===id)?.displayName??'roommate'} ${delta<0?'up':'down'}`} disabled={disabled || index+delta<0 || index+delta>=ids.length} onPress={()=>move(index,delta)} style={[styles.chip,{opacity:disabled || index+delta<0 || index+delta>=ids.length?0.4:1}]}><Text style={styles.chipText}>{delta<0?'↑':'↓'}</Text></Pressable>)}</View>)}</View>;
}
function EffortPicker({value,label,disabled,onChange}:{value:number;label:string;disabled:boolean;onChange:(value:number)=>void}){
  return <View style={[styles.row,{gap:8}]}><Pressable accessibilityRole="button" accessibilityLabel={`Decrease effort for ${label}`} disabled={disabled || value<=1} onPress={()=>onChange(value-1)} style={[styles.chip,{opacity:disabled || value<=1?0.4:1}]}><Text style={styles.chipText}>−</Text></Pressable><Text style={styles.label}>{value}pt</Text><Pressable accessibilityRole="button" accessibilityLabel={`Increase effort for ${label}`} disabled={disabled || value>=10} onPress={()=>onChange(value+1)} style={[styles.chip,{opacity:disabled || value>=10?0.4:1}]}><Text style={styles.chipText}>+</Text></Pressable></View>;
}

export function AddChores({ members, onClose, onSaved }: Props) {
  const { session } = useSession();
  const [step, setStep] = useState(0);
  const [custom, setCustom] = useState(false);
  const [customizing, setCustomizing] = useState(false);
  const draft = useDraft('chore', { title: '', selectedTitles: [] as string[], description: '', dueDate: localDate(), intervalDays: 7, intervalMonths: 0, rotationMemberIds: members.map(m => m.id), assignmentMode: 'rotate' as 'rotate' | 'fixed', balanceAssignments: true, effortPoints: {} as Record<string, string> });
  const { title, selectedTitles, description, dueDate, intervalDays, intervalMonths, assignmentMode, balanceAssignments, effortPoints } = draft.value;
  // A saved plan can refer to a roommate who no longer belongs to the current list.
  const rotationMemberIds = draft.value.rotationMemberIds.filter(id => members.some(m => m.id === id));
  const update = (patch: Partial<typeof draft.value>) => draft.setValue(current => ({ ...current, ...patch }));
  const action = useFormAction(async () => { await onSaved(); await draft.clear(); onClose(); }, true);
  const disabled = action.locked || !draft.ready;
  const titles = [...new Set([...selectedTitles, ...(title.trim() ? [title.trim()] : [])])];
  const repeating = !!(intervalDays || intervalMonths);
  const chorePoints = titles.map(name => Number(effortPoints[name] ?? '1'));
  const distribution = useChoreDistribution(titles, rotationMemberIds, draft.ready && step > 0 && titles.length > 0 && rotationMemberIds.length > 0, { assignmentMode, balanceAssignments, chorePoints });
  const preview = <>
    {distribution.loading ? <Text style={styles.muted}>Balancing the household plan…</Text> : null}
    {distribution.data ? <AssignmentPreview plan={distribution.data} members={members} rotating={assignmentMode === 'rotate' && repeating} /> : null}
    {distribution.error ? <Text style={styles.error} accessibilityRole="alert">{distribution.error}</Text> : null}
    <Button title="Refresh assignments" secondary disabled={disabled} onPress={distribution.refresh} />
  </>;
  return <Sheet title="Add chores" onClose={onClose} busy={action.locked}>
    <View style={styles.row}>{['Choose chores', 'Assign people', 'Set a date'].map((label, i) => <View key={label} style={{ flex: 1, gap: 7 }}><View style={{ height: 4, borderRadius: 2, backgroundColor: i <= step ? colors.green : colors.line }} /><Text style={[styles.muted, i === step && { color: colors.green, fontWeight: '700' }]}>{i + 1}. {label}</Text></View>)}</View>
    {draft.restored ? <Text style={styles.notice}>Your unfinished plan has been saved. Pick up where you left off.</Text> : null}
    {step === 0 ? <>
      <View><Text style={styles.title}>Set up your household routine</Text><Text style={[styles.muted, { marginTop: 6 }]}>Choose chores once. Share the first turn fairly, then rotate so everyone takes a turn at each job.</Text></View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>{choreTemplates.map(choice => {
        const selected = selectedTitles.includes(choice.title);
        return <Pressable key={choice.title} accessibilityRole="checkbox" accessibilityLabel={choice.title} accessibilityState={{ checked: selected, disabled }} disabled={disabled} onPress={() => update({ selectedTitles: selected ? selectedTitles.filter(t => t !== choice.title) : [...selectedTitles, choice.title] })} style={{ width: '48%', flexGrow: 1, minHeight: 100, borderRadius: 18, padding: 15, gap: 10, borderWidth: 1.5, borderColor: selected ? colors.green : colors.line, backgroundColor: selected ? '#EFF2FF' : 'white' }}>
          <View style={[styles.row, { justifyContent: 'space-between' }]}><Icon name={choice.icon} size={24} />{selected ? <Icon name="check" size={18} /> : <Icon name="plus" size={16} color={colors.muted} />}</View><Text style={styles.label}>{choice.label}</Text>
        </Pressable>;
      })}</View>
      {custom || title ? <Field label="Your own chore" placeholder="e.g. Water the plants" value={title} onChangeText={title => update({ title })} maxLength={120} editable={!disabled} /> : <Button title="+ Add a different chore" secondary disabled={disabled} onPress={() => setCustom(true)} />}
      <Button title={`Next: assign ${titles.length === 1 ? 'this chore' : 'chores'}`} disabled={disabled || !titles.length} onPress={() => setStep(1)} />
    </> : null}
    {step === 1 ? <>
      <View><Text style={styles.title}>Share the work fairly</Text><Text style={[styles.muted, { marginTop: 6 }]}>Everyone is included to start. Untick anyone who should not be part of this plan. Existing regular chores count toward the balance.</Text></View>
      <View style={{ gap: 9 }}>{members.map(m => {
        const selected = rotationMemberIds.includes(m.id);
        return <Pressable key={m.id} accessibilityRole="checkbox" accessibilityLabel={`Assign to ${m.displayName}`} accessibilityState={{ checked: selected, disabled }} disabled={disabled} onPress={() => update({ rotationMemberIds: selected ? rotationMemberIds.filter(id => id !== m.id) : [...rotationMemberIds, m.id] })} style={[styles.card, styles.row, { padding: 14, borderColor: selected ? colors.green : colors.line, backgroundColor: selected ? '#EFF2FF' : 'white' }]}><Avatar name={m.displayName} id={m.id} /><View style={styles.fill}><Text style={styles.label}>{m.displayName}{m.id === session?.member.id ? ' (you)' : ''}</Text><Text style={styles.muted}>{selected ? 'Selected' : 'Tap to select'}</Text></View><Icon name={selected ? 'check' : 'plus'} size={20} /></Pressable>;
      })}</View>
      <Text style={styles.label}>Who does the next turn?</Text>
      <View style={styles.chips}>{([['rotate', 'Rotate fairly'], ['fixed', 'Keep same person']] as const).map(([value,label]) => <Pressable key={value} accessibilityRole="button" accessibilityState={{selected:assignmentMode===value}} disabled={disabled} style={[styles.chip,assignmentMode===value && styles.selectedChip]} onPress={()=>update({assignmentMode:value})}><Text style={styles.chipText}>{label}</Text></Pressable>)}</View>
      <Text style={styles.notice}>{assignmentMode==='rotate' ? 'Each repeat moves the chore to the next selected roommate. Everyone does the kitchen, bathroom and other jobs in turn.' : 'The first assigned person keeps this chore across repeats. You can change the plan later.'}</Text>
      <Button title={customizing?'Hide custom settings':'Customize order & effort'} secondary disabled={disabled} onPress={()=>setCustomizing(!customizing)}/>
      {customizing ? <>
      <Text style={styles.label}>First assignments</Text>
      <View style={styles.chips}>{([[true,'Balance automatically'],[false,'Use my order']] as const).map(([value,label])=><Pressable key={label} accessibilityRole="button" accessibilityState={{selected:balanceAssignments===value}} disabled={disabled} onPress={()=>update({balanceAssignments:value})} style={[styles.chip,balanceAssignments===value && styles.selectedChip]}><Text style={styles.chipText}>{label}</Text></Pressable>)}</View>
      <Text style={styles.muted}>{balanceAssignments ? 'New chores start with the lowest estimated effort load. Existing responsibilities and effort points count. The roommate order breaks ties.' : 'Chores start with the first roommate below, then the second, and so on. You control the order.'}</Text>
      <RoommateOrder ids={rotationMemberIds} members={members} disabled={disabled} onChange={rotationMemberIds=>update({rotationMemberIds})}/>
      <Text style={styles.label}>Effort points per turn</Text><Text style={styles.muted}>Give heavier jobs more points. Start with 1 for every chore, or agree weights with your roommates.</Text>
      {titles.map((name,index)=><View key={name} style={styles.row}><Text style={[styles.label,styles.fill]}>{name}</Text><EffortPicker value={chorePoints[index]} label={name} disabled={disabled} onChange={value=>update({effortPoints:{...effortPoints,[name]:String(value)}})}/></View>)}
      </> : null}
      {rotationMemberIds.length ? preview : <Text style={styles.muted}>Select at least one roommate.</Text>}
      <Button title="Next: set a date" disabled={disabled || !rotationMemberIds.length || !distribution.data} onPress={() => setStep(2)} />
    </> : null}
    {step === 2 ? <>
      <View><Text style={styles.title}>How often is it due?</Text><Text style={[styles.muted, { marginTop: 6 }]}>Weekly is selected to start. Repeating creates a fresh turn using your chosen assignment rule.</Text></View>
      <View style={styles.chips}>{([[0, 0, 'Just once'], [1, 0, 'Daily'], [7, 0, 'Weekly'], [14, 0, 'Every 2 weeks'], [0, 1, 'Monthly']] as const).map(([days, months, label]) => <Pressable key={label} accessibilityRole="button" accessibilityState={{ selected: intervalDays === days && intervalMonths === months }} disabled={disabled} style={[styles.chip, intervalDays === days && intervalMonths === months && styles.selectedChip]} onPress={() => update({ intervalDays: days, intervalMonths: months, ...((days || months) && !dueDate ? { dueDate: localDate() } : {}) })}><Text style={styles.chipText}>{label}</Text></Pressable>)}</View>
      <DateField label={repeating ? 'First due date' : 'Due date'} value={dueDate} onChange={dueDate => update({ dueDate })} required={repeating} disabled={disabled} />
      <Field label="What does done look like? (optional)" placeholder="e.g. Wipe the counters and clean the sink." multiline value={description} onChangeText={description => update({ description })} maxLength={500} editable={!disabled} />
      <View style={[styles.card, { backgroundColor: '#EFF2FF' }]}><Text style={styles.label}>Your {assignmentMode === 'rotate' ? 'rotating' : 'fixed'} plan · {dueLabel(dueDate || null)}</Text>{preview}<Text style={styles.muted}>{repeating ? intervalMonths ? 'Repeats monthly. Short months use the last available day.' : intervalDays === 1 ? 'Repeats every day.' : intervalDays === 7 ? 'Repeats every week.' : 'Repeats every two weeks.' : 'One time. Mark it done when you finish.'} {assignmentMode === 'rotate' ? 'Each repeat passes the job to the next roommate in the saved order.' : 'Assignments stay fixed until the creator changes the plan.'} Use temporary cover if someone is sick or away.</Text></View>
      <Button title={action.uncertain ? 'Confirm this same plan' : `Save plan · ${titles.length} ${titles.length === 1 ? 'chore' : 'chores'}`} loading={action.busy} disabled={!draft.ready || (!action.uncertain && (!titles.length || !rotationMemberIds.length || !distribution.data || (repeating && !dueDate)))} onPress={() => { void action.submit('/chores/batch', { titles, description, dueDate: dueDate || null, intervalDays, intervalMonths, rotationMemberIds, assignmentMode, balanceAssignments, chorePoints, autoAssign: true, distributionVersion: distribution.data?.version }); }} />
    </> : null}
    {action.error || draft.error ? <Text style={styles.error} accessibilityRole="alert">{action.error || draft.error}</Text> : null}
    {step > 0 ? <Button title="Back" secondary disabled={disabled} onPress={() => setStep(step - 1)} /> : null}
    <Button title="Discard this draft" secondary disabled={disabled} onPress={() => { void draft.clear().then(onClose).catch(() => action.setError('Could not clear this draft.')); }} />
  </Sheet>;
}

function AssignmentPreview({ plan, members, rotating }: { plan: ChoreDistribution; members: Member[]; rotating: boolean }) {
  const name = (id: string) => members.find(m => m.id === id)?.displayName ?? 'Roommate';
  return <View style={{ gap: 10 }}>
    <View style={[styles.row, { borderBottomWidth: 1, borderColor: colors.line, paddingBottom: 10 }]}><Text style={[styles.eyebrow, styles.fill]}>Chore</Text><Text style={[styles.eyebrow, styles.fill]}>{rotating ? 'First → next turn' : 'Assigned roommate'}</Text></View>
    {plan.assignments.map(item => <View key={item.title} style={[styles.row, { alignItems: 'flex-start' }]}><Text style={[styles.label, styles.fill]}>{item.title} · {item.points}pt</Text><Text style={[styles.body, styles.fill]}>{name(item.memberId)}{rotating ? ` → ${name(item.nextMemberId)}` : ''}</Text></View>)}
    <View style={styles.rule} />
    {plan.loads.map(item => <Text key={item.memberId} style={styles.muted}>{name(item.memberId)}: +{item.added} new · {item.count} responsibilities · {Number(item.points.toFixed(1))} estimated points</Text>)}
  </View>;
}

export function EditChore({ chore, members, onClose, onSaved }: Props & { chore: Chore }) {
  const regularPlan = !!chore.repeat?.active;
  const [title, setTitle] = useState(regularPlan ? chore.repeat!.title : chore.title);
  const [description, setDescription] = useState(regularPlan ? chore.repeat!.description : chore.description);
  const [dueDate, setDueDate] = useState(chore.dueDate ?? '');
  const [mode, setMode] = useState(chore.repeat?.assignmentMode ?? 'fixed');
  const [assigned, setAssigned] = useState(regularPlan ? orderForChoreTurn(chore) : chore.regularMemberIds);
  const [points,setPoints] = useState(regularPlan ? chore.repeat!.points : chore.points);
  const [expectedVersion] = useState(regularPlan ? chore.repeat!.version : chore.version);
  const action = useFormAction(async () => { await onSaved(); onClose(); });
  return <Sheet title={regularPlan ? 'Edit regular plan' : 'Edit this chore'} busy={action.busy} onClose={onClose}>
    <Field label="Chore name" value={title} onChangeText={setTitle} maxLength={120} editable={!action.busy} />
    <Field label="What does done look like? (optional)" value={description} onChangeText={setDescription} placeholder="A short checklist helps everyone." multiline maxLength={500} editable={!action.busy} />
    {regularPlan ? <><Text style={styles.label}>Assignment rule</Text><View style={styles.chips}>{([['rotate','Rotate fairly'],['fixed','Keep same person'],['together','Work together']] as const).map(([value,label])=><Pressable key={value} accessibilityRole="button" accessibilityState={{selected:mode===value}} disabled={action.busy} onPress={()=>{setMode(value);if(value==='fixed')setAssigned(ids=>ids.slice(0,1));}} style={[styles.chip,mode===value && styles.selectedChip]}><Text style={styles.chipText}>{label}</Text></Pressable>)}</View></> : null}
    <Text style={styles.label}>Participating roommates</Text><MemberPicker members={members} selected={assigned} multiple={!regularPlan || mode!=='fixed'} disabled={action.busy} onSelect={id => { if (id) setAssigned(current => regularPlan && mode==='fixed' ? [id] : current.includes(id) ? current.filter(x => x !== id) : [...current, id]); }} />
    {regularPlan && mode!=='fixed' ? <Button title="Include all roommates" secondary disabled={action.busy} onPress={()=>setAssigned(members.map(m=>m.id))}/> : null}
    {regularPlan && mode==='rotate' ? <><RoommateOrder ids={assigned} members={members} disabled={action.busy} onChange={setAssigned}/><Text style={styles.notice}>The first roommate above owns the turn due {dueLabel(chore.dueDate)}. Later turns follow this order, wrapping back to the start.</Text></> : null}
    <View style={styles.row}><Text style={[styles.label,styles.fill]}>Effort points</Text><EffortPicker value={points} label={title} disabled={action.busy || (!regularPlan && chore.completed)} onChange={setPoints}/></View>
    {regularPlan ? <Text style={styles.notice}>Updates unfinished turns from {dueLabel(chore.dueDate)} onward and future turns. Completed history and temporary cover stay. The due schedule stays the same.</Text> : chore.repeat ? <Text style={styles.notice}>This plan has stopped. These changes apply only to this turn.</Text> : <DateField label="Due date" value={dueDate} onChange={setDueDate} disabled={action.busy} />}
    {action.error ? <Text style={styles.error} accessibilityRole="alert">{action.error}</Text> : null}
    <Button title="Save changes" loading={action.busy} disabled={!title.trim() || !assigned.length} onPress={() => { void action.submit(regularPlan ? `/chore-series/${chore.repeat!.id}/plan` : `/chores/${chore.id}/details`, { title, description, dueDate: dueDate || null, assignedMemberIds: assigned, assignmentMode:mode, points, expectedVersion, ...(regularPlan?{fromChoreId:chore.id}:{}) }, 'PATCH'); }} />
  </Sheet>;
}

export function SwitchChoreTurn({chore,members,onClose,onSaved}:Props & {chore:Chore}){
  const [selected,setSelected]=useState(chore.assignedMemberIds);
  const [expectedAssignedMemberIds] = useState(chore.assignedMemberIds);
  const [reason,setReason]=useState('Roommate unavailable');
  const action=useFormAction(async()=>{await onSaved();onClose();});
  const same=JSON.stringify([...selected].sort())===JSON.stringify([...chore.assignedMemberIds].sort());
  return <Sheet title="Cover this turn" onClose={onClose} busy={action.busy}>
    <Text style={styles.section}>{chore.title}</Text><Text style={styles.muted}>Untick anyone who is unavailable and choose the roommates covering this turn.</Text>
    <MemberPicker members={members} selected={selected} multiple disabled={action.busy} onSelect={id=>{if(id)setSelected(current=>current.includes(id) ? current.filter(x=>x!==id) : [...current,id]);}} />
    <View style={styles.chips}>{['Roommate is sick', 'Roommate is away'].map(value => <Pressable key={value} accessibilityRole="button" disabled={action.busy} onPress={() => setReason(value)} style={[styles.chip, reason === value && styles.selectedChip]}><Text style={styles.chipText}>{value}</Text></Pressable>)}</View>
    <Button title="Return to regular roommate" secondary disabled={action.busy || !chore.regularMemberIds.length} onPress={() => { setSelected(chore.regularMemberIds); setReason('Regular roommate is back'); }} />
    <Field label="Reason for switching" placeholder="e.g. Alex is away this week" value={reason} onChangeText={setReason} maxLength={160} editable={!action.busy} />
    <Text style={styles.notice}>This changes only this turn. The regular responsibility stays with {chore.regularMemberIds.map(id => members.find(m => m.id === id)?.displayName ?? 'a roommate').join(' + ') || 'the original roommates'}.{chore.repeat ? ' The next turn follows the saved plan.' : ''}</Text>
    {action.error ? <Text style={styles.error} accessibilityRole="alert">{action.error}</Text> : null}
    <Button title="Save this turn’s cover" loading={action.busy} disabled={!selected.length || same || !reason.trim()} onPress={()=>{void action.submit(`/chores/${chore.id}/assignment`,{assignedMemberIds:selected,expectedAssignedMemberIds,reason},'PATCH');}} />
  </Sheet>;
}
