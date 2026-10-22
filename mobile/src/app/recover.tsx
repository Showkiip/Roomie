import { Redirect, router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Text } from 'react-native';
import { Button, Field, Header, LoadingScreen, Screen, styles } from '../components/ui';
import { InviteScanner } from '../components/invite-scanner';
import { useSession } from '../context/session';
import { ApiError, apiRequest, SessionResponse } from '../lib/api';
import { parseRecoveryKey } from '../lib/recovery';
import { requestId } from '../lib/household';
import { clearRecoveryAttempt, readRecoveryAttempt, saveRecoveryAttempt } from '../lib/session-storage';

export default function Recover() {
  const {session,loading,restoreError,signIn} = useSession();
  const [key,setKey] = useState('');
  const [scanning,setScanning] = useState(false);
  const [ready,setReady] = useState(false);
  const [busy,setBusy] = useState(false);
  const [uncertain,setUncertain] = useState(false);
  const [error,setError] = useState('');
  const running = useRef(false);
  const attempt = useRef<{recoveryKey:string;requestId:string} | null>(null);
  useEffect(() => {
    let alive=true;
    void readRecoveryAttempt().then(raw => {
      if (!raw || !alive) return;
      const saved=JSON.parse(raw);
      if (parseRecoveryKey(saved.recoveryKey ?? '') && typeof saved.requestId==='string') {attempt.current=saved;setKey(saved.recoveryKey);setUncertain(true);}
    }).catch(() => {if(alive)setError('The previous recovery attempt could not be restored.');}).finally(() => {if(alive)setReady(true);});
    return () => {alive=false;};
  },[]);
  async function recover() {
    if(running.current)return;
    const recoveryKey=parseRecoveryKey(key);
    if(!recoveryKey){setError('Paste your complete private recovery key or scan its QR code.');return;}
    running.current=true;setBusy(true);setError('');
    const operation=attempt.current ?? {recoveryKey,requestId:requestId()};
    try {
      await saveRecoveryAttempt(JSON.stringify(operation));
      attempt.current=operation;
      const response=await apiRequest<SessionResponse>('/identity/recover',{method:'POST',body:operation});
      await signIn(response);
      await clearRecoveryAttempt().catch(() => undefined);
      router.replace('/(tabs)/dashboard');
    } catch(e) {
      const unknown=e instanceof ApiError && (e.status===0 || e.status>=500);
      setUncertain(unknown);
      if(!unknown){attempt.current=null;await clearRecoveryAttempt().catch(() => undefined);}
      setError(unknown ? 'We couldn’t confirm recovery. Retry this same key safely; your saved profile will be restored once.' : e instanceof Error ? e.message : 'Could not recover this profile.');
    } finally {running.current=false;setBusy(false);}
  }
  if(loading)return <LoadingScreen />;
  if(session)return <Redirect href="/(tabs)/dashboard" />;
  if(restoreError)return <Redirect href="/" />;
  return <Screen>
    <Header title="Recover profile" onBack={() => router.canGoBack() ? router.back() : router.replace('/')} backDisabled={busy} />
    <Text style={styles.muted}>Use your private recovery key. Other devices will be signed out.</Text>
    <Field label="Private recovery key" placeholder="ROOMIE-…" value={key} onChangeText={setKey} autoCapitalize="none" autoCorrect={false} maxLength={60} editable={ready && !busy && !uncertain} />
    <Button title="Scan recovery QR" secondary disabled={!ready || busy || uncertain} onPress={() => setScanning(true)} />
    {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
    <Button title={uncertain ? 'Retry profile recovery' : 'Recover profile'} disabled={!ready || !key.trim()} loading={busy} onPress={() => {void recover();}} />
    {scanning ? <InviteScanner recovery onClose={() => setScanning(false)} onCode={code => {setKey(code);setScanning(false);}} /> : null}
  </Screen>;
}
