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
  return <View style={styles.card}><Text style={styles.section}>Keep your place in the home</Text><Text style={styles.muted}>Save a private recovery key before changing phones or signing out. It keeps your existing profile and balance.</Text><Button title="Manage my recovery key" secondary onPress={() => {setOpen(true);setKey('');setError('');setRevoking(false);}} />
    {open ? <Sheet title="Your private recovery key" busy={busy} onClose={() => {setOpen(false);setKey('');}}>
      <Text style={styles.body}>Keep this key somewhere private. Anyone with it can restore your profile.</Text><Text style={styles.muted}>Creating a new key replaces the previous one. After using a key, create another on your new device.</Text>
      {key ? <><Text selectable accessibilityLabel="Your private recovery key" style={[styles.label,{lineHeight:22}]}>{key}</Text><View style={{alignItems:'center'}}><QRCode value={key} size={200} quietZone={16} /></View><Text style={styles.muted}>Save the text or QR code. Roomie won’t show this key again after you close this form.</Text><Button title="I’ve saved my recovery key" onPress={() => {setOpen(false);setKey('');}} /></> : <Button title="Create a new recovery key" loading={busy} onPress={() => {void generate();}} />}
      {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
      {revoking ? <><Text style={styles.muted}>Disable your current recovery key? Your signed-in session stays active.</Text><Button title="Keep recovery key" secondary disabled={busy} onPress={() => setRevoking(false)} /><Button title="Confirm disable recovery key" loading={busy} onPress={() => {setBusy(true);void request('/identity/recovery',{method:'DELETE'}).then(() => {setKey('');setRevoking(false);setOpen(false);}).catch(e => setError(e instanceof Error ? e.message : 'Could not disable key.')).finally(() => setBusy(false));}} /></> : <Button title="Disable my recovery key" secondary disabled={busy} onPress={() => setRevoking(true)} />}
    </Sheet> : null}
  </View>;
}
