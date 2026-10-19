import { useState } from 'react';
import { ActivityIndicator, Platform, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Button, colors, Empty, Field, Header, IconButton, Screen, styles } from '../../components/ui';
import { useSession } from '../../context/session';
import { useResource } from '../../hooks/use-resource';
import { formatMoney, localDate } from '../../lib/household';
import { exportCsv } from '../../lib/export-csv';

type Report={month:string;totalMinor:number;yourShareMinor:number;expenseCount:number;entries:{id:string;description:string;totalMinor:number;yourShareMinor:number;payerName:string;createdAt:string;voidedAt:string|null}[]};
export default function Reports(){
  const {session,request}=useSession();
  const [month,setMonth]=useState(localDate().slice(0,7));
  const [input,setInput]=useState(month);
  const [error,setError]=useState('');
  const [sharing,setSharing]=useState(false);
  const feed=useResource<Report>(`/money/report?month=${month}`);
  if(!session)return null;
  const current=feed.data?.month===month?feed.data:undefined;
  const money=(minor:number)=>formatMoney(minor,session.apartment.currency);
  function apply(value:string){
    if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(value) || value.startsWith('0000-')){setError('Enter a month as YYYY-MM, for example 2026-10.');return;}
    setError('');setMonth(value);setInput(value);
  }
  function changeMonth(offset:number){
    const date=new Date(`${month}-01T12:00:00Z`);date.setUTCMonth(date.getUTCMonth()+offset);apply(date.toISOString().slice(0,7));
  }
  async function share(){
    if(sharing)return;setSharing(true);setError('');
    try{const result=await request<{filename:string;csv:string}>(`/money/export?month=${month}`,{timeoutMs:20000});await exportCsv(result.filename,result.csv);}catch(e){setError(e instanceof Error?e.message:'Could not export this month.');}finally{setSharing(false);}
  }
  return <Screen tabs refreshing={feed.loading} onRefresh={()=>{void feed.refresh();}}>
    <Header title="Spending reports" subtitle="Shared spending, month by month." apartment={session.apartment.name} right={<IconButton icon="back" label="Back to apartment" onPress={()=>router.navigate('/(tabs)/apartment')}/>}/>
    <View style={styles.row}><IconButton icon="back" label="Previous month" onPress={()=>changeMonth(-1)}/><Text style={[styles.title,styles.fill,{textAlign:'center'}]}>{new Date(`${month}-01T12:00:00Z`).toLocaleDateString('en-GB',{month:'long',year:'numeric',timeZone:'UTC'})}</Text><Button title="Next ›" secondary onPress={()=>changeMonth(1)}/></View>
    <Field label="Open a month (YYYY-MM)" value={input} onChangeText={setInput} placeholder="2026-10" maxLength={7}/><Button title="Show month" secondary onPress={()=>apply(input.trim())}/>
    {feed.error || error?<Text style={styles.error}>{error || feed.error}</Text>:null}
    {!current && feed.loading?<ActivityIndicator color={colors.primary}/>:null}
    {current?<><View style={[styles.card,{backgroundColor:colors.lime}]}><Text style={styles.eyebrow}>Household spending</Text><Text style={styles.number}>{money(current.totalMinor)}</Text><Text style={styles.label}>Your share: {money(current.yourShareMinor)}</Text><Text style={styles.muted}>{current.expenseCount} active expenses · corrected/voided expenses excluded from totals</Text></View>
      <Button title={Platform.OS==='web'?'Download monthly CSV':'Share monthly CSV text'} loading={sharing} onPress={()=>{void share();}}/>
      <Text style={styles.muted}>The export includes expenses, recorded payments and contribution entries for this month, with corrections and participant shares. It does not change balances.{Platform.OS!=='web'?' Android shares CSV as text; the browser downloads a .csv file.':''}</Text>
      <Text style={styles.section}>Expense history</Text>{current.entries.map(entry=><View key={entry.id} style={[styles.card,entry.voidedAt && {opacity:0.6}]}><View style={styles.row}><Text style={[styles.label,styles.fill]}>{entry.description}</Text><Text style={styles.label}>{money(entry.totalMinor)}</Text></View><Text style={styles.muted}>{new Date(entry.createdAt).toLocaleDateString('en-GB')} · Paid by {entry.payerName}{entry.voidedAt?' · Voided':''}</Text><Text style={styles.body}>Your share: {money(entry.yourShareMinor)}</Text></View>)}
      {!current.entries.length?<View style={styles.card}><Empty icon="receipt" title="No expenses this month" body="Shared purchases recorded during this month will appear here."/></View>:null}
      {current.entries.length===200?<Text style={styles.muted}>Showing the latest 200 expenses. Monthly totals cover the full month; the export contains up to 10,000 financial entries.</Text>:null}
    </>:null}
  </Screen>;
}
