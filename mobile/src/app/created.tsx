import { Redirect, router } from 'expo-router';
import { View } from 'react-native';
import { useSession } from '../context/session';
import { CopyCode, InviteQr } from '../components/roomie/apartment-body';
import { Button, Page, T, Title } from '../components/roomie/kit';
import { C } from '../components/roomie/theme';

export default function Created() {
  const { session, notice } = useSession();
  if (!session) return <Redirect href="/" />;
  const code = session.apartment.inviteCode;
  return <Page tabs={false} center>
    <View style={{ alignItems: 'center' }}><Title>Your apartment is ready</Title></View>
    <T color={C.muted} style={{ textAlign: 'center' }}>Roommates scan the QR code or type the code to join.</T>
    {notice ? <T size={14} style={{ padding: 12, borderRadius: 12, backgroundColor: C.amberSoft }}>{notice}</T> : null}
    <View style={{ alignItems: 'center', gap: 10, padding: 20, borderRadius: 22, borderWidth: 1, borderColor: C.line, backgroundColor: C.white }}>
      <InviteQr code={code} size={180} />
      <T size={28} weight={700} selectable accessibilityLabel={`Invite code ${code}`} style={{ letterSpacing: 4 }}>{code}</T>
    </View>
    <CopyCode code={code} />
    <Button title="Go to apartment" onPress={() => router.replace('/(tabs)/dashboard')} />
  </Page>;
}
