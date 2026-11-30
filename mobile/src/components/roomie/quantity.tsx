import { View } from 'react-native';
import { type Unit, UNITS } from '../../lib/roomie';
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
    <Chips options={UNITS.map(unit => ({ value: unit, label: unit }))} value={value.unit} onChange={unit => onChange({ ...value, unit: unit as Unit })} disabled={disabled} tone="amber" columns={5} />
  </View>;
}
