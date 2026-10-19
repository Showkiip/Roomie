import { useState } from 'react';
import { ActivityIndicator, Platform, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Button, colors, Empty, Field, Header, IconButton, Screen, Sheet, styles } from '../../components/ui';
import { DateField } from '../../components/date-field';
import { PhotoAttachment } from '../../components/photo-attachment';
import { useSession } from '../../context/session';
import { useResource, useFormAction } from '../../hooks/use-resource';
import { usePendingActions } from '../../hooks/use-pending-actions';
import { useDraft } from '../../hooks/use-draft';
import { formatMoney, localDate, parseAmount } from '../../lib/household';
import { exportCsv } from '../../lib/export-csv';
import { writeLocal } from '../../lib/draft-storage';

type PersonalExpense={id:string;description:string;amountMinor:number;date:string;notes:string;version:number};
export default function Personal(){
  const {session,request}=useSession();
  const [month,setMonth]=useState(localDate().slice(0,7));
  const [input,setInput]=useState(month),[error,setError]=useState('');
  const [adding,setAdding]=useState(false),[sharing,setSharing]=useState(false);
  const [editing,setEditing]=useState<PersonalExpense|null>(null),[removing,setRemoving]=useState<PersonalExpense|null>(null),[photo,setPhoto]=useState<PersonalExpense|null>(null);
  const feed=useResource<{month:string;expenses:PersonalExpense[];totalMinor:number}>(`/personal-expenses?month=${month}`);
  const action=useFormAction(async()=>{await feed.refresh();setRemoving(null);});
  const pending=usePendingActions(async()=>{if(session)await writeLocal(`roomie.draft.${session.member.id}.personal-expense`,null);await feed.refresh();},'personal');
  if(!session)return null;
  const current=feed.data?.month===month?feed.data:undefined;
  const money=(minor:number)=>formatMoney(minor,session.apartment.currency);
  async function share(){if(sharing)return;setSharing(true);setError('');try{const data=await request<{filename:string;csv:string}>(`/personal-expenses/export?month=${month}`);await exportCsv(data.filename,data.csv);}catch(e){setError(e instanceof Error?e.message:'Could not export.');}finally{setSharing(false);}}
  return <Screen tabs refreshing={feed.loading} onRefresh={()=>{void feed.refresh();}}>
    <Header title="My private expenses" subtitle="Just for you. Separate from household debts." right={<IconButton icon="back" label="Back to apartment" onPress={()=>router.navigate('/(tabs)/apartment')}/>}/>
    <Text style={styles.notice}>Roommates cannot read these entries or photos. They do not affect shared balances, household reports or contribution funds.</Text>
    <View style={[styles.card,{backgroundColor:colors.lime}]}><Text style={styles.eyebrow}>{month} · Personal spending</Text><Text style={styles.number}>{current?money(current.totalMinor):'—'}</Text></View>
    <View style={styles.row}><View style={styles.fill}><Field label="Month (YYYY-MM)" value={input} onChangeText={setInput} maxLength={7}/></View><Button title="Show" secondary onPress={()=>{if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(input) || input.startsWith('0000-'))setError('Enter a month as YYYY-MM.');else{setMonth(input);setError('');}}}/></View>
    <Button title="+ Add personal expense" disabled={!!pending.entries.length} onPress={()=>setAdding(true)}/>
    <Button title={Platform.OS==='web'?'Download personal CSV':'Share personal CSV text'} secondary loading={sharing} onPress={()=>{void share();}}/>
    {feed.error || action.error || pending.error || error?<Text style={styles.error}>{error || feed.error || action.error || pending.error}</Text>:null}
    {pending.entries.map(entry=><Button key={entry.id} title="Confirm saved personal expense" loading={pending.busy===entry.id} onPress={()=>{void pending.retry(entry);}}/>)}
    {feed.loading && !current?<ActivityIndicator color={colors.primary}/>:null}
    {current?.expenses.map(expense=><View key={expense.id} style={styles.card}><View style={styles.row}><Text style={[styles.section,styles.fill]}>{expense.description}</Text><Text style={styles.label}>{money(expense.amountMinor)}</Text></View><Text style={styles.muted}>{expense.date}</Text>{expense.notes?<Text style={styles.body}>{expense.notes}</Text>:null}<Button title="Reference photo" secondary onPress={()=>setPhoto(expense)}/><View style={styles.row}><View style={styles.fill}><Button title="Edit" secondary onPress={()=>setEditing(expense)}/></View><View style={styles.fill}><Button title="Delete" secondary onPress={()=>setRemoving(expense)}/></View></View></View>)}
    {current && !current.expenses.length?<View style={styles.card}><Empty icon="receipt" title="No personal expenses this month" body="Add your own purchases here. Shared apartment spending belongs in shared expenses."/></View>:null}
    {adding || editing?<PersonalForm expense={editing} currency={session.apartment.currency} onClose={()=>{setAdding(false);setEditing(null);}} onSaved={()=>feed.refresh()}/>:null}
    {removing?<Sheet title="Delete personal expense?" busy={action.busy} onClose={()=>setRemoving(null)}><Text style={styles.body}>{removing.description}</Text><Text style={styles.muted}>Its saved reference photo is also removed.</Text>{action.error?<Text style={styles.error}>{action.error}</Text>:null}<Button title="Confirm delete expense" loading={action.busy} onPress={()=>{void action.submit(`/personal-expenses/${removing.id}`,{expectedVersion:removing.version},'DELETE');}}/><Button title="Keep expense" secondary onPress={()=>setRemoving(null)}/></Sheet>:null}
    {photo?<PhotoAttachment type="personal" id={photo.id} title={photo.description} editable onClose={()=>setPhoto(null)}/>:null}
  </Screen>;
}
function PersonalForm({expense,currency,onClose,onSaved}:{expense:PersonalExpense|null;currency:string;onClose:()=>void;onSaved:()=>Promise<void>}){
  const draft=useDraft(expense?`personal-edit-${expense.id}-${expense.version}`:'personal-expense',{description:expense?.description??'',amount:expense?(expense.amountMinor/100).toFixed(2):'',date:expense?.date??localDate(),notes:expense?.notes??''});
  const action=useFormAction(async()=>{await onSaved();await draft.clear();onClose();},!expense);
  const change=(patch:Partial<typeof draft.value>)=>draft.setValue(value=>({...value,...patch}));
  const disabled=!draft.ready || action.locked;
  return <Sheet title={expense?'Edit personal expense':'Your own expense'} busy={action.locked} onClose={onClose}>
    <Field label="Expense name" value={draft.value.description} onChangeText={description=>change({description})} maxLength={120} editable={!disabled}/>
    <Field label={`Amount (${currency})`} value={draft.value.amount} onChangeText={amount=>change({amount})} keyboardType="decimal-pad" maxLength={12} placeholder="0.00" editable={!disabled}/>
    <DateField label="Expense date" value={draft.value.date} onChange={date=>change({date})} required disabled={disabled}/>
    <Field label="Notes (optional)" value={draft.value.notes} onChangeText={notes=>change({notes})} multiline maxLength={500} editable={!disabled}/>
    {action.error || draft.error?<Text style={styles.error}>{action.error || draft.error}</Text>:null}
    <Button title={action.uncertain?'Confirm this same expense':'Save personal expense'} loading={action.busy} disabled={!draft.ready || (!action.uncertain && (!draft.value.description.trim() || !parseAmount(draft.value.amount) || !draft.value.date))} onPress={()=>{void action.submit(expense?`/personal-expenses/${expense.id}`:'/personal-expenses',{description:draft.value.description,amountMinor:parseAmount(draft.value.amount),date:draft.value.date,notes:draft.value.notes,...(expense?{expectedVersion:expense.version}:{})},expense?'PATCH':'POST');}}/>
    <Button title="Discard personal draft" secondary disabled={disabled} onPress={()=>{void draft.clear().then(onClose).catch(()=>action.setError('Could not clear this draft.'));}}/>
  </Sheet>;
}
