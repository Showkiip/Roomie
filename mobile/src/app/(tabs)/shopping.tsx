import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useSession } from '../../context/session';
import { useHousehold } from '../../context/household';
import { useFormAction } from '../../hooks/use-resource';
import type { ShoppingItem } from '../../lib/api';
import { formatQuantity, parseQuantity, quantityOf, stepQuantity, suggestUnit, type Unit } from '../../lib/roomie';
import { draftAmount, QuantityFields } from '../../components/roomie/quantity';
import { ItemEditor } from '../../components/roomie/item-editor';
import { ErrorText, Input, Label, List, Page, Popup, T, Title } from '../../components/roomie/kit';
import { Glyph } from '../../components/roomie/icons';
import { C } from '../../components/roomie/theme';

// The prototype's darker orange, with white text.
const ADD = '#C2570C';

export default function Shopping() {
  const { session, request } = useSession();
  const { data, refresh } = useHousehold();
  const [name, setName] = useState('');
  const [hint, setHint] = useState('Add an item');
  const [amount, setAmount] = useState('1');
  const [chosenUnit, setUnit] = useState<Unit>();
  const [size, setSize] = useState('');
  const [editing, setEditing] = useState<ShoppingItem | null>(null);
  const [clearing, setClearing] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const add = useFormAction(async () => { await refresh(); setName(''); setAmount('1'); setUnit(undefined); setSize(''); });
  const change = useFormAction(refresh);
  if (!session) return null;
  const me = session.member.id;
  const items = [...data?.items ?? []].sort((a, b) => Number(a.purchased) - Number(b.purchased) || b.createdAt.localeCompare(a.createdAt));
  const person = (id: string | null) => id === me ? 'You' : data?.members.find(m => m.id === id)?.displayName ?? 'a roommate';
  // The unit follows the item name until the roommate picks one.
  const draft = { amount, unit: chosenUnit ?? suggestUnit(name), size };
  const addItem = () => {
    if (!name.trim()) { setHint('Type an item first'); return; }
    const value = draftAmount(draft);
    if (!value) { add.setError('Enter an amount above zero.'); return; }
    setHint('Add an item');
    void add.submit('/shopping', { name: name.trim(), quantity: formatQuantity({ ...draft, amount: value }) });
  };
  const step = (item: ShoppingItem, direction: 1 | -1) => {
    const quantity = stepQuantity(item.quantity, direction);
    if (quantity === null) void change.submit(`/shopping/${item.id}`, { expectedVersion: item.version }, 'DELETE');
    else void change.submit(`/shopping/${item.id}/details`, { name: item.name, notes: item.notes, quantity, expectedVersion: item.version }, 'PATCH');
  };
  const toBuy = items.filter(i => !i.purchased), bought = items.filter(i => i.purchased);
  // Bought items are done: clear them off the list for everyone (asks once more first).
  const clearBought = () => {
    if (!clearing) { setClearing(true); return; }
    setCleaning(true);
    void (async () => {
      try { for (const item of bought) await request(`/shopping/${item.id}`, { method: 'DELETE', body: { expectedVersion: item.version } }); }
      catch (e) { change.setError(e instanceof Error ? e.message : 'Could not clear the list. Try again.'); }
      finally { await refresh(); setCleaning(false); setClearing(false); }
    })();
  };
  const row = (item: ShoppingItem) => {
    const count = parseQuantity(item.quantity)?.amount ?? quantityOf(item.quantity);
    const removes = stepQuantity(item.quantity, -1) === null;
    return <View key={item.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingRight: 4 }}>
      <Pressable accessibilityRole="checkbox" accessibilityLabel={`Bought: ${item.name}`} accessibilityState={{ checked: item.purchased, disabled: change.busy }} aria-checked={item.purchased} disabled={change.busy}
        onPress={() => { void change.submit(`/shopping/${item.id}`, { purchased: !item.purchased, expectedVersion: item.version }, 'PATCH'); }} style={{ width: 46, minHeight: 50, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: 24, height: 24, borderRadius: 8, borderWidth: 2, borderColor: item.purchased ? C.amber : C.amberEdge, backgroundColor: item.purchased ? C.amber : C.white, alignItems: 'center', justifyContent: 'center' }}>
          {item.purchased ? <Glyph name="check" size={14} color={C.white} width={3} /> : null}
        </View>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${item.name}`} onPress={() => setEditing(item)} style={{ flex: 1, gap: 1, minHeight: 50, paddingVertical: 6, justifyContent: 'center' }}>
        <T size={15} weight={600} color={item.purchased ? C.muted : C.ink} style={item.purchased ? { textDecorationLine: 'line-through' } : undefined}>{item.name}</T>
        {item.quantity ? <T size={12} weight={700} color={C.amberDeep}>{item.quantity}</T> : null}
        <T size={12} color={C.muted}>{item.priority === 'high' && !item.purchased ? 'High priority · ' : ''}{item.purchased ? `bought by ${person(item.purchasedBy)}` : `added by ${person(item.createdBy)}`}</T>
      </Pressable>
      {item.purchased ? null : <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, padding: 3, borderRadius: 12, backgroundColor: C.amberSoft }}>
        <Step label={`Less ${item.name}`} icon="minus" disabled={change.busy || removes} onPress={() => step(item, -1)} />
        <T size={15} weight={700} accessibilityLabel={`Quantity ${count}`} style={{ minWidth: 18, textAlign: 'center' }}>{count}</T>
        <Step label={`More ${item.name}`} icon="plus" disabled={change.busy} onPress={() => step(item, 1)} />
      </View>}
      <Pressable accessibilityRole="button" accessibilityLabel={`Delete ${item.name}`} disabled={change.busy} onPress={() => { void change.submit(`/shopping/${item.id}`, { expectedVersion: item.version }, 'DELETE'); }}
        style={{ width: 36, height: 40, alignItems: 'center', justifyContent: 'center', opacity: change.busy ? 0.5 : 1 }}>
        <Glyph name="trash" size={18} color={C.muted} />
      </Pressable>
    </View>;
  };
  return <Page compact>
    <Title size={22}>Shopping</Title>
    <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
      <View style={{ flex: 1 }}><Input label="New item" placeholder={hint} value={name} onChangeText={setName} onSubmitEditing={addItem} maxLength={120} submitBehavior="submit" style={{ minHeight: 44, height: 44, fontSize: 15 }} /></View>
      <Pressable accessibilityRole="button" accessibilityLabel="Add item" disabled={add.busy} onPress={addItem}
        style={({ pressed }) => ({ height: 44, paddingHorizontal: 20, borderRadius: 16, backgroundColor: ADD, justifyContent: 'center', opacity: add.busy ? 0.5 : pressed ? 0.85 : 1 })}>
        <T size={15} weight={700} color={C.white}>+ Add</T>
      </Pressable>
    </View>
    {name.trim() ? <QuantityFields value={draft} onChange={next => { setAmount(next.amount); setSize(next.size); if (next.unit !== draft.unit) setUnit(next.unit); }} disabled={add.locked} /> : null}
    {add.error || change.error ? <ErrorText>{add.error || change.error}</ErrorText> : null}
    {toBuy.length ? <List>{toBuy.map(row)}</List> : !bought.length ? <T size={15} color={C.muted} style={{ paddingVertical: 28, textAlign: 'center' }}>Nothing on the list</T> : null}
    {bought.length ? <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Label>Bought · {bought.length}</Label>
        <Pressable accessibilityRole="button" accessibilityLabel={clearing ? 'Confirm delete all bought items' : 'Delete all bought items'} disabled={cleaning} onPress={clearBought} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 34, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: clearing ? C.red : '#F4C7C0', backgroundColor: clearing ? C.red : C.white, opacity: cleaning ? 0.5 : 1 }}>
          <Glyph name="trash" size={15} color={clearing ? C.white : C.red} />
          <T size={13} weight={700} color={clearing ? C.white : C.red}>{cleaning ? 'Deleting…' : clearing ? 'Tap again to delete' : 'Delete all'}</T>
        </Pressable>
      </View>
      <List>{bought.map(row)}</List>
    </View> : null}
    {editing ? <Popup title="Edit item" onClose={() => setEditing(null)}><ItemEditor item={editing} onDone={() => setEditing(null)} /></Popup> : null}
  </Page>;
}

function Step({ label, icon, onPress, disabled }: { label: string; icon: 'plus' | 'minus' | 'trash'; onPress: () => void; disabled: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={{ width: 32, height: 32, borderRadius: 9, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.5 : 1 }}>
    <Glyph name={icon} size={16} color={C.amberDeep} width={2.5} />
  </Pressable>;
}
