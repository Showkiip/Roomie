import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useSession } from '../../context/session';
import { useHousehold } from '../../context/household';
import { useFormAction } from '../../hooks/use-resource';
import type { ShoppingItem } from '../../lib/api';
import { formatQuantity, parseQuantity, quantityOf, stepQuantity, suggestUnit, type Unit } from '../../lib/roomie';
import { draftAmount, QuantityFields } from '../../components/roomie/quantity';
import { ItemEditor } from '../../components/roomie/item-editor';
import { Button, ErrorText, Input, List, Page, Popup, T, Title } from '../../components/roomie/kit';
import { Glyph } from '../../components/roomie/icons';
import { C } from '../../components/roomie/theme';

export default function Shopping() {
  const { session } = useSession();
  const { data, refresh } = useHousehold();
  const [name, setName] = useState('');
  const [hint, setHint] = useState('Item name');
  const [amount, setAmount] = useState('1');
  const [chosenUnit, setUnit] = useState<Unit>();
  const [size, setSize] = useState('');
  const [editing, setEditing] = useState<ShoppingItem | null>(null);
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
    setHint('Item name');
    void add.submit('/shopping', { name: name.trim(), quantity: formatQuantity({ ...draft, amount: value }) });
  };
  const step = (item: ShoppingItem, direction: 1 | -1) => {
    const quantity = stepQuantity(item.quantity, direction);
    if (quantity === null) void change.submit(`/shopping/${item.id}`, { expectedVersion: item.version }, 'DELETE');
    else void change.submit(`/shopping/${item.id}/details`, { name: item.name, notes: item.notes, quantity, expectedVersion: item.version }, 'PATCH');
  };
  return <Page>
    <Title>Shopping</Title>
    <Input label="New item" placeholder={hint} value={name} onChangeText={setName} onSubmitEditing={addItem} maxLength={120} submitBehavior="submit" />
    {name.trim() ? <QuantityFields value={draft} onChange={next => { setAmount(next.amount); setSize(next.size); if (next.unit !== draft.unit) setUnit(next.unit); }} disabled={add.locked} /> : null}
    <Button title="+ Add item" kind="amber" loading={add.busy} onPress={addItem} />
    {add.error || change.error ? <ErrorText>{add.error || change.error}</ErrorText> : null}
    {items.length ? <List>{items.map(item => {
      const count = parseQuantity(item.quantity)?.amount ?? quantityOf(item.quantity);
      const removes = stepQuantity(item.quantity, -1) === null;
      return <View key={item.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingRight: 10 }}>
        <Pressable accessibilityRole="checkbox" accessibilityLabel={`Bought: ${item.name}`} accessibilityState={{ checked: item.purchased, disabled: change.busy }} aria-checked={item.purchased} disabled={change.busy}
          onPress={() => { void change.submit(`/shopping/${item.id}`, { purchased: !item.purchased, expectedVersion: item.version }, 'PATCH'); }} style={{ width: 52, minHeight: 64, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: 28, height: 28, borderRadius: 9, borderWidth: 2, borderColor: item.purchased ? C.amber : C.amberEdge, backgroundColor: item.purchased ? C.amber : C.white, alignItems: 'center', justifyContent: 'center' }}>
            {item.purchased ? <Glyph name="check" size={16} color={C.white} width={3} /> : null}
          </View>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${item.name}`} onPress={() => setEditing(item)} style={{ flex: 1, gap: 2, minHeight: 64, paddingVertical: 8, justifyContent: 'center' }}>
          <T weight={600} color={item.purchased ? C.muted : C.ink} style={item.purchased ? { textDecorationLine: 'line-through' } : undefined}>{item.name}</T>
          {item.quantity ? <T size={13} weight={700} color={C.amberDeep}>{item.quantity}</T> : null}
          <T size={13} color={C.muted}>{item.priority === 'high' && !item.purchased ? 'High priority · ' : ''}{item.purchased ? `bought by ${person(item.purchasedBy)}` : `added by ${person(item.createdBy)}`}</T>
        </Pressable>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, padding: 3, borderRadius: 14, backgroundColor: C.amberSoft }}>
          <Step label={`${removes ? 'Remove' : 'Less'} ${item.name}`} icon={removes ? 'trash' : 'minus'} disabled={change.busy} onPress={() => step(item, -1)} />
          <T weight={800} accessibilityLabel={`Quantity ${count}`} style={{ minWidth: 22, textAlign: 'center' }}>{count}</T>
          <Step label={`More ${item.name}`} icon="plus" disabled={change.busy} onPress={() => step(item, 1)} />
        </View>
      </View>;
    })}</List> : null}
    {editing ? <Popup title="Edit item" onClose={() => setEditing(null)}><ItemEditor item={editing} onDone={() => setEditing(null)} /></Popup> : null}
  </Page>;
}

function Step({ label, icon, onPress, disabled }: { label: string; icon: 'plus' | 'minus' | 'trash'; onPress: () => void; disabled: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={{ width: 38, height: 38, borderRadius: 11, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.5 : 1 }}>
    <Glyph name={icon} size={18} color={C.amberDeep} width={2.5} />
  </Pressable>;
}
