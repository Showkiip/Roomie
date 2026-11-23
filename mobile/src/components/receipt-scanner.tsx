import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useRef, useState } from 'react';
import { AppState, Image, Linking, Modal, StyleSheet, Text, View } from 'react-native';
import { useSession } from '../context/session';
import { useResource } from '../hooks/use-resource';
import { Button, Header, Screen, styles } from './ui';

export type ScannedReceipt = {
  store?: string | null;
  currency: string | null;
  totalMinor: number | null;
  items: {
    name: string;
    amountMinor: number;
  }[];
  discounts?: {
    name: string;
    amountMinor: number;
  }[];
};
export function ReceiptScanner({ onRead, onClose, automatic = false, summary, onManual, initialSource = 'camera' }: { onRead: (result: ScannedReceipt) => void | Promise<void>; onClose: () => void; automatic?: boolean; summary?: string; onManual?: () => void; initialSource?: 'camera' | 'gallery' }) {
  const { request } = useSession();
  const capabilities = useResource<{ scanningEnabled: boolean; provider: string | null }>('/receipts/capabilities');
  const camera = useRef<CameraView>(null);
  const alive = useRef(true);
  const working = useRef(false);
  const [permission, requestPermission] = useCameraPermissions();
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [source, setSource] = useState(initialSource);
  useEffect(() => {
    alive.current = true;
    const sub = AppState.addEventListener('change', state => { setForeground(state === 'active'); if (state !== 'active') setReady(false); });
    return () => { alive.current = false; sub.remove(); };
  }, []);
  function selectPhoto(base64: string | null | undefined) {
    if (!base64) throw Error('Could not open this photo. Choose a JPEG, PNG or WebP image.');
    if (base64.length > 5499900) throw Error('This photo is too large. Choose a photo under 4 MB or take a new one.');
    const mime = base64.startsWith('/9j/') ? 'image/jpeg' : base64.startsWith('iVBORw0KGgo') ? 'image/png' : base64.startsWith('UklGR') ? 'image/webp' : null;
    if (!mime) throw Error('Choose a JPEG, PNG or WebP receipt photo.');
    const image = `data:${mime};base64,${base64}`;
    if (alive.current) { setPhoto(image); setReady(false); }
    return image;
  }
  async function analyze(image: string) {
    const result = await request<ScannedReceipt>('/receipts/scan', { method: 'POST', body: { image }, timeoutMs: 55000 });
    if (alive.current) await onRead(result);
  }
  async function prepare(source: 'camera' | 'gallery') {
    if (working.current || (source === 'camera' && (!ready || !camera.current))) return;
    working.current = true; setBusy(true); setError('');
    try {
      let image: string | undefined;
      if (source === 'camera') {
        const result = await camera.current!.takePictureAsync({ base64: true, quality: 0.5 });
        image = selectPhoto(result?.base64);
      } else {
        const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], base64: true, quality: 0.7, allowsMultipleSelection: false });
        if (!result.canceled) image = selectPhoto(result.assets[0]?.base64);
      }
      if (automatic && image && capabilities.data?.scanningEnabled) await analyze(image);
    } catch (e) { if (alive.current) setError(e instanceof Error ? e.message : 'Could not open the photo. Try again.'); }
    finally { working.current = false; if (alive.current) setBusy(false); }
  }
  async function read() {
    if (working.current || !photo) return;
    working.current = true; setBusy(true); setError('');
    try {
      await analyze(photo);
    } catch (e) { if (alive.current) setError(e instanceof Error ? e.message : 'The receipt could not be read.'); }
    finally { working.current = false; if (alive.current) setBusy(false); }
  }
  const provider = capabilities.data?.provider === 'gemini' ? 'Google Gemini' : capabilities.data?.provider === 'openai' ? 'OpenAI' : 'the AI reading service';
  return <Modal visible animationType="slide" onRequestClose={() => { if (!working.current) onClose(); }}><Screen>
    <Header title={source === 'gallery' ? 'Upload receipt' : 'Scan receipt'} onBack={onClose} backDisabled={busy} />
    {summary ? <Text style={styles.notice}>{summary}</Text> : null}
    <Text style={styles.muted}>{source === 'gallery' ? 'JPEG, PNG or WebP · Max 4 MB' : 'Keep all items and the total in view.'}</Text>
    {photo ? <Image source={{ uri: photo }} accessibilityLabel="Selected receipt photo" resizeMode="contain" style={{ height: 300, borderRadius: 22, backgroundColor: '#F0F0ED' }} /> : source === 'camera' ? <>
      {!permission?.granted ? <View style={styles.card}>
        <Text style={styles.section}>Camera access</Text>
        <Button title={permission?.canAskAgain === false ? 'Open settings' : 'Allow camera'} disabled={busy} onPress={() => {
          void (permission?.canAskAgain === false ? Linking.openSettings() : requestPermission()).catch(() => setError('Camera unavailable. Upload an image instead.'));
        }} />
      </View> : foreground ? <View style={{ height: 300, borderRadius: 22, overflow: 'hidden', backgroundColor: '#202020' }}>
        <CameraView ref={camera} style={StyleSheet.absoluteFill} facing="back" onCameraReady={() => setReady(true)} onMountError={() => { setReady(false); setError('Camera unavailable. Upload an image instead.'); }} />
      </View> : <Text style={styles.muted}>Return to Roomie to use the camera.</Text>}
      {permission?.granted ? <Button title="Take receipt photo" disabled={busy || !ready || !foreground} onPress={() => { void prepare('camera'); }} /> : null}
    </> : <View style={[styles.card, { alignItems: 'center', paddingVertical: 36, borderStyle: 'dashed' }]}>
      <Text style={styles.section}>Choose a receipt image</Text><Text style={styles.muted}>Photo or screenshot</Text>
    </View>}
    {capabilities.data?.scanningEnabled ? <Text style={styles.muted}>{automatic ? `Sent to ${provider}. Matching totals split automatically.` : `Tap Read receipt to send this photo to ${provider}.`}</Text> : <Text style={styles.notice}>AI reading unavailable. Preview only.</Text>}
    <Button title={photo ? 'Choose another image' : 'Choose receipt image'} secondary={source === 'camera' || !!photo} disabled={busy} onPress={() => { setSource('gallery'); void prepare('gallery'); }} />
    {!photo && source === 'gallery' ? <Button title="Use camera" secondary disabled={busy} onPress={() => { setSource('camera'); setReady(false); setError(''); }} /> : null}
    {photo ? <>
      <Button title={automatic ? 'Read & split receipt' : 'Read receipt'} loading={busy} disabled={!capabilities.data?.scanningEnabled} onPress={() => { void read(); }} />
      <Button title="Retake photo" secondary disabled={busy} onPress={() => { setSource('camera'); setPhoto(null); setReady(false); setError(''); }} />
    </> : null}
    {error || capabilities.error ? <Text style={styles.error} accessibilityRole="alert">{error || capabilities.error}</Text> : null}
    <Button title="Enter manually" secondary disabled={busy} onPress={onManual ?? onClose} />
  </Screen></Modal>;
}
