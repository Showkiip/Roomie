import { useState } from 'react';
import { PhotoAttachment } from '../../components/photo-attachment';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { Avatar, Button, colors, Empty, Field, Header, IconButton, Screen, Sheet, styles } from '../../components/ui';
import { useSession } from '../../context/session';
import { useMembers } from '../../hooks/use-members';
import { useResource, useFormAction } from '../../hooks/use-resource';
import { useDraft } from '../../hooks/use-draft';
import { usePendingActions } from '../../hooks/use-pending-actions';
import type { ShoppingItem } from '../../lib/api';
import { writeLocal } from '../../lib/draft-storage';

type ShoppingList={id:string;name:string;tag:string;isDefault:boolean;createdBy:string;version:number};
type ShoppingFeed={items:ShoppingItem[];lists:ShoppingList[];suggestions:string[]};
export default function Shopping(){
  const {session}=useSession();
  const {members}=useMembers();
  const resource=useResource<ShoppingFeed>('/shopping');
  const [listId,setListId]=useState('');
  const [filter,setFilter]=useState('pending');
  const [query,setQuery]=useState('');
  const [sort,setSort]=useState('custom');
  const [adding,setAdding]=useState<string|null>(null);
  const [editing,setEditing]=useState<ShoppingItem|null>(null);
  const [photo,setPhoto]=useState<ShoppingItem|null>(null);
  const [removing,setRemoving]=useState<ShoppingItem|null>(null);
  const [listForm,setListForm]=useState<ShoppingList|'new'|null>(null);
  const action=useFormAction(async()=>{await resource.refresh();setRemoving(null);});
  const pending=usePendingActions(async entry=>{
    if(session && entry.path==='/shopping'){const body=entry.options.body as {listId?:string};await writeLocal(`roomie.draft.${session.member.id}.shopping-item-${body.listId}`,null);}
    await resource.refresh();
  },'shopping');
  if(!session)return null;
  const lists=resource.data?.lists??[];
  const selected=lists.find(l=>l.id===listId)??lists[0];
  const items=(resource.data?.items??[]).filter(i=>i.listId===selected?.id);
  const visible=items.filter(i=>(filter==='all' || (filter==='purchased'?i.purchased:!i.purchased)) && `${i.name} ${i.quantity} ${i.notes}`.toLowerCase().includes(query.trim().toLowerCase())).sort((a,b)=>sort==='name'?a.name.localeCompare(b.name):sort==='newest'?b.createdAt.localeCompare(a.createdAt):a.sortOrder-b.sortOrder || a.id.localeCompare(b.id));
  const available=(resource.data?.suggestions.length?resource.data.suggestions:['Milk','Bread','Eggs']).filter(name=>!items.some(i=>!i.purchased && i.name.toLowerCase()===name.toLowerCase())).slice(0,5);
  const busy=action.busy || !!pending.busy;
  return <Screen tabs refreshing={resource.loading} onRefresh={()=>{void resource.refresh();}}>
    <Header apartment={session.apartment.name} title="Shopping" subtitle="The right things. In the right list." right={<IconButton icon="plus" label="Create shopping list" disabled={busy || !!pending.entries.length} onPress={()=>setListForm('new')}/>}/>
    <View style={styles.chips}>{lists.map(list=><Pressable key={list.id} accessibilityRole="button" accessibilityState={{selected:selected?.id===list.id}} onPress={()=>setListId(list.id)} style={[styles.chip,selected?.id===list.id && styles.selectedChip]}><Text style={styles.chipText}>{list.name}{list.tag?` · #${list.tag}`:''}</Text></Pressable>)}</View>
    <View style={[styles.card,{backgroundColor:colors.peach}]}><View style={styles.row}><View style={styles.fill}><Text style={styles.section}>{selected?.name??'Your shared lists'}</Text><Text style={styles.muted}>{items.filter(i=>!i.purchased).length} to buy · {items.filter(i=>i.purchased).length} purchased</Text></View>{selected?.createdBy===session.member.id?<IconButton icon="edit" label="Edit shopping list" onPress={()=>setListForm(selected)}/>:null}</View><Button title="+ Add an item" disabled={!selected || !!pending.entries.length} onPress={()=>setAdding('')}/></View>
    {available.length?<View style={styles.chips}><Text style={[styles.muted,{paddingTop:12}]}>Quick picks:</Text>{available.map(name=><Pressable key={name} accessibilityRole="button" disabled={!selected || !!pending.entries.length} onPress={()=>setAdding(name)} style={styles.chip}><Text style={styles.chipText}>+ {name}</Text></Pressable>)}</View>:null}
    <View style={styles.chips}>{[['pending','To buy'],['purchased','Purchased'],['all','All']].map(([value,label])=><Pressable key={value} accessibilityRole="button" accessibilityState={{selected:filter===value}} onPress={()=>setFilter(value)} style={[styles.chip,filter===value && styles.selectedChip]}><Text style={styles.chipText}>{label}</Text></Pressable>)}</View>
    <Field label="Search this list" value={query} onChangeText={setQuery} placeholder="Item, quantity or note…"/>
    <View style={styles.chips}>{[['custom','My order'],['name','A–Z'],['newest','Newest']].map(([value,label])=><Pressable key={value} accessibilityRole="button" accessibilityState={{selected:sort===value}} onPress={()=>setSort(value)} style={[styles.chip,sort===value && styles.selectedChip]}><Text style={styles.chipText}>{label}</Text></Pressable>)}</View>
    {resource.error || action.error || pending.error?<Text style={styles.error} accessibilityRole="alert">{resource.error || action.error || pending.error}</Text>:null}
    {pending.entries.map(entry=><Button key={entry.id} title={`Confirm ${entry.label}`} loading={pending.busy===entry.id} disabled={busy} onPress={()=>{void pending.retry(entry);}}/>)}
    {resource.loading && !resource.data?<ActivityIndicator color={colors.primary}/>:null}
    {visible.map(item=><View key={item.id} style={styles.card}><View style={styles.row}>
      <Pressable accessibilityRole="checkbox" accessibilityLabel={`Mark ${item.name} as ${item.purchased?'needed':'purchased'}`} accessibilityState={{checked:item.purchased,disabled:busy}} disabled={busy} onPress={()=>{void action.submit(`/shopping/${item.id}`,{purchased:!item.purchased,expectedVersion:item.version},'PATCH');}} style={[styles.chip,{minWidth:44,alignItems:'center',backgroundColor:item.purchased?colors.lime:'white'}]}><Text style={{color:colors.primary,fontSize:20}}>{item.purchased?'✓':'○'}</Text></Pressable>
      <View style={styles.fill}><Text style={[styles.section,item.purchased && {textDecorationLine:'line-through',color:colors.muted}]}>{item.name}</Text>{item.quantity?<Text style={styles.label}>{item.quantity}</Text>:null}</View><IconButton icon="edit" label={`Edit ${item.name}`} disabled={busy} onPress={()=>setEditing(item)}/><IconButton icon="trash" label={`Remove ${item.name}`} disabled={busy} onPress={()=>setRemoving(item)}/>
    </View>{item.notes?<Text style={styles.body}>{item.notes}</Text>:null}<Button title={`Photo · ${item.name}`} secondary disabled={busy} onPress={()=>setPhoto(item)}/><View style={styles.row}><Avatar name={members.find(m=>m.id===item.createdBy)?.displayName??'Roommate'} id={item.createdBy} size={24}/><Text style={[styles.muted,styles.fill]}>Added by {members.find(m=>m.id===item.createdBy)?.displayName??'a roommate'}</Text>{sort==='custom'?['up','down'].map(direction=><Pressable key={direction} accessibilityRole="button" accessibilityLabel={`Move ${item.name} ${direction}`} disabled={busy || !!query.trim()} onPress={()=>{void action.submit(`/shopping/${item.id}/move`,{direction,expectedVersion:item.version});}} style={styles.chip}><Text style={styles.chipText}>{direction==='up'?'↑':'↓'}</Text></Pressable>):null}</View></View>)}
    {resource.data && !visible.length?<View style={styles.card}><Empty icon="shopping" title={query?'No matching items':filter==='purchased'?'Nothing purchased yet':'Your list is clear'} body="Add an item, choose a quick pick, or open another list."/></View>:null}
    {selected && (adding!==null || editing)?<ItemForm key={editing?.id??'new'} item={editing} initialName={adding??''} list={selected} lists={lists} onClose={()=>{setAdding(null);setEditing(null);}} onSaved={()=>resource.refresh()}/>:null}
    {photo?<PhotoAttachment type="shopping" id={photo.id} title={photo.name} editable onClose={()=>setPhoto(null)}/>:null}
    {listForm?<ListForm list={listForm==='new'?null:listForm} onClose={()=>setListForm(null)} onSaved={()=>resource.refresh()}/>:null}
    {removing?<Sheet title="Remove this item?" busy={action.busy} onClose={()=>setRemoving(null)}><Text style={styles.body}>{removing.name}</Text><Button title="Confirm remove" loading={action.busy} onPress={()=>{void action.submit(`/shopping/${removing.id}`,{expectedVersion:removing.version},'DELETE');}}/><Button title="Keep item" secondary disabled={busy} onPress={()=>setRemoving(null)}/>{action.error?<Text style={styles.error}>{action.error}</Text>:null}</Sheet>:null}
  </Screen>;
}
function ItemForm({item,initialName,list,lists,onClose,onSaved}:{item:ShoppingItem|null;initialName:string;list:ShoppingList;lists:ShoppingList[];onClose:()=>void;onSaved:()=>Promise<void>}){
  const draft=useDraft(item?`shopping-edit-${item.id}-${item.version}`:`shopping-item-${list.id}`,{name:item?.name??initialName,quantity:item?.quantity??'',notes:item?.notes??'',listId:item?.listId??list.id});
  const [version]=useState(item?.version);
  const action=useFormAction(async()=>{await onSaved();await draft.clear();onClose();},!item);
  const change=(patch:Partial<typeof draft.value>)=>draft.setValue(value=>({...value,...patch}));
  const disabled=!draft.ready || action.locked;
  return <Sheet title={item?'Edit shopping item':'What does home need?'} busy={action.locked} onClose={onClose}>
    <Field label="Item name" value={draft.value.name} onChangeText={name=>change({name})} placeholder="e.g. Milk" maxLength={120} editable={!disabled}/>
    <Field label="Quantity (optional)" value={draft.value.quantity} onChangeText={quantity=>change({quantity})} placeholder="e.g. 2 bottles, 1 kg" maxLength={40} editable={!disabled}/>
    <Field label="Notes (optional)" value={draft.value.notes} onChangeText={notes=>change({notes})} placeholder="e.g. Oat milk, unsweetened" multiline maxLength={500} editable={!disabled}/>
    <Text style={styles.label}>Shopping list</Text><View style={styles.chips}>{lists.map(l=><Pressable key={l.id} accessibilityRole="button" accessibilityState={{selected:draft.value.listId===l.id}} disabled={disabled} onPress={()=>change({listId:l.id})} style={[styles.chip,draft.value.listId===l.id && styles.selectedChip]}><Text style={styles.chipText}>{l.name}</Text></Pressable>)}</View>
    {draft.restored?<Text style={styles.notice}>Your unfinished item was restored.</Text>:null}
    {action.error || draft.error?<Text style={styles.error}>{action.error || draft.error}</Text>:null}
    <Button title={action.uncertain?'Confirm this same item':item?'Save changes':'Add item'} loading={action.busy} disabled={!draft.ready || (!action.uncertain && !draft.value.name.trim())} onPress={()=>{void action.submit(item?`/shopping/${item.id}/details`:'/shopping',{...draft.value,...(item?{expectedVersion:version}:{})},item?'PATCH':'POST');}}/>
    <Button title="Discard item draft" secondary disabled={disabled} onPress={()=>{void draft.clear().then(onClose).catch(()=>action.setError('Could not clear this draft.'));}}/>
  </Sheet>;
}
function ListForm({list,onClose,onSaved}:{list:ShoppingList|null;onClose:()=>void;onSaved:()=>Promise<void>}){
  const [name,setName]=useState(list?.name??'');const [tag,setTag]=useState(list?.tag??'');const [removing,setRemoving]=useState(false);
  const action=useFormAction(async()=>{await onSaved();onClose();},!list);
  return <Sheet title={list?'Edit shopping list':'New shopping list'} busy={action.locked} onClose={onClose}>
    <Field label="List name" value={name} onChangeText={setName} placeholder="e.g. Groceries or Hardware store" maxLength={80} editable={!action.locked}/>
    <Field label="Tag (optional)" value={tag} onChangeText={setTag} placeholder="e.g. weekly" maxLength={30} editable={!action.locked}/>
    {action.error?<Text style={styles.error}>{action.error}</Text>:null}<Button title={action.uncertain?'Confirm this same list':list?'Save list':'Create list'} loading={action.busy} disabled={!action.uncertain && !name.trim()} onPress={()=>{void action.submit(list?`/shopping-lists/${list.id}`:'/shopping-lists',{name,tag,...(list?{expectedVersion:list.version}:{})},list?'PATCH':'POST');}}/>
    {list && !list.isDefault?removing?<><Text style={styles.notice}>Move or remove all items before deleting this list.</Text><Button title="Confirm delete list" secondary disabled={action.locked} onPress={()=>{void action.submit(`/shopping-lists/${list.id}`,{expectedVersion:list.version},'DELETE');}}/></>:<Button title="Delete list" secondary disabled={action.locked} onPress={()=>setRemoving(true)}/>:null}
  </Sheet>;
}
