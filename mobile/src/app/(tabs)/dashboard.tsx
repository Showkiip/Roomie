import { useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Button, Screen, styles } from '../../components/ui';
import { useSession } from '../../context/session';
import { useMembers } from '../../hooks/use-members';
import { apiRequest } from '../../lib/api';

export default function Dashboard() {
  const { session, notice } = useSession();
  const { members, loading, error, refresh } = useMembers();
  const [health, setHealth] = useState('API not checked');
  const [checking, setChecking] = useState(false);
  async function checkApi() {
    if (checking) return;
    setChecking(true);
    try {
      const response = await apiRequest<{ status: string }>('/health');
      setHealth(response.status === 'ok' ? 'Connected to Roomie API' : 'Unexpected API response');
    } catch (error) {
      setHealth(error instanceof Error ? error.message : 'Connection failed. Please try again.');
    } finally { setChecking(false); }
  }
  if (!session) return null;
  return <Screen tabs>
    <Text style={styles.brand}>Roomie</Text>
    <Text style={styles.subtitle}>Welcome home, {session.member.displayName}.</Text>
    {notice ? <Text style={styles.notice}>{notice}</Text> : null}
    <View style={styles.card}>
      <Text style={styles.title}>{session.apartment.name}</Text>
      <Text style={styles.body}>Your shared apartment is connected.</Text>
      {loading ? <ActivityIndicator color="#214C36" /> : error ? <>
        <Text style={styles.error} accessibilityRole="alert">{error}</Text>
        <Button title="Retry roommates" secondary onPress={refresh} />
      </> : <Text style={styles.body}>{members.length} {members.length === 1 ? 'roommate' : 'roommates'} in your apartment</Text>}
      <Button title="View apartment" secondary onPress={() => router.navigate('/(tabs)/apartment')} />
    </View>
    <View style={styles.card}>
      <Text style={styles.title}>Connection check</Text>
      <Text style={styles.body}>{health}</Text>
      <Button title="Check API" loading={checking} onPress={() => { void checkApi(); }} />
    </View>
    <Text style={styles.muted}>Next up: a shared shopping list and household chores.</Text>
  </Screen>;
}
