import { useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { Avatar, Button, colors, Empty, Header, IconButton, Screen, Sheet, styles } from '../../components/ui';
import { Icon } from '../../components/icon';
import { ReceiptSplitForm } from '../../components/receipt-split-form';
import { ReceiptForm } from '../../components/receipt-form';
import { ReceiptDetail } from '../../components/receipt-detail';
import { SettlementForm } from '../../components/money-forms';
import { CorrectionForm, type CorrectionTarget } from '../../components/correction-form';
import { useSession } from '../../context/session';
import { useMembers } from '../../hooks/use-members';
import { usePendingActions } from '../../hooks/use-pending-actions';
import { useResource } from '../../hooks/use-resource';
import { writeLocal } from '../../lib/draft-storage';
import { formatMoney, type Expense, type Money, type Receipt, type Transfer } from '../../lib/household';

export default function Receipts() {
  const { session } = useSession();
  const money = useResource<Money>('/money');
  const receipts = useResource<{ receipts: Receipt[] }>('/receipts');
  const capabilities = useResource<{ scanningEnabled: boolean; provider?: string | null }>('/receipts/capabilities');
  const { members, error: membersError, refresh: refreshMembers } = useMembers();
  const [form, setForm] = useState<'smart' | 'items' | null>(null);
  const [selected, setSelected] = useState<string>();
  const [details, setDetails] = useState<Expense | null>(null);
  const [transfer, setTransfer] = useState<Transfer | null>(null);
  const [correction, setCorrection] = useState<CorrectionTarget | null>(null);
  const refresh = async () => { await Promise.all([money.refresh(), receipts.refresh(), capabilities.refresh(), refreshMembers()]); };
  const pending = usePendingActions(async entry => {
    const draft = entry.path === '/receipts/quick-split' ? 'quick-receipt' : entry.path === '/receipts' ? 'receipt' : null;
    if (draft && session) await writeLocal(`roomie.draft.${session.member.id}.${draft}`, null);
    await refresh();
  });
  if (!session) return null;
  const me = session.member.id;
  const fmt = (amount: number) => formatMoney(amount, session.apartment.currency);
  const name = (id: string) => id === me ? 'You' : members.find(member => member.id === id)?.displayName ?? 'Roommate';
  const balance = money.data?.balances.find(item => item.memberId === me)?.balanceMinor;
  const history = money.data?.expenses.filter(expense => expense.receiptItems?.length) ?? [];
  const activeReceipt = receipts.data?.receipts.find(receipt => receipt.id === selected);
  const transfers = money.data?.transfers.filter(item => item.fromMember === me || item.toMember === me) ?? [];
  const disabled = !members.length || !!pending.entries.length;
  const error = money.error || receipts.error || capabilities.error || membersError || pending.error;
  const loading = money.loading || receipts.loading;
  return <Screen tabs refreshing={loading} onRefresh={() => { void refresh(); }}>
    <Header title="Receipts" apartment={session.apartment.name} right={<IconButton icon="refresh" label="Refresh receipts" disabled={loading} onPress={() => { void refresh(); }} />} />
    <View style={[styles.card, { backgroundColor: colors.lilac, gap: 14 }]}>
      <View style={styles.row}><Icon name="receipt" size={30} /><View style={styles.fill}><Text style={styles.title}>Smart receipt</Text><Text style={styles.muted}>Scan it. Share the cost.</Text></View></View>
      <Text style={styles.body}>Choose who shares the receipt and who paid. AI reads the items and total, then divides the cost equally between those roommates.</Text>
      <Button title="+ Add smart receipt" disabled={disabled} onPress={() => setForm('smart')} />
      {capabilities.loading && !capabilities.data ? <Text style={styles.muted}>Checking AI scanning…</Text> : capabilities.data?.scanningEnabled ? <Text style={styles.label}>Smart AI receipt ready{capabilities.data.provider && capabilities.data.provider !== 'custom' ? ` (${capabilities.data.provider === 'gemini' ? 'Gemini' : 'OpenAI'})` : ''} · Camera or photo upload</Text> : <Text style={styles.muted}>{__DEV__ ? 'Smart AI receipt is off. To turn it on, put GEMINI_API_KEY (free) or OPENAI_API_KEY in backend/.env and restart the API. Manual entry and splitting still work.' : 'AI scanning is unavailable right now. You can enter items manually and split the cost.'}</Text>}
    </View>
    {error ? <View style={styles.card}><Text style={styles.error} accessibilityRole="alert">{error}</Text><Button title="Retry receipt updates" secondary onPress={() => { void refresh(); }} /></View> : null}
    {pending.entries.length ? <View style={styles.card}><Text style={styles.section}>Finish an interrupted save</Text><Text style={styles.muted}>Confirm the same entry safely before adding another.</Text>{pending.entries.map(entry => <Button key={entry.id} title={`Confirm ${entry.label}`} loading={pending.busy === entry.id} disabled={!!pending.busy} onPress={() => { void pending.retry(entry); }} />)}</View> : null}
    <View style={styles.card}>
      <Text style={styles.section}>Buying different things?</Text>
      <Text style={styles.muted}>Share a receipt and let each roommate select their own items. Only the people selecting an item share its price.</Text>
      <Button title="Split by individual items" secondary disabled={disabled} onPress={() => setForm('items')} />
    </View>
    {receipts.data?.receipts.length ? <View style={styles.card}><Text style={styles.section}>Waiting for item selections</Text>{receipts.data.receipts.map(receipt => <Pressable key={receipt.id} accessibilityRole="button" accessibilityLabel={`Open receipt ${receipt.description}`} onPress={() => setSelected(receipt.id)} style={[styles.row, { minHeight: 60 }]}><Icon name="receipt" /><View style={styles.fill}><Text style={styles.label}>{receipt.description}</Text><Text style={styles.muted}>{receipt.items.length} items · Paid by {name(receipt.paidBy)}</Text></View><Text style={styles.label}>{fmt(receipt.items.reduce((sum, item) => sum + item.amountMinor, 0))}</Text><Icon name="arrow" size={18} /></Pressable>)}</View> : null}
    <View style={styles.card}>
      <View style={styles.row}><Text style={[styles.section, styles.fill]}>Your shared balance</Text><Icon name="money" /></View>
      {balance === undefined ? <Text style={styles.muted}>{money.error ? 'Balance could not be loaded.' : 'Loading balance…'}</Text> : <><Text style={styles.number}>{fmt(Math.abs(balance))}</Text><Text style={styles.muted}>{balance < 0 ? 'You owe the household' : balance > 0 ? 'The household owes you' : 'All settled up'}</Text></>}
      {transfers.map(item => <View key={`${item.fromMember}-${item.toMember}`} style={{ gap: 10 }}><View style={styles.row}><Avatar name={name(item.fromMember === me ? item.toMember : item.fromMember)} id={item.fromMember === me ? item.toMember : item.fromMember} size={30} /><Text style={[styles.label, styles.fill]}>{item.fromMember === me ? `You owe ${name(item.toMember)}` : `${name(item.fromMember)} owes you`}</Text><Text style={styles.label}>{fmt(item.amountMinor)}</Text></View>{item.fromMember === me ? <Button title={`Record payment to ${name(item.toMember)}`} secondary disabled={!!pending.entries.length} onPress={() => setTransfer(item)} /> : null}</View>)}
      <Text style={styles.muted}>Balances include all shared expenses. Record a payment after paying your roommate outside Roomie.</Text>
    </View>
    <Text accessibilityRole="header" style={styles.section}>Saved receipts</Text>
    {loading && !money.data ? <ActivityIndicator color={colors.primary} /> : null}
    {history.map(expense => <Pressable key={expense.id} accessibilityRole="button" accessibilityLabel={`View receipt ${expense.description}`} onPress={() => setDetails(expense)} style={styles.card}>
      <View style={styles.row}><Icon name="receipt" /><View style={styles.fill}><Text style={[styles.label, expense.voidedAt && { textDecorationLine: 'line-through' }]}>{expense.description}</Text><Text style={styles.muted}>{new Date(expense.createdAt).toLocaleDateString('en-GB')} · Paid by {name(expense.paidBy)}</Text></View><Text style={styles.label}>{fmt(expense.totalMinor)}</Text><Icon name="arrow" size={16} /></View>
      <Text style={styles.muted}>{expense.voidedAt ? `Undone · ${expense.correctionReason}` : `Your share: ${fmt(expense.shares.find(share => share.memberId === me)?.amountMinor ?? 0)}`}</Text>
    </Pressable>)}
    {money.data && !history.length ? <View style={styles.card}><Empty icon="receipt" title="Your first receipt starts here" body="Add a grocery receipt to share the cost with your roommates. Saved items and everyone's share appear here." /></View> : null}
    {money.data?.settlements.length ? <View style={styles.card}><Text style={styles.section}>Recorded payments</Text>{money.data.settlements.filter(payment => payment.fromMember === me || payment.toMember === me).map(payment => <View key={payment.id} style={{ gap: 8 }}><Text style={styles.label}>{name(payment.fromMember)} → {name(payment.toMember)} · {fmt(payment.amountMinor)}</Text>{payment.voidedAt ? <Text style={styles.muted}>Undone · {payment.correctionReason}</Text> : payment.fromMember === me ? <Button title={`Undo payment to ${name(payment.toMember)}`} secondary disabled={!!pending.entries.length} onPress={() => setCorrection({ path: `/settlements/${payment.id}/void`, title: `Payment to ${name(payment.toMember)}`, amount: fmt(payment.amountMinor), kind: 'payment' })} /> : null}</View>)}</View> : null}
    {form === 'smart' ? <ReceiptSplitForm members={members} onClose={() => setForm(null)} onSaved={refresh} /> : form === 'items' ? <ReceiptForm members={members} scanningEnabled={capabilities.data?.scanningEnabled ?? false} onClose={() => setForm(null)} onSaved={refresh} /> : null}
    {activeReceipt ? <ReceiptDetail receipt={activeReceipt} members={members} onClose={() => setSelected(undefined)} onRefresh={() => receipts.refresh()} onSaved={refresh} /> : null}
    {details ? <Sheet title={details.description} onClose={() => setDetails(null)}><Text style={styles.muted}>Paid by {name(details.paidBy)} · {fmt(details.totalMinor)}</Text><Text style={styles.section}>Receipt items</Text>{details.receiptItems?.map((item, index) => <View key={index} style={styles.row}><Text style={[styles.body, styles.fill]}>{item.name}</Text><Text style={styles.label}>{fmt(item.amountMinor)}</Text></View>)}<View style={styles.rule} /><Text style={styles.section}>Everyone’s share</Text>{details.shares.map(share => <View key={share.memberId} style={styles.row}><Text style={[styles.body, styles.fill]}>{name(share.memberId)}</Text><Text style={styles.label}>{fmt(share.amountMinor)}</Text></View>)}{details.voidedAt ? <Text style={styles.notice}>Undone · {details.correctionReason}</Text> : details.createdBy === me ? <Button title="Undo this receipt" secondary disabled={!!pending.entries.length} onPress={() => { setDetails(null); setCorrection({ path: `/expenses/${details.id}/void`, title: details.description, amount: fmt(details.totalMinor), kind: 'expense' }); }} /> : null}</Sheet> : null}
    {transfer ? <SettlementForm transfer={transfer} members={members} onClose={() => setTransfer(null)} onSaved={refresh} /> : null}
    {correction ? <CorrectionForm target={correction} onClose={() => setCorrection(null)} onSaved={refresh} /> : null}
  </Screen>;
}
