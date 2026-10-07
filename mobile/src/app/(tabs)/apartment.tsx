import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { Button, Screen, styles } from '../../components/ui';
import { useSession } from '../../context/session';
import { useMembers } from '../../hooks/use-members';
import { apartmentInviteLink } from '../../lib/invitations';

export default function Apartment() {
  const { session, signOut } = useSession();
  const { members, loading, error, refresh } = useMembers();
  const { width } = useWindowDimensions();
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState('');
  async function logout() {
    if (signingOut) return;
    setSigningOut(true);
    setSignOutError('');
    try { await signOut(); }
    catch (error) { setSignOutError(error instanceof Error ? error.message : 'Sign out failed. Please try again.'); }
    finally { setSigningOut(false); }
  }
  if (!session) return null;
  return <Screen tabs>
    <Text style={styles.brand}>Apartment</Text>
    <Text style={styles.subtitle}>{session.apartment.name}</Text>
    <View style={styles.card}>
      <Text style={styles.title}>Invite your roommates</Text>
      <Text style={styles.body}>Your roommate can open Join apartment and scan this QR code, or enter the invite code below.</Text>
      <View style={s.qr} accessible accessibilityRole="image" accessibilityLabel="Apartment invitation QR code">
        <QRCode value={apartmentInviteLink(session.apartment.inviteCode)} size={Math.max(120, Math.min(220, width - 160))}
          quietZone={20} color="#000000" backgroundColor="#FFFFFF" ecl="M" testID="apartment-invite-qr" />
      </View>
      <Text style={s.code} selectable accessibilityLabel={`Invite code ${session.apartment.inviteCode}`}>{session.apartment.inviteCode}</Text>
      <Text style={styles.muted}>Select the code to copy it. Share it only with people you want in your apartment.</Text>
    </View>
    <View style={styles.card}>
      <Text style={styles.title}>Roommates</Text>
      {loading ? <ActivityIndicator color="#214C36" /> : null}
      {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
      {members.map(member => <View key={member.id} style={s.member}>
        <View style={s.avatar}><Text style={s.initial}>{member.displayName.charAt(0).toUpperCase()}</Text></View>
        <Text style={[styles.body, styles.fill]}>{member.displayName}</Text>
        {member.id === session.member.id ? <Text style={styles.muted}>You</Text> : null}
      </View>)}
      <Button title="Refresh roommates" secondary loading={loading} onPress={refresh} />
    </View>
    <View style={styles.card}>
      <Text style={styles.title}>This device</Text>
      <Text style={styles.body}>Signed in as {session.member.displayName}.</Text>
      <Text style={styles.muted}>Signing out keeps your roommate entry. Keep the invite code; joining again creates a new entry.</Text>
      {signOutError ? <Text style={styles.error} accessibilityRole="alert">{signOutError}</Text> : null}
      <Button title="Sign out on this device" secondary loading={signingOut} onPress={() => { void logout(); }} />
    </View>
  </Screen>;
}

const s = StyleSheet.create({
  qr: { alignItems: 'center' },
  code: { color: '#214C36', backgroundColor: '#F3F6F1', borderRadius: 10, padding: 14, textAlign: 'center', fontSize: 23, fontWeight: '800', letterSpacing: 1.5 },
  member: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#E0EBDF', justifyContent: 'center', alignItems: 'center' },
  initial: { fontSize: 18, fontWeight: '700', color: '#214C36' },
});
