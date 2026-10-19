import { Redirect, router } from 'expo-router';
import { Text, View } from 'react-native';
import { Button, colors, LoadingScreen, Screen, styles } from '../components/ui';
import { HomeIllustration } from '../components/home-illustration';
import { Icon } from '../components/icon';
import { useSession } from '../context/session';

export default function Welcome() {
  const { session, loading, restoreError, notice, restore } = useSession();
  if (loading) return <LoadingScreen />;
  if (session) return <Redirect href="/(tabs)/dashboard" />;

  return <Screen contentStyle={{ gap: 24, paddingTop: 30 }}>
    <View style={styles.row}><View style={{ padding: 10, borderRadius: 16, backgroundColor: colors.green }}><Icon name="home" color={colors.lime} size={24} /></View><Text style={[styles.brand, { fontSize: 28 }]}>roomie<Text style={{ color: '#729064' }}>.</Text></Text></View>
    {restoreError ? <View style={styles.card}>
      <Text style={styles.title}>Let’s reconnect</Text>
      <Text style={styles.body}>Your saved apartment session is still on this device.</Text>
      <Text style={styles.error} accessibilityRole="alert">{restoreError}</Text>
      <Button title="Try again" onPress={() => { void restore(); }} />
    </View> : <>
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}
      <View style={{ gap: 14, marginTop: 12 }}>
        <Text style={styles.eyebrow}>Shared home. Simpler life.</Text>
        <Text style={{ color: colors.ink, fontSize: 44, lineHeight: 49, fontWeight: '800', letterSpacing: -1.8 }}>Your home.{'\n'}Your team.</Text>
        <Text style={styles.subtitle}>A clear chore plan for everyone you live with. Share the work, know your turn, and feel at home.</Text>
      </View>
      <HomeIllustration />
      <View style={[styles.row, { justifyContent: 'space-between', paddingHorizontal: 7 }]}>{([['chores', 'Clear chores'], ['people', 'Shared turns'], ['bell', 'Gentle reminders']] as const).map(([icon, label]) => <View key={icon} style={{ alignItems: 'center', gap: 8 }}><Icon name={icon} size={22} /><Text style={[styles.label, { fontSize: 12 }]}>{label}</Text></View>)}</View>
      <View style={{ gap: 10 }}><Button title="Create an apartment" onPress={() => router.push('/create')} /><Button title="Join my roommates" secondary onPress={() => router.push('/join')} /></View>
      <Button title="Recover my existing profile" secondary onPress={() => router.push('/recover')} />
      <Text style={[styles.muted, { textAlign: 'center' }]}>Just your name and an apartment code.{'\n'}No email. No password.</Text>
    </>}
  </Screen>;
}
