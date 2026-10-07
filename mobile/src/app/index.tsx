import { Redirect, router } from 'expo-router';
import { Text, View } from 'react-native';
import { Button, LoadingScreen, Screen, styles } from '../components/ui';
import { useSession } from '../context/session';

export default function Welcome() {
  const { session, loading, restoreError, notice, restore } = useSession();
  if (loading) return <LoadingScreen />;
  if (session) return <Redirect href="/(tabs)/dashboard" />;

  return <Screen>
    <Text style={styles.brand}>Roomie</Text>
    <Text style={styles.subtitle}>One place for shared apartment life.</Text>
    {restoreError ? <View style={styles.card}>
      <Text style={styles.title}>Let’s reconnect</Text>
      <Text style={styles.body}>Your saved apartment session is still on this device.</Text>
      <Text style={styles.error} accessibilityRole="alert">{restoreError}</Text>
      <Button title="Try again" onPress={() => { void restore(); }} />
    </View> : <>
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}
      <Text style={styles.title}>Make yourself at home</Text>
      <View style={styles.card}>
        <Text style={styles.title}>New apartment</Text>
        <Text style={styles.body}>Add your apartment, then invite your roommates.</Text>
        <Button title="Add apartment" onPress={() => router.push('/create')} />
      </View>
      <View style={styles.card}>
        <Text style={styles.title}>Join your roommates</Text>
        <Text style={styles.body}>Use the invite code your roommate shared with you.</Text>
        <Button title="Join apartment" secondary onPress={() => router.push('/join')} />
      </View>
      <Text style={styles.muted}>No account or password needed. Your apartment session is saved on this device.</Text>
    </>}
  </Screen>;
}
