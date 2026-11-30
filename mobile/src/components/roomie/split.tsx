import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useRef, useState } from 'react';
import { Animated, AppState, Linking, Pressable, View } from 'react-native';
import { useSession } from '../../context/session';
import { useHousehold } from '../../context/household';
import { useFormAction, useResource } from '../../hooks/use-resource';
import type { Member } from '../../lib/api';
import { parseAmount } from '../../lib/household';
import { currencyInfo, discountedItems, money, receiptTotal } from '../../lib/roomie';
import type { ScannedReceipt } from '../receipt-scanner';
import { Button, ErrorText, Input, List, MemberAvatar, T } from './kit';
import { Glyph } from './icons';
import { native, useReducedMotion } from './effects';
import { C } from './theme';

export type Draft = { name: string; items: { name: string; price: string }[]; printedTotalMinor: number | null; manual: boolean; warning: string };
const price = (minor: number) => (minor / 100).toFixed(2);
const blankDraft: Draft = { name: 'Receipt', items: [{ name: '', price: '' }], printedTotalMinor: null, manual: true, warning: '' };

function draftFrom(result: ScannedReceipt): Draft {
  const discounted = discountedItems(result.items, result.discounts ?? []);
  const items = discounted ?? result.items;
  const total = receiptTotal(items);
  const warning = !discounted ? 'A discount could not be applied. Correct the prices below.'
    : result.totalMinor != null && result.totalMinor !== total ? 'The items do not add up to the printed total. Check them below.' : '';
  return { name: result.store?.trim() || 'Receipt', items: items.map(i => ({ name: i.name, price: price(i.amountMinor) })), printedTotalMinor: result.totalMinor, manual: !!warning, warning };
}

export function SplitChoice({ onScan, onType }: { onScan: () => void; onType: () => void }) {
  return <>{([['Scan receipt', 'scan', C.teal, C.tealSoft, onScan], ['Split equally', 'pencil', C.ink, C.hairline, onType]] as const).map(([label, icon, color, background, onPress]) =>
    <Pressable key={label} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 18, borderWidth: 1, borderColor: C.line }}>
      <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: background, alignItems: 'center', justifyContent: 'center' }}><Glyph name={icon} color={color} /></View>
      <T weight={700}>{label}</T>
    </Pressable>)}</>;
}

// Split equally: type the amount and tap who shares it. Everyone is picked to start.
export function TypeBill({ members, currency, onDone }: { members: Member[]; currency: string; onDone: () => void }) {
  const { session } = useSession();
  const { refresh } = useHousehold();
  const me = session!.member.id;
  const [amount, setAmount] = useState('');
  const [picked, setPicked] = useState(() => new Set(members.map(m => m.id)));
  const action = useFormAction(async () => { await refresh(); onDone(); }, true);
  const total = parseAmount(amount);
  const ids = members.map(m => m.id).filter(id => picked.has(id));
  const flip = (id: string) => setPicked(prev => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const every = picked.size === members.length;
  return <>
    <Input label="Amount" placeholder={`Amount (${currencyInfo(currency).sign})`} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" editable={!action.locked} autoFocus />
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <T size={12} weight={700} color={C.muted} style={{ textTransform: 'uppercase', letterSpacing: 0.8 }}>Split between · {ids.length}</T>
      <Pressable accessibilityRole="button" accessibilityLabel={every ? 'Pick nobody' : 'Pick everyone'} disabled={action.locked} onPress={() => setPicked(every ? new Set() : new Set(members.map(m => m.id)))} style={{ minHeight: 32, justifyContent: 'center' }}>
        <T size={13} weight={700} color={C.teal}>{every ? 'Clear' : 'Everyone'}</T>
      </Pressable>
    </View>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{members.map(m => {
      const on = picked.has(m.id);
      return <Pressable key={m.id} accessibilityRole="checkbox" accessibilityLabel={m.id === me ? 'You' : m.displayName} accessibilityState={{ checked: on }} aria-checked={on} disabled={action.locked} onPress={() => flip(m.id)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, paddingLeft: 6, paddingRight: 14, borderRadius: 22, borderWidth: 2, borderColor: on ? C.teal : C.line, backgroundColor: on ? C.tealSoft : C.white }}>
        <MemberAvatar members={members} id={m.id} size={28} />
        <T size={14} weight={700} color={on ? C.tealDeep : C.muted}>{m.id === me ? 'You' : m.displayName}</T>
        {on ? <Glyph name="check" size={14} color={C.teal} width={3} /> : null}
      </Pressable>;
    })}</View>
    <T color={C.muted}>{!ids.length ? 'Pick who shares this bill.' : total ? `${money(Math.round(total / ids.length), currency)} each` : `Split equally between ${ids.length}`}</T>
    {action.error ? <ErrorText>{action.error}</ErrorText> : null}
    <Button title={action.uncertain ? 'Retry split' : 'Split'} kind="teal" loading={action.busy} disabled={!action.uncertain && (!total || !ids.length)}
      onPress={() => { void action.submit('/expenses', { description: 'Bill', totalMinor: total, paidBy: me, mode: 'equal', memberIds: ids }); }} />
  </>;
}

export function CameraStep({ onDraft }: { onDraft: (draft: Draft) => void }) {
  const { request } = useSession();
  const capabilities = useResource<{ scanningEnabled: boolean }>('/receipts/capabilities');
  const [permission, requestPermission] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const alive = useRef(true);
  const working = useRef(false);
  const [ready, setReady] = useState(false);
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const [reading, setReading] = useState(false);
  const [error, setError] = useState('');
  const enabled = capabilities.data?.scanningEnabled === true;
  useEffect(() => {
    alive.current = true;
    const subscription = AppState.addEventListener('change', state => { setForeground(state === 'active'); if (state !== 'active') setReady(false); });
    return () => { alive.current = false; subscription.remove(); };
  }, []);

  async function read(getPhoto: () => Promise<string | null | undefined>) {
    if (working.current) return;
    working.current = true; setError('');
    try {
      const photo = await getPhoto();
      if (photo === null) return;
      // Browsers return a data URL, phones return bare base64.
      const base64 = photo?.replace(/^data:[^,]+,/, '');
      const mime = base64?.startsWith('/9j/') ? 'image/jpeg' : base64?.startsWith('iVBORw0KGgo') ? 'image/png' : base64?.startsWith('UklGR') ? 'image/webp' : null;
      if (!base64 || !mime) throw Error('Use a JPEG, PNG or WebP receipt photo.');
      if (base64.length > 5499900) throw Error('This photo is too large. Use one under 4 MB.');
      if (alive.current) setReading(true);
      const result = await request<ScannedReceipt>('/receipts/scan', { method: 'POST', body: { image: `data:${mime};base64,${base64}` }, timeoutMs: 55000 });
      if (alive.current) onDraft(draftFrom(result));
    } catch (e) { if (alive.current) setError(e instanceof Error ? e.message : 'The receipt could not be read.'); }
    finally { working.current = false; if (alive.current) setReading(false); }
  }
  const shoot = () => read(async () => (await camera.current?.takePictureAsync({ base64: true, quality: 0.5 }))?.base64);
  const choose = () => read(async () => {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], base64: true, quality: 0.7 });
    return result.canceled ? null : result.assets[0]?.base64;
  });

  return <>
    <View style={{ height: 330, borderRadius: 20, backgroundColor: C.ink, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
      {permission?.granted && foreground ? <CameraView ref={camera} style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 }} facing="back" onCameraReady={() => setReady(true)} onMountError={() => { setReady(false); setError('Camera unavailable. Choose a photo instead.'); }} />
        : <View style={{ padding: 40, gap: 14 }}>
          <T color={C.white} style={{ textAlign: 'center' }}>Allow the camera to scan a receipt.</T>
          <Button title={permission?.canAskAgain === false ? 'Open settings' : 'Allow camera'} kind="ghost" onPress={() => { void (permission?.canAskAgain === false ? Linking.openSettings() : requestPermission()).catch(() => setError('Camera unavailable. Choose a photo instead.')); }} />
        </View>}
      {(['tl', 'tr', 'bl', 'br'] as const).map(corner => <View key={corner} pointerEvents="none" style={{ position: 'absolute', width: 34, height: 34, borderColor: C.white,
        ...(corner[0] === 't' ? { top: 20, borderTopWidth: 4 } : { bottom: 20, borderBottomWidth: 4 }), ...(corner[1] === 'l' ? { left: 20, borderLeftWidth: 4 } : { right: 20, borderRightWidth: 4 }),
        ...(corner === 'tl' ? { borderTopLeftRadius: 10 } : corner === 'tr' ? { borderTopRightRadius: 10 } : corner === 'bl' ? { borderBottomLeftRadius: 10 } : { borderBottomRightRadius: 10 }) }} />)}
      {reading ? <ScanLine /> : null}
    </View>
    <T color={C.muted} accessibilityLiveRegion="polite" style={{ textAlign: 'center' }}>{reading ? 'AI is reading the receipt…' : capabilities.data && !enabled ? 'AI reading is not connected. Enter the items yourself.' : 'Fit the receipt in the frame'}</T>
    <Pressable accessibilityRole="button" accessibilityLabel="Take photo" disabled={!enabled || !ready || reading} accessibilityState={{ disabled: !enabled || !ready || reading }} onPress={() => { void shoot(); }}
      style={{ width: 72, height: 72, borderRadius: 36, borderWidth: 5, borderColor: C.line, backgroundColor: C.teal, alignSelf: 'center', opacity: !enabled || !ready || reading ? 0.4 : 1 }} />
    {error || capabilities.error ? <ErrorText>{error || capabilities.error}</ErrorText> : null}
    <Button title="Choose a photo" kind="ghost" disabled={!enabled || reading} onPress={() => { void choose(); }} />
    <Button title="Enter items manually" kind="link" disabled={reading} onPress={() => onDraft(blankDraft)} />
  </>;
}

function ScanLine() {
  const reduced = useReducedMotion();
  const [value] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduced) return;
    const loop = Animated.loop(Animated.sequence([1, 0].map(toValue => Animated.timing(value, { toValue, duration: 1200, useNativeDriver: native }))));
    loop.start();
    return () => loop.stop();
  }, [reduced, value]);
  return <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 40, right: 40, top: 50, height: 3, backgroundColor: '#5EB8A9', transform: [{ translateY: value.interpolate({ inputRange: [0, 1], outputRange: [0, 230] }) }] }} />;
}

export function ReviewStep({ initial, members, currency, onDone, onPick }: { initial: Draft; members: Member[]; currency: string; onDone: () => void; onPick: (receiptId: string) => void }) {
  const { session } = useSession();
  const { refresh } = useHousehold();
  const [draft, setDraft] = useState(initial);
  const pick = useFormAction(async result => { await refresh(); onPick((result as { receiptId: string }).receiptId); }, true);
  const equal = useFormAction(async () => { await refresh(); onDone(); }, true);
  const items = draft.items.map(i => ({ name: i.name.trim(), amountMinor: parseAmount(i.price) ?? 0 }));
  const total = receiptTotal(items);
  const valid = !!items.length && items.every(i => i.name && i.amountMinor > 0) && total <= 100000000;
  const locked = pick.locked || equal.locked;
  const change = (index: number, patch: Partial<Draft['items'][number]>) => setDraft(d => ({ ...d, items: d.items.map((item, i) => i === index ? { ...item, ...patch } : item) }));
  const description = draft.name.trim() || 'Receipt';
  return <>
    {draft.warning && draft.printedTotalMinor !== total ? <ErrorText>{draft.warning}{draft.printedTotalMinor != null ? ` Printed total: ${money(draft.printedTotalMinor, currency)}.` : ''}</ErrorText> : null}
    {draft.manual ? <>
      <Input label="Receipt name" placeholder="Receipt name" value={draft.name} onChangeText={name => setDraft(d => ({ ...d, name }))} maxLength={120} editable={!locked} />
      {draft.items.map((item, index) => <View key={index} style={{ flexDirection: 'row', gap: 8 }}>
        <Input label={`Item ${index + 1} name`} placeholder="Item" value={item.name} onChangeText={name => change(index, { name })} maxLength={120} editable={!locked} style={{ flex: 1, minWidth: 0 }} />
        <Input label={`Item ${index + 1} price`} placeholder={currencyInfo(currency).sign} value={item.price} onChangeText={value => change(index, { price: value })} keyboardType="decimal-pad" editable={!locked} style={{ width: 90 }} />
        <Pressable accessibilityRole="button" accessibilityLabel={`Remove item ${index + 1}`} disabled={locked || draft.items.length === 1} onPress={() => setDraft(d => ({ ...d, items: d.items.filter((_, i) => i !== index) }))} style={{ width: 44, alignItems: 'center', justifyContent: 'center', opacity: draft.items.length === 1 ? 0.3 : 1 }}><Glyph name="trash" size={20} color={C.muted} /></Pressable>
      </View>)}
      <Button title="+ Add line" kind="ghost" disabled={locked || draft.items.length >= 100} onPress={() => setDraft(d => ({ ...d, items: [...d.items, { name: '', price: '' }] }))} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><T weight={700}>Total</T><T size={18} weight={800}>{money(total, currency)}</T></View>
    </> : <>
      <List>
        {items.map((item, index) => <View key={index} style={{ flexDirection: 'row', gap: 10, padding: 14 }}><T weight={600} style={{ flex: 1 }}>{item.name}</T><T weight={800}>{money(item.amountMinor, currency)}</T></View>)}
        <View style={{ flexDirection: 'row', alignItems: 'center', padding: 14, backgroundColor: C.page }}><T weight={600} style={{ flex: 1 }}>Total</T><T size={18} weight={800}>{money(total, currency)}</T></View>
      </List>
      <Button title="Edit items" kind="link" disabled={locked} onPress={() => setDraft(d => ({ ...d, manual: true }))} />
    </>}
    {pick.error || equal.error ? <ErrorText>{pick.error || equal.error}</ErrorText> : null}
    <Button title={pick.uncertain ? 'Retry' : 'Everyone picks what they had'} kind="teal" loading={pick.busy} disabled={equal.locked || (!pick.uncertain && !valid)}
      onPress={() => { void pick.submit('/receipts', { description, paidBy: session!.member.id, items }); }} />
    <Button title={equal.uncertain ? 'Retry equal split' : 'Split equally'} kind="ghost" loading={equal.busy} disabled={pick.locked || (!equal.uncertain && !valid)}
      onPress={() => { void equal.submit('/receipts/quick-split', { description, paidBy: session!.member.id, memberIds: members.map(m => m.id), items, discounts: [], printedTotalMinor: null }); }} />
  </>;
}
