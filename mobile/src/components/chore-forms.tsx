import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button, Field, MemberPicker, Sheet, styles } from './ui';
import { DateField } from './date-field';
import { useDraft } from '../hooks/use-draft';
import { useFormAction } from '../hooks/use-resource';
import type { Member } from '../lib/api';
import { Chore, localDate } from '../lib/household';

const choices = [
  ['Kitchen','Clean kitchen'],['Washroom','Clean washroom'],['Living room','Clean living room'],
  ['Hallway','Clean hallway'],['Bins','Take out bins'],['Vacuuming','Vacuum floors'],
] as const;
type Props = {members:Member[];onClose:()=>void;onSaved:()=>Promise<void>};

export function AddChores({members,onClose,onSaved}:Props){
  const draft=useDraft('chore',{title:'',selectedTitles:[] as string[],dueDate:localDate(),intervalDays:7,intervalMonths:0,rotationMemberIds:members.map(m=>m.id),assignmentMode:'rotate' as 'rotate'|'together'});
  const {title,selectedTitles,dueDate,intervalDays,intervalMonths,rotationMemberIds,assignmentMode}=draft.value;
  const update=(patch:Partial<typeof draft.value>)=>draft.setValue(current=>({...current,...patch}));
  const action=useFormAction(async()=>{await onSaved();await draft.clear();onClose();},true);
  const disabled=action.locked || !draft.ready;
  const titles=[...selectedTitles,...(title.trim() ? [title.trim()] : [])];
  const repeating=!!(intervalDays || intervalMonths);
  const names=rotationMemberIds.map(id=>members.find(m=>m.id===id)?.displayName ?? 'Roommate');
  return <Sheet title="Plan your chores" onClose={onClose} busy={action.locked}>
    {draft.restored ? <Text style={styles.notice}>Your unfinished chore plan is ready to continue.</Text> : null}
    <Text style={styles.section}>What needs doing?</Text><Text style={styles.muted}>Pick as many as you need. Each chore gets its own checkbox and schedule.</Text>
    <View style={styles.chips}>{choices.map(([label,value])=>{
      const selected=selectedTitles.includes(value);
      return <Pressable key={value} accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{checked:selected,disabled}} aria-checked={selected} aria-disabled={disabled} disabled={disabled} style={[styles.chip,selected && styles.selectedChip]} onPress={()=>update({selectedTitles:selected ? selectedTitles.filter(t=>t!==value) : [...selectedTitles,value]})}><Text style={styles.chipText}>{selected ? '✓ ' : '+ '}{label}</Text></Pressable>;
    })}</View>
    <Field label="Custom chore (optional)" placeholder="e.g. Water the plants" value={title} onChangeText={title=>update({title})} maxLength={120} editable={!disabled} />
    <Text style={styles.label}>How often?</Text>
    <View style={styles.chips}>{([[7,0,'Weekly'],[14,0,'Every 2 weeks'],[0,1,'Monthly'],[0,0,'Once']] as const).map(([days,months,label])=><Pressable key={label} accessibilityRole="button" accessibilityState={{selected:intervalDays===days && intervalMonths===months}} aria-selected={intervalDays===days && intervalMonths===months} disabled={disabled} style={[styles.chip,intervalDays===days && intervalMonths===months && styles.selectedChip]} onPress={()=>update({intervalDays:days,intervalMonths:months,...((days || months) && !dueDate ? {dueDate:localDate()} : {})})}><Text style={styles.chipText}>{label}</Text></Pressable>)}</View>
    <Text style={styles.label}>Choose roommates</Text><MemberPicker members={members} selected={rotationMemberIds} multiple disabled={disabled} onSelect={id=>{if(id)update({rotationMemberIds:rotationMemberIds.includes(id) ? rotationMemberIds.filter(x=>x!==id) : [...rotationMemberIds,id]});}} />
    <View style={styles.chips}>{([['rotate',repeating ? 'Rotate turns' : 'Share chores out'],['together','Do together']] as const).map(([value,label])=><Pressable key={value} accessibilityRole="button" accessibilityState={{selected:assignmentMode===value}} aria-selected={assignmentMode===value} disabled={disabled} style={[styles.chip,assignmentMode===value && styles.selectedChip]} onPress={()=>update({assignmentMode:value})}><Text style={styles.chipText}>{label}</Text></Pressable>)}</View>
    {assignmentMode==='rotate' && rotationMemberIds.length>1 ? <><Text style={styles.label}>Who gets the first chore?</Text><MemberPicker members={members.filter(m=>rotationMemberIds.includes(m.id))} selected={rotationMemberIds.slice(0,1)} disabled={disabled} onSelect={id=>{if(id)update({rotationMemberIds:[id,...rotationMemberIds.filter(x=>x!==id)]});}} /></> : null}
    {titles.length && names.length ? <View style={styles.card}><Text style={styles.label}>{repeating ? 'First turn' : 'Who does what'}</Text>{titles.map((chore,index)=><View key={`${index}-${chore}`} style={styles.row}><Text style={[styles.muted,styles.fill]}>{chore}</Text><Text style={[styles.label,{flexShrink:1,textAlign:'right'}]}>{assignmentMode==='together' ? names.join(' + ') : names[index%names.length]}</Text></View>)}</View> : null}
    <Text style={styles.muted}>{assignmentMode==='together' ? 'Everyone selected works on each chore together.' : repeating ? 'Chores are shared out in order, and roommates rotate on each scheduled date.' : 'The selected chores are shared out between your roommates.'}</Text>
    <DateField label={repeating ? 'First due date' : 'Due date (optional)'} value={dueDate} onChange={dueDate=>update({dueDate})} required={repeating} disabled={disabled} />
    {intervalMonths ? <Text style={styles.muted}>Monthly means the same date next month. For short months, we use the last day, then return to your original date.</Text> : null}
    {action.error || draft.error ? <Text style={styles.error} accessibilityRole="alert">{action.error || draft.error}</Text> : null}
    <Button title={action.uncertain ? 'Retry the same chore plan' : `Save ${titles.length || ''} ${titles.length===1 ? 'chore' : 'chores'}`.replace('  ',' ')} loading={action.busy} disabled={!draft.ready || (!action.uncertain && (!titles.length || !rotationMemberIds.length || (repeating && !dueDate)))} onPress={()=>{void action.submit('/chores/batch',{titles,dueDate:dueDate||null,intervalDays,intervalMonths,rotationMemberIds,assignmentMode});}} />
    <Button title="Discard chore draft" secondary disabled={disabled} onPress={()=>{void draft.clear().then(onClose).catch(()=>action.setError('Could not clear this draft.'));}} />
  </Sheet>;
}

export function SwitchChoreTurn({chore,members,onClose,onSaved}:Props & {chore:Chore}){
  const [selected,setSelected]=useState(chore.assignedMemberIds);
  const [reason,setReason]=useState('Roommate unavailable');
  const action=useFormAction(async()=>{await onSaved();onClose();});
  const same=JSON.stringify([...selected].sort())===JSON.stringify([...chore.assignedMemberIds].sort());
  return <Sheet title="Switch this turn" onClose={onClose} busy={action.busy}>
    <Text style={styles.section}>{chore.title}</Text><Text style={styles.muted}>Untick anyone who is unavailable and choose the roommates covering this turn.</Text>
    <MemberPicker members={members} selected={selected} multiple disabled={action.busy} onSelect={id=>{if(id)setSelected(current=>current.includes(id) ? current.filter(x=>x!==id) : [...current,id]);}} />
    <Field label="Reason for switching" placeholder="e.g. Alex is away this week" value={reason} onChangeText={setReason} maxLength={160} editable={!action.busy} />
    {chore.repeat ? <Text style={styles.notice}>This changes only the selected turn. The usual roommate rotation continues afterwards.</Text> : null}
    {action.error ? <Text style={styles.error} accessibilityRole="alert">{action.error}</Text> : null}
    <Button title="Confirm switch" loading={action.busy} disabled={!selected.length || same || !reason.trim()} onPress={()=>{void action.submit(`/chores/${chore.id}/assignment`,{assignedMemberIds:selected,expectedAssignedMemberIds:chore.assignedMemberIds,reason},'PATCH');}} />
  </Sheet>;
}
