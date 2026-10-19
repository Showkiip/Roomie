import { useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useSession } from '../context/session';
import { useDraft } from '../hooks/use-draft';
import { useFormAction, useResource } from '../hooks/use-resource';
import type { Member } from '../lib/api';
import { Avatar, Button, colors, Field, MemberPicker, Sheet, styles } from './ui';
import { DateField } from './date-field';
import { Icon } from './icon';

type PlanTask={title:string;description:string;assignedMemberIds:string[];dueDate:string|null;intervalDays:number;intervalMonths:number;assignmentMode:'rotate'|'together'|'fixed'};
type Proposal={summary:string;tasks:PlanTask[]};
export function AiChorePlanner({members,onClose,onSaved,onManual}:{members:Member[];onClose:()=>void;onSaved:()=>Promise<void>;onManual?:()=>void}){
  const {request}=useSession();
  const capabilities=useResource<{enabled:boolean}>('/chores/ai/capabilities');
  const draft=useDraft<{prompt:string;summary:string;tasks:PlanTask[]}>('ai-chore-plan',{prompt:'',summary:'',tasks:[]},{prompt:'',summary:'',tasks:[{title:'',description:'',assignedMemberIds:[''],dueDate:null,intervalDays:0,intervalMonths:0,assignmentMode:'together'}]});
  const [generating,setGenerating]=useState(false);
  const [error,setError]=useState('');
  const generation=useRef(false);
  const [reviewing,setReviewing]=useState(false);
  const action=useFormAction(async()=>{await onSaved();await draft.clear();onClose();},true);
  const locked=generating || action.locked || !draft.ready;
  const updateTask=(index:number,patch:Partial<PlanTask>)=>draft.setValue(current=>({...current,tasks:current.tasks.map((task,i)=>i===index?{...task,...patch}:task)}));
  async function generate(){
    if(generation.current || !draft.value.prompt.trim())return;
    generation.current=true;setGenerating(true);setError('');
    try{
      const result=await request<Proposal>('/chores/ai/plan',{method:'POST',body:{prompt:draft.value.prompt},timeoutMs:55000});
      draft.setValue(current=>({...current,...result}));setReviewing(true);
    }catch(e){setError(e instanceof Error?e.message:'Could not create a plan.');}
    finally{generation.current=false;setGenerating(false);}
  }
  const hasPlan=reviewing || draft.value.tasks.length>0;
  return <Sheet title="Plan chores with AI" onClose={onClose} busy={generating || action.busy}>
    <View style={[styles.card,{backgroundColor:colors.lilac,borderWidth:0}]}><View style={styles.row}><Icon name="sparkles"/><Text style={[styles.section,styles.fill]}>Describe it. Review it. Share it.</Text></View><Text style={styles.muted}>Write naturally in English or Roman Urdu. AI suggests assignments and short checklists; you stay in control.</Text></View>
    {draft.restored?<Text style={styles.notice}>Your unfinished AI plan was restored.</Text>:null}
    <View style={styles.chips}>{members.map(m=><View key={m.id} style={[styles.row,{gap:6}]}><Avatar name={m.displayName} id={m.id} size={24}/><Text style={styles.muted}>{m.displayName}</Text></View>)}</View>
    <Field label="What should your roommates take care of?" multiline value={draft.value.prompt} onChangeText={prompt=>draft.setValue(current=>({...current,prompt}))} maxLength={1500} placeholder={`e.g. ${members[0]?.displayName ?? 'Alex'} cleans the kitchen and bathroom every Sunday. Share the trash and vacuuming between everyone else.`} editable={!locked}/>
    {!capabilities.data?.enabled?<><Text style={styles.notice}>{capabilities.loading?'Checking AI planning…':'AI planning is unavailable right now. You can still plan your chores manually.'}</Text>{!capabilities.loading && onManual?<Button title="Add chores manually" secondary disabled={locked} onPress={onManual}/>:null}</>:<Text style={styles.muted}>Generating sends your message, roommate names and open-chore counts to OpenAI. No chores are saved until you confirm.</Text>}
    {capabilities.error?<Text style={styles.error}>{capabilities.error}</Text>:null}
    <Button title={hasPlan?'Generate a new suggestion':'Generate suggested plan'} secondary={hasPlan} loading={generating} disabled={locked || !capabilities.data?.enabled || !draft.value.prompt.trim()} onPress={()=>{void generate();}}/>
    {hasPlan?<>
      <Text style={styles.section}>Your editable plan</Text><Text style={styles.notice}>{draft.value.summary}</Text>
      {draft.value.tasks.map((task,index)=><View key={index} style={[styles.card,{gap:13}]}><View style={styles.row}><Text style={[styles.eyebrow,styles.fill]}>Chore {index+1}</Text><Pressable accessibilityRole="button" accessibilityLabel={`Remove suggested chore ${index+1}`} disabled={locked} onPress={()=>draft.setValue(current=>({...current,tasks:current.tasks.filter((_,i)=>i!==index)}))} style={{minHeight:44,minWidth:44,alignItems:'center',justifyContent:'center'}}><Icon name="close" size={19}/></Pressable></View>
        <Field label={`Chore ${index+1} name`} value={task.title} onChangeText={title=>updateTask(index,{title})} maxLength={120} editable={!locked}/>
        <Field label={`Chore ${index+1} checklist`} value={task.description} onChangeText={description=>updateTask(index,{description})} multiline maxLength={500} editable={!locked}/>
        <Text style={styles.label}>Assigned roommates</Text><MemberPicker members={members} selected={task.assignedMemberIds} multiple disabled={locked} onSelect={id=>{if(id){const assignedMemberIds=task.assignedMemberIds.includes(id)?task.assignedMemberIds.filter(x=>x!==id):[...task.assignedMemberIds,id];updateTask(index,{assignedMemberIds,assignmentMode:assignedMemberIds.length<=1?'fixed':task.assignmentMode==='fixed'?'together':task.assignmentMode});}}}/>
        {task.assignedMemberIds.length===1 ? <Text style={styles.muted}>Fixed roommate · Repeating keeps the same responsibility.</Text> : null}
        <DateField label={`Chore ${index+1} due date`} value={task.dueDate??''} required={!!(task.intervalDays || task.intervalMonths)} disabled={locked} onChange={dueDate=>updateTask(index,{dueDate:dueDate||null})}/>
        <View style={styles.chips}>{([[0,0,'Once'],[1,0,'Daily'],[7,0,'Weekly'],[14,0,'Every 2 weeks'],[0,1,'Monthly']] as const).map(([days,months,label])=><Pressable key={label} accessibilityRole="button" accessibilityState={{selected:task.intervalDays===days && task.intervalMonths===months}} disabled={locked} style={[styles.chip,task.intervalDays===days && task.intervalMonths===months && styles.selectedChip]} onPress={()=>updateTask(index,{intervalDays:days,intervalMonths:months})}><Text style={styles.chipText}>{label}</Text></Pressable>)}</View>
        {task.assignedMemberIds.length>1?<><Text style={styles.label}>Share this chore</Text><View style={styles.chips}>{(['together','rotate'] as const).map(mode=><Pressable key={mode} accessibilityRole="button" accessibilityState={{selected:task.assignmentMode===mode}} disabled={locked} onPress={()=>updateTask(index,{assignmentMode:mode})} style={[styles.chip,task.assignmentMode===mode && styles.selectedChip]}><Text style={styles.chipText}>{mode==='together'?'Work together':'Rotate turns'}</Text></Pressable>)}</View></>:null}
      </View>)}
      <Button title={action.uncertain?'Confirm this same plan':`Confirm & add ${draft.value.tasks.length} chores`} loading={action.busy} disabled={!draft.ready || (!action.uncertain && (!draft.value.tasks.length || draft.value.tasks.some(task=>!task.title.trim() || !task.assignedMemberIds.length || task.assignedMemberIds.some(id=>!members.some(m=>m.id===id)) || (!!(task.intervalDays || task.intervalMonths) && !task.dueDate))))} onPress={()=>{void action.submit('/chores/plan',{tasks:draft.value.tasks});}}/>
    </>:null}
    {error || action.error || draft.error?<Text style={styles.error} accessibilityRole="alert">{error || action.error || draft.error}</Text>:null}
    <Button title="Discard AI draft" secondary disabled={locked} onPress={()=>{void draft.clear().then(onClose).catch(()=>setError('Could not clear this draft.'));}}/>
  </Sheet>;
}
