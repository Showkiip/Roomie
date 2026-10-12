import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Avatar, Button, colors, MemberPicker, Sheet, styles } from './ui';
import { Icon } from './icon';
import { useSession } from '../context/session';
import { useFormAction } from '../hooks/use-resource';
import { formatMoney, Receipt } from '../lib/household';
import type { Member } from '../lib/api';

export function ReceiptDetail({ receipt, members, onClose, onRefresh, onSaved }: { receipt: Receipt; members: Member[]; onClose: () => void; onRefresh: () => Promise<void>; onSaved: () => Promise<void> }) {
  const { session } = useSession();
  const me = session!.member.id;
  const creator = receipt.createdBy === me;
  const [mode, setMode] = useState('items');
  const [selected, setSelected] = useState(members.map(m => m.id));
  const [removing, setRemoving] = useState(false);
  const claims = useFormAction(onRefresh);
  const finalize = useFormAction(async () => { await onSaved(); onClose(); }, true);
  const remove = useFormAction(async () => { await onSaved(); onClose(); });
  const total = receipt.items.reduce((sum, i) => sum + i.amountMinor, 0);
  const unassigned = receipt.items.filter(i => !i.memberIds.length).length;
  const share = receipt.items.reduce((sum, item) => {
    const ids = [...item.memberIds].sort();
    const index = ids.indexOf(me);
    return sum + (index < 0 ? 0 : Math.floor(item.amountMinor / ids.length) + (index < item.amountMinor % ids.length ? 1 : 0));
  }, 0);
  const locked = finalize.locked || claims.busy || remove.busy;
  return <Sheet title={receipt.description} onClose={onClose} busy={locked}>
    <View style={styles.row}><Avatar name={members.find(m => m.id === receipt.paidBy)?.displayName ?? '?'} id={receipt.paidBy} /><View style={styles.fill}><Text style={styles.label}>Paid by {members.find(m => m.id === receipt.paidBy)?.displayName ?? 'a roommate'}</Text><Text style={styles.muted}>{formatMoney(total, session!.apartment.currency)} total</Text></View></View>
    <Text style={styles.notice}>Tap your dot on the items you had. Shared items are divided between everyone who selects them.</Text>
    {receipt.items.map(item => <View key={item.id} style={[styles.card, { padding: 16, gap: 12 }]}>
      <View style={styles.row}><Text style={[styles.label, styles.fill, { fontSize: 16 }]}>{item.name}</Text><Text style={styles.label}>{formatMoney(item.amountMinor, session!.apartment.currency)}</Text></View>
      <View style={[styles.row, { flexWrap: 'wrap', gap: 9 }]}>{members.map(m => {
        const checked = item.memberIds.includes(m.id);
        return <Pressable key={m.id} accessibilityRole="checkbox" accessibilityLabel={`${item.name} for ${m.displayName}`} accessibilityState={{ checked, disabled: m.id !== me || locked }} disabled={m.id !== me || locked}
          onPress={() => { void claims.submit(`/receipts/${receipt.id}/items/${item.id}`, { claimed: !checked }, 'PATCH'); }} style={{ alignItems: 'center', gap: 5, minWidth: 48, paddingVertical: 4 }}>
          <View style={{ borderWidth: 2, borderColor: checked ? colors.green : colors.line, borderRadius: 25, padding: 3, opacity: m.id === me || checked ? 1 : 0.55 }}><Avatar name={m.displayName} id={m.id} size={32} />{checked ? <View style={{ position: 'absolute', right: -3, bottom: -2, borderRadius: 8, padding: 2, backgroundColor: colors.green }}><Icon name="check" color="white" size={11} /></View> : null}</View>
          <Text style={[styles.muted, { fontSize: 10, maxWidth: 70 }]} numberOfLines={1}>{m.id === me ? 'You' : m.displayName}</Text>
        </Pressable>;
      })}</View>{!item.memberIds.length ? <Text style={styles.muted}>Waiting for someone to claim this item</Text> : null}
    </View>)}
    <View style={styles.row}><Text style={[styles.section, styles.fill]}>Your selected share</Text><Text style={styles.section}>{formatMoney(share, session!.apartment.currency)}</Text></View>
    {claims.error || finalize.error || remove.error ? <Text style={styles.error} accessibilityRole="alert">{claims.error || finalize.error || remove.error}</Text> : null}
    {creator ? <>
      <View style={styles.chips}>{[['items', 'By selected items'], ['equal', 'Split equally']].map(([value, label]) => <Pressable key={value} disabled={locked} accessibilityRole="button" accessibilityState={{ selected: mode === value }} onPress={() => setMode(value)} style={[styles.chip, mode === value && styles.selectedChip]}><Text style={styles.chipText}>{label}</Text></Pressable>)}</View>
      {mode === 'equal' ? <><Text style={styles.label}>Split with</Text><MemberPicker members={members} selected={selected} multiple disabled={locked} onSelect={id => { if (id) setSelected(current => current.includes(id) ? current.filter(x => x !== id) : [...current, id]); }} /></> : <Text style={styles.muted}>{unassigned ? `${unassigned} ${unassigned === 1 ? 'item needs' : 'items need'} a roommate before you can save.` : 'Every item is claimed. Ready to save the split.'}</Text>}
      <Text style={styles.muted}>Saving finalizes this receipt and updates everyone’s balance.</Text>
      <Button title={finalize.uncertain ? 'Retry the same split' : 'Save receipt split'} loading={finalize.busy} disabled={claims.busy || remove.busy || (!finalize.uncertain && (mode === 'items' ? !!unassigned : !selected.length))} onPress={() => { void finalize.submit(`/receipts/${receipt.id}/finalize`, { mode, ...(mode === 'equal' ? { memberIds: selected } : {}) }); }} />
      {removing ? <><Text style={styles.muted}>Remove this receipt draft for everyone?</Text><Button title="Keep receipt" secondary disabled={locked} onPress={() => setRemoving(false)} /><Button title="Remove receipt" loading={remove.busy} disabled={finalize.locked || claims.busy} onPress={() => { void remove.submit(`/receipts/${receipt.id}`, undefined, 'DELETE'); }} /></> : <Button title="Discard draft" secondary disabled={locked} onPress={() => setRemoving(true)} />}
    </> : <Text style={styles.muted}>{members.find(m => m.id === receipt.createdBy)?.displayName ?? 'The roommate who added this receipt'} will save the final split once everyone has chosen their items.</Text>}
  </Sheet>;
}
