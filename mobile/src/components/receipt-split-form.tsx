import { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { useSession } from '../context/session';
import { useDraft } from '../hooks/use-draft';
import { useFormAction, useResource } from '../hooks/use-resource';
import type { Member } from '../lib/api';
import { memberLabel } from '../lib/member-label';
import { formatMoney, parseAmount } from '../lib/household';
import {
  equalReceiptShares,
  receiptSplitPayload,
  calculateReceiptTotal
} from '../lib/receipt-split';
import { ActionCard, Avatar, Button, colors, Field, IconButton, MemberPicker, Sheet, styles } from './ui';
import { Icon } from './icon';
import { ReceiptScanner, type ScannedReceipt } from './receipt-scanner';

type SavedSplit = { description: string; paidBy: string; total: number; shares: ReturnType<typeof equalReceiptShares> };

export function ReceiptSplitForm({ members, onClose, onSaved }: { members: Member[]; onClose: () => void; onSaved: () => Promise<void> }) {
  const { session } = useSession();
  const capabilities = useResource<{ scanningEnabled: boolean }>('/receipts/capabilities');
  const [scanning, setScanning] = useState<'camera' | 'gallery' | null>(null);
  const [manual, setManual] = useState(false);
  const [step, setStep] = useState(0);
  const [review, setReview] = useState('');
  const [saved, setSaved] = useState<SavedSplit | null>(null);
  const submitted = useRef<SavedSplit | null>(null);
  const draft = useDraft('quick-receipt', {
    description: 'Shared receipt',
    paidBy: session!.member.id,
    selected: [] as string[],
    items: [{ name: '', price: '' }],
    discounts: [] as { name: string; price: string }[],
    printedTotal: '',
  });

  const { description, paidBy, items, printedTotal } = draft.value;
  const discounts = draft.value.discounts ?? [];
  const selected = draft.value.selected.filter(id => members.some(m => m.id === id));
  const update = (patch: Partial<typeof draft.value>) => draft.setValue(current => ({ ...current, ...patch }));
  const action = useFormAction(async () => {
    await onSaved();
    await draft.clear();
    setSaved(submitted.current);
  }, true);
  const locked = action.locked || !draft.ready || !!scanning;
  const { subtotal, discountTotal, total } = calculateReceiptTotal(
    items.map(item => ({
      amountMinor: parseAmount(item.price) ?? 0
    })),
    discounts.map(discount => ({
      name: discount.name,
      amountMinor: parseAmount(discount.price) ?? 0
    }))
  );

  const shares = equalReceiptShares(total, selected);

  const mismatch =
    !!printedTotal && parseAmount(printedTotal) !== total;

  const invalid =
    items.some(item =>
      !item.name.trim() || (parseAmount(item.price) ?? 0) <= 0
    ) ||
    discounts.some(discount =>
      !discount.name.trim() ||
      (parseAmount(discount.price) ?? 0) <= 0
    ) ||
    !items.length ||
    total <= 0 ||
    total > 100000000;
  const readyToScan = !!selected.length && members.some(m => m.id === paidBy) && !!description.trim();
  const hasItems = items.some(item => item.name || item.price);
  const scanningEnabled = capabilities.data?.scanningEnabled === true;
  const fmt = (value: number) => formatMoney(value, session!.apartment.currency);
  const name = (id: string) => memberLabel(members, id, session?.member.id);
  const changeItem = (index: number, patch: Partial<typeof items[number]>) => update({ items: items.map((item, i) => i === index ? { ...item, ...patch } : item) });

  async function save(values = draft.value, automatic = false) {
    if (action.uncertain) {
      return action.submit('/receipts/quick-split');
    }

    try {

      const payload = receiptSplitPayload({
        description: values.description,
        paidBy: values.paidBy,
        memberIds: values.selected,

        items: values.items.map(item => ({
          name: item.name,
          amountMinor: parseAmount(item.price) ?? 0
        })),

        discounts: (values.discounts ?? []).map(discount => ({
          name: discount.name,
          amountMinor: parseAmount(discount.price) ?? 0
        })),

        printedTotalMinor: values.printedTotal
          ? parseAmount(values.printedTotal) ?? 0
          : null,

      }, members.map(m => m.id), automatic);

      const amount = calculateReceiptTotal(
        payload.items,
        payload.discounts
      ).total;

      submitted.current = {
        description: payload.description,
        paidBy: payload.paidBy,
        total: amount,
        shares: equalReceiptShares(amount, payload.memberIds)
      };

      setReview('');

      return await action.submit('/receipts/quick-split', payload);

    } catch (error) {
      setReview(
        error instanceof Error
          ? error.message
          : 'Check this receipt before saving.'
      );

      setManual(true);
      return false;
    }
  }

  async function readReceipt(result: ScannedReceipt) {
    const values = {
      ...draft.value,

      description:
        (!description.trim() || description === 'Shared receipt') &&
          result.store
          ? result.store
          : description,

      items: result.items.map(item => ({
        name: item.name,
        price: (item.amountMinor / 100).toFixed(2)
      })),

      discounts: (result.discounts ?? []).map(discount => ({
        name: discount.name,
        price: (discount.amountMinor / 100).toFixed(2)
      })),

      printedTotal:
        result.totalMinor === null
          ? ''
          : (result.totalMinor / 100).toFixed(2),
    };

    try {
      if (result.currency !== session!.apartment.currency) {
        setReview(
          'The receipt currency does not match your apartment.'
        );
        setManual(true);
        return;
      }

      draft.setValue(values);
      setReview('');
      setManual(true);

    } finally {
      setScanning(null);
    }
  }
  function shareRows(rows: SavedSplit['shares']) {
    return rows.map(share => <View key={share.memberId} style={styles.row}>
      <Avatar name={name(share.memberId)} id={share.memberId} size={28} />
      <Text style={[styles.label, styles.fill]}>{name(share.memberId)}</Text>
      <Text style={styles.label}>{fmt(share.amountMinor)}</Text>
    </View>);
  }

  if (saved) return <Sheet title="Split saved" onClose={onClose}>
    <View style={{ alignItems: 'center', gap: 10, paddingVertical: 10 }}>
      <View style={{ width: 60, height: 60, borderRadius: 20, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center' }}><Icon name="check" size={28} /></View>
      <Text style={styles.section}>{saved.description}</Text><Text style={styles.number}>{fmt(saved.total)}</Text>
      <Text style={styles.muted}>{saved.shares.length} roommates · Paid by {name(saved.paidBy)}</Text>
    </View>
    <View style={styles.card}>{shareRows(saved.shares)}</View>
    <Button title="Done" onPress={onClose} />
  </Sheet>;

  return <>
    <Sheet title="Smart receipt" onClose={onClose} onBack={step && !action.uncertain ? () => setStep(0) : undefined} busy={action.busy || !!scanning}>
      <View style={[styles.row, { gap: 8 }]}>{['Roommates', 'Receipt'].map((label, index) => <View key={label} style={[styles.row, styles.fill, { gap: 8 }]}>
        <View style={{ width: 25, height: 25, borderRadius: 9, backgroundColor: index <= step ? colors.primary : colors.line, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontSize: 12, fontWeight: '700', color: index <= step ? 'white' : colors.muted }}>{index < step ? '✓' : index + 1}</Text></View>
        <Text style={[styles.label, { color: index === step ? colors.ink : colors.muted }]}>{label}</Text>
      </View>)}</View>
      {draft.restored ? <Text style={styles.notice}>Draft restored</Text> : null}
      {step === 0 ? <>
        <Field label="Receipt name" value={description} placeholder="e.g. Friday party" onChangeText={description => update({ description })} maxLength={120} editable={!locked} />
        <View style={[styles.row, { justifyContent: 'space-between' }]}><Text style={styles.section}>Who joined?</Text><Text style={styles.muted}>{selected.length} selected</Text></View>
        <Button title={selected.length === members.length ? 'Clear selection' : 'Include all roommates'} secondary disabled={locked} onPress={() => update({ selected: selected.length === members.length ? [] : members.map(member => member.id) })} />
        <MemberPicker members={members} selected={selected} multiple disabled={locked} onSelect={id => { if (id) update({ selected: selected.includes(id) ? selected.filter(x => x !== id) : [...selected, id] }); }} />
        <Text style={styles.muted}>Only selected roommates share the cost.</Text>
        <Text style={styles.section}>Who paid?</Text>
        <MemberPicker members={members} selected={[paidBy]} disabled={locked} onSelect={id => { if (id) update({ paidBy: id }); }} />
        <Button title="Continue" disabled={locked || !readyToScan} onPress={() => setStep(1)} />
      </> : <>
        <View style={[styles.card, { backgroundColor: colors.lime, borderWidth: 0, gap: 6 }]}>
          <Text style={styles.label}>{description}</Text>
          <Text style={styles.muted}>{selected.map(name).join(', ')}</Text>
          <Text style={styles.muted}>Paid by {name(paidBy)} · Split {selected.length} ways</Text>
        </View>
        {review || action.error || draft.error ? <Text style={styles.error} accessibilityRole="alert">{review || action.error || draft.error}</Text> : null}
        <View style={{ gap: 10 }}>
          <ActionCard title="Upload receipt image" detail="AI reads items and total" icon="upload" disabled={locked || !readyToScan || !scanningEnabled} onPress={() => { action.setError(''); setReview(''); setScanning('gallery'); }} />
          <ActionCard title="Scan receipt with camera" detail="AI reads a photo of your receipt" icon="camera" tint={colors.lilac} disabled={locked || !readyToScan || !scanningEnabled} onPress={() => { action.setError(''); setReview(''); setScanning('camera'); }} />
          {!manual && !hasItems ? <ActionCard title="Enter receipt manually" icon="edit" tint={colors.peach} disabled={locked} onPress={() => setManual(true)} /> : null}
        </View>
        {capabilities.loading && !capabilities.data ? <Text style={styles.muted}>Checking AI scanning…</Text> : !scanningEnabled ? <Text style={styles.notice}>AI unavailable. Enter items manually.</Text> : <Text style={styles.muted}>Review extracted items, discounts and totals before saving.</Text>}
        {capabilities.error ? <Text style={styles.error}>{capabilities.error}</Text> : null}
        {manual || hasItems ? <>
          <Text style={styles.section}>Items</Text>
          {items.map((item, index) => <View key={index} style={[styles.card, { padding: 14, gap: 12 }]}>
            <View style={styles.row}><Text style={[styles.eyebrow, styles.fill]}>Item {index + 1}</Text><IconButton icon="trash" label={`Remove item ${index + 1}`} disabled={locked || items.length === 1} onPress={() => update({ items: items.filter((_, i) => i !== index) })} /></View>
            <Field label={`Item ${index + 1}`} value={item.name} placeholder="e.g. Party snacks" maxLength={120} editable={!locked} onChangeText={name => changeItem(index, { name })} />
            <Field label={`Item ${index + 1} price (${session!.apartment.currency})`} value={item.price} placeholder="0.00" keyboardType="decimal-pad" editable={!locked} onChangeText={price => changeItem(index, { price })} />
          </View>)}
          <Button title="Add item" secondary disabled={locked || items.length >= 100} onPress={() => update({ items: [...items, { name: '', price: '' }] })} />
          <Text style={styles.section}>Discounts</Text>

          {discounts.map((discount, index) => (
            <View
              key={index}
              style={[styles.card, { padding: 14, gap: 12 }]}
            >
              <View style={styles.row}>
                <Text style={[styles.label, styles.fill]}>
                  Discount {index + 1}
                </Text>

                <IconButton
                  icon="trash"
                  label="Remove discount"
                  disabled={locked}
                  onPress={() =>
                    update({
                      discounts: discounts.filter((_, i) => i !== index)
                    })
                  }
                />
              </View>

              <Field
                label="Discount name"
                value={discount.name}
                editable={!locked}
                maxLength={120}
                onChangeText={name =>
                  update({
                    discounts: discounts.map((d, i) =>
                      i === index ? { ...d, name } : d
                    )
                  })
                }
              />

              <Field
                label={`Discount amount (${session!.apartment.currency})`}
                value={discount.price}
                keyboardType="decimal-pad"
                editable={!locked}
                onChangeText={price =>
                  update({
                    discounts: discounts.map((d, i) =>
                      i === index ? { ...d, price } : d
                    )
                  })
                }
              />
            </View>
          ))}

          <Button
            title="Add discount"
            secondary
            disabled={locked || discounts.length >= 100}
            onPress={() =>
              update({
                discounts: [...discounts, { name: '', price: '' }]
              })
            }
          />
          <Field label={`Printed total (${session!.apartment.currency}, optional)`} value={printedTotal} placeholder="0.00" keyboardType="decimal-pad" editable={!locked} onChangeText={printedTotal => update({ printedTotal })} />
          {mismatch ? <Text style={styles.error} accessibilityRole="alert">Items total: {fmt(total)}. Check the printed total.</Text> : null}
          <View style={styles.card}>
            <View style={styles.row}>
              <Text style={styles.fill}>Subtotal</Text>
              <Text style={styles.label}>{fmt(subtotal)}</Text>
            </View>

            <View style={styles.row}>
              <Text style={styles.fill}>Discounts</Text>
              <Text style={styles.label}>-{fmt(discountTotal)}</Text>
            </View>

            <View style={styles.rule} />

            <View style={styles.row}>
              <Text style={[styles.section, styles.fill]}>Total</Text>
              <Text style={styles.title}>{fmt(total)}</Text>
            </View>

            <View style={styles.rule} />

            {shareRows(shares)}
          </View>

          

          <Button
            title={action.uncertain ? 'Retry save' : 'Save split'}
            loading={action.busy}
            disabled={
              !draft.ready ||
              (!action.uncertain &&
                (invalid || mismatch || !readyToScan ))
            }
            onPress={() => { void save(); }}
          />
        </> : null}
        <Text style={[styles.muted, { textAlign: 'center' }]}>Records balances. No money is transferred.</Text>
      </>}
      {step === 0 && draft.error ? <Text style={styles.error} accessibilityRole="alert">{draft.error}</Text> : null}
      <Button title="Discard draft" secondary disabled={locked} onPress={() => { void draft.clear().then(onClose).catch(() => action.setError('Could not clear this draft.')); }} />
    </Sheet>
    {scanning ? <ReceiptScanner automatic initialSource={scanning} summary={`${selected.map(name).join(', ')} · Paid by ${name(paidBy)}`} onClose={() => setScanning(null)} onManual={() => { setScanning(null); setManual(true); }} onRead={readReceipt} /> : null}
  </>;
}
