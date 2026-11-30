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
import Svg, { Circle, ClipPath, Defs, Path, Rect } from 'react-native-svg';
import { C } from '../../components/roomie/theme';

type View_ = { kind: 'currency' | 'split' | 'type' | 'scan' | 'alone' | 'apartment' | 'party' } | { kind: 'review'; draft: Draft } | { kind: 'receipt'; id: string } | null;

export default function MoneyScreen() {
  const { session } = useSession();
  const { data, refresh } = useHousehold();
  const [popup, setPopup] = useState<View_>(null);
  const close = useCallback(() => setPopup(null), []);
  const pay = useFormAction(refresh, true);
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
  const title = !popup ? '' : popup.kind === 'currency' ? 'Currency' : popup.kind === 'party' ? 'Party chip-in' : popup.kind === 'apartment' ? 'Apartment' : popup.kind === 'scan' ? 'Scan receipt' : popup.kind === 'review' ? 'Receipt' : popup.kind === 'type' ? 'Split equally'
    : popup.kind === 'receipt' ? !receipt ? 'Receipt' : receipt.paidBy === me ? 'Your receipt' : `Receipt from ${name(receipt.paidBy)}` : 'Split bill';

  return <Page compact>
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <Title size={22}>Money</Title>
      <Pressable accessibilityRole="button" accessibilityLabel="Change currency" onPress={() => setPopup({ kind: 'currency' })} style={{ minHeight: 34, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, justifyContent: 'center' }}>
        <T size={13} weight={700}>{currencyInfo(currency).sign} {currency}</T>
      </Pressable>
    </View>
    {data ? <>
      {pending.entries.map(entry => <Button key={entry.id} title={`Confirm saved entry ${entry.label}`} kind="ghost" loading={pending.busy === entry.id} disabled={!!pending.busy} onPress={() => { void pending.retry(entry); }} />)}
      {pending.error || pay.error ? <ErrorText>{pending.error || pay.error}</ErrorText> : null}
      <View style={{ backgroundColor: C.tealSoft, borderRadius: 18, padding: 14, gap: 8 }}>
        <T size={24} weight={700} color={C.tealDeep}>{balanceLabel(data.money, me, currency)}</T>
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
        <Action title="Split bill" background={C.tealSoft} disabled={blocked} onPress={() => setPopup({ kind: members.length < 2 ? 'alone' : 'split' })} icon={<ScanIcon />} badge />
        <Action title="Party chip-in" background={C.amberSoft} party disabled={blocked} onPress={() => setPopup({ kind: 'party' })} icon={<JarIcon share={party ? Math.min(1, party.contributedMinor / party.targetMinor) : 0} />}>
          {party ? <View style={{ alignSelf: 'stretch', gap: 6 }}>
            <T size={12} weight={700} color={C.amberDeep} style={{ textAlign: 'center' }}>{fmt(party.contributedMinor)} of {fmt(party.targetMinor)}</T>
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
      {popup.kind === 'currency' ? <CurrencyBody currency={currency} onDone={close} />
 : popup.kind === 'alone' ? <>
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

// A big centered tile, like the prototype: icon on top, name below.
function Action({ title, icon, background, badge = false, party = false, onPress, disabled, children }: { title: string; icon: React.ReactNode; background: string; badge?: boolean; party?: boolean; onPress: () => void; disabled: boolean; children?: React.ReactNode }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={{ flex: 1, alignItems: 'center', gap: 6, paddingTop: 12, paddingHorizontal: 8, paddingBottom: 10, borderRadius: 16, borderWidth: 1, borderColor: party ? '#F6D7A7' : C.line, backgroundColor: party ? C.amberJar : C.white, opacity: disabled ? 0.5 : 1 }}>
    <View style={{ width: 50, height: 50, borderRadius: 16, backgroundColor: background, alignItems: 'center', justifyContent: 'center' }}>
      {icon}
      {badge ? <View style={{ position: 'absolute', top: -6, right: -10, flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8, backgroundColor: C.teal }}>
        <Svg width={10} height={10} viewBox="0 0 24 24"><Path d="M12 2l2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4z" fill={C.white} /></Svg>
        <T size={10} weight={700} color={C.white}>AI</T>
      </View> : null}
    </View>
    <T size={14} weight={700}>{title}</T>
    {children}
  </Pressable>;
}

function ScanIcon() {
  return <Svg width={28} height={28} viewBox="0 0 24 24" fill="none" stroke={C.teal} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
    <Path d="M3 7V4a1 1 0 0 1 1-1h3M17 3h3a1 1 0 0 1 1 1v3M21 17v3a1 1 0 0 1-1 1h-3M7 21H4a1 1 0 0 1-1-1v-3" />
    <Path d="M8 6.5h8v11l-2-1.2-2 1.2-2-1.2-2 1.2z" /><Path d="M10 10h4M10 13h3" />
  </Svg>;
}

// The party jar fills up as roommates chip in.
function JarIcon({ share }: { share: number }) {
  const body = 'M9 19h16c2.8 0 5 2.2 5 5v14c0 3.3-2.7 6-6 6H10c-3.3 0-6-2.7-6-6V24c0-2.8 2.2-5 5-5z', h = 25 * share;
  return <Svg width={32} height={42} viewBox="0 0 34 46">
    <Defs><ClipPath id="jarBody"><Path d={body} /></ClipPath></Defs>
    <Rect x={0} y={19} width={34} height={27} fill="#FFFFFF" clipPath="url(#jarBody)" />
    <Rect x={0} y={44 - h} width={34} height={h} fill={C.amber} clipPath="url(#jarBody)" />
    <Path d={body} fill="none" stroke="#B45309" strokeWidth={2} />
    <Rect x={10} y={15} width={14} height={4} fill={C.amberSoft} stroke="#B45309" strokeWidth={2} />
    <Rect x={7} y={9} width={20} height={6} rx={2} fill={C.amberEdge} stroke="#B45309" strokeWidth={2} />
    <Path d="M13 12h8" stroke="#B45309" strokeWidth={2.4} strokeLinecap="round" />
    <Circle cx={17} cy={5} r={4.6} fill="#FCD34D" stroke="#B45309" strokeWidth={1.8} />
    <Path d="M17 3v4" stroke="#B45309" strokeWidth={1.6} strokeLinecap="round" />
    <Path d="M9 25c0-1.5 1-2.5 2.5-2.5" fill="none" stroke="#FFFFFF" strokeWidth={1.6} strokeLinecap="round" opacity={0.9} />
  </Svg>;
}

// Pick a currency, see today's rate, then convert every amount in Money to it.
function CurrencyBody({ currency, onDone }: { currency: string; onDone: () => void }) {
  const { request } = useSession();
  const { refresh, say } = useHousehold();
  const [target, setTarget] = useState('');
  const [quote, setQuote] = useState<{ rate: number; source: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const rateText = (rate: number) => `1 ${currency} = ${rate >= 1 ? rate.toFixed(2) : rate.toFixed(4)} ${target}`;
  const pick = (code: string) => {
    if (code === currency) return onDone();
    setTarget(code); setQuote(null); setError(''); setBusy(true);
    request<{ rate: number; source: string }>(`/exchange-rate?to=${code}`).then(setQuote, e => setError(e instanceof Error ? e.message : 'Could not get the exchange rate.')).finally(() => setBusy(false));
  };
  const convert = () => {
    setBusy(true); setError('');
    request<{ rate: number }>('/apartment/currency', { method: 'PATCH', body: { currency: target } })
      .then(async result => { await refresh(); say(`Converted to ${target} at ${rateText(result.rate)}`); onDone(); })
      .catch(e => { setError(e instanceof Error ? e.message : 'Could not change the currency.'); setBusy(false); });
  };
  return <>
    {Object.entries(CURRENCIES).map(([code, info]) => {
      const on = code === (target || currency);
      return <Pressable key={code} accessibilityRole="button" accessibilityLabel={info.label} accessibilityState={{ selected: on, disabled: busy }} disabled={busy} onPress={() => pick(code)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, borderRadius: 18, borderWidth: 1, borderColor: on ? C.teal : C.line, backgroundColor: on ? C.tealSoft : C.white }}>
        <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: C.hairline, alignItems: 'center', justifyContent: 'center' }}><T weight={700}>{info.sign}</T></View>
        <T weight={700} style={{ flex: 1 }}>{info.label}</T><T color={C.muted}>{code === currency ? 'Now' : code}</T>
      </Pressable>;
    })}
    {target && quote ? <View style={{ gap: 6, padding: 14, borderRadius: 16, backgroundColor: C.tealSoft }}>
      <T size={18} weight={700} color={C.tealDeep}>{rateText(quote.rate)}</T>
      <T size={13} color={C.tealDeep}>{quote.source === 'live' ? "Today's exchange rate." : 'Today’s rate could not be loaded, so an approximate rate is used.'} Every bill, balance, receipt and the party jar are converted for everyone.</T>
    </View> : target && busy ? <T size={14} color={C.muted}>Getting today’s rate…</T> : <T size={14} color={C.muted}>Choose a currency to see today’s rate. All amounts are converted.</T>}
    {error ? <ErrorText>{error}</ErrorText> : null}
    {target && quote ? <Button title={`Convert to ${target}`} kind="teal" loading={busy} onPress={convert} /> : null}
  </>;
}
