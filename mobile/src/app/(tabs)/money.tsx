import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useSession } from '../../context/session';
import { useHousehold } from '../../context/household';
import { useFormAction } from '../../hooks/use-resource';
import { usePendingActions } from '../../hooks/use-pending-actions';
import type { Transfer } from '../../lib/household';
import { balanceLabel, CURRENCIES, currencyInfo, money, partyFund, receiptTotal } from '../../lib/roomie';
import { ApartmentBody } from '../../components/roomie/apartment-body';
import { PartyBody } from '../../components/roomie/party';
import { ReceiptBody } from '../../components/roomie/receipt';
import { CameraStep, ReviewStep, SplitChoice, TypeBill, type Draft } from '../../components/roomie/split';
import { Button, ErrorText, Label, List, MemberAvatar, Page, Popup, T, Title } from '../../components/roomie/kit';
import { Glyph } from '../../components/roomie/icons';
import { C } from '../../components/roomie/theme';

type View_ = { kind: 'currency' | 'split' | 'type' | 'scan' | 'alone' | 'apartment' | 'party' } | { kind: 'review'; draft: Draft } | { kind: 'receipt'; id: string } | null;

export default function MoneyScreen() {
  const { session } = useSession();
  const { data, refresh } = useHousehold();
  const [popup, setPopup] = useState<View_>(null);
  const close = useCallback(() => setPopup(null), []);
  const pay = useFormAction(refresh, true);
  const currencyAction = useFormAction(async () => { await refresh(); setPopup(null); });
  const pending = usePendingActions(async () => { await refresh(); });
  if (!session) return null;
  const me = session.member.id;
  const currency = data?.currency ?? session.apartment.currency;
  const members = data?.members ?? [];
  const name = (id: string) => members.find(m => m.id === id)?.displayName ?? 'Roommate';
  const fmt = (value: number) => money(value, currency);
  const transfers = data?.money.transfers.filter(t => t.fromMember === me || t.toMember === me) ?? [];
  const party = data && partyFund(data.money.contributions);
  const recent = data?.money.expenses.filter(e => !e.voidedAt).slice(0, 6) ?? [];
  const blocked = !!pending.entries.length;
  const settle = (t: Transfer) => { void pay.submit('/settlements', { fromMember: t.fromMember, toMember: t.toMember, amountMinor: t.amountMinor }); };
  const receipt = popup?.kind === 'receipt' ? data?.receipts.find(r => r.id === popup.id) : undefined;
  const title = !popup ? '' : popup.kind === 'currency' ? 'Currency' : popup.kind === 'party' ? 'Party food' : popup.kind === 'apartment' ? 'Apartment' : popup.kind === 'scan' ? 'Scan receipt' : popup.kind === 'review' ? 'Receipt'
    : popup.kind === 'receipt' ? !receipt ? 'Receipt' : receipt.paidBy === me ? 'Your receipt' : `Receipt from ${name(receipt.paidBy)}` : 'Split bill';

  return <Page>
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <Title>Money</Title>
      <Pressable accessibilityRole="button" accessibilityLabel="Change currency" onPress={() => { currencyAction.setError(''); setPopup({ kind: 'currency' }); }} style={{ minHeight: 40, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, justifyContent: 'center' }}>
        <T size={14} weight={700}>{currencyInfo(currency).sign} {currency}</T>
      </Pressable>
    </View>
    {data ? <>
      {pending.entries.map(entry => <Button key={entry.id} title={`Confirm saved entry ${entry.label}`} kind="ghost" loading={pending.busy === entry.id} disabled={!!pending.busy} onPress={() => { void pending.retry(entry); }} />)}
      {pending.error || pay.error ? <ErrorText>{pending.error || pay.error}</ErrorText> : null}
      <View style={{ backgroundColor: C.tealSoft, borderRadius: 22, padding: 20, gap: 12 }}>
        <T size={36} weight={800} color={C.tealDeep} style={{ letterSpacing: -0.7 }}>{balanceLabel(data.money, me, currency)}</T>
        {transfers.map(t => {
          const iOwe = t.fromMember === me, other = iOwe ? t.toMember : t.fromMember;
          return <View key={`${t.fromMember}-${t.toMember}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8, paddingLeft: 12, borderRadius: 14, backgroundColor: C.white }}>
            <MemberAvatar members={members} id={other} />
            <T size={15} weight={600} style={{ flex: 1 }}>{iOwe ? `You owe ${name(other)}` : `${name(other)} owes you`} <T size={15} weight={800}>{fmt(t.amountMinor)}</T></T>
            <Pressable accessibilityRole="button" accessibilityLabel={iOwe ? `Pay ${name(other)}` : `Got payment from ${name(other)}`} accessibilityState={{ disabled: pay.busy || blocked }} disabled={pay.busy || blocked} onPress={() => settle(t)}
              style={{ minHeight: 40, paddingHorizontal: 14, borderRadius: 12, backgroundColor: C.teal, justifyContent: 'center', opacity: pay.busy || blocked ? 0.5 : 1 }}>
              <T size={14} weight={700} color={C.white}>{iOwe ? 'Pay' : 'Got it'}</T>
            </Pressable>
          </View>;
        })}
        {transfers.length ? <T size={13} color={C.muted}>Pay or Got it records money that changed hands outside Roomie.</T> : null}
      </View>
      {data.receipts.map(r => <Pressable key={r.id} accessibilityRole="button" accessibilityLabel={`Open receipt ${r.description}`} onPress={() => setPopup({ kind: 'receipt', id: r.id })} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 18, borderWidth: 1, borderColor: C.tealEdge, backgroundColor: '#F3FBF9' }}>
        <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: C.tealSoft, alignItems: 'center', justifyContent: 'center' }}><Glyph name="receipt" color={C.teal} /></View>
        <View style={{ flex: 1, gap: 2 }}>
          <T weight={700}>{r.paidBy === me ? 'Your receipt' : `Receipt from ${name(r.paidBy)}`} · {fmt(receiptTotal(r.items))}</T>
          <T size={13} weight={600} color={C.muted}>{r.items.some(i => i.memberIds.includes(me)) ? 'You picked your items' : 'Pick what you had'}</T>
        </View>
      </Pressable>)}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Action title="Split bill" icon="receipt" color={C.teal} background={C.tealSoft} disabled={blocked} onPress={() => setPopup({ kind: members.length < 2 ? 'alone' : 'split' })} />
        <Action title="Party food" icon="coin" color="#B45309" background={C.amberSoft} disabled={blocked} onPress={() => setPopup({ kind: 'party' })}>
          {party ? <View style={{ alignSelf: 'stretch', gap: 6 }}>
            <T size={13} weight={600} color={C.muted}>{fmt(party.contributedMinor)} of {fmt(party.targetMinor)}</T>
            <View style={{ height: 6, borderRadius: 3, backgroundColor: '#FDEBCF', overflow: 'hidden' }}><View style={{ height: 6, backgroundColor: C.amber, width: `${Math.min(100, party.contributedMinor / party.targetMinor * 100)}%` }} /></View>
          </View> : null}
        </Action>
      </View>
      {recent.length ? <><Label>Recent</Label><List>{recent.map(e => <View key={e.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 60, paddingHorizontal: 16, paddingVertical: 8 }}>
        <MemberAvatar members={members} id={e.paidBy} />
        <View style={{ flex: 1, gap: 2 }}><T weight={600}>{e.description}</T><T size={13} color={C.muted}>{e.paidBy === me ? 'You' : name(e.paidBy)} paid · {e.shares.length} {e.shares.length === 1 ? 'person' : 'people'}</T></View>
        <T weight={800}>{fmt(e.totalMinor)}</T>
      </View>)}</List></> : null}
    </> : null}

    {popup ? <Popup title={title} onClose={close}>
      {popup.kind === 'currency' ? <>
        {Object.entries(CURRENCIES).map(([code, info]) => <Pressable key={code} accessibilityRole="button" accessibilityLabel={info.label} accessibilityState={{ selected: code === currency, disabled: currencyAction.busy }} disabled={currencyAction.busy}
          onPress={() => { if (code === currency) close(); else void currencyAction.submit('/apartment/currency', { currency: code }, 'PATCH'); }}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 18, borderWidth: 1, borderColor: code === currency ? C.teal : C.line, backgroundColor: code === currency ? C.tealSoft : C.white }}>
          <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: C.hairline, alignItems: 'center', justifyContent: 'center' }}><T weight={800}>{info.sign}</T></View>
          <T weight={700} style={{ flex: 1 }}>{info.label}</T><T color={C.muted}>{code}</T>
        </Pressable>)}
        <T size={14} color={C.muted}>This changes the symbol for everyone. Amounts are not converted.</T>
        {currencyAction.error ? <ErrorText>{currencyAction.error}</ErrorText> : null}
      </> : popup.kind === 'alone' ? <>
        <T color={C.muted}>You’re the only one here. Share your code first.</T>
        <Button title="Show code" onPress={() => setPopup({ kind: 'apartment' })} />
      </> : popup.kind === 'apartment' ? <ApartmentBody onClose={close} />
        : popup.kind === 'split' ? <SplitChoice onScan={() => setPopup({ kind: 'scan' })} onType={() => setPopup({ kind: 'type' })} />
        : popup.kind === 'type' ? <TypeBill members={members} currency={currency} onDone={close} />
        : popup.kind === 'scan' ? <CameraStep onDraft={draft => setPopup({ kind: 'review', draft })} />
        : popup.kind === 'review' ? <ReviewStep initial={popup.draft} members={members} currency={currency} onDone={close} onPick={id => setPopup({ kind: 'receipt', id })} />
        : popup.kind === 'receipt' ? <ReceiptBody key={popup.id} receipt={receipt} members={members} currency={currency} onDone={close} />
        : <PartyBody fund={party} members={members} currency={currency} onDone={close} />}
    </Popup> : null}
  </Page>;
}

function Action({ title, icon, color, background, onPress, disabled, children }: { title: string; icon: 'receipt' | 'coin'; color: string; background: string; onPress: () => void; disabled: boolean; children?: React.ReactNode }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={{ flex: 1, alignItems: 'flex-start', gap: 10, padding: 16, borderRadius: 18, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, opacity: disabled ? 0.5 : 1 }}>
    <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: background, alignItems: 'center', justifyContent: 'center' }}><Glyph name={icon} color={color} /></View>
    <T size={15} weight={700}>{title}</T>
    {children}
  </Pressable>;
}
