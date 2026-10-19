import { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Field, IconButton, MemberPicker, Sheet, styles } from './ui';
import { useSession } from '../context/session';
import { useDraft } from '../hooks/use-draft';
import { useFormAction } from '../hooks/use-resource';
import { formatMoney, parseAmount } from '../lib/household';
import type { Member } from '../lib/api';
import { ReceiptScanner } from './receipt-scanner';

export function ReceiptForm({ members, scanningEnabled, onClose, onSaved }: { members: Member[]; scanningEnabled: boolean; onClose: () => void; onSaved: () => Promise<void> }) {
  const { session } = useSession();
  const [scanning, setScanning] = useState(false);
  const draft = useDraft('receipt',{ description:'Groceries',paidBy:session!.member.id,items:[{name:'',price:''}],printedTotal:'' });
  const { description,paidBy,items,printedTotal } = draft.value;
  const updateDraft = (patch: Partial<typeof draft.value>) => draft.setValue(current => ({...current,...patch}));
  const setDescription = (description: string) => updateDraft({description});
  const setPaidBy = (paidBy: string) => updateDraft({paidBy});
  const setPrintedTotal = (printedTotal: string) => updateDraft({printedTotal});
  const setItems = (value: typeof items | ((current: typeof items) => typeof items)) => draft.setValue(current => ({...current,items:typeof value === 'function' ? value(current.items) : value}));
  const action = useFormAction(async () => { await onSaved(); await draft.clear(); onClose(); }, true);
  const total = items.reduce((sum, i) => sum + (parseAmount(i.price) ?? 0), 0);
  function update(index: number, field: 'name' | 'price', value: string) { setItems(current => current.map((item, i) => i === index ? { ...item, [field]: value } : item)); }
  function save() {
    if (action.uncertain) { void action.submit('/receipts'); return; }
    if (items.some(i => !i.name.trim() || !parseAmount(i.price))) { action.setError('Each item needs a name and a positive price.'); return; }
    if (printedTotal && parseAmount(printedTotal) !== total) { action.setError('The items don’t match the printed total. Review the prices, discounts, or missing items first.'); return; }
    void action.submit('/receipts', { description, paidBy, items: items.map(i => ({ name: i.name, amountMinor: parseAmount(i.price) })) });
  }
  return <>
    <Sheet title="Who had what?" onClose={onClose} busy={action.locked}>
      <Text style={styles.muted}>Read the receipt, check the items, then let each roommate tap their own dot.</Text>
      <Button title="Scan or upload receipt" secondary disabled={action.locked || !draft.ready} onPress={() => setScanning(true)} />
      {!scanningEnabled ? <Text style={styles.notice}>AI reading is unavailable right now. You can still add items below and share the receipt.</Text> : null}
      <Field label="Receipt name" value={description} onChangeText={setDescription} maxLength={120} editable={!action.locked && draft.ready} />
      <Text style={styles.label}>Who paid?</Text><MemberPicker members={members} selected={[paidBy]} onSelect={id => { if (id) setPaidBy(id); }} disabled={action.locked || !draft.ready} />
      <Text style={styles.section}>Check your items</Text>
      {items.map((item, index) => <View key={index} style={{ gap: 9 }}><Field label={`Item ${index + 1}`} placeholder="e.g. Milk" value={item.name} onChangeText={value => update(index, 'name', value)} maxLength={120} editable={!action.locked && draft.ready} /><View style={[styles.row, { alignItems: 'flex-end' }]}><View style={styles.fill}><Field label={`Price ${index + 1} (${session!.apartment.currency})`} placeholder="0.00" value={item.price} onChangeText={value => update(index, 'price', value)} keyboardType="decimal-pad" editable={!action.locked && draft.ready} /></View>{items.length > 1 ? <IconButton icon="trash" label={`Remove item ${index + 1}`} disabled={action.locked || !draft.ready} onPress={() => setItems(current => current.filter((_, i) => i !== index))} /> : null}</View><View style={styles.rule} /></View>)}
      <Button title="Add another item" secondary disabled={action.locked || !draft.ready || items.length >= 100} onPress={() => setItems(current => [...current, { name: '', price: '' }])} />
      <Field label={`Printed total (optional, ${session!.apartment.currency})`} placeholder="Check the total on your receipt" value={printedTotal} onChangeText={setPrintedTotal} keyboardType="decimal-pad" editable={!action.locked && draft.ready} />
      <Text style={styles.section}>Items total: {formatMoney(total, session!.apartment.currency)}</Text>
      {action.error || draft.error ? <Text style={styles.error} accessibilityRole="alert">{action.error || draft.error}</Text> : null}
      <Button title={action.uncertain ? 'Retry the same receipt' : 'Share receipt with roommates'} loading={action.busy} disabled={!draft.ready || !description.trim()} onPress={save} />
      <Button title="Discard receipt draft" secondary disabled={action.locked || !draft.ready} onPress={() => { void draft.clear().then(onClose).catch(() => action.setError("Could not clear this draft.")); }} />
    </Sheet>
    {scanning ? <ReceiptScanner onClose={() => setScanning(false)} onRead={result => { if (result.store) setDescription(result.store); setItems(result.items.map(i => ({ name: i.name, price: (i.amountMinor / 100).toFixed(2) }))); setPrintedTotal(result.totalMinor === null ? '' : (result.totalMinor / 100).toFixed(2)); setScanning(false); }} /> : null}
  </>;
}
