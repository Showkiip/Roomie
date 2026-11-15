import { Redirect, router } from 'expo-router';
import { Text, View } from 'react-native';
import { Button, colors, LoadingScreen, Screen, styles } from '../components/ui';
import { useSession } from '../context/session';

export default function Welcome() {
  const { session, loading, restoreError, notice, restore } = useSession();
  if (loading) return <LoadingScreen />;
  if (session) return <Redirect href="/(tabs)/dashboard" />;

  return <Screen contentStyle={{ gap: 24, paddingTop: 30 }}>
    <Text style={styles.brand}>roomie.</Text>
    {restoreError ? <View style={styles.card}>
      <Text style={styles.title}>Let’s reconnect</Text>

      <Text style={styles.error} accessibilityRole="alert">{restoreError}</Text>
      <Button title="Try again" onPress={() => { void restore(); }} />
    </View> : <>
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}
      <View style={{ gap: 14, marginTop: 12 }}>

        <Text style={{ color: colors.ink, fontSize: 44, lineHeight: 49, fontWeight: '800', letterSpacing: -1.8 }}>Your home.{'\n'}Your team.</Text>
        <Text style={styles.subtitle}>Chores, shopping and shared receipts.</Text>
      </View>
      <View style={{ gap: 10 }}><Button title="Create apartment" onPress={() => router.push('/create')} /><Button title="Join apartment" secondary onPress={() => router.push('/join')} /></View>
      <Button title="Recover profile" secondary onPress={() => router.push('/recover')} />

    </>}
  </Screen>;
}
