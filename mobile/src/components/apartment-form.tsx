import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useSession } from '../context/session';
import { apiRequest, SessionResponse } from '../lib/api';
import { Button, Header, LoadingScreen, Screen, styles } from './ui';
import { InviteScanner } from './invite-scanner';
import { normalizeInviteCode } from '../lib/invitations';

export function ApartmentForm({ mode, initialInviteCode = '', invalidInvitation = false }: {
  mode: 'create' | 'join'; initialInviteCode?: string; invalidInvitation?: boolean;
}) {
  const { session, loading, restoreError, signIn } = useSession();
  const [displayName, setDisplayName] = useState('');
  const [apartmentName, setApartmentName] = useState('');
  const [inviteCode, setInviteCode] = useState(initialInviteCode);
  const [currency, setCurrency] = useState('EUR');
  const [scanning, setScanning] = useState(false);
  const [inviteNotice, setInviteNotice] = useState(initialInviteCode ? 'Invitation ready. Enter your name, then tap Join apartment.' : '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function submit() {
    if (submitting) return;
    setError('');
    if (!displayName.trim()) { setError('Enter your name so your roommates can recognize you.'); return; }
    if (mode === 'create' && !apartmentName.trim()) { setError('Give your apartment a name.'); return; }
    if (mode === 'join' && !normalizeInviteCode(inviteCode)) {
      setError('Enter the invite code from your roommate.'); return;
    }
    setSubmitting(true);
    try {
      const response = await apiRequest<SessionResponse>(mode === 'create' ? '/apartments' : '/apartments/join', {
        method: 'POST',
        body: mode === 'create' ? { apartmentName: apartmentName.trim(), displayName: displayName.trim(), currency } :
          { inviteCode: inviteCode.trim().toUpperCase(), displayName: displayName.trim() },
      });
      await signIn(response);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'We could not connect your apartment. Please try again.');
    } finally { setSubmitting(false); }
  }

  if (loading) return <LoadingScreen />;
  if (session) return <Redirect href="/(tabs)/dashboard" />;
  if (restoreError) return <Redirect href="/" />;

  return <Screen>
    <Pressable accessibilityRole="button" accessibilityLabel="Back" disabled={submitting}
      onPress={() => router.canGoBack() ? router.back() : router.replace('/')} style={{ paddingVertical: 10 }}>
      <Text style={styles.label}>‹ Back</Text>
    </Pressable>
    <Header title={mode === 'create' ? 'A home of your own.' : 'Welcome to the gang.'} subtitle={mode === 'create' ? 'Start a little space for your shared life.' : 'Your roommates are one code away.'} />
    <View style={styles.card}>
      <Text style={styles.title}>{mode === 'create' ? 'Add apartment' : 'Join apartment'}</Text>
      <Text style={styles.body}>{mode === 'create' ? 'Give your shared home a name. You can invite your roommates as soon as it’s ready.' : 'Enter your name, then scan your roommate’s QR code or enter their invite code.'}</Text>
      <Text style={styles.label}>Your name</Text>
      <TextInput accessibilityLabel="Your name" placeholder="e.g. Alex" placeholderTextColor="#7B877C"
        value={displayName} onChangeText={setDisplayName} maxLength={60} editable={!submitting}
        autoComplete="name" style={styles.input} />
      {mode === 'create' ? <>
        <Text style={styles.label}>Apartment name</Text>
        <TextInput accessibilityLabel="Apartment name" placeholder="e.g. Maple House" placeholderTextColor="#7B877C"
          value={apartmentName} onChangeText={setApartmentName} maxLength={80} editable={!submitting}
          style={styles.input} onSubmitEditing={() => { void submit(); }} />
        <Text style={styles.label}>Shared currency</Text>
        <View style={styles.chips}>{['EUR', 'CZK'].map(value => <Pressable key={value} accessibilityRole="button" accessibilityLabel={value} accessibilityState={{ selected: currency === value }} disabled={submitting} onPress={() => setCurrency(value)} style={[styles.chip, currency === value && styles.selectedChip]}><Text style={styles.chipText}>{value === 'EUR' ? '€ Euro' : 'Kč Czech koruna'}</Text></Pressable>)}</View>
        <Text style={styles.muted}>All expenses in this apartment use the same currency.</Text>
      </> : <>
        <Button title="Scan apartment QR code" secondary disabled={submitting} onPress={() => { setScanning(true); setError(''); }} />
        {invalidInvitation && !inviteCode ? <Text style={styles.error} accessibilityRole="alert">This invitation link is invalid. Scan a Roomie QR code or enter the invite code below.</Text> : null}
        {inviteNotice ? <Text style={styles.notice}>{inviteNotice}</Text> : null}
        <Text style={styles.label}>Invite code</Text>
        <TextInput accessibilityLabel="Invite code" placeholder="e.g. BRNO42" placeholderTextColor="#7B877C"
          value={inviteCode} onChangeText={setInviteCode} maxLength={16} editable={!submitting}
          autoCapitalize="characters" autoCorrect={false} style={styles.input} onSubmitEditing={() => { void submit(); }} />
      </>}
      {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
      <Button title={mode === 'create' ? 'Create apartment' : 'Join apartment'} loading={submitting} onPress={() => { void submit(); }} />
      <Text style={styles.muted}>{mode === 'create' ? 'You’ll get a QR code and invite code to share with your roommates.' : 'The QR code and invite code are shown in your roommate’s Apartment tab.'}</Text>
    </View>
    {mode === 'join' && scanning ? <InviteScanner onClose={() => setScanning(false)} onCode={code => {
      setInviteCode(code);
      setInviteNotice('QR code scanned. Enter your name, then tap Join apartment.');
      setError('');
      setScanning(false);
    }} /> : null}
  </Screen>;
}
