import { useState } from 'react';
import { router } from 'expo-router';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { PhotoAttachment } from '../../components/photo-attachment';
import { Icon } from '../../components/icon';
import { Avatar, Button, colors, Empty, Field, Header, IconButton, Screen, Sheet, styles } from '../../components/ui';
import { useSession } from '../../context/session';
import { useMembers } from '../../hooks/use-members';
import { useResource, useFormAction } from '../../hooks/use-resource';
import { useDraft } from '../../hooks/use-draft';
import { usePendingActions } from '../../hooks/use-pending-actions';
import type { Member, ShoppingItem, ShoppingPriority } from '../../lib/api';
import { writeLocal } from '../../lib/draft-storage';

type ShoppingList = { id: string; name: string; tag: string; isDefault: boolean; createdBy: string; version: number };
type ShoppingFeed = { items: ShoppingItem[]; lists: ShoppingList[]; suggestions: string[] };
const priorities = [
  { value: 'high', label: 'High priority', detail: 'Buy first', color: '#9E3329', background: '#FFF0ED', rank: 0 },
  { value: 'normal', label: 'Normal priority', detail: 'For this trip', color: '#405AE6', background: '#EEF1FF', rank: 1 },
  { value: 'low', label: 'Low priority', detail: 'Can wait', color: '#586575', background: '#EDF1F5', rank: 2 },
] as const;
const priorityInfo = (value: ShoppingPriority) => priorities.find(priority => priority.value === value) ?? priorities[1];

export default function Shopping() {
  const { session } = useSession();
  const { members, error: membersError, refresh: refreshMembers } = useMembers();
  const resource = useResource<ShoppingFeed>('/shopping');
  const [listId, setListId] = useState('');
  const [filter, setFilter] = useState('pending');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('priority');
  const [showTools, setShowTools] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);
  const [editing, setEditing] = useState<ShoppingItem | null>(null);
  const [photo, setPhoto] = useState<ShoppingItem | null>(null);
  const [removing, setRemoving] = useState<ShoppingItem | null>(null);
  const [message, setMessage] = useState('');
  const [changing, setChanging] = useState<string>();
  const [listForm, setListForm] = useState<ShoppingList | 'new' | null>(null);
  const action = useFormAction(async () => { await resource.refresh(); setRemoving(null); });
  const refresh = async () => { action.setError(''); await Promise.all([resource.refresh(), refreshMembers()]); };
  const pending = usePendingActions(async entry => {
    if (session && entry.path === '/shopping') {
      const body = entry.options.body as { listId?: string };
      await writeLocal(`roomie.draft.${session.member.id}.shopping-item-${body.listId}`, null);
    }
    await resource.refresh();
  }, 'shopping');
  if (!session) return null;
  const lists = resource.data?.lists ?? [];
  const selected = lists.find(list => list.id === listId) ?? lists[0];
  const items = (resource.data?.items ?? []).filter(item => item.listId === selected?.id);
  const toBuy = items.filter(item => !item.purchased);
  const bought = items.filter(item => item.purchased);
  const urgent = toBuy.filter(item => item.priority === 'high');
  const visible = items.filter(item => (filter === 'all' || (filter === 'purchased' ? item.purchased : !item.purchased)) &&
    (priorityFilter === 'all' || item.priority === priorityFilter) &&
    `${item.name} ${item.quantity} ${item.notes}`.toLowerCase().includes(query.trim().toLowerCase())).sort((a, b) =>
    Number(a.purchased) - Number(b.purchased) ||
    (sort === 'priority' ? priorityInfo(a.priority).rank - priorityInfo(b.priority).rank :
      sort === 'name' ? a.name.localeCompare(b.name) : sort === 'newest' ? b.createdAt.localeCompare(a.createdAt) : 0) ||
    a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));
  const sections = sort === 'priority' ? [
    ...priorities.map(priority => ({ label: `${priority.label} · ${priority.detail.toLowerCase()}`, items: visible.filter(item => !item.purchased && item.priority === priority.value) })),
    { label: 'Bought', items: visible.filter(item => item.purchased) },
  ] : [{ label: 'To buy', items: visible.filter(item => !item.purchased) }, { label: 'Bought', items: visible.filter(item => item.purchased) }];
  const available = (resource.data?.suggestions.length ? resource.data.suggestions : ['Milk', 'Bread', 'Eggs'])
    .filter(name => !toBuy.some(item => item.name.toLowerCase() === name.toLowerCase())).slice(0, 5);
  const busy = action.busy || !!pending.busy || !!pending.entries.length;
  const error = resource.error || membersError || action.error || pending.error;
  const confirmPurchase = async (item: ShoppingItem) => {
    if (busy) return;
    setChanging(item.id); setMessage('');
    const saved = await action.submit(`/shopping/${item.id}`, { purchased: !item.purchased, expectedVersion: item.version }, 'PATCH');
    if (saved) setMessage(item.purchased ? `${item.name} is back on the shopping list.` : `${item.name} marked bought. Your roommates can see your confirmation.`);
    setChanging(undefined);
  };
  return <Screen tabs refreshing={resource.loading} onRefresh={() => { void refresh(); }}>
    <Header apartment={session.apartment.name} title="Shopping" subtitle="See what’s needed. Buy it. Tick it off."
      right={<View style={[styles.row, { gap: 0 }]}><IconButton icon="refresh" label="Refresh shopping" disabled={resource.loading} onPress={() => { void refresh(); }} /><IconButton icon="plus" label="Create shopping list" disabled={busy} onPress={() => setListForm('new')} /></View>} />
    {lists.length > 1 ? <View style={styles.chips}>{lists.map(list => <Pressable key={list.id} accessibilityRole="button" accessibilityState={{ selected: selected?.id === list.id }} onPress={() => { setListId(list.id); setMessage(''); }} style={[styles.chip, selected?.id === list.id && styles.selectedChip]}><Text style={styles.chipText}>{list.name}{list.tag ? ` · #${list.tag}` : ''}</Text></Pressable>)}</View> : null}
    <View style={[styles.card, { backgroundColor: colors.peach }]}>
      <View style={styles.row}><View style={styles.fill}><Text style={styles.section}>{selected?.name ?? 'Your shopping list'}</Text><Text style={styles.muted}>{resource.data ? `${toBuy.length} to buy · ${urgent.length} high priority · ${bought.length} bought` : 'Loading your shared list…'}</Text></View>{selected?.createdBy === session.member.id ? <IconButton icon="edit" label="Edit shopping list" disabled={busy} onPress={() => setListForm(selected)} /> : null}</View>
      <Text style={styles.muted}>High priority items come first. Tap Bought after picking up an item.</Text>
      <Button title="+ Add an item" disabled={!selected || busy} onPress={() => setAdding('')} />
    </View>
    <View style={styles.chips}>{[['pending', `To buy${resource.data ? ` · ${toBuy.length}` : ''}`], ['purchased', `Bought${resource.data ? ` · ${bought.length}` : ''}`], ['all', 'All']].map(([value, label]) => <Pressable key={value} accessibilityRole="button" accessibilityLabel={value === 'pending' ? 'To buy' : value === 'purchased' ? 'Bought items' : 'All items'} accessibilityState={{ selected: filter === value }} onPress={() => { setFilter(value); setMessage(''); }} style={[styles.chip, filter === value && styles.selectedChip]}><Text style={styles.chipText}>{label}</Text></Pressable>)}</View>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: showTools }} onPress={() => setShowTools(!showTools)} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={[styles.label, { color: colors.primary }]}>{showTools ? 'Hide filters & sorting' : 'Search, filter & sort'}{query || priorityFilter !== 'all' ? ' · Filters active' : ''}</Text></Pressable>
    {showTools ? <View style={styles.card}>
      <Field label="Search this list" value={query} onChangeText={setQuery} placeholder="Item, quantity or note…" />
      <Text style={styles.label}>Show priority</Text><View style={styles.chips}>{[['all', 'All priorities'], ...priorities.map(priority => [priority.value, priority.label])].map(([value, label]) => <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: priorityFilter === value }} onPress={() => setPriorityFilter(value)} style={[styles.chip, priorityFilter === value && styles.selectedChip]}><Text style={styles.chipText}>{label}</Text></Pressable>)}</View>
      <Text style={styles.label}>Sort items</Text><View style={styles.chips}>{[['priority', 'Priority first'], ['custom', 'My order'], ['name', 'A–Z'], ['newest', 'Newest']].map(([value, label]) => <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: sort === value }} onPress={() => setSort(value)} style={[styles.chip, sort === value && styles.selectedChip]}><Text style={styles.chipText}>{label}</Text></Pressable>)}</View>
      {query || priorityFilter !== 'all' ? <Button title="Clear filters" secondary onPress={() => { setQuery(''); setPriorityFilter('all'); }} /> : null}
    </View> : query || priorityFilter !== 'all' ? <Button title="Clear filters" secondary onPress={() => { setQuery(''); setPriorityFilter('all'); }} /> : null}
    {error ? <View style={styles.card}><Text style={styles.error} accessibilityRole="alert">{error}</Text><Button title="Refresh shopping" secondary onPress={() => { void refresh(); }} /></View> : null}
    {pending.entries.map(entry => <Button key={entry.id} title={`Confirm ${entry.label}`} loading={pending.busy === entry.id} disabled={action.busy || !!pending.busy} onPress={() => { void pending.retry(entry); }} />)}
    {message ? <Text style={styles.notice} accessibilityLiveRegion="polite">{message}</Text> : null}
    {resource.loading && !resource.data ? <ActivityIndicator color={colors.primary} /> : null}
    {sections.filter(section => section.items.length).map(section => <View key={section.label} style={{ gap: 10 }}>
      <View style={styles.row}><Text accessibilityRole="header" style={[styles.section, styles.fill, { fontSize: 16 }]}>{section.label}</Text><Text style={styles.muted}>{section.items.length}</Text></View>
      {section.items.map(item => <ShoppingCard key={item.id} item={item} members={members} me={session.member.id} busy={busy} saving={action.busy && changing === item.id}
        onConfirm={() => { void confirmPurchase(item); }} onEdit={() => setEditing(item)} onRemove={() => setRemoving(item)} onPhoto={() => setPhoto(item)}
        onMove={sort === 'custom' && !query.trim() && priorityFilter === 'all' ? direction => { void action.submit(`/shopping/${item.id}/move`, { direction, expectedVersion: item.version }); } : undefined} />)}
    </View>)}
    {resource.data && !visible.length ? <View style={styles.card}><Empty icon="shopping" title={query || priorityFilter !== 'all' ? 'No matching items' : filter === 'purchased' ? 'Nothing bought yet' : 'Your list is clear'} body={query || priorityFilter !== 'all' ? 'Clear the filters to see the rest of your list.' : filter === 'purchased' ? 'Tap Bought beside an item to confirm your purchase.' : 'Add an item and its priority. Everyone at home can see what to buy.'} /></View> : null}
    {filter === 'pending' && available.length ? <View style={{ gap: 8 }}><Text style={styles.label}>Add a usual item</Text><View style={styles.chips}>{available.map(name => <Pressable key={name} accessibilityRole="button" disabled={!selected || busy} onPress={() => setAdding(name)} style={styles.chip}><Text style={styles.chipText}>+ {name}</Text></Pressable>)}</View></View> : null}
    {bought.length ? <View style={[styles.card, { backgroundColor: colors.lilac }]}><Text style={styles.section}>Got the groceries?</Text><Text style={styles.muted}>Use a smart receipt to share the cost with your roommates.</Text><Button title="Open smart receipts" onPress={() => router.navigate('/(tabs)/receipts')} /></View> : null}
    {selected && (adding !== null || editing) ? <ItemForm key={editing?.id ?? 'new'} item={editing} initialName={adding ?? ''} list={selected} lists={lists} onClose={() => { setAdding(null); setEditing(null); }} onSaved={async () => { await resource.refresh(); if (!editing) setFilter('pending'); setPriorityFilter('all'); setQuery(''); }} /> : null}
    {photo ? <PhotoAttachment type="shopping" id={photo.id} title={photo.name} editable onClose={() => setPhoto(null)} /> : null}
    {listForm ? <ListForm list={listForm === 'new' ? null : listForm} onClose={() => setListForm(null)} onSaved={() => resource.refresh()} /> : null}
    {removing ? <Sheet title="Remove this item?" busy={action.busy} onClose={() => setRemoving(null)}><Text style={styles.body}>{removing.name}</Text><Button title="Confirm remove" loading={action.busy} onPress={() => { void action.submit(`/shopping/${removing.id}`, { expectedVersion: removing.version }, 'DELETE'); }} /><Button title="Keep item" secondary disabled={busy} onPress={() => setRemoving(null)} />{action.error ? <Text style={styles.error}>{action.error}</Text> : null}</Sheet> : null}
  </Screen>;
}

function ShoppingCard({ item, members, me, busy, saving, onConfirm, onEdit, onRemove, onPhoto, onMove }: {
  item: ShoppingItem; members: Member[]; me: string; busy: boolean; saving: boolean;
  onConfirm: () => void; onEdit: () => void; onRemove: () => void; onPhoto: () => void; onMove?: (direction: 'up' | 'down') => void;
}) {
  const priority = priorityInfo(item.priority);
  const creator = members.find(member => member.id === item.createdBy);
  const buyer = item.purchasedBy === me ? 'you' : members.find(member => member.id === item.purchasedBy)?.displayName ?? 'a roommate';
  return <View style={[styles.card, { padding: 15, gap: 10, borderColor: !item.purchased && item.priority === 'high' ? '#F0BBB3' : colors.line }]}>
    <View style={[styles.row, { alignItems: 'flex-start' }]}>
      <View style={[styles.fill, { gap: 7 }]}>
        <Text style={[styles.section, item.purchased && { textDecorationLine: 'line-through', color: colors.muted }]}>{item.name}</Text>
        {item.quantity ? <Text style={styles.label}>{item.quantity}</Text> : null}
        <View style={{ alignSelf: 'flex-start', borderRadius: 8, paddingHorizontal: 9, paddingVertical: 4, backgroundColor: priority.background }}><Text style={{ color: priority.color, fontWeight: '700', fontSize: 12 }}>{priority.label}</Text></View>
      </View>
      <Pressable accessibilityRole="checkbox" accessibilityLabel={`Mark ${item.name} as ${item.purchased ? 'needed' : 'purchased'}`} accessibilityState={{ checked: item.purchased, disabled: busy, busy: saving }} aria-checked={item.purchased} aria-disabled={busy} disabled={busy} onPress={onConfirm}
        style={({ pressed }) => [{ minWidth: 76, minHeight: 58, padding: 10, borderRadius: 14, gap: 5, alignItems: 'center', justifyContent: 'center', backgroundColor: item.purchased ? colors.lime : colors.primary }, busy && styles.disabled, pressed && { opacity: 0.7 }]}>
        {saving ? <ActivityIndicator size="small" color={item.purchased ? colors.primary : 'white'} /> : <Icon name={item.purchased ? 'plus' : 'check'} color={item.purchased ? colors.primary : 'white'} size={20} />}
        <Text style={{ color: item.purchased ? colors.primary : 'white', fontSize: 12, fontWeight: '700' }}>{item.purchased ? 'Buy again' : 'Bought'}</Text>
      </Pressable>
    </View>
    {item.notes ? <Text style={styles.muted}>{item.notes}</Text> : null}
    {item.purchased ? <Text style={{ color: '#26735F', fontSize: 12, lineHeight: 19 }}>{item.purchasedBy ? `✓ Bought by ${buyer}` : '✓ Bought'}{item.purchasedAt ? ` · ${new Date(item.purchasedAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}</Text> : null}
    <View style={[styles.row, { gap: 5 }]}><Avatar name={creator?.displayName ?? 'Roommate'} id={item.createdBy} size={24} /><Text style={[styles.muted, styles.fill, { fontSize: 12 }]}>Added by {item.createdBy === me ? 'you' : creator?.displayName ?? 'a roommate'}</Text><IconButton icon="edit" label={`Edit ${item.name}`} disabled={busy} onPress={onEdit} /><IconButton icon="camera" label={`Photo · ${item.name}`} disabled={busy} onPress={onPhoto} /><IconButton icon="trash" label={`Remove ${item.name}`} disabled={busy} onPress={onRemove} /></View>
    {onMove ? <View style={styles.row}>{(['up', 'down'] as const).map(direction => <Button key={direction} title={`Move ${direction}`} secondary disabled={busy} onPress={() => onMove(direction)} />)}</View> : null}
  </View>;
}

function ItemForm({ item, initialName, list, lists, onClose, onSaved }: { item: ShoppingItem | null; initialName: string; list: ShoppingList; lists: ShoppingList[]; onClose: () => void; onSaved: () => Promise<void> }) {
  const draft = useDraft(item ? `shopping-edit-${item.id}-${item.version}` : `shopping-item-${list.id}`, { name: item?.name ?? initialName, quantity: item?.quantity ?? '', notes: item?.notes ?? '', listId: item?.listId ?? list.id, priority: item?.priority ?? 'normal' as ShoppingPriority });
  const [details, setDetails] = useState(!!item?.notes);
  const [version] = useState(item?.version);
  const action = useFormAction(async () => { await onSaved(); await draft.clear(); onClose(); }, !item);
  const change = (patch: Partial<typeof draft.value>) => draft.setValue(value => ({ ...value, ...patch }));
  const disabled = !draft.ready || action.locked;
  return <Sheet title={item ? 'Edit shopping item' : 'Add item'} busy={action.busy} onClose={onClose}>
    <Field label="Item name" value={draft.value.name} onChangeText={name => change({ name })} placeholder="e.g. Milk" maxLength={120} editable={!disabled} />
    <Field label="Quantity (optional)" value={draft.value.quantity} onChangeText={quantity => change({ quantity })} placeholder="e.g. 2 bottles, 1 kg" maxLength={40} editable={!disabled} />
    <Text style={styles.label}>How soon do we need it?</Text>
    <View style={[styles.row, { gap: 7 }]}>{priorities.map(priority => <Pressable key={priority.value} accessibilityRole="radio" accessibilityLabel={priority.label} accessibilityState={{ checked: draft.value.priority === priority.value, disabled }} aria-checked={draft.value.priority === priority.value} disabled={disabled} onPress={() => change({ priority: priority.value })} style={[styles.chip, { flex: 1, paddingHorizontal: 6, alignItems: 'center', backgroundColor: draft.value.priority === priority.value ? priority.background : 'white', borderColor: draft.value.priority === priority.value ? priority.color : colors.line }]}><Text style={[styles.chipText, { color: priority.color }]}>{priority.value === 'high' ? 'High' : priority.value === 'normal' ? 'Normal' : 'Low'}</Text><Text style={[styles.muted, { fontSize: 11 }]}>{priority.detail}</Text></Pressable>)}</View>
    <Button title={details ? 'Hide extra details' : 'Add extra details'} secondary disabled={disabled} onPress={() => setDetails(!details)} />
    {details ? <><Field label="Notes (optional)" value={draft.value.notes} onChangeText={notes => change({ notes })} placeholder="e.g. Oat milk, unsweetened" multiline maxLength={500} editable={!disabled} />{lists.length > 1 ? <><Text style={styles.label}>Shopping list</Text><View style={styles.chips}>{lists.map(current => <Pressable key={current.id} accessibilityRole="button" accessibilityState={{ selected: draft.value.listId === current.id }} disabled={disabled} onPress={() => change({ listId: current.id })} style={[styles.chip, draft.value.listId === current.id && styles.selectedChip]}><Text style={styles.chipText}>{current.name}</Text></Pressable>)}</View></> : null}</> : null}
    {draft.restored ? <Text style={styles.notice}>Draft restored</Text> : null}
    {action.error || draft.error ? <Text style={styles.error}>{action.error || draft.error}</Text> : null}
    <Button title={action.uncertain ? 'Retry save' : item ? 'Save changes' : 'Add item'} loading={action.busy} disabled={!draft.ready || (!action.uncertain && !draft.value.name.trim())} onPress={() => { void action.submit(item ? `/shopping/${item.id}/details` : '/shopping', { ...draft.value, ...(item ? { expectedVersion: version } : {}) }, item ? 'PATCH' : 'POST'); }} />
    <Button title="Discard draft" secondary disabled={disabled} onPress={() => { void draft.clear().then(onClose).catch(() => action.setError('Could not clear this draft.')); }} />
  </Sheet>;
}

function ListForm({ list, onClose, onSaved }: { list: ShoppingList | null; onClose: () => void; onSaved: () => Promise<void> }) {
  const [name, setName] = useState(list?.name ?? '');
  const [tag, setTag] = useState(list?.tag ?? '');
  const [removing, setRemoving] = useState(false);
  const action = useFormAction(async () => { await onSaved(); onClose(); }, !list);
  return <Sheet title={list ? 'Edit shopping list' : 'New shopping list'} busy={action.busy} onClose={onClose}>
    <Field label="List name" value={name} onChangeText={setName} placeholder="e.g. Groceries or Hardware store" maxLength={80} editable={!action.locked} />
    <Field label="Tag (optional)" value={tag} onChangeText={setTag} placeholder="e.g. weekly" maxLength={30} editable={!action.locked} />
    {action.error ? <Text style={styles.error}>{action.error}</Text> : null}<Button title={action.uncertain ? 'Retry save' : list ? 'Save list' : 'Create list'} loading={action.busy} disabled={!action.uncertain && !name.trim()} onPress={() => { void action.submit(list ? `/shopping-lists/${list.id}` : '/shopping-lists', { name, tag, ...(list ? { expectedVersion: list.version } : {}) }, list ? 'PATCH' : 'POST'); }} />
    {list && !list.isDefault ? removing ? <><Text style={styles.notice}>Move or remove all items before deleting this list.</Text><Button title="Confirm delete list" secondary disabled={action.locked} onPress={() => { void action.submit(`/shopping-lists/${list.id}`, { expectedVersion: list.version }, 'DELETE'); }} /></> : <Button title="Delete list" secondary disabled={action.locked} onPress={() => setRemoving(true)} /> : null}
  </Sheet>;
}
