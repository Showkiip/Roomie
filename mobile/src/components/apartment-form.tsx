import { Redirect, router } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, Text, View, type TextInputInstance } from 'react-native';
import { useSession } from '../context/session';
import { apiRequest, SessionResponse } from '../lib/api';
import { Button, Field, Header, LoadingScreen, Screen, styles } from './ui';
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
  const [inviteNotice, setInviteNotice] = useState(initialInviteCode ? 'Invite code added' : '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [attempted, setAttempted] = useState(false);
  const submittingRef = useRef(false);
  const detailInput = useRef<TextInputInstance>(null);

  async function submit() {
    if (submittingRef.current) return;
    setAttempted(true); setError('');
    if (!displayName.trim()) { setError('Enter your name.'); return; }
    if (mode === 'create' && !apartmentName.trim()) { setError('Enter an apartment name.'); return; }
    if (mode === 'join' && !normalizeInviteCode(inviteCode)) {
      setError('Enter a valid invite code.'); return;
    }
    submittingRef.current = true; setSubmitting(true);
    try {
      const response = await apiRequest<SessionResponse>(mode === 'create' ? '/apartments' : '/apartments/join', {
        method: 'POST',
        body: mode === 'create' ? { apartmentName: apartmentName.trim(), displayName: displayName.trim(), currency } :
          { inviteCode: inviteCode.trim().toUpperCase(), displayName: displayName.trim() },
      });
      await signIn(response);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'We could not connect your apartment. Please try again.');
    } finally { submittingRef.current = false; setSubmitting(false); }
  }

  if (loading) return <LoadingScreen />;
  if (session) return <Redirect href="/(tabs)/dashboard" />;
  if (restoreError) return <Redirect href="/" />;

  return <Screen>
    <Header title={mode === 'create' ? 'Create apartment' : 'Join apartment'} onBack={() => router.canGoBack() ? router.back() : router.replace('/')} backDisabled={submitting} />
    <View style={styles.card}>
      <Field label="Your name" placeholder="e.g. Alex" value={displayName} onChangeText={setDisplayName} maxLength={60} editable={!submitting}
        autoComplete="name" autoCapitalize="words" returnKeyType="next" onSubmitEditing={() => detailInput.current?.focus()}
        error={attempted && !displayName.trim() ? 'Enter your name.' : undefined} />
      {mode === 'create' ? <>
        <Field inputRef={detailInput} label="Apartment name" placeholder="e.g. Maple House" value={apartmentName} onChangeText={setApartmentName} maxLength={80} editable={!submitting}
          onSubmitEditing={() => { void submit(); }} error={attempted && !apartmentName.trim() ? 'Enter an apartment name.' : undefined} />
        <Text style={styles.label}>Currency</Text>
        <View style={styles.chips}>{['EUR', 'CZK'].map(value => <Pressable key={value} accessibilityRole="button" accessibilityLabel={value} accessibilityState={{ selected: currency === value }} disabled={submitting} onPress={() => setCurrency(value)} style={[styles.chip, currency === value && styles.selectedChip]}><Text style={styles.chipText}>{value === 'EUR' ? '€ EUR' : 'Kč CZK'}</Text></Pressable>)}</View>
      </> : <>
        <Field inputRef={detailInput} label="Invite code" placeholder="e.g. BRNO42" value={inviteCode} onChangeText={setInviteCode} maxLength={16} editable={!submitting}
          autoCapitalize="characters" autoCorrect={false} onSubmitEditing={() => { void submit(); }}
          error={attempted && !normalizeInviteCode(inviteCode) ? 'Enter a valid invite code.' : undefined} />
        <Button title="Scan QR code" secondary disabled={submitting} onPress={() => { setScanning(true); setError(''); }} />
        {invalidInvitation && !inviteCode ? <Text style={styles.error} accessibilityRole="alert">Invalid invitation. Enter a code or scan a QR.</Text> : null}
        {inviteNotice ? <Text style={styles.notice}>{inviteNotice}</Text> : null}
      </>}
      {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
      <Button title={mode === 'create' ? 'Create apartment' : 'Join apartment'} loading={submitting} onPress={() => { void submit(); }} />
    </View>
    {mode === 'join' && scanning ? <InviteScanner onClose={() => setScanning(false)} onCode={code => {
      setInviteCode(code); setInviteNotice('Code scanned'); setError(''); setScanning(false);
    }} /> : null}
  </Screen>;
}
