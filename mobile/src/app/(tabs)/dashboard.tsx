import { useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import Svg, { Circle } from 'react-native-svg';
import { Avatar, Button, colors, IconButton, Screen, Sheet, styles } from '../../components/ui';
import { Icon } from '../../components/icon';
import { ChoreCard } from '../../components/chore-card';
import { ChoreDetail } from '../../components/chore-detail';
import { AddChores } from '../../components/chore-forms';
import { AiChorePlanner } from '../../components/ai-chore-planner';
import { ReceiptSplitForm } from '../../components/receipt-split-form';
import { ReminderSettings } from '../../components/reminder-settings';
import { useSession } from '../../context/session';
import { useReminders } from '../../context/reminders';
import { useResource } from '../../hooks/use-resource';
import { useMembers } from '../../hooks/use-members';
import { usePendingActions } from '../../hooks/use-pending-actions';
import { ChoreFeed, localDate } from '../../lib/household';
import { activityLabel, activityTime } from '../../lib/chores';

function weekDates() {
  return Array.from({length:7},(_,i)=>{const date=new Date(`${localDate()}T12:00:00`);date.setDate(date.getDate()+i);return {key:`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`,day:date.toLocaleDateString('en-GB',{weekday:'short'}),number:date.getDate()};});
}
export default function Dashboard() {
  const {session,notice}=useSession();
  const resource=useResource<ChoreFeed>('/chores');
  const {members,error:membersError,refresh:refreshMembers}=useMembers();
  const {feed}=useReminders();
  const pending=usePendingActions(async()=>{await resource.refresh();},'chores');
  const moneyPending=usePendingActions(async()=>{},'money');
  const [form,setForm]=useState<'manual'|'ai-chores'|'receipt'|'reminders'|null>(null);
  const [selected,setSelected]=useState<string>();
  const [day,setDay]=useState(localDate());
  const [feedback,setFeedback]=useState('');
  if(!session)return null;
  const chores=resource.data?.chores??[];
  const active=chores.filter(c=>!c.completed);
  const mine=active.filter(c=>c.assignedMemberIds.includes(session.member.id)||!c.assignedMemberIds.length);
  const due=mine.filter(c=>day===localDate()? !c.dueDate || c.dueDate<=day:c.dueDate===day);
  const overdue=mine.filter(c=>c.dueDate && c.dueDate<localDate());
  const completed=chores.filter(c=>c.completed).length;
  const percentage=chores.length?Math.round(completed/chores.length*100):0;
  const selectedChore=chores.find(c=>c.id===selected);
  const refresh=async()=>{await Promise.all([resource.refresh(),refreshMembers()]);};
  const close=()=>setForm(null);
  const error=resource.error || membersError || pending.error || moneyPending.error;
  return <Screen tabs refreshing={resource.loading} onRefresh={()=>{void refresh();}} contentStyle={{gap:22}}>
    <View style={styles.row}><View style={{width:38,height:38,backgroundColor:colors.ink,borderRadius:12,alignItems:'center',justifyContent:'center'}}><Icon name="home" color="white" size={21}/></View><View style={styles.fill}><Text style={{fontSize:19,fontWeight:'800',letterSpacing:-0.6,color:colors.ink}}>roomie<Text style={{color:colors.primary}}> /</Text></Text><Text style={[styles.muted,{fontSize:11}]}>{session.apartment.name}</Text></View><IconButton icon="bell" label="Automatic reminders" onPress={()=>setForm('reminders')}/><Pressable accessibilityRole="button" accessibilityLabel="Open apartment" onPress={()=>router.navigate('/(tabs)/apartment')}><Avatar name={session.member.displayName} id={session.member.id} size={40}/></Pressable></View>
    <View style={{gap:7}}><Text style={styles.eyebrow}>{new Date().toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long'})}</Text><Text accessibilityRole="header" style={{fontSize:33,lineHeight:39,fontWeight:'800',letterSpacing:-1.2,color:colors.ink}}>One home.{'\n'}Everyone’s turn.</Text><Text style={styles.body}>Here’s the plan, {session.member.displayName.split(' ')[0]}.</Text></View>
    {notice || feedback?<Text style={styles.notice} accessibilityLiveRegion="polite">{feedback || notice}</Text>:null}
    {error?<View style={styles.card}><Text style={styles.error} accessibilityRole="alert">{error}</Text><Button title="Refresh home" secondary onPress={()=>{void refresh();}}/></View>:null}
    {pending.entries.length || moneyPending.entries.length?<View style={styles.card}><Text style={styles.label}>Finish an interrupted save</Text><Button title={pending.entries.length?'Confirm saved chore entry':'Confirm saved receipt or expense'} secondary onPress={()=>router.navigate(pending.entries.length?'/(tabs)/chores':'/(tabs)/money')}/></View>:null}
    <View style={[styles.card,styles.row,{padding:20,backgroundColor:colors.ink,borderWidth:0}]}><View style={[styles.fill,{gap:7}]}><Text style={[styles.eyebrow,{color:'#BFCBF5'}]}>YOUR APARTMENT AT A GLANCE</Text><Text style={{fontSize:24,fontWeight:'700',color:'white'}}>{resource.data?`${active.length} things to do`:'Getting the plan…'}</Text><Text style={{fontSize:13,lineHeight:20,color:'#D4DBEF'}}>{overdue.length?`${overdue.length} of your chores need a little attention.`:mine.length?`${mine.length} assigned to you. A little effort goes a long way.`:'Your part is all caught up.'}</Text></View><View accessible accessibilityLabel={`${percentage}% of apartment chores completed`} style={{width:78,height:78,alignItems:'center',justifyContent:'center'}}><Svg width={78} height={78} viewBox="0 0 80 80" style={{position:'absolute'}}><Circle cx={40} cy={40} r={33} fill="none" stroke="#344362" strokeWidth={6}/><Circle cx={40} cy={40} r={33} fill="none" stroke="#D5E58E" strokeWidth={6} strokeDasharray={`${2*Math.PI*33}`} strokeDashoffset={2*Math.PI*33*(1-percentage/100)} strokeLinecap="round" rotation={-90} origin="40,40"/></Svg><Text style={{fontSize:19,fontWeight:'800',color:'white'}}>{resource.data?`${percentage}%`:'—'}</Text></View></View>
    <View style={[styles.row,{gap:11}]}><View style={styles.fill}><Button title="+ Add chores" disabled={!members.length || !!pending.entries.length} onPress={()=>setForm('manual')}/></View><View style={styles.fill}><Button title="Plan with AI ✦" secondary disabled={!members.length || !!pending.entries.length} onPress={()=>setForm('ai-chores')}/></View></View>
    <Pressable accessibilityRole="button" accessibilityLabel="AI receipt scanner and equal split" disabled={!members.length || !!moneyPending.entries.length} onPress={()=>setForm('receipt')} style={[styles.card,styles.row,{backgroundColor:'#ECEBFF',borderColor:'#D9D7F7',padding:17}]}><View style={{width:45,height:45,backgroundColor:'white',borderRadius:14,alignItems:'center',justifyContent:'center'}}><Icon name="receipt" color={colors.primary} size={24}/></View><View style={styles.fill}><Text style={styles.section}>Bought things for home?</Text><Text style={[styles.muted,{marginTop:4}]}>Scan with AI. Review. Split with everyone.</Text></View><Icon name="arrow" size={20}/></Pressable>
    {feed?.nudges?.slice(0,2).map(nudge=><Pressable key={nudge.id} accessibilityRole="button" onPress={()=>setSelected(nudge.choreId)} style={[styles.card,{backgroundColor:colors.peach,gap:6}]}><Text style={styles.label}>A reminder from {nudge.displayName}</Text><Text style={styles.section}>{nudge.choreTitle}</Text><Text style={styles.body}>{nudge.message}</Text></Pressable>)}
    <View style={styles.row}><Text style={[styles.section,styles.fill]}>Your next seven days</Text><Pressable accessibilityRole="button" onPress={()=>router.navigate('/(tabs)/chores')} style={{minHeight:44,justifyContent:'center'}}><Text style={[styles.label,{color:colors.primary}]}>All chores →</Text></Pressable></View>
    <View style={[styles.row,{gap:6}]}>{weekDates().map(date=><Pressable key={date.key} accessibilityRole="button" accessibilityLabel={`Show your chores for ${date.day} ${date.number}`} accessibilityState={{selected:day===date.key}} onPress={()=>setDay(date.key)} style={{flex:1,paddingVertical:12,borderRadius:13,alignItems:'center',gap:8,backgroundColor:day===date.key?colors.primary:'white',borderWidth:1,borderColor:day===date.key?colors.primary:colors.line}}><Text style={{fontSize:10,fontWeight:'600',color:day===date.key?'white':colors.muted}}>{date.day}</Text><Text style={{fontSize:18,fontWeight:'700',color:day===date.key?'white':colors.ink}}>{date.number}</Text><View style={{height:4,width:4,borderRadius:2,backgroundColor:mine.some(c=>c.dueDate===date.key)?day===date.key?'white':colors.primary:'transparent'}}/></Pressable>)}</View>
    <View style={{gap:11}}>{due.length?due.slice(0,4).map(chore=><ChoreCard key={chore.id} chore={chore} members={members} memberId={session.member.id} onPress={()=>setSelected(chore.id)}/>):resource.data?<View style={[styles.card,styles.row,{backgroundColor:'white'}]}><View style={{width:40,height:40,borderRadius:12,backgroundColor:'#EDF3D7',alignItems:'center',justifyContent:'center'}}><Icon name="check" color={colors.ink}/></View><View style={styles.fill}><Text style={styles.label}>A clear day for you.</Text><Text style={styles.muted}>No chores due{day===localDate()?' today':' on this day'}. The shared board has everyone’s plan.</Text></View></View>:<ActivityIndicator color={colors.primary}/>}</View>
    <View style={styles.row}><Text style={[styles.section,styles.fill]}>Who’s on what</Text><Icon name="people" size={22}/></View>
    <View style={styles.card}>{members.map((member,index)=>{const tasks=active.filter(c=>c.assignedMemberIds.includes(member.id));return <View key={member.id} style={{gap:13}}>{index?<View style={styles.rule}/>:null}<View style={styles.row}><Avatar name={member.displayName} id={member.id} size={35}/><View style={styles.fill}><Text style={styles.label}>{member.displayName}{member.id===session.member.id?' · You':''}</Text><Text style={[styles.muted,{marginTop:3}]}>{resource.data?tasks.length?tasks.slice(0,2).map(c=>c.title).join(' · ')+(tasks.length>2?` +${tasks.length-2}`:''):'All caught up':'Loading assignments…'}</Text></View><Text style={{fontSize:16,fontWeight:'700',color:colors.primary}}>{resource.data?tasks.length:'—'}</Text></View></View>;})}{members.length===1?<Button title="Invite your roommates" secondary onPress={()=>router.navigate('/(tabs)/apartment')}/>:null}</View>
    <Pressable accessibilityRole="button" onPress={()=>router.navigate('/(tabs)/board')} style={[styles.card,styles.row,{backgroundColor:colors.peach,borderWidth:0}]}><Icon name="board" color={colors.ink}/><View style={styles.fill}><Text style={styles.section}>A note for the household?</Text><Text style={styles.muted}>Updates, requests and little thank-yous.</Text></View><Icon name="arrow"/></Pressable>
    {resource.data?.activity.length?<><Text style={styles.section}>Recently at home</Text><View style={styles.card}>{resource.data.activity.slice(0,3).map((item,index)=><Pressable key={item.id} accessibilityRole="button" onPress={()=>setSelected(item.choreId)} style={{gap:6,paddingVertical:5}}>{index?<View style={styles.rule}/>:null}<Text style={styles.label}>{item.displayName} {activityLabel(item)}</Text><Text style={styles.muted}>{item.choreTitle} · {activityTime(item.createdAt)}</Text>{item.message?<Text numberOfLines={2} style={styles.body}>{item.message}</Text>:null}</Pressable>)}</View></>:null}
    {form==='manual'?<AddChores members={members} onClose={close} onSaved={()=>resource.refresh()}/>:form==='ai-chores'?<AiChorePlanner members={members} onManual={()=>setForm('manual')} onClose={close} onSaved={()=>resource.refresh()}/>:form==='receipt'?<ReceiptSplitForm members={members} onClose={close} onSaved={async()=>{setFeedback('Receipt split saved. Everyone’s share is recorded.');}}/>:form==='reminders'?<Sheet title="Automatic reminders" onClose={close}><ReminderSettings choresOnly/></Sheet>:null}
    {selectedChore?<ChoreDetail chore={selectedChore} members={members} onClose={()=>setSelected(undefined)} onSaved={()=>resource.refresh()}/>:null}
  </Screen>;
}
