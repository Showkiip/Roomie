import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSession } from '../../context/session';
import { useHousehold } from '../../context/household';
import { localDate } from '../../lib/household';
import { balanceLabel, dayLabel, visibleChores } from '../../lib/roomie';
import { ApartmentBody } from '../../components/roomie/apartment-body';
import { Label, MemberAvatar, Page, Popup, T, Title } from '../../components/roomie/kit';
import { Glyph } from '../../components/roomie/icons';
import { C } from '../../components/roomie/theme';

export default function Home() {
  const { session } = useSession();
  const { data } = useHousehold();
  const [apartment, setApartment] = useState(false);
  if (!session) return null;
  const me = session.member.id;
  const mine = data && visibleChores(data.chores).find(c => !c.completed && c.assignedMemberIds.includes(me));
  const toBuy = data?.items.filter(i => !i.purchased).length ?? 0;
  return <Page>
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
      <Title>Hi, {session.member.displayName.split(' ')[0]}</Title>
      <Pressable accessibilityRole="button" accessibilityLabel="Show apartment code" onPress={() => setApartment(true)} style={{ minHeight: 40, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, justifyContent: 'center' }}>
        <T size={14} weight={700}>{session.apartment.inviteCode}</T>
      </Pressable>
    </View>
    {data ? <>
      <View style={{ gap: 10 }}>
        <Label>Roommates · {data.members.length}</Label>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14 }}>
          {data.members.map(m => <View key={m.id} style={{ width: 56, alignItems: 'center', gap: 6 }}>
            <View style={{ opacity: m.pending ? 0.5 : 1 }}><MemberAvatar members={data.members} id={m.id} size={52} /></View>
            <T size={13} weight={600} numberOfLines={1}>{m.id === me ? 'You' : m.displayName}</T>
          </View>)}
          <Pressable accessibilityRole="button" accessibilityLabel="Add or invite roommates" onPress={() => setApartment(true)} style={{ width: 56, alignItems: 'center', gap: 6 }}>
            <View style={{ width: 52, height: 52, borderRadius: 26, borderWidth: 2, borderStyle: 'dashed', borderColor: C.blueEdge, alignItems: 'center', justifyContent: 'center' }}><Glyph name="plus" color={C.blue} width={2.5} /></View>
            <T size={13} weight={700} color={C.blue}>Add</T>
          </Pressable>
        </ScrollView>
      </View>
      <Tile kicker="Your next chore" color={C.blueDeep} background={C.blueSoft} text={mine ? `${mine.title} · ${dayLabel(mine.dueDate, localDate())}` : 'Nothing for you'} onPress={() => router.navigate('/(tabs)/chores')} />
      <Tile kicker="Money" color={C.tealDeep} background={C.tealSoft} text={balanceLabel(data.money, me, data.currency)} onPress={() => router.navigate('/(tabs)/money')} />
      <Tile kicker="Shopping" color={C.amberDeep} background={C.amberSoft} text={toBuy ? `${toBuy} to buy` : 'Nothing to buy'} onPress={() => router.navigate('/(tabs)/shopping')} />
    </> : null}
    {apartment ? <Popup title="Apartment" onClose={() => setApartment(false)}><ApartmentBody onClose={() => setApartment(false)} /></Popup> : null}
  </Page>;
}

function Tile({ kicker, text, color, background, onPress }: { kicker: string; text: string; color: string; background: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={`${kicker}: ${text}`} onPress={onPress} style={({ pressed }) => ({ padding: 18, borderRadius: 20, gap: 10, backgroundColor: background, opacity: pressed ? 0.8 : 1 })}>
    <T size={13} weight={700} color={color} style={{ textTransform: 'uppercase', letterSpacing: 0.8 }}>{kicker}</T>
    <T size={17} weight={700}>{text}</T>
  </Pressable>;
}
