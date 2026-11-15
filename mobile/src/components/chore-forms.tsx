import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button, colors, Field, MemberPicker, Sheet, styles } from './ui';
import { DateField } from './date-field';
import { useDraft } from '../hooks/use-draft';
import { useFormAction } from '../hooks/use-resource';
import { ChoreDistribution, useChoreDistribution } from '../hooks/use-chore-distribution';
import { useSession } from '../context/session';
import type { Member } from '../lib/api';
import { Chore, dueLabel, localDate } from '../lib/household';
import { choreFrequency, choreTemplates, orderForChoreTurn } from '../lib/chores';
import { memberLabel } from '../lib/member-label';

type Props = { members: Member[]; onClose: () => void; onSaved: () => Promise<void> };

export function RoommateOrder({ids,members,disabled,onChange}:{ids:string[];members:Member[];disabled:boolean;onChange:(ids:string[])=>void}){
  function move(index:number,delta:number){const next=[...ids];[next[index],next[index+delta]]=[next[index+delta],next[index]];onChange(next);}
  return <View style={styles.card}><Text style={styles.label}>Roommate order</Text>{ids.map((id,index)=><View key={id} style={styles.row}><Text style={[styles.body,styles.fill]}>{index+1}. {memberLabel(members,id)}</Text>{[-1,1].map(delta=><Pressable key={delta} accessibilityRole="button" accessibilityLabel={`Move ${memberLabel(members,id)} ${delta<0?'up':'down'}`} disabled={disabled || index+delta<0 || index+delta>=ids.length} onPress={()=>move(index,delta)} style={[styles.chip,{opacity:disabled || index+delta<0 || index+delta>=ids.length?0.4:1}]}><Text style={styles.chipText}>{delta<0?'↑':'↓'}</Text></Pressable>)}</View>)}</View>;
}
function EffortPicker({value,label,disabled,onChange}:{value:number;label:string;disabled:boolean;onChange:(value:number)=>void}){
  return <View style={[styles.row,{gap:8}]}><Pressable accessibilityRole="button" accessibilityLabel={`Decrease effort for ${label}`} disabled={disabled || value<=1} onPress={()=>onChange(value-1)} style={[styles.chip,{opacity:disabled || value<=1?0.4:1}]}><Text style={styles.chipText}>−</Text></Pressable><Text style={styles.label}>{value}pt</Text><Pressable accessibilityRole="button" accessibilityLabel={`Increase effort for ${label}`} disabled={disabled || value>=10} onPress={()=>onChange(value+1)} style={[styles.chip,{opacity:disabled || value>=10?0.4:1}]}><Text style={styles.chipText}>+</Text></Pressable></View>;
}

export function AddChores({ members, onClose, onSaved }: Props) {
  const { session } = useSession();
  const [step, setStep] = useState(0);
  const [custom, setCustom] = useState(false);
  const [customizing, setCustomizing] = useState(false);
  const [checklist, setChecklist] = useState(false);
  const draft = useDraft('chore', { title: '', selectedTitles: [] as string[], description: '', dueDate: localDate(), intervalDays: 7, intervalMonths: 0, rotationMemberIds: members.map(m => m.id), assignmentMode: 'rotate' as 'rotate' | 'fixed', balanceAssignments: true, effortPoints: {} as Record<string, string> });
  const { title, selectedTitles, description, dueDate, intervalDays, intervalMonths, assignmentMode, balanceAssignments, effortPoints } = draft.value;
  const rotationMemberIds = draft.value.rotationMemberIds.filter(id => members.some(member => member.id === id));
  const update = (patch: Partial<typeof draft.value>) => draft.setValue(current => ({ ...current, ...patch }));
  const action = useFormAction(async () => { await onSaved(); await draft.clear(); onClose(); }, true);
  const disabled = action.locked || !draft.ready;
  const titles = [...new Set([...selectedTitles, ...(title.trim() ? [title.trim()] : [])])];
  const repeating = !!(intervalDays || intervalMonths);
  const chorePoints = titles.map(name => Number(effortPoints[name] ?? '1'));
  const distribution = useChoreDistribution(titles, rotationMemberIds, draft.ready && step > 0 && titles.length > 0 && rotationMemberIds.length > 0, { assignmentMode, balanceAssignments, chorePoints });
  const label = (id: string) => memberLabel(members, id, session?.member.id);
  return <Sheet title="Add chores" onClose={onClose} busy={action.busy} onBack={step > 0 && !action.uncertain ? () => setStep(step - 1) : undefined}>
    <View style={styles.row}>{['Chores', 'People', 'Repeat'].map((text, index) => <View key={text} style={{ flex: 1, gap: 7 }}><View style={{ height: 3, backgroundColor: index <= step ? colors.primary : colors.line }} /><Text style={[styles.muted, index === step && { color: colors.ink, fontWeight: '600' }]}>{index + 1}. {text}</Text></View>)}</View>
    {draft.restored ? <Text style={styles.muted}>Saved draft</Text> : null}
    {step === 0 ? <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{choreTemplates.map(choice => {
        const selected = selectedTitles.includes(choice.title);
        return <Pressable key={choice.title} accessibilityRole="checkbox" accessibilityLabel={choice.title} accessibilityState={{ checked: selected, disabled }} aria-checked={selected} disabled={disabled} onPress={() => update({ selectedTitles: selected ? selectedTitles.filter(name => name !== choice.title) : [...selectedTitles, choice.title] })} style={[styles.chip, { width: '48%', flexGrow: 1, minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, selected && styles.selectedChip]}><Text style={styles.label}>{choice.label}</Text><Text style={styles.label}>{selected ? '✓' : '+'}</Text></Pressable>;
      })}</View>
      {custom || title ? <Field label="Custom chore" placeholder="e.g. Water plants" value={title} onChangeText={title => update({ title })} maxLength={120} editable={!disabled} /> : <Button title="Custom chore" secondary disabled={disabled} onPress={() => setCustom(true)} />}
      <Button title="Next" disabled={disabled || !titles.length} onPress={() => setStep(1)} />
    </> : null}
    {step === 1 ? <>
      <View style={styles.row}><Text style={[styles.section, styles.fill]}>Roommates</Text><Pressable accessibilityRole="button" disabled={disabled} onPress={() => update({ rotationMemberIds: rotationMemberIds.length === members.length ? [] : members.map(member => member.id) })} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={styles.label}>{rotationMemberIds.length === members.length ? 'Clear' : 'Select all'}</Text></Pressable></View>
      <View style={styles.chips}>{members.map(member => <Pressable key={member.id} accessibilityRole="checkbox" accessibilityLabel={`Assign to ${label(member.id)}`} accessibilityState={{ checked: rotationMemberIds.includes(member.id), disabled }} aria-checked={rotationMemberIds.includes(member.id)} disabled={disabled} onPress={() => update({ rotationMemberIds: rotationMemberIds.includes(member.id) ? rotationMemberIds.filter(id => id !== member.id) : [...rotationMemberIds, member.id] })} style={[styles.chip, rotationMemberIds.includes(member.id) && styles.selectedChip]}><Text style={styles.chipText}>{rotationMemberIds.includes(member.id) ? '✓ ' : ''}{label(member.id)}</Text></Pressable>)}</View>
      <Text style={styles.label}>Assignment</Text>
      <View style={styles.chips}>{([['rotate', 'Take turns'], ['fixed', 'Same person']] as const).map(([value, text]) => <Pressable key={value} accessibilityRole="radio" accessibilityLabel={text} accessibilityState={{ checked: assignmentMode === value, disabled }} aria-checked={assignmentMode === value} disabled={disabled} onPress={() => update({ assignmentMode: value })} style={[styles.chip, assignmentMode === value && styles.selectedChip]}><Text style={styles.chipText}>{text}</Text></Pressable>)}</View>
      {assignmentMode === 'rotate' && rotationMemberIds.length === 1 ? <Text style={styles.muted}>Select more people to rotate.</Text> : null}
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: customizing }} disabled={disabled} onPress={() => setCustomizing(!customizing)} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={styles.label}>{customizing ? 'Hide options' : 'Assignment options'}</Text></Pressable>
      {customizing ? <>
        <View style={styles.chips}>{([[true, 'Automatic'], [false, 'My order']] as const).map(([value, text]) => <Pressable key={text} accessibilityRole="button" accessibilityState={{ selected: balanceAssignments === value }} disabled={disabled} onPress={() => update({ balanceAssignments: value })} style={[styles.chip, balanceAssignments === value && styles.selectedChip]}><Text style={styles.chipText}>{text}</Text></Pressable>)}</View>
        <RoommateOrder ids={rotationMemberIds} members={members} disabled={disabled} onChange={rotationMemberIds => update({ rotationMemberIds })} />
        {titles.map((name, index) => <View key={name} style={styles.row}><Text style={[styles.label, styles.fill]}>{name}</Text><EffortPicker value={chorePoints[index]} label={name} disabled={disabled} onChange={value => update({ effortPoints: { ...effortPoints, [name]: String(value) } })} /></View>)}
      </> : null}
      <Button title="Next" disabled={disabled || !rotationMemberIds.length || !distribution.data} onPress={() => setStep(2)} />
    </> : null}
    {step === 2 ? <>
      <Text style={styles.label}>Repeat</Text>
      <View style={styles.chips}>{([[0, 0, 'Once'], [1, 0, 'Daily'], [7, 0, 'Weekly'], [14, 0, 'Every 2 weeks'], [0, 1, 'Monthly']] as const).map(([days, months, text]) => <Pressable key={text} accessibilityRole="radio" accessibilityLabel={text} accessibilityState={{ checked: intervalDays === days && intervalMonths === months, disabled }} aria-checked={intervalDays === days && intervalMonths === months} disabled={disabled} style={[styles.chip, intervalDays === days && intervalMonths === months && styles.selectedChip]} onPress={() => update({ intervalDays: days, intervalMonths: months, ...((days || months) && !dueDate ? { dueDate: localDate() } : {}) })}><Text style={styles.chipText}>{text}</Text></Pressable>)}</View>
      <DateField label={repeating ? 'First due date' : 'Due date'} value={dueDate} onChange={dueDate => update({ dueDate })} required={repeating} disabled={disabled} />
      {distribution.data ? <AssignmentPreview plan={distribution.data} members={members} selfId={session?.member.id} rotating={assignmentMode === 'rotate' && repeating} /> : null}
      {checklist || description ? <Field label="Checklist" placeholder="What needs doing?" multiline value={description} onChangeText={description => update({ description })} maxLength={500} editable={!disabled} /> : <Pressable accessibilityRole="button" disabled={disabled} onPress={() => setChecklist(true)} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={styles.label}>Add checklist</Text></Pressable>}
      <Button title={action.uncertain ? 'Retry save' : 'Save chores'} loading={action.busy} disabled={!draft.ready || (!action.uncertain && (!titles.length || !rotationMemberIds.length || !distribution.data || (repeating && !dueDate)))} onPress={() => { void action.submit('/chores/batch', { titles, description, dueDate: dueDate || null, intervalDays, intervalMonths, rotationMemberIds, assignmentMode, balanceAssignments, chorePoints, autoAssign: true, distributionVersion: distribution.data?.version }); }} />
    </> : null}
    {distribution.loading ? <Text style={styles.muted}>Loading assignments…</Text> : null}
    {action.error || draft.error || distribution.error ? <Text style={styles.error} accessibilityRole="alert">{action.error || draft.error || distribution.error}</Text> : null}
    {(distribution.error || action.error) && !action.uncertain ? <Button title="Refresh assignments" secondary disabled={disabled} onPress={() => { action.setError(''); distribution.refresh(); }} /> : null}
    <Pressable accessibilityRole="button" disabled={disabled} onPress={() => { void draft.clear().then(onClose).catch(() => action.setError('Could not clear draft.')); }} style={{ minHeight: 44, justifyContent: 'center', alignItems: 'center' }}><Text style={styles.muted}>Discard draft</Text></Pressable>
  </Sheet>;
}

function AssignmentPreview({ plan, members, selfId, rotating }: { plan: ChoreDistribution; members: Member[]; selfId?: string; rotating: boolean }) {
  return <View style={{ gap: 12 }}>
    {plan.assignments.map(item => <View key={item.title} style={{ gap: 4 }}><Text style={styles.label}>{item.title}</Text><Text style={styles.muted}>{memberLabel(members, item.memberId, selfId)}{rotating && item.nextMemberId !== item.memberId ? ` → ${memberLabel(members, item.nextMemberId, selfId)}` : ''}</Text></View>)}
  </View>;
}

export function EditChore({ chore, members, onClose, onSaved, futurePlan }: Props & { chore: Chore; futurePlan?: { dueDate: string; memberIds: string[]; expectedVersion: number } }) {
  const regularPlan = !!chore.repeat?.active;
  const [title, setTitle] = useState(regularPlan ? chore.repeat!.title : chore.title);
  const [description, setDescription] = useState(regularPlan ? chore.repeat!.description : chore.description);
  const [dueDate, setDueDate] = useState(chore.dueDate ?? '');
  const [mode, setMode] = useState(chore.repeat?.assignmentMode ?? 'fixed');
  const [assigned, setAssigned] = useState(regularPlan ? futurePlan && chore.repeat?.assignmentMode === 'rotate' ? futurePlan.memberIds : orderForChoreTurn(chore) : chore.regularMemberIds);
  const [points,setPoints] = useState(regularPlan ? chore.repeat!.points : chore.points);
  const [expectedVersion] = useState(futurePlan?.expectedVersion ?? (regularPlan ? chore.repeat!.version : chore.version));
  const [intervalDays, setIntervalDays] = useState(chore.repeat?.intervalDays ?? 0);
  const [intervalMonths, setIntervalMonths] = useState(chore.repeat?.intervalMonths ?? 0);
  const [originalNextDate] = useState(chore.repeat?.nextDueDate ?? chore.nextTurn?.dueDate ?? '');
  const [nextDueDate, setNextDueDate] = useState(originalNextDate);
  const scheduleChanged = regularPlan && !futurePlan && (intervalDays !== chore.repeat!.intervalDays || intervalMonths !== chore.repeat!.intervalMonths || nextDueDate !== originalNextDate);
  const action = useFormAction(async () => { await onSaved(); onClose(); });
  return <Sheet title={regularPlan ? 'Edit regular plan' : 'Edit this chore'} busy={action.busy} onClose={onClose}>
    <Text style={styles.muted}>Currently: {choreFrequency(chore)}</Text>
    {regularPlan && !futurePlan ? <>
      <Text style={styles.label}>Repeat</Text>
      <View style={styles.chips}>{([[1, 0, 'Daily'], [7, 0, 'Weekly'], [14, 0, 'Every 2 weeks'], [0, 1, 'Monthly']] as const).map(([days, months, label]) => <Pressable key={label} accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked: intervalDays === days && intervalMonths === months, disabled: action.busy }} aria-checked={intervalDays === days && intervalMonths === months} disabled={action.busy} onPress={() => { setIntervalDays(days); setIntervalMonths(months); }} style={[styles.chip, intervalDays === days && intervalMonths === months && styles.selectedChip]}><Text style={styles.chipText}>{label}</Text></Pressable>)}</View>
      <DateField label="Next schedule date" value={nextDueDate} onChange={setNextDueDate} required disabled={action.busy} />
    </> : null}
    <Field label="Chore name" value={title} onChangeText={setTitle} maxLength={120} editable={!action.busy} />
    <Field label="Checklist (optional)" value={description} onChangeText={setDescription} placeholder="Add a short checklist" multiline maxLength={500} editable={!action.busy} />
    {regularPlan ? <><Text style={styles.label}>Assignment rule</Text><View style={styles.chips}>{([['rotate','Rotate fairly'],['fixed','Keep same person'],['together','Work together']] as const).map(([value,label])=><Pressable key={value} accessibilityRole="button" accessibilityState={{selected:mode===value}} disabled={action.busy} onPress={()=>{setMode(value);if(value==='fixed')setAssigned(ids=>ids.slice(0,1));}} style={[styles.chip,mode===value && styles.selectedChip]}><Text style={styles.chipText}>{label}</Text></Pressable>)}</View></> : null}
    <Text style={styles.label}>Participating roommates</Text><MemberPicker members={members} selected={assigned} multiple={!regularPlan || mode!=='fixed'} disabled={action.busy} onSelect={id => { if (id) setAssigned(current => regularPlan && mode==='fixed' ? [id] : current.includes(id) ? current.filter(x => x !== id) : [...current, id]); }} />
    {regularPlan && mode!=='fixed' ? <Button title="Include all roommates" secondary disabled={action.busy} onPress={()=>setAssigned(members.map(m=>m.id))}/> : null}
    {regularPlan && mode==='rotate' ? <><RoommateOrder ids={assigned} members={members} disabled={action.busy} onChange={setAssigned}/><Text style={styles.muted}>First person starts {dueLabel(scheduleChanged ? nextDueDate : futurePlan?.dueDate ?? chore.dueDate)}.</Text></> : null}
    <View style={styles.row}><Text style={[styles.label,styles.fill]}>Effort points</Text><EffortPicker value={points} label={title} disabled={action.busy || (!regularPlan && chore.completed)} onChange={setPoints}/></View>
    {regularPlan ? <Text style={styles.muted}>{scheduleChanged ? `New schedule starts ${dueLabel(nextDueDate)}. Existing turns stay.` : futurePlan ? `Changes begin ${dueLabel(futurePlan.dueDate)}.` : `Updates unfinished turns from ${dueLabel(chore.dueDate)} onward. History and cover stay.`}</Text> : chore.repeat ? <Text style={styles.muted}>Stopped plan · Editing this turn only.</Text> : <DateField label="Due date" value={dueDate} onChange={setDueDate} disabled={action.busy} />}
    {action.error ? <Text style={styles.error} accessibilityRole="alert">{action.error}</Text> : null}
    <Button title={futurePlan ? 'Save future assignments' : 'Save changes'} loading={action.busy} disabled={!title.trim() || !assigned.length || (regularPlan && !futurePlan && !nextDueDate)} onPress={() => { void action.submit(regularPlan ? `/chore-series/${chore.repeat!.id}/plan` : `/chores/${chore.id}/details`, { title, description, dueDate: dueDate || null, assignedMemberIds: assigned, assignmentMode:mode, points, expectedVersion, ...(regularPlan ? futurePlan ? { fromNextTurn: true, expectedNextDueDate: futurePlan.dueDate } : { fromChoreId: chore.id, intervalDays, intervalMonths, nextDueDate } : {}) }, 'PATCH'); }} />
  </Sheet>;
}

export function SwitchChoreTurn({chore,members,onClose,onSaved}:Props & {chore:Chore}){
  const [selected,setSelected]=useState(chore.assignedMemberIds);
  const [expectedAssignedMemberIds] = useState(chore.assignedMemberIds);
  const [reason,setReason]=useState('Roommate unavailable');
  const action=useFormAction(async()=>{await onSaved();onClose();});
  const same=JSON.stringify([...selected].sort())===JSON.stringify([...chore.assignedMemberIds].sort());
  return <Sheet title="Cover this turn" onClose={onClose} busy={action.busy}>
    <Text style={styles.section}>{chore.title}</Text><Text style={styles.muted}>Choose who covers this turn.</Text>
    <MemberPicker members={members} selected={selected} multiple disabled={action.busy} onSelect={id=>{if(id)setSelected(current=>current.includes(id) ? current.filter(x=>x!==id) : [...current,id]);}} />
    <View style={styles.chips}>{['Roommate is sick', 'Roommate is away'].map(value => <Pressable key={value} accessibilityRole="button" disabled={action.busy} onPress={() => setReason(value)} style={[styles.chip, reason === value && styles.selectedChip]}><Text style={styles.chipText}>{value}</Text></Pressable>)}</View>
    <Button title="Return to regular roommate" secondary disabled={action.busy || !chore.regularMemberIds.length} onPress={() => { setSelected(chore.regularMemberIds); setReason('Regular roommate is back'); }} />
    <Field label="Reason for switching" placeholder="e.g. Alex is away this week" value={reason} onChangeText={setReason} maxLength={160} editable={!action.busy} />
    <Text style={styles.muted}>This turn only. The rotation stays unchanged.</Text>
    {action.error ? <Text style={styles.error} accessibilityRole="alert">{action.error}</Text> : null}
    <Button title="Save this turn’s cover" loading={action.busy} disabled={!selected.length || same || !reason.trim()} onPress={()=>{void action.submit(`/chores/${chore.id}/assignment`,{assignedMemberIds:selected,expectedAssignedMemberIds,reason},'PATCH');}} />
  </Sheet>;
}
