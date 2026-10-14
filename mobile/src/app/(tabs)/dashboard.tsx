import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Avatar, colors, Empty, Header, IconButton, Screen, styles } from '../../components/ui';
import { Icon } from '../../components/icon';
import { useSession } from '../../context/session';
import { useResource } from '../../hooks/use-resource';
import type { ShoppingItem } from '../../lib/api';
import { Chore, dueLabel, formatMoney, Money } from '../../lib/household';

export default function Dashboard() {
  const { session, notice } = useSession();
  const chores = useResource<{ chores: Chore[] }>('/chores');
  const shopping = useResource<{ items: ShoppingItem[] }>('/shopping');
  const money = useResource<Money>('/money');
  if (!session) return null;
  const mine = chores.data?.chores.filter(c => !c.completed && (c.assignedMemberIds.includes(session.member.id) || !c.assignedMemberIds.length));
  const pending = shopping.data?.items.filter(i => !i.purchased);
  const balance = money.data?.balances.find(b => b.memberId === session.member.id)?.balanceMinor;
  const refreshing = chores.loading || shopping.loading || money.loading;
  const refresh = () => { void chores.refresh(); void shopping.refresh(); void money.refresh(); };
  const error = chores.error || shopping.error || money.error;
  return <Screen tabs refreshing={refreshing} onRefresh={refresh}>
    <Header apartment={session.apartment.name} title={`Hey, ${session.member.displayName.split(' ')[0]} 👋`} subtitle="A little teamwork goes a long way." right={<Pressable accessibilityRole="button" accessibilityLabel="Your apartment" onPress={() => router.navigate('/(tabs)/apartment')}><Avatar name={session.member.displayName} id={session.member.id} size={46} /></Pressable>} />
    {notice ? <Text style={styles.notice}>{notice}</Text> : null}
    {error ? <View style={styles.card}><Text style={styles.error} accessibilityRole="alert">{error}</Text><IconButton icon="refresh" label="Refresh home" onPress={refresh} /></View> : null}
    <Pressable accessibilityRole="button" accessibilityLabel="View your balance" onPress={() => router.navigate('/(tabs)/money')} style={{ backgroundColor: colors.green, borderRadius: 26, padding: 23, gap: 14 }}>
      <View style={styles.row}><Text style={[styles.eyebrow, styles.fill, { color: '#CFDDCB' }]}>Your shared balance</Text><Icon name="money" color={colors.lime} /></View>
      {balance === undefined ? money.error ? <Text style={{ color: 'white' }}>Balance unavailable. Tap to retry.</Text> : <ActivityIndicator color={colors.lime} /> : <>
        <Text style={{ color: colors.lime, fontSize: 40, fontWeight: '800', letterSpacing: -1 }}>{formatMoney(Math.abs(balance), session.apartment.currency)}</Text>
        <View style={styles.row}><Text style={[styles.fill, { color: '#FFFFFF', fontSize: 14 }]}>{balance < 0 ? 'You owe your roommates' : balance > 0 ? 'Your roommates owe you' : 'All settled. Feels good!'}</Text><Icon name="arrow" color="white" size={19} /></View>
      </>}
    </Pressable>
    <View style={styles.row}>
      {([{ icon: 'chores', title: 'Your chores', count: mine?.length, color: colors.lilac, route: '/(tabs)/chores' }, { icon: 'shopping', title: 'To pick up', count: pending?.length, color: colors.peach, route: '/(tabs)/shopping' }] as const).map(tile => <Pressable key={tile.title} style={[styles.fill, { backgroundColor: tile.color, borderRadius: 22, padding: 18, gap: 10 }]} accessibilityRole="button" accessibilityLabel={tile.title} onPress={() => router.navigate(tile.route)}>
        <Icon name={tile.icon} /><Text style={[styles.number, { fontSize: 30 }]}>{tile.count ?? '—'}</Text><Text style={styles.label}>{tile.title}</Text>
      </Pressable>)}
    </View>
    <View style={styles.row}><Text style={[styles.section, styles.fill]}>On your doorstep</Text><Pressable accessibilityRole="button" onPress={() => router.navigate('/(tabs)/chores')} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={styles.label}>All chores →</Text></Pressable></View>
    <View style={[styles.card, { paddingVertical: 9 }]}>
      {mine?.length ? mine.slice(0, 3).map((c, i) => <Pressable accessibilityRole="button" accessibilityLabel={`View chore ${c.title}`} onPress={() => router.navigate('/(tabs)/chores')} key={c.id} style={{ paddingVertical: 10, gap: 14 }}>{i ? <View style={styles.rule} /> : null}<View style={styles.row}><View style={{ backgroundColor: colors.lilac, padding: 11, borderRadius: 14 }}><Icon name="chores" size={19} /></View><View style={styles.fill}><Text style={styles.label}>{c.title}</Text><Text style={styles.muted}>{c.assignedMemberIds.length>1 ? 'Shared with you' : c.assignedTo ? 'Yours' : 'Anyone can help'} · {dueLabel(c.dueDate)}</Text></View><Icon name="arrow" size={16} /></View></Pressable>) : chores.data ? <Empty icon="check" title="A little breathing room" body="No chores waiting for you. Enjoy your home." /> : <Text style={styles.muted}>{chores.error ? 'Chores unavailable. Pull down to retry.' : 'Loading chores…'}</Text>}
    </View>
    <Pressable accessibilityRole="button" accessibilityLabel="Invite a roommate" onPress={() => router.navigate('/(tabs)/apartment')} style={[styles.card, styles.row, { backgroundColor: colors.lime }]}>
      <Icon name="apartment" size={30} /><View style={styles.fill}><Text style={styles.section}>Better together</Text><Text style={styles.muted}>Invite your roommates to your home.</Text></View><Icon name="arrow" size={20} />
    </Pressable>
  </Screen>;
}
