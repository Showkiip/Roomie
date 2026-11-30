import { useEffect, useState } from 'react';
import { Animated, Easing, ScrollView, View } from 'react-native';
import { useSession } from '../../context/session';
import { useHousehold } from '../../context/household';
import { useFormAction } from '../../hooks/use-resource';
import type { Member } from '../../lib/api';
import { Fund, parseAmount } from '../../lib/household';
import { currencyInfo, money, PARTY_TITLE } from '../../lib/roomie';
import { Button, ErrorText, Input, MemberAvatar, T } from './kit';
import { native, useReducedMotion } from './effects';
import { C, memberColors } from './theme';

export function PartyBody({ fund, members, currency, onDone }: { fund: Fund | undefined; members: Member[]; currency: string; onDone: () => void }) {
  const { session } = useSession();
  const { refresh } = useHousehold();
  const [editingGoal, setEditingGoal] = useState(false);
  const [goal, setGoal] = useState('');
  const [amount, setAmount] = useState('');
  const [ending, setEnding] = useState(false);
  const create = useFormAction(refresh, true);
  const retarget = useFormAction(async () => { await refresh(); setEditingGoal(false); });
  const add = useFormAction(async () => { await refresh(); setAmount(''); }, true);
  const end = useFormAction(async () => { await refresh(); onDone(); });
  const sign = currencyInfo(currency).sign;

  if (!fund || editingGoal) {
    const target = parseAmount(goal);
    const action = fund ? retarget : create;
    return <>
      <T weight={700}>How much do you need?</T>
      <Input label="Goal" placeholder={`Goal (${sign})`} value={goal} onChangeText={setGoal} keyboardType="decimal-pad" editable={!action.locked} autoFocus />
      {action.error ? <ErrorText>{action.error}</ErrorText> : null}
      <Button title={action.uncertain ? 'Retry' : fund ? 'Save goal' : 'Start collecting'} kind="teal" loading={action.busy} disabled={!action.uncertain && !target} onPress={() => {
        if (fund) void retarget.submit(`/contributions/${fund.id}`, { targetMinor: target }, 'PATCH');
        else void create.submit('/contributions', { title: PARTY_TITLE, targetMinor: target });
      }} />
      {fund ? <Button title="Keep current goal" kind="link" onPress={() => setEditingGoal(false)} /> : null}
    </>;
  }

  const total = fund.contributedMinor;
  const givers = members.map((m, index) => ({ ...m, color: memberColors[index % memberColors.length][2], amount: fund.entries.filter(e => e.memberId === m.id && !e.voidedAt).reduce((sum, e) => sum + e.amountMinor, 0) })).filter(m => m.amount);
  const reached = total >= fund.targetMinor;
  const value = parseAmount(amount);
  return <>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 22, paddingVertical: 8, paddingHorizontal: 4 }}>
      <Jar ratio={Math.min(total / fund.targetMinor, 1)} segments={givers} label={`${money(total, currency)} of ${money(fund.targetMinor, currency)} collected`} />
      <View style={{ flex: 1, gap: 6 }}>
        <T size={32} weight={800} color={C.amberDeep}>{money(total, currency)}</T>
        <T color={C.muted}>of {money(fund.targetMinor, currency)}</T>
        <T size={15} weight={700} color={reached ? C.amberDeep : C.muted}>{reached ? 'Goal reached! Time to party.' : `${money(fund.targetMinor - total, currency)} to go`}</T>
        <Button title="Change goal" kind="link" style={{ alignSelf: 'flex-start', minHeight: 40, paddingHorizontal: 0 }} onPress={() => { retarget.setError(''); setGoal(String(fund.targetMinor / 100)); setEditingGoal(true); }} />
      </View>
    </View>
    {givers.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>{givers.map(giver => <View key={giver.id} style={{ alignItems: 'center', gap: 4, minWidth: 76, paddingVertical: 12, paddingHorizontal: 8, borderRadius: 16, backgroundColor: C.amberJar }}>
      <MemberAvatar members={members} id={giver.id} size={40} /><T size={13} weight={600}>{giver.id === session!.member.id ? 'You' : giver.displayName}</T><T size={14} weight={800} color={C.amberDeep}>{money(giver.amount, currency)}</T>
    </View>)}</ScrollView> : <T color={C.muted} style={{ textAlign: 'center' }}>Be the first to chip in.</T>}
    <Input label="Your amount" placeholder={`Your amount (${sign})`} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" editable={!add.locked} />
    {add.error || end.error ? <ErrorText>{add.error || end.error}</ErrorText> : null}
    <Button title={add.uncertain ? 'Retry' : value ? `Add ${money(value, currency)}` : 'Add'} kind="amber" loading={add.busy} disabled={!add.uncertain && !value} onPress={() => { void add.submit(`/contributions/${fund.id}/entries`, { amountMinor: value }); }} />
    <Button title={ending ? 'Confirm end party chip-in' : 'End party chip-in'} kind="danger" loading={end.busy} disabled={add.locked} onPress={() => {
      if (!ending) return setEnding(true);
      void end.submit(`/contributions/${fund.id}/close`);
    }} />
  </>;
}

function Jar({ ratio, segments, label }: { ratio: number; segments: { id: string; amount: number; color: string }[]; label: string }) {
  const reduced = useReducedMotion();
  const [fill] = useState(() => new Animated.Value(0));
  const [wiggle] = useState(() => new Animated.Value(0));
  const [rise] = useState(() => new Animated.Value(0));
  const full = ratio >= 1;
  useEffect(() => { Animated.timing(fill, { toValue: ratio, duration: reduced ? 0 : 800, easing: Easing.out(Easing.back(1.4)), useNativeDriver: false }).start(); }, [ratio, reduced, fill]);
  useEffect(() => {
    if (!full || reduced) { wiggle.setValue(0); return; }
    const loop = Animated.loop(Animated.sequence([-1, 1, 0].map(toValue => Animated.timing(wiggle, { toValue, duration: 450, useNativeDriver: native }))));
    loop.start();
    return () => loop.stop();
  }, [full, reduced, wiggle]);
  useEffect(() => {
    if (reduced) return;
    const loop = Animated.loop(Animated.timing(rise, { toValue: 1, duration: 2400, easing: Easing.in(Easing.quad), useNativeDriver: native }));
    loop.start();
    return () => loop.stop();
  }, [reduced, rise]);
  return <Animated.View accessible accessibilityRole="image" accessibilityLabel={label} style={{ alignItems: 'center', transform: [{ rotate: wiggle.interpolate({ inputRange: [-1, 1], outputRange: ['-3deg', '3deg'] }) }] }}>
    <View style={{ width: 84, height: 14, borderRadius: 6, backgroundColor: C.amberEdge, marginBottom: -2, zIndex: 1 }} />
    <View style={{ width: 120, height: 160, borderWidth: 4, borderColor: full ? C.amber : C.amberEdge, borderTopLeftRadius: 22, borderTopRightRadius: 22, borderBottomLeftRadius: 38, borderBottomRightRadius: 38, backgroundColor: C.amberJar, overflow: 'hidden' }}>
      <Animated.View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: fill.interpolate({ inputRange: [0, 1], outputRange: [0, 152], extrapolate: 'clamp' }), flexDirection: 'column-reverse', overflow: 'hidden' }}>
        {segments.map(s => <View key={s.id} style={{ flex: s.amount, minHeight: 4, backgroundColor: s.color }} />)}
        {!reduced ? [20, 60, 84].map((left, i) => <Animated.View key={left} style={{ position: 'absolute', left, bottom: 4 + i * 12, width: 8, height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.7)',
          opacity: rise.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 1, 0] }), transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [0, -90 - i * 15] }) }] }} />) : null}
      </Animated.View>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><T size={26} weight={800} style={{ textShadowColor: C.white, textShadowRadius: 8 }}>{Math.round(ratio * 100)}%</T></View>
    </View>
  </Animated.View>;
}
