import { Redirect, router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useSession } from '../../context/session';
import { ApiError, apiRequest, SessionResponse } from '../../lib/api';
import { normalizeInviteCode } from '../../lib/invitations';
import { InviteScanner } from '../invite-scanner';
import { Button, ErrorText, Input, Page, T, Title } from './kit';
import { C, fonts } from './theme';

type Step = { name: 'join' } | { name: 'name'; mode: 'join' | 'create' };

export function Onboarding({ start = 'join', inviteCode = '', invalidInvitation = false }: { start?: 'join' | 'create'; inviteCode?: string; invalidInvitation?: boolean }) {
  const { session, loading, restoreError, notice, restore, signIn } = useSession();
  const [step, setStep] = useState<Step>(start === 'create' ? { name: 'name', mode: 'create' } : { name: 'join' });
  const [code, setCode] = useState(inviteCode);
  const [name, setName] = useState('');
  const [error, setError] = useState(invalidInvitation ? 'Invalid invitation. Enter a code or scan a QR.' : '');
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [created, setCreated] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const running = useRef(false);
  const typed = normalizeInviteCode(code);

  async function work(task: () => Promise<void>) {
    if (running.current) return;
    running.current = true; setBusy(true); setError(''); setSuggestions([]);
    try { await task(); }
    catch (e) {
      setError(e instanceof Error ? e.message : 'We could not connect your apartment. Please try again.');
      if (e instanceof ApiError) setSuggestions(e.suggestions);
    }
    finally { running.current = false; setBusy(false); }
  }
  // A scanned QR code or invite link goes straight to the name step once the code is confirmed.
  const checkCode = (candidate = code) => work(async () => {
    const valid = normalizeInviteCode(candidate);
    if (!valid) return;
    setCode(valid);
    try { await apiRequest('/apartments/check', { method: 'POST', body: { inviteCode: valid } }); }
    // An older server has no check endpoint; joining still validates the code.
    catch (e) { if (!(e instanceof ApiError && e.message === 'Endpoint not implemented.')) throw e; }
    setStep({ name: 'name', mode: 'join' });
  });
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current || !inviteCode || loading || session) return;
    opened.current = true;
    void checkCode(inviteCode);
  });
  const submitName = (mode: 'join' | 'create') => work(async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const displayName = trimmed[0].toUpperCase() + trimmed.slice(1);
    const response = await apiRequest<SessionResponse>(mode === 'create' ? '/apartments' : '/apartments/join', {
      method: 'POST',
      body: mode === 'create' ? { apartmentName: `${displayName}'s apartment`, displayName, currency: 'EUR' } : { inviteCode: typed, displayName },
    });
    setCreated(mode === 'create');
    await signIn(response);
  });

  if (loading) return <Page tabs={false} center><T color={C.muted} style={{ textAlign: 'center' }}>Loading…</T></Page>;
  if (session) return <Redirect href={created ? '/created' : '/(tabs)/dashboard'} />;

  if (restoreError) return <Page tabs={false} center>
    <Title>Let’s reconnect</Title><ErrorText>{restoreError}</ErrorText><Button title="Try again" onPress={() => { void restore(); }} />
  </Page>;

  if (step.name === 'name') return <Page tabs={false} center>
    <Title>What’s your name?</Title>
    {step.mode === 'join' ? <T size={14} color={C.muted}>Joining apartment {code}. Use a name your roommates will recognise.</T> : null}
    <Input label="Your name" value={name} onChangeText={value => { setName(value); setError(''); setSuggestions([]); }} maxLength={20} autoComplete="given-name" autoCapitalize="words" autoFocus editable={!busy} onSubmitEditing={() => { void submitName(step.mode); }} style={{ minHeight: 58, fontSize: 18 }} />
    {error ? <ErrorText>{error}</ErrorText> : null}
    {suggestions.length ? <View style={{ gap: 8 }}>
      <T size={14} weight={600}>Try one of these:</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{suggestions.map(s => <Pressable key={s} accessibilityRole="button" accessibilityLabel={`Use the name ${s}`} disabled={busy}
        onPress={() => { setName(s); setError(''); setSuggestions([]); }} style={{ minHeight: 40, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, borderColor: C.blueEdge, backgroundColor: C.blueInput, justifyContent: 'center' }}>
        <T size={14} weight={700} color={C.blueDeep}>{s}</T>
      </Pressable>)}</View>
    </View> : null}
    <Button title="Continue" loading={busy} disabled={!name.trim()} onPress={() => { void submitName(step.mode); }} />
    <Button title="Back" kind="link" disabled={busy} onPress={() => { setError(''); setSuggestions([]); setStep({ name: 'join' }); }} />
  </Page>;

  return <Page tabs={false} center>
    <View accessibilityElementsHidden style={{ flexDirection: 'row', gap: 6, justifyContent: 'center' }}>{[C.blueEdge, C.tealEdge, '#F9D49A'].map(color => <View key={color} style={{ width: 22, height: 22, borderRadius: 7, backgroundColor: color }} />)}</View>
    <T size={34} weight={800} accessibilityRole="header" style={{ textAlign: 'center' }}>Roomie</T>
    {notice ? <T size={14} style={{ padding: 12, borderRadius: 12, backgroundColor: C.blueSoft }}>{notice}</T> : null}
    <View style={{ gap: 12, padding: 20, borderRadius: 22, borderWidth: 1, borderColor: C.line, backgroundColor: C.white }}>
      <T weight={700}>Apartment code</T>
      <Input label="Apartment code" value={code} onChangeText={value => { setCode(value.toUpperCase()); setError(''); }} maxLength={16} autoCapitalize="characters" autoCorrect={false} autoComplete="off" editable={!busy} onSubmitEditing={() => { void checkCode(); }}
        style={{ minHeight: 62, borderWidth: 2, borderColor: C.blueEdge, backgroundColor: C.blueInput, fontFamily: fonts[800], fontSize: code.length > 8 ? 19 : 26, letterSpacing: 4, textAlign: 'center' }} />
      {error ? <ErrorText>{error}</ErrorText> : null}
      <Button title="Join" loading={busy} disabled={!typed} onPress={() => { void checkCode(); }} />
      <Button title="Scan QR code" kind="link" disabled={busy} onPress={() => { setError(''); setScanning(true); }} />
    </View>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}><View style={{ flex: 1, height: 1, backgroundColor: C.line }} /><T size={14} color={C.muted}>or</T><View style={{ flex: 1, height: 1, backgroundColor: C.line }} /></View>
    <Button title="Create new apartment" kind="ghost" disabled={busy} onPress={() => { setError(''); setStep({ name: 'name', mode: 'create' }); }} />
    <Button title="Recover profile" kind="link" disabled={busy} onPress={() => router.push('/recover')} />
    {scanning ? <InviteScanner onClose={() => setScanning(false)} onCode={scanned => { setCode(scanned); setScanning(false); void checkCode(scanned); }} /> : null}
  </Page>;
}
