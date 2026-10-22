import { useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Button, colors, Empty, Field, Header, Screen, Sheet, styles } from '../../components/ui';
import { DateField } from '../../components/date-field';
import { MonthCalendar } from '../../components/month-calendar';
import { useResource, useFormAction } from '../../hooks/use-resource';
import { usePendingActions } from '../../hooks/use-pending-actions';
import { useDraft } from '../../hooks/use-draft';
import { useSession } from '../../context/session';
import { useMembers } from '../../hooks/use-members';
import { dueLabel, localDate } from '../../lib/household';
import { writeLocal } from '../../lib/draft-storage';

type HouseholdEvent={id:string;title:string;description:string;date:string;time:string;location:string;createdBy:string;version:number;responses:{memberId:string;response:string}[]};
export default function Events(){
  const {session}=useSession();
  const {members}=useMembers();
  const [selectedDate,setSelectedDate]=useState(localDate());
  const month=selectedDate.slice(0,7);
  const feed=useResource<{month:string;events:HouseholdEvent[]}>(`/events?month=${month}`);
  const [adding,setAdding]=useState(false);
  const [editing,setEditing]=useState<HouseholdEvent|null>(null),[removing,setRemoving]=useState<HouseholdEvent|null>(null);
  const action=useFormAction(async()=>{await feed.refresh();setRemoving(null);});
  const pending=usePendingActions(async()=>{if(session)await writeLocal(`roomie.draft.${session.member.id}.household-event`,null);await feed.refresh();},'events');
  if(!session)return null;
  const current=feed.data?.month===month?feed.data:undefined;
  const events=(current?.events??[]).filter(event=>event.date===selectedDate);
  const saveEvent=async(date:string)=>{setSelectedDate(date);if(date.slice(0,7)===month)await feed.refresh();};
  const name=(id:string)=>members.find(m=>m.id===id)?.displayName??'Roommate';
  return <Screen tabs refreshing={feed.loading} onRefresh={()=>{void feed.refresh();}}>
    <Header title="Calendar" apartment={session.apartment.name} onBack={()=>router.canGoBack()?router.back():router.replace('/(tabs)/apartment')}/>
    <MonthCalendar selected={selectedDate} events={current?.events??[]} onSelect={setSelectedDate}/>
    <View style={styles.row}><View style={styles.fill}><Text accessibilityRole="header" style={styles.section}>{new Date(`${selectedDate}T12:00:00`).toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'})}</Text><Text style={styles.muted}>{events.length} {events.length===1?'event':'events'}</Text></View><Button title="Add plan" disabled={!!pending.entries.length} onPress={()=>setAdding(true)}/></View>
    {feed.error || action.error || pending.error?<Text style={styles.error}>{feed.error || action.error || pending.error}</Text>:null}
    {pending.entries.map(entry=><Button key={entry.id} title="Confirm saved household plan" loading={pending.busy===entry.id} onPress={()=>{void pending.retry(entry);}}/>)}
    {feed.loading && !current?<ActivityIndicator color={colors.primary}/>:null}
    {events.map(event=><View key={event.id} style={styles.card}><Text style={styles.eyebrow}>{dueLabel(event.date)}{event.time?` · ${event.time}`:''}</Text><Text style={styles.title}>{event.title}</Text>{event.location?<Text style={styles.label}>{event.location}</Text>:null}{event.description?<Text style={styles.body}>{event.description}</Text>:null}<Text style={styles.muted}>Created by {name(event.createdBy)}</Text>
      <View style={styles.chips}>{[['going','Going'],['maybe','Maybe'],['declined','Not going']].map(([value,label])=><Pressable key={value} accessibilityRole="button" accessibilityState={{selected:event.responses.some(r=>r.memberId===session.member.id && r.response===value)}} disabled={action.busy} onPress={()=>{void action.submit(`/events/${event.id}/response`,{response:value},'PATCH');}} style={[styles.chip,event.responses.some(r=>r.memberId===session.member.id && r.response===value) && styles.selectedChip]}><Text style={styles.chipText}>{label}</Text></Pressable>)}</View>
      <Text style={styles.muted}>{event.responses.length?event.responses.map(r=>`${name(r.memberId)}: ${r.response==='declined'?'not attending':r.response}`).join(' · '):'No responses yet.'}</Text>
      {event.createdBy===session.member.id?<><Button title="Edit plan" secondary disabled={action.busy} onPress={()=>setEditing(event)}/><Button title="Delete plan" secondary disabled={action.busy} onPress={()=>setRemoving(event)}/></>:null}
    </View>)}
    {current && !events.length?<View style={styles.card}><Empty icon="calendar" title="No events this day"/></View>:null}
    {adding || editing?<EventForm key={editing?.id??selectedDate} initialDate={selectedDate} event={editing} onClose={()=>{setAdding(false);setEditing(null);}} onSaved={saveEvent}/>:null}
    {removing?<Sheet title="Delete this household plan?" busy={action.busy} onClose={()=>setRemoving(null)}><Text style={styles.body}>{removing.title}</Text>{action.error?<Text style={styles.error}>{action.error}</Text>:null}<Button title="Confirm delete plan" loading={action.busy} onPress={()=>{void action.submit(`/events/${removing.id}`,{expectedVersion:removing.version},'DELETE');}}/><Button title="Keep plan" secondary disabled={action.busy} onPress={()=>setRemoving(null)}/></Sheet>:null}
  </Screen>;
}
function EventForm({event,initialDate,onClose,onSaved}:{event:HouseholdEvent|null;initialDate:string;onClose:()=>void;onSaved:(date:string)=>Promise<void>}){
  const draft=useDraft(event?`event-edit-${event.id}-${event.version}`:'household-event',{title:event?.title??'',description:event?.description??'',date:event?.date??initialDate,time:event?.time??'',location:event?.location??''});
  const action=useFormAction(async()=>{await onSaved(draft.value.date);await draft.clear();onClose();},!event);
  const change=(patch:Partial<typeof draft.value>)=>draft.setValue(value=>({...value,...patch}));
  const disabled=!draft.ready || action.locked;
  const invalidTime=!!draft.value.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(draft.value.time);
  return <Sheet title={event?'Edit household plan':'New plan'} busy={action.busy} onClose={onClose}>
    {draft.restored?<Text style={styles.notice}>Draft restored</Text>:null}
    <Field label="Plan title" value={draft.value.title} onChangeText={title=>change({title})} placeholder="e.g. Boiler inspection" maxLength={120} editable={!disabled}/>
    <DateField label="Date" value={draft.value.date} onChange={date=>change({date})} required disabled={disabled}/>
    <Field label="Time (optional)" value={draft.value.time} onChangeText={time=>change({time})} placeholder="18:30" maxLength={5} autoCorrect={false} error={invalidTime ? 'Use HH:mm (24-hour).' : undefined} editable={!disabled}/>
    <Field label="Place (optional)" value={draft.value.location} onChangeText={location=>change({location})} placeholder="e.g. At home" maxLength={160} editable={!disabled}/>
    <Field label="Details (optional)" value={draft.value.description} onChangeText={description=>change({description})} placeholder="What should your roommates know?" multiline maxLength={1000} editable={!disabled}/>
    {draft.error || action.error?<Text style={styles.error}>{draft.error || action.error}</Text>:null}
    <Button title={action.uncertain?'Retry save':event?'Save changes':'Save plan'} loading={action.busy} disabled={!draft.ready || (!action.uncertain && (!draft.value.title.trim() || !draft.value.date || invalidTime))} onPress={()=>{void action.submit(event?`/events/${event.id}`:'/events',{...draft.value,...(event?{expectedVersion:event.version}:{})},event?'PATCH':'POST');}}/>
    <Button title="Discard draft" secondary disabled={disabled} onPress={()=>{void draft.clear().then(onClose).catch(()=>action.setError('Could not clear this draft.'));}}/>
  </Sheet>;
}
