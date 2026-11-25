import { View } from 'react-native';
import { isCounted, type Unit, UNITS } from '../../lib/roomie';
import { Chips, Input, Label } from './kit';

export type QuantityDraft = { amount: string; unit: Unit; size: string };
export const draftAmount = (draft: QuantityDraft) => {
  const text = draft.amount.trim().replace(',', '.');
  const value = /^\d{1,5}(\.\d{1,3})?$/.test(text) ? Number(text) : 0;
  return value > 0 ? value : null;
};

export function QuantityFields({ value, onChange, disabled = false }: { value: QuantityDraft; onChange: (value: QuantityDraft) => void; disabled?: boolean }) {
  return <View style={{ gap: 10 }}>
    <Label>How much</Label>
    <Input label="Amount" placeholder="Amount" value={value.amount} onChangeText={amount => onChange({ ...value, amount })} keyboardType="decimal-pad" editable={!disabled} />
    <Chips options={UNITS.map(unit => ({ value: unit, label: unit }))} value={value.unit} onChange={unit => onChange({ ...value, unit: unit as Unit })} disabled={disabled} tone="amber" />
    {isCounted(value.unit) ? <Input label="Size of each" placeholder="Size of each, e.g. 1 L or 500 g (optional)" value={value.size} onChangeText={size => onChange({ ...value, size })} maxLength={20} editable={!disabled} /> : null}
  </View>;
}
