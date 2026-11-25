import { Redirect, router } from 'expo-router';
import { View } from 'react-native';
import { useSession } from '../context/session';
import { CopyCode } from '../components/roomie/apartment-body';
import { Button, Page, T, Title } from '../components/roomie/kit';
import { C } from '../components/roomie/theme';

export default function Created() {
  const { session, notice } = useSession();
  if (!session) return <Redirect href="/" />;
  const code = session.apartment.inviteCode;
  return <Page tabs={false} center>
    <View style={{ alignItems: 'center' }}><Title>Your apartment is ready</Title></View>
    <T color={C.muted} style={{ textAlign: 'center' }}>Send this code to your roommates. They show up here as soon as they join.</T>
    {notice ? <T size={14} style={{ padding: 12, borderRadius: 12, backgroundColor: C.amberSoft }}>{notice}</T> : null}
    <View style={{ alignItems: 'center', padding: 20, borderRadius: 22, borderWidth: 1, borderColor: C.line, backgroundColor: C.white }}><T size={40} weight={800} selectable style={{ letterSpacing: 6 }}>{code}</T></View>
    <CopyCode code={code} />
    <Button title="Go to apartment" onPress={() => router.replace('/(tabs)/dashboard')} />
  </Page>;
}
