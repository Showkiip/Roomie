import { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { Button, Sheet, styles } from './ui';
import { useSession } from '../context/session';

export function RecoverySettings() {
  const {request} = useSession();
  const [open,setOpen] = useState(false);
  const [key,setKey] = useState('');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [revoking,setRevoking] = useState(false);
  const running=useRef(false);
  async function generate() {
    if(running.current)return;
    running.current=true;setBusy(true);setError('');
    try {const response=await request<{recoveryKey:string}>('/identity/recovery',{method:'POST'});setKey(response.recoveryKey);}
    catch(e){setError(e instanceof Error ? e.message : 'Could not create a recovery key.');}
    finally{running.current=false;setBusy(false);}
  }
  return <View style={styles.card}><Text style={styles.section}>Profile recovery</Text><Text style={styles.muted}>Save a key before changing devices.</Text><Button title="Manage recovery key" secondary onPress={() => {setOpen(true);setKey('');setError('');setRevoking(false);}} />
    {open ? <Sheet title="Recovery key" busy={busy} onClose={() => {setOpen(false);setKey('');}}>
      <Text style={styles.body}>Keep this key private. It restores your profile.</Text><Text style={styles.muted}>A new key replaces the previous key.</Text>
      {key ? <><Text selectable accessibilityLabel="Recovery key" style={[styles.label,{lineHeight:22}]}>{key}</Text><View style={{alignItems:'center'}}><QRCode value={key} size={200} quietZone={16} /></View><Text style={styles.muted}>Save this key now. It is shown only once.</Text><Button title="Done" onPress={() => {setOpen(false);setKey('');}} /></> : <Button title="Create recovery key" loading={busy} onPress={() => {void generate();}} />}
      {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
      {revoking ? <><Text style={styles.muted}>Disable your current recovery key? Your signed-in session stays active.</Text><Button title="Keep recovery key" secondary disabled={busy} onPress={() => setRevoking(false)} /><Button title="Confirm disable recovery key" loading={busy} onPress={() => {setBusy(true);void request('/identity/recovery',{method:'DELETE'}).then(() => {setKey('');setRevoking(false);setOpen(false);}).catch(e => setError(e instanceof Error ? e.message : 'Could not disable key.')).finally(() => setBusy(false));}} /></> : <Button title="Disable my recovery key" secondary disabled={busy} onPress={() => setRevoking(true)} />}
    </Sheet> : null}
  </View>;
}
