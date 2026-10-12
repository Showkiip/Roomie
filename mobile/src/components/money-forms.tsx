import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button, Field, MemberPicker, Sheet, styles } from './ui';
import { useSession } from '../context/session';
import { useFormAction } from '../hooks/use-resource';
import { Fund, formatMoney, parseAmount, Transfer } from '../lib/household';
import type { Member } from '../lib/api';

type Props = { members: Member[]; onClose: () => void; onSaved: () => Promise<void> };
export function ExpenseForm({ members, onClose, onSaved }: Props) {
  const { session } = useSession();
  const [description, setDescription] = useState('');
  const [total, setTotal] = useState('');
  const [paidBy, setPaidBy] = useState(session!.member.id);
  const [selected, setSelected] = useState(members.map(m => m.id));
  const [mode, setMode] = useState('equal');
  const [custom, setCustom] = useState<Record<string, string>>({});
  const action = useFormAction(async () => { await onSaved(); onClose(); }, true);
  const totalMinor = parseAmount(total);
  const shares = selected.map(memberId => ({ memberId, amountMinor: custom[memberId]?.trim() === '0' || !custom[memberId]?.trim() ? 0 : parseAmount(custom[memberId]) }));
  const allocated = shares.reduce((sum, s) => sum + (s.amountMinor ?? 0), 0);
  function save() {
    if (action.uncertain) { void action.submit('/expenses'); return; }
    if (!totalMinor) { action.setError('Enter a valid amount with up to two decimal places.'); return; }
    if (!selected.length) { action.setError('Choose at least one roommate.'); return; }
    if (mode === 'custom' && (shares.some(s => s.amountMinor === null) || allocated !== totalMinor)) { action.setError('Each share must be valid and add up to the total.'); return; }
    void action.submit('/expenses', { description, totalMinor, paidBy, mode, ...(mode === 'equal' ? { memberIds: selected } : { shares }) });
  }
  return <Sheet title="Share an expense" onClose={onClose} busy={action.locked}>
    <Text style={styles.muted}>One person pays. Everyone gets their fair share.</Text>
    <Field label="What was it for?" placeholder="e.g. Groceries" value={description} onChangeText={setDescription} maxLength={120} editable={!action.locked} />
    <Field label={`Total (${session!.apartment.currency})`} placeholder="0.00" keyboardType="decimal-pad" value={total} onChangeText={setTotal} editable={!action.locked} />
    <Text style={styles.label}>Who paid?</Text><MemberPicker members={members} selected={[paidBy]} disabled={action.locked} onSelect={id => { if (id) setPaidBy(id); }} />
    <View style={styles.chips}>{[['equal', 'Split equally'], ['custom', 'Custom amounts']].map(([value, label]) => <Pressable key={value} accessibilityRole="button" disabled={action.locked} accessibilityState={{ selected: value === mode }} onPress={() => setMode(value)} style={[styles.chip, mode === value && styles.selectedChip]}><Text style={styles.chipText}>{label}</Text></Pressable>)}</View>
    <Text style={styles.label}>Who’s sharing?</Text><MemberPicker members={members} selected={selected} multiple disabled={action.locked} onSelect={id => { if (id) setSelected(current => current.includes(id) ? current.filter(x => x !== id) : [...current, id]); }} />
    {mode === 'equal' && totalMinor && selected.length ? <Text style={styles.notice}>About {formatMoney(Math.floor(totalMinor / selected.length), session!.apartment.currency)} each. Any extra cents are shared automatically.</Text> : null}
    {mode === 'custom' ? <>{members.filter(m => selected.includes(m.id)).map(m => <Field key={m.id} label={`${m.displayName}’s share`} value={custom[m.id] ?? ''} placeholder="0.00" keyboardType="decimal-pad" editable={!action.locked} onChangeText={value => setCustom(current => ({ ...current, [m.id]: value }))} />)}<Text style={styles.muted}>{formatMoney(allocated, session!.apartment.currency)} of {formatMoney(totalMinor ?? 0, session!.apartment.currency)} assigned</Text></> : null}
    {action.error ? <Text style={styles.error} accessibilityRole="alert">{action.error}</Text> : null}
    <Button title={action.uncertain ? 'Retry the same expense' : 'Save expense'} disabled={!description.trim()} loading={action.busy} onPress={save} />
  </Sheet>;
}

export function FundForm({ fund, onClose, onSaved }: Omit<Props, 'members'> & { fund?: Fund }) {
  const { session } = useSession();
  const [title, setTitle] = useState('');
  const [value, setValue] = useState('');
  const action = useFormAction(async () => { await onSaved(); onClose(); }, true);
  function save() {
    const minor = parseAmount(value);
    if (!action.uncertain && !minor) { action.setError('Enter a positive amount with up to two decimal places.'); return; }
    void action.submit(fund ? `/contributions/${fund.id}/entries` : '/contributions', fund ? { amountMinor: minor } : { title, targetMinor: minor });
  }
  return <Sheet title={fund ? 'Chip in a little' : 'Start a shared fund'} onClose={onClose} busy={action.locked}>
    <Text style={styles.muted}>{fund ? `For ${fund.title}. Everyone adds what they can.` : 'Party food, a new plant, or something for the whole home. No equal split needed.'}</Text>
    {fund ? <Text style={styles.notice}>{formatMoney(Math.max(0, fund.targetMinor - fund.contributedMinor), session!.apartment.currency)} left to reach the goal</Text> : <Field label="Fund name" placeholder="e.g. Party food" value={title} onChangeText={setTitle} maxLength={120} editable={!action.locked} />}
    <Field label={`${fund ? 'Your contribution' : 'Goal'} (${session!.apartment.currency})`} placeholder="0.00" value={value} onChangeText={setValue} keyboardType="decimal-pad" editable={!action.locked} />
    <Text style={styles.muted}>This records a contribution. Roomie doesn’t transfer money or change your expense balance.</Text>
    {action.error ? <Text style={styles.error} accessibilityRole="alert">{action.error}</Text> : null}
    <Button title={action.uncertain ? 'Retry the same entry' : fund ? 'Add my contribution' : 'Create fund'} disabled={!fund && !title.trim()} loading={action.busy} onPress={save} />
  </Sheet>;
}

export function SettlementForm({ transfer, members, onClose, onSaved }: Props & { transfer: Transfer }) {
  const { session } = useSession();
  const recipient = members.find(m => m.id === transfer.toMember)?.displayName ?? 'your roommate';
  const [value, setValue] = useState((transfer.amountMinor / 100).toFixed(2));
  const action = useFormAction(async () => { await onSaved(); onClose(); }, true);
  return <Sheet title="Square things up" onClose={onClose} busy={action.locked}>
    <Text style={styles.body}>You owe {recipient} {formatMoney(transfer.amountMinor, session!.apartment.currency)}.</Text>
    <Text style={styles.muted}>Record a payment you’ve already made outside Roomie. This reduces your balance.</Text>
    <Field label={`Amount paid (${session!.apartment.currency})`} value={value} onChangeText={setValue} keyboardType="decimal-pad" editable={!action.locked} />
    {action.error ? <Text style={styles.error} accessibilityRole="alert">{action.error}</Text> : null}
    <Button title={action.uncertain ? 'Retry the same payment' : 'Record payment'} loading={action.busy} onPress={() => {
      const amountMinor = parseAmount(value);
      if (!action.uncertain && (!amountMinor || amountMinor > transfer.amountMinor)) { action.setError('Enter an amount up to your current balance.'); return; }
      void action.submit('/settlements', { toMember: transfer.toMember, amountMinor });
    }} />
  </Sheet>;
}
