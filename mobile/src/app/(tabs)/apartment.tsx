import { useState } from 'react';
import { router } from 'expo-router';
import { ActivityIndicator, Share, Text, View, useWindowDimensions } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { ActionCard, Avatar, Button, colors, Header, IconButton, Screen, Sheet, styles } from '../../components/ui';
import { useSession } from '../../context/session';
import { useMembers } from '../../hooks/use-members';
import { ReminderSettings } from '../../components/reminder-settings';
import { RecoverySettings } from '../../components/recovery-settings';
import { apartmentInviteLink } from '../../lib/invitations';
import { memberLabel } from '../../lib/member-label';

export default function Apartment() {
  const { session, signOut } = useSession();
  const { members, loading, error, refresh } = useMembers();
  const { width } = useWindowDimensions();
  const [showQr, setShowQr] = useState(false);
  const [reminders, setReminders] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [message, setMessage] = useState('');
  async function logout() {
    if (signingOut) return;
    setSigningOut(true); setMessage('');
    try { await signOut(); }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Could not sign out.'); }
    finally { setSigningOut(false); }
  }
  if (!session) return null;
  return <Screen tabs refreshing={loading} onRefresh={() => { void refresh(); }}>
    <Header title="Apartment" apartment={session.apartment.name} right={<IconButton icon="refresh" label="Refresh roommates" disabled={loading} onPress={() => { void refresh(); }} />} />
    {message || error ? <Text style={styles.error} accessibilityRole="alert">{message || error}</Text> : null}
    <View style={[styles.card, { backgroundColor: colors.lime, borderWidth: 0 }]}>
      <Text style={styles.section}>Invite roommates</Text>
      <Text selectable accessibilityLabel={`Invite code ${session.apartment.inviteCode}`} style={{ fontSize: session.apartment.inviteCode.length > 6 ? 23 : 34, letterSpacing: 4, color: colors.primary, fontWeight: '800' }}>{session.apartment.inviteCode}</Text>
      <View style={styles.row}><View style={styles.fill}><Button title="Share invite" onPress={() => {
        void Share.share({ message: `Join ${session.apartment.name} on Roomie: ${session.apartment.inviteCode}\n${apartmentInviteLink(session.apartment.inviteCode)}` }).catch(() => setMessage('Sharing unavailable. Select the code to copy it.'));
      }} /></View><View style={styles.fill}><Button title={showQr ? 'Hide QR' : 'Show QR'} secondary onPress={() => setShowQr(current => !current)} /></View></View>
      {showQr ? <View style={{ alignItems: 'center' }} accessible accessibilityRole="image" accessibilityLabel="Apartment invitation QR code"><QRCode value={apartmentInviteLink(session.apartment.inviteCode)} size={Math.max(120, Math.min(210, width - 160))} quietZone={16} color={colors.ink} backgroundColor="#FFFFFF" ecl="M" testID="apartment-invite-qr" /></View> : null}
    </View>
    <View style={styles.row}><Text style={[styles.section, styles.fill]}>Roommates</Text><Text style={styles.muted}>{members.length} · {session.apartment.currency}</Text></View>
    <View style={styles.card}>
      {loading && !members.length ? <ActivityIndicator color={colors.primary} /> : null}
      {members.map((member, index) => <View key={member.id} style={{ gap: 14 }}>{index ? <View style={styles.rule} /> : null}<View style={styles.row}><Avatar name={member.displayName} id={member.id} size={38} /><Text style={[styles.label, styles.fill]}>{memberLabel(members, member.id)}</Text>{member.id === session.member.id ? <Text style={styles.muted}>You</Text> : null}</View></View>)}
    </View>
    <Text style={styles.section}>Your apartment</Text>
    <View style={{ gap: 10 }}>
      <ActionCard title="Chores & rotation" detail="Your shared recurring plan" icon="chores" onPress={() => router.navigate('/(tabs)/all-chores')} />
      <ActionCard title="Shopping lists" detail="Add items and tick them off together" icon="shopping" tint={colors.peach} onPress={() => router.navigate('/(tabs)/all-shopping')} />
      <ActionCard title="Smart receipts" detail="AI scanning, shared costs and balances" icon="receipt" tint={colors.lilac} onPress={() => router.navigate('/(tabs)/receipts')} />
    </View>
    <Text style={styles.section}>Settings</Text>
    <ActionCard title="Reminders" icon="bell" onPress={() => setReminders(true)} />
    <RecoverySettings />
    <Button title="Sign out" secondary onPress={() => setConfirmLogout(true)} />
    {reminders ? <Sheet title="Reminders" onClose={() => setReminders(false)}><ReminderSettings onOpen={() => setReminders(false)} /></Sheet> : null}
    {confirmLogout ? <Sheet title="Sign out?" busy={signingOut} onClose={() => setConfirmLogout(false)}>
      <Text style={styles.muted}>Save a recovery key to restore this profile later.</Text>
      {message ? <Text style={styles.error} accessibilityRole="alert">{message}</Text> : null}
      <Button title="Sign out" loading={signingOut} onPress={() => { void logout(); }} />
      <Button title="Cancel" secondary disabled={signingOut} onPress={() => setConfirmLogout(false)} />
    </Sheet> : null}
  </Screen>;
}
