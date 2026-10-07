import { ActivityIndicator, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Button, Screen, styles } from '../../components/ui';
import { useSession } from '../../context/session';
import { useMembers } from '../../hooks/use-members';

export default function Dashboard() {
  const { session, notice } = useSession();
  const { members, loading, error, refresh } = useMembers();
  if (!session) return null;
  return <Screen tabs>
    <Text style={styles.brand}>Roomie</Text>
    <Text style={styles.subtitle}>Welcome home, {session.member.displayName}.</Text>
    {notice ? <Text style={styles.notice}>{notice}</Text> : null}
    <View style={styles.card}>
      <Text style={styles.title}>{session.apartment.name}</Text>
      {loading ? <ActivityIndicator color="#214C36" /> : error ? <>
        <Text style={styles.error} accessibilityRole="alert">{error}</Text>
        <Button title="Retry roommates" secondary onPress={refresh} />
      </> : <Text style={styles.body}>{members.length} {members.length === 1 ? 'roommate' : 'roommates'} in your apartment</Text>}
      <Button title="View apartment" secondary onPress={() => router.navigate('/(tabs)/apartment')} />
    </View>
  </Screen>;
}
