import { useState } from 'react';
import { Text, View } from 'react-native';
import { useSession } from '../context/session';
import { useDraft } from '../hooks/use-draft';
import { useFormAction, useResource } from '../hooks/use-resource';
import type { Member } from '../lib/api';
import { formatMoney, parseAmount } from '../lib/household';
import { equalReceiptShares } from '../lib/receipt-split';
import { Avatar, Button, colors, Field, IconButton, MemberPicker, Sheet, styles } from './ui';
import { Icon } from './icon';
import { ReceiptScanner } from './receipt-scanner';

export function ReceiptSplitForm({members,onClose,onSaved}:{members:Member[];onClose:()=>void;onSaved:()=>Promise<void>}) {
  const {session}=useSession();
  const capabilities=useResource<{scanningEnabled:boolean}>('/receipts/capabilities');
  const [scanning,setScanning]=useState(false);
  const draft=useDraft('quick-receipt',{description:'Shared groceries',paidBy:session!.member.id,selected:members.map(m=>m.id),items:[{name:'',price:''}],printedTotal:''});
  const {description,paidBy,items,printedTotal}=draft.value;
  const selected=draft.value.selected.filter(id=>members.some(m=>m.id===id));
  const update=(patch:Partial<typeof draft.value>)=>draft.setValue(current=>({...current,...patch}));
  const action=useFormAction(async()=>{await onSaved();await draft.clear();onClose();},true);
  const locked=action.locked || !draft.ready;
  const total=items.reduce((sum,item)=>sum+(parseAmount(item.price)??0),0);
  const shares=equalReceiptShares(total,selected);
  const mismatch=!!printedTotal && parseAmount(printedTotal)!==total;
  const invalid=items.some(item=>!item.name.trim() || !parseAmount(item.price)) || !items.length || !total || total>100000000;
  const fmt=(value:number)=>formatMoney(value,session!.apartment.currency);
  const changeItem=(index:number,patch:Partial<typeof items[number]>)=>update({items:items.map((item,i)=>i===index?{...item,...patch}:item)});
  return <>
    <Sheet title="Scan & split" onClose={onClose} busy={action.busy}>
      <View style={[styles.card,{backgroundColor:colors.lilac,borderWidth:0}]}><View style={styles.row}><Icon name="sparkles"/><Text style={[styles.section,styles.fill]}>One receipt. Everyone’s share.</Text></View><Text style={styles.muted}>AI reads the items. Roomie calculates equal shares. You check everything before saving.</Text></View>
      {draft.restored?<Text style={styles.notice}>Your unsaved receipt is ready to continue.</Text>:null}
      <Text style={styles.eyebrow}>01 / Read the receipt</Text>
      <Button title="Scan or upload receipt" secondary disabled={locked} onPress={()=>setScanning(true)}/>
      {!capabilities.data?.scanningEnabled?<Text style={styles.muted}>{capabilities.loading?'Checking photo scanning…':'Photo scanning is unavailable right now. Add items below and Roomie will still split the total.'}</Text>:null}
      {capabilities.error?<Text style={styles.error}>{capabilities.error}</Text>:null}
      <Text style={styles.eyebrow}>02 / Review items & payer</Text>
      <Field label="Receipt name" value={description} onChangeText={description=>update({description})} maxLength={120} editable={!locked}/>
      <Text style={styles.label}>Who paid?</Text><MemberPicker members={members} selected={[paidBy]} disabled={locked} onSelect={id=>{if(id)update({paidBy:id});}}/>
      {items.map((item,index)=><View key={index} style={[styles.card,{padding:14,gap:10}]}><Field label={`Item ${index+1}`} value={item.name} placeholder="e.g. Milk" maxLength={120} editable={!locked} onChangeText={name=>changeItem(index,{name})}/><View style={[styles.row,{alignItems:'flex-end'}]}><View style={styles.fill}><Field label={`Item ${index+1} price (${session!.apartment.currency})`} value={item.price} placeholder="0.00" keyboardType="decimal-pad" editable={!locked} onChangeText={price=>changeItem(index,{price})}/></View><IconButton icon="trash" label={`Remove item ${index+1}`} disabled={locked || items.length===1} onPress={()=>update({items:items.filter((_,i)=>i!==index)})}/></View></View>)}
      <Button title="+ Add item" secondary disabled={locked || items.length>=100} onPress={()=>update({items:[...items,{name:'',price:''}]})}/>
      <Field label={`Printed receipt total (${session!.apartment.currency}, optional)`} value={printedTotal} placeholder="Check against the receipt" keyboardType="decimal-pad" editable={!locked} onChangeText={printedTotal=>update({printedTotal})}/>
      {mismatch?<Text style={styles.error} accessibilityRole="alert">Items add up to {fmt(total)}. Check missing items, discounts and the printed total before saving.</Text>:null}
      <Text style={styles.eyebrow}>03 / Review the equal split</Text>
      <Text style={styles.muted}>Everyone is selected by default. Untick anyone who is not sharing this purchase.</Text>
      <MemberPicker members={members} selected={selected} multiple disabled={locked} onSelect={id=>{if(id)update({selected:selected.includes(id)?selected.filter(x=>x!==id):[...selected,id]});}}/>
      <View style={[styles.card,{backgroundColor:colors.lilac}]}><View style={styles.row}><Text style={[styles.section,styles.fill]}>Receipt total</Text><Text style={styles.title}>{fmt(total)}</Text></View><View style={styles.rule}/>{shares.map(share=>{const m=members.find(m=>m.id===share.memberId)!;return <View key={m.id} style={styles.row}><Avatar name={m.displayName} id={m.id} size={28}/><Text style={[styles.label,styles.fill]}>{m.displayName}{m.id===session!.member.id?' (you)':''}</Text><Text style={styles.label}>{fmt(share.amountMinor)}</Text></View>;})}<Text style={styles.muted}>Any remaining cents are shared automatically, so every cent is accounted for.</Text></View>
      {action.error || draft.error?<Text style={styles.error} accessibilityRole="alert">{action.error || draft.error}</Text>:null}
      <Button title={action.uncertain?'Confirm this same split':'Confirm & save equal split'} loading={action.busy} disabled={!draft.ready || (!action.uncertain && (invalid || mismatch || !selected.length || !description.trim() || !members.some(m=>m.id===paidBy)))} onPress={()=>{void action.submit('/receipts/quick-split',{description,paidBy,memberIds:selected,items:items.map(item=>({name:item.name,amountMinor:parseAmount(item.price)})),printedTotalMinor:printedTotal?parseAmount(printedTotal):null});}}/>
      <Text style={styles.muted}>Saving records the shared expense and updates apartment balances. Roomie does not transfer money.</Text>
      <Button title="Discard receipt draft" secondary disabled={locked} onPress={()=>{void draft.clear().then(onClose).catch(()=>action.setError('Could not clear this draft.'));}}/>
    </Sheet>
    {scanning?<ReceiptScanner onClose={()=>setScanning(false)} onRead={result=>{update({...(result.store?{description:result.store}:{}),items:result.items.map(item=>({name:item.name,price:(item.amountMinor/100).toFixed(2)})),printedTotal:result.totalMinor==null?'':(result.totalMinor/100).toFixed(2)});setScanning(false);}}/>:null}
  </>;
}
