import { useState } from 'react';
import { PhotoAttachment } from '../../components/photo-attachment';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { Avatar, Button, colors, Empty, Header, IconButton, Progress, Screen, Sheet, styles } from '../../components/ui';
import { Icon } from '../../components/icon';
import { ExpenseForm, FundForm, SettlementForm } from '../../components/money-forms';
import { ReceiptSplitForm } from '../../components/receipt-split-form';
import { ReceiptForm } from '../../components/receipt-form';
import { CorrectionForm, CorrectionTarget } from '../../components/correction-form';
import { ContributionHistory } from '../../components/contribution-history';
import { usePendingActions } from '../../hooks/use-pending-actions';
import { writeLocal } from '../../lib/draft-storage';
import { ReceiptDetail } from '../../components/receipt-detail';
import { useSession } from '../../context/session';
import { useMembers } from '../../hooks/use-members';
import { useResource } from '../../hooks/use-resource';
import { formatMoney, Expense, Fund, Money as MoneyData, Receipt, Transfer } from '../../lib/household';

type Form = 'quick-split' | 'expense' | 'fund' | 'receipt' | { fund: Fund } | { transfer: Transfer } | null;
export default function Money() {
  const { session } = useSession();
  const money = useResource<MoneyData>('/money');
  const receipts = useResource<{ receipts: Receipt[] }>('/receipts');
  const capabilities = useResource<{ scanningEnabled: boolean }>('/receipts/capabilities');
  const { members, loading: membersLoading, error: membersError } = useMembers();
  const [form, setForm] = useState<Form>(null);
  const [selectedReceipt, setSelectedReceipt] = useState<string>();
  const [view, setView] = useState('expenses');
  const [expenseDetails,setExpenseDetails] = useState<Expense | null>(null);
  const [photo,setPhoto] = useState<Expense | null>(null);
  const [correction,setCorrection] = useState<CorrectionTarget | null>(null);
  const refresh = async () => { await Promise.all([money.refresh(), receipts.refresh()]); };
  const pending = usePendingActions(async entry => {
    const contribution = /^\/contributions\/([^/]+)\/entries$/.exec(entry.path);
    const draftName = ['/chores','/chores/batch'].includes(entry.path) ? 'chore' : entry.path==='/receipts/quick-split' ? 'quick-receipt' : entry.path==='/expenses' ? 'expense' : entry.path==='/contributions' ? 'fund' : entry.path==='/receipts' ? 'receipt' : contribution ? `contribution-${contribution[1]}` : null;
    if (draftName && session) await writeLocal(`roomie.draft.${session.member.id}.${draftName}`,null);
    await refresh();
  });
  if (!session) return null;
  const currency = session.apartment.currency;
  const me = session.member.id;
  const balance = money.data?.balances.find(b => b.memberId === me)?.balanceMinor;
  const transfers = money.data?.transfers.filter(t => t.fromMember === me || t.toMember === me) ?? [];
  const name = (id: string) => id === me ? 'You' : members.find(m => m.id === id)?.displayName ?? 'Roommate';
  const fmt = (value: number) => formatMoney(value, currency);
  const close = () => setForm(null);
  const activeReceipt = receipts.data?.receipts.find(r => r.id === selectedReceipt);
  const loading = money.loading || receipts.loading;
  const error = money.error || receipts.error || membersError || pending.error;
  return <Screen tabs refreshing={loading} onRefresh={() => { void refresh(); }}>
    <Header title="Money" apartment={session.apartment.name} subtitle="Fair shares. Fewer awkward chats." right={<IconButton icon="refresh" label="Refresh money" onPress={() => { void refresh(); }} disabled={loading} />} />
    {pending.entries.length ? <View style={[styles.card,{backgroundColor:colors.peach}]}><Text style={styles.section}>Finish a saved entry</Text><Text style={styles.muted}>These entries survived an interrupted save. Confirm them safely before adding another.</Text>{pending.entries.map(entry => <View key={entry.id} style={{gap:8}}><Text style={styles.label}>{entry.label}</Text><Button title={`Confirm saved entry ${entry.label}`} loading={pending.busy===entry.id} disabled={!!pending.busy && pending.busy!==entry.id} onPress={() => {void pending.retry(entry);}} /></View>)}</View> : null}
    {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
    <View style={{ backgroundColor: colors.green, borderRadius: 26, padding: 24, gap: 13 }}>
      <View style={styles.row}><Text style={[styles.eyebrow, styles.fill, { color: '#D3E0CE' }]}>{balance === undefined ? 'Your balance' : balance < 0 ? 'You owe' : balance > 0 ? 'You’re owed' : 'All settled up'}</Text><Icon name="money" color={colors.lime} size={25} /></View>
      {balance === undefined ? money.error ? <Text style={{ color: 'white' }}>Balance unavailable. Pull down to retry.</Text> : <ActivityIndicator color={colors.lime} /> : <Text style={{ color: colors.lime, fontSize: 43, fontWeight: '800', letterSpacing: -1.4 }}>{fmt(Math.abs(balance))}</Text>}
      <Text style={{ color: '#E5EDDE', fontSize: 13 }}>{balance === 0 ? 'A clean slate for your shared home.' : 'Your share, across the whole apartment.'}</Text>
    </View>
    <View style={[styles.row, { gap: 9 }]}>{([['expense', 'money', 'Expense', colors.lime], ['receipt', 'receipt', 'Receipt', colors.lilac], ['fund', 'home', 'Fund', colors.peach]] as const).map(([value, icon, label, bg]) => <Pressable key={value} accessibilityRole="button" accessibilityLabel={`Add ${label.toLowerCase()}`} disabled={membersLoading || !members.length || !!pending.entries.length} onPress={() => setForm(value)} style={[styles.fill, { backgroundColor: bg, borderRadius: 18, padding: 15, alignItems: 'center', gap: 8, opacity: membersLoading || !members.length || pending.entries.length ? 0.5 : 1 }]}><Icon name={icon} size={25} /><Text style={styles.label}>{label} +</Text></Pressable>)}</View>
    <Button title="Scan receipt & split equally" disabled={!members.length || !!pending.entries.length} onPress={() => setForm('quick-split')} />
    {transfers.length ? <View style={styles.card}><Text style={styles.section}>Between roommates</Text>{transfers.map(t => <View key={`${t.fromMember}-${t.toMember}`} style={styles.row}><Avatar name={name(t.fromMember === me ? t.toMember : t.fromMember)} id={t.fromMember === me ? t.toMember : t.fromMember} /><View style={styles.fill}><Text style={styles.label}>{t.fromMember === me ? `You owe ${name(t.toMember)}` : `${name(t.fromMember)} owes you`}</Text><Text style={styles.muted}>{fmt(t.amountMinor)}</Text></View>{t.fromMember === me ? <Pressable accessibilityRole="button" accessibilityLabel={`Settle with ${name(t.toMember)}`} disabled={!!pending.entries.length} onPress={() => setForm({ transfer: t })} style={styles.chip}><Text style={styles.chipText}>Settle up</Text></Pressable> : null}</View>)}<Text style={styles.muted}>Balances are simplified across the apartment.</Text></View> : null}
    {receipts.data?.receipts.length ? <View style={styles.card}><View style={styles.row}><Icon name="receipt" /><Text style={[styles.section, styles.fill]}>Who had what?</Text><Text style={styles.label}>{receipts.data.receipts.length}</Text></View><Text style={styles.muted}>Your roommates are picking their items. Tap a receipt to choose yours.</Text>{receipts.data.receipts.map(r => <Pressable key={r.id} accessibilityRole="button" accessibilityLabel={`Open receipt ${r.description}`} onPress={() => setSelectedReceipt(r.id)} style={[styles.row, { paddingVertical: 10 }]}><View style={styles.fill}><Text style={styles.label}>{r.description}</Text><Text style={styles.muted}>{r.items.length} items · paid by {name(r.paidBy)}</Text></View><Text style={styles.label}>{fmt(r.items.reduce((sum, item) => sum + item.amountMinor, 0))}</Text><Icon name="arrow" size={18} /></Pressable>)}</View> : null}
    <View style={styles.row}><Text style={[styles.section, styles.fill]}>Shared funds</Text><Pressable accessibilityRole="button" disabled={!members.length || !!pending.entries.length} onPress={() => setForm('fund')} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={styles.label}>New fund +</Text></Pressable></View>
    {money.data?.contributions.length ? money.data.contributions.map(fund => {
      const remaining = Math.max(0, fund.targetMinor - fund.contributedMinor);
      const surplus = Math.max(0, fund.contributedMinor - fund.targetMinor);
      const totals = members.map(m => ({ ...m, amount: fund.entries.filter(e => e.memberId === m.id && !e.voidedAt).reduce((sum, e) => sum + e.amountMinor, 0) })).filter(m => m.amount);
      return <View key={fund.id} style={[styles.card, { backgroundColor: '#FFFAF4' }]}><View style={styles.row}><View style={{ backgroundColor: colors.peach, padding: 11, borderRadius: 14 }}><Icon name="home" /></View><View style={styles.fill}><Text style={styles.section}>{fund.title}</Text><Text style={styles.muted}>Everyone adds what they can.</Text></View></View><View style={styles.row}><Text style={[styles.number, styles.fill, { fontSize: 27 }]}>{fmt(fund.contributedMinor)}</Text><Text style={styles.muted}>of {fmt(fund.targetMinor)}</Text></View><Progress value={fund.contributedMinor} total={fund.targetMinor} label={`${fund.title} contributions`} /><Text style={styles.label}>{surplus ? `${fmt(surplus)} above the goal` : remaining ? `${fmt(remaining)} left to go` : 'Goal reached. Nice teamwork!'}</Text>{totals.length ? <View style={styles.chips}>{totals.map(m => <View key={m.id} style={[styles.row, { gap: 6 }]}><Avatar name={m.displayName} id={m.id} size={24} /><Text style={styles.muted}>{name(m.id)} {fmt(m.amount)}</Text></View>)}</View> : null}<Button title={`Chip in to ${fund.title}`} secondary disabled={!!pending.entries.length} onPress={() => setForm({ fund })} /><ContributionHistory fund={fund} onUndo={setCorrection} disabled={!!pending.entries.length} /></View>;
    }) : money.data ? <View style={styles.card}><Empty icon="home" title="Something for everyone" body="Create a fund for cleaning supplies or a shared home upgrade. Everyone chips in what they can." /></View> : null}
    <View style={styles.chips}>{[['expenses', 'Expenses'], ['payments', 'Payments']].map(([value, label]) => <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: view === value }} onPress={() => setView(value)} style={[styles.chip, view === value && styles.selectedChip]}><Text style={styles.chipText}>{label}</Text></Pressable>)}</View>
    <View style={styles.card}>
      <Text style={styles.section}>{view === 'expenses' ? 'The shared tab' : 'Payments recorded'}</Text>
      {view === 'expenses' ? money.data?.expenses.length ? money.data.expenses.map((e, i) => <View key={e.id} style={{ gap: 12 }}>{i ? <View style={styles.rule} /> : null}<View style={styles.row}><View style={{ padding: 11, backgroundColor: colors.lime, borderRadius: 14 }}><Icon name="receipt" size={19} /></View><View style={styles.fill}><Text style={styles.label}>{e.description}</Text><Text style={styles.muted}>Paid by {name(e.paidBy)} · {new Date(e.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</Text><Text style={styles.muted}>Your share: {fmt(e.shares.find(s => s.memberId === me)?.amountMinor ?? 0)}</Text></View><Text style={[styles.label,e.voidedAt && {textDecorationLine:'line-through',color:colors.muted}]}>{fmt(e.totalMinor)}</Text></View><Button title={`Reference photo · ${e.description}`} secondary onPress={()=>setPhoto(e)} />{e.receiptItems?.length ? <Button title="View receipt items & split" secondary onPress={() => setExpenseDetails(e)} /> : null}{e.voidedAt ? <Text style={styles.muted}>Undone · {e.correctionReason}</Text> : e.createdBy===me ? <Button title={`Undo expense ${e.description}`} secondary disabled={!!pending.entries.length} onPress={() => setCorrection({path:`/expenses/${e.id}/void`,title:e.description,amount:fmt(e.totalMinor),kind:'expense'})} /> : null}</View>) : money.data ? <Empty icon="money" title="Nothing to split just yet" body="Add your first expense or share a receipt. We’ll take care of the maths." /> : <Text style={styles.muted}>Loading your expenses…</Text>
      : money.data?.settlements.length ? money.data.settlements.map(s => <View key={s.id} style={{gap:10}}><View style={styles.row}><Icon name={s.voidedAt ? 'close' : 'check'} /><View style={styles.fill}><Text style={styles.label}>{name(s.fromMember)} → {name(s.toMember)}</Text><Text style={styles.muted}>Payment recorded · {new Date(s.createdAt).toLocaleDateString('en-GB')}</Text></View><Text style={[styles.label,s.voidedAt && {textDecorationLine:'line-through',color:colors.muted}]}>{fmt(s.amountMinor)}</Text></View>{s.voidedAt ? <Text style={styles.muted}>Undone · {s.correctionReason}</Text> : s.fromMember===me ? <Button title={`Undo payment to ${name(s.toMember)}`} secondary disabled={!!pending.entries.length} onPress={() => setCorrection({path:`/settlements/${s.id}/void`,title:`Payment to ${name(s.toMember)}`,amount:fmt(s.amountMinor),kind:'payment'})} /> : null}</View>) : <Empty icon="check" title="No payments recorded" body="Use Settle up after paying a roommate outside Roomie." />}

    </View>
    {form === 'quick-split' ? <ReceiptSplitForm members={members} onClose={close} onSaved={refresh} /> : form === 'expense' ? <ExpenseForm members={members} onClose={close} onSaved={refresh} /> : form === 'fund' ? <FundForm onClose={close} onSaved={refresh} /> : form === 'receipt' ? <ReceiptForm members={members} scanningEnabled={capabilities.data?.scanningEnabled ?? false} onClose={close} onSaved={refresh} /> : form && typeof form === 'object' && 'fund' in form ? <FundForm fund={form.fund} onClose={close} onSaved={refresh} /> : form && typeof form === 'object' && 'transfer' in form ? <SettlementForm transfer={form.transfer} members={members} onClose={close} onSaved={refresh} /> : null}
    {expenseDetails ? <Sheet title={expenseDetails.description} onClose={() => setExpenseDetails(null)}><Text style={styles.muted}>Paid by {name(expenseDetails.paidBy)} · {fmt(expenseDetails.totalMinor)}</Text>{expenseDetails.receiptItems?.map((item,index) => <View key={index} style={styles.row}><Text style={[styles.label,styles.fill]}>{item.name}</Text><Text style={styles.label}>{fmt(item.amountMinor)}</Text></View>)}<View style={styles.rule}/><Text style={styles.section}>Recorded shares</Text>{expenseDetails.shares.map(share => <View key={share.memberId} style={styles.row}><Text style={[styles.label,styles.fill]}>{name(share.memberId)}</Text><Text style={styles.label}>{fmt(share.amountMinor)}</Text></View>)}{expenseDetails.voidedAt ? <Text style={styles.notice}>Undone · {expenseDetails.correctionReason}</Text> : null}</Sheet> : null}
    {photo ? <PhotoAttachment type="expense" id={photo.id} title={photo.description} editable={photo.createdBy===me} onClose={()=>setPhoto(null)} /> : null}
    {correction ? <CorrectionForm target={correction} onClose={() => setCorrection(null)} onSaved={refresh} /> : null}
    {activeReceipt ? <ReceiptDetail receipt={activeReceipt} members={members} onClose={() => setSelectedReceipt(undefined)} onRefresh={() => receipts.refresh()} onSaved={refresh} /> : null}
  </Screen>;
}
