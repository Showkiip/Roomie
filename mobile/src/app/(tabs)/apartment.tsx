import { useState } from 'react';
import { router } from 'expo-router';
import { ActivityIndicator, Share, Text, View, useWindowDimensions } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { Avatar, Button, colors, Header, IconButton, Screen, styles } from '../../components/ui';
import { Icon } from '../../components/icon';
import { useSession } from '../../context/session';
import { useMembers } from '../../hooks/use-members';
import { ReminderSettings } from '../../components/reminder-settings';
import { RecoverySettings } from '../../components/recovery-settings';
import { apartmentInviteLink } from '../../lib/invitations';

export default function Apartment() {
  const { session, signOut } = useSession();
  const { members, loading, error, refresh } = useMembers();
  const { width } = useWindowDimensions();
  const [showQr, setShowQr] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [message, setMessage] = useState('');
  async function logout() {
    if (signingOut) return;
    setSigningOut(true); setMessage('');
    try { await signOut(); }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Could not sign out. Try again.'); }
    finally { setSigningOut(false); }
  }
  if (!session) return null;
  return <Screen tabs refreshing={loading} onRefresh={() => { void refresh(); }}>
    <Header title="Our apartment" subtitle="Your people. Your shared home." right={<IconButton icon="refresh" label="Refresh roommates" disabled={loading} onPress={() => { void refresh(); }} />} />
    <View style={[styles.card, { backgroundColor: colors.lime }]}><View style={styles.row}><View style={{ padding: 13, borderRadius: 17, backgroundColor: '#CBDAA2' }}><Icon name="apartment" size={30} /></View><View style={styles.fill}><Text style={styles.title}>{session.apartment.name}</Text><Text style={styles.muted}>{members.length} {members.length === 1 ? 'roommate' : 'roommates'} · {session.apartment.currency}</Text></View></View></View>
    <View style={styles.card}>
      <Text style={styles.section}>Make room for your roommates</Text><Text style={styles.muted}>They open Roomie, tap Join my roommates, and enter this code. That’s it.</Text>
      <View style={{ backgroundColor: colors.cream, borderRadius: 18, padding: 21, alignItems: 'center', gap: 9 }}><Text style={styles.eyebrow}>Your apartment code</Text><Text selectable accessibilityLabel={`Invite code ${session.apartment.inviteCode}`} style={{ fontSize: session.apartment.inviteCode.length > 6 ? 24 : 35, letterSpacing: 4, color: colors.green, fontWeight: '800' }}>{session.apartment.inviteCode}</Text></View>
      <Button title="Share apartment invitation" onPress={() => {
        void Share.share({ message: `Join ${session.apartment.name} on Roomie! Choose Join my roommates and enter ${session.apartment.inviteCode}.\n${apartmentInviteLink(session.apartment.inviteCode)}` }).catch(() => setMessage('Sharing isn’t available in this browser. Select the apartment code above to copy it.'));
      }} />
      <Button title={showQr ? 'Hide QR invitation' : 'Show QR invitation'} secondary onPress={() => setShowQr(current => !current)} />
      {showQr ? <View style={{ alignItems: 'center' }} accessible accessibilityRole="image" accessibilityLabel="Apartment invitation QR code"><QRCode value={apartmentInviteLink(session.apartment.inviteCode)} size={Math.max(120, Math.min(210, width - 160))} quietZone={16} color="#17243F" backgroundColor="#FFFFFF" ecl="M" testID="apartment-invite-qr" /></View> : null}
      <Text style={styles.muted}>Select the code to copy it. Share it with your roommates.</Text>
    </View>
    <View style={styles.card}><Text style={styles.section}>The home team</Text>{loading && !members.length ? <ActivityIndicator color={colors.green} /> : null}{error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}{members.map((m, i) => <View key={m.id} style={{ gap: 14 }}>{i ? <View style={styles.rule} /> : null}<View style={styles.row}><Avatar name={m.displayName} id={m.id} size={43} /><Text style={[styles.label, styles.fill, { fontSize: 16 }]}>{m.displayName}</Text>{m.id === session.member.id ? <View style={styles.chip}><Text style={styles.chipText}>You</Text></View> : null}</View></View>)}</View>
    <ReminderSettings />
    <RecoverySettings />
    <View style={styles.card}><Text style={styles.section}>Other apartment tools</Text><Text style={styles.muted}>Keep track of rent, utilities and shared purchases when you need to.</Text><Button title="Household calendar & plans" secondary onPress={() => router.navigate('/(tabs)/events')} /><Button title="My private expenses" secondary onPress={() => router.navigate('/(tabs)/personal')} /><Button title="Spending reports & CSV" secondary onPress={() => router.navigate('/(tabs)/reports')} /><Button title="Open shared expenses" secondary onPress={() => router.navigate('/(tabs)/money')} /></View>
    <View style={styles.card}><Text style={styles.section}>Your little corner</Text><Text style={styles.muted}>Signed in as {session.member.displayName}. Your session is saved on this device.</Text>{message ? <Text style={styles.error} accessibilityRole="alert">{message}</Text> : null}{confirmLogout ? <><Text style={styles.muted}>Signing out keeps your roommate entry and balance. Save a private recovery key first if you want to restore this same profile later.</Text><Button title="Stay signed in" secondary disabled={signingOut} onPress={() => setConfirmLogout(false)} /><Button title="Confirm sign out" loading={signingOut} onPress={() => { void logout(); }} /></> : <Button title="Sign out on this device" secondary onPress={() => setConfirmLogout(true)} />}</View>
  </Screen>;
}
