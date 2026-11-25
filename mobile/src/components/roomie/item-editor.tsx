import { useState } from 'react';
import { useHousehold } from '../../context/household';
import { useFormAction } from '../../hooks/use-resource';
import type { ShoppingItem } from '../../lib/api';
import { formatQuantity, parseQuantity, suggestUnit } from '../../lib/roomie';
import { draftAmount, QuantityFields } from './quantity';
import { Button, ErrorText, Input, T } from './kit';
import { C } from './theme';

export function ItemEditor({ item, onDone }: { item: ShoppingItem; onDone: () => void }) {
  const { refresh } = useHousehold();
  const [original] = useState(item);
  const [parsed] = useState(() => parseQuantity(original.quantity));
  const [name, setName] = useState(original.name);
  const [draft, setDraft] = useState(() => ({ amount: String(parsed?.amount ?? 1), unit: parsed?.unit ?? suggestUnit(original.name), size: parsed?.size ?? '' }));
  const [touched, setTouched] = useState(false);
  const action = useFormAction(async () => { await refresh(); onDone(); });
  const amount = draftAmount(draft);
  // Free-text quantities written elsewhere are kept unless this form changes them.
  const keepText = !parsed && !touched && !!original.quantity;
  return <>
    <Input label="Item name" value={name} onChangeText={setName} maxLength={120} editable={!action.busy} />
    {keepText ? <T size={14} color={C.muted}>Current quantity: {original.quantity}</T> : null}
    <QuantityFields value={draft} onChange={next => { setDraft(next); setTouched(true); }} disabled={action.busy} />
    {action.error ? <ErrorText>{action.error}</ErrorText> : null}
    <Button title="Save" kind="amber" loading={action.busy} disabled={!name.trim() || (!keepText && !amount)}
      onPress={() => { void action.submit(`/shopping/${original.id}/details`, { name: name.trim(), notes: original.notes, quantity: keepText ? original.quantity : formatQuantity({ ...draft, amount: amount! }), expectedVersion: original.version }, 'PATCH'); }} />
    <Button title="Delete item" kind="danger" disabled={action.busy} onPress={() => { void action.submit(`/shopping/${original.id}`, { expectedVersion: original.version }, 'DELETE'); }} />
  </>;
}
