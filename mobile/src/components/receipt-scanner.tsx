import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useRef, useState } from 'react';
import { AppState, Image, Linking, Modal, StyleSheet, Text, View } from 'react-native';
import { useSession } from '../context/session';
import { useResource } from '../hooks/use-resource';
import { Button, Screen, styles } from './ui';

export type ScannedReceipt = { items: { name: string; amountMinor: number }[]; totalMinor: number | null; currency: string; store?: string };
export function ReceiptScanner({ onRead, onClose }: { onRead: (result: ScannedReceipt) => void; onClose: () => void }) {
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
    if (alive.current) { setPhoto(`data:${mime};base64,${base64}`); setReady(false); }
  }
  async function prepare(source: 'camera' | 'gallery') {
    if (working.current || (source === 'camera' && (!ready || !camera.current))) return;
    working.current = true; setBusy(true); setError('');
    try {
      if (source === 'camera') {
        const result = await camera.current!.takePictureAsync({ base64: true, quality: 0.5 });
        selectPhoto(result?.base64);
      } else {
        const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], base64: true, quality: 0.7, allowsMultipleSelection: false });
        if (!result.canceled) selectPhoto(result.assets[0]?.base64);
      }
    } catch (e) { if (alive.current) setError(e instanceof Error ? e.message : 'Could not open the photo. Try again.'); }
    finally { working.current = false; if (alive.current) setBusy(false); }
  }
  async function read() {
    if (working.current || !photo) return;
    working.current = true; setBusy(true); setError('');
    try {
      const result = await request<ScannedReceipt>('/receipts/scan', { method: 'POST', body: { image: photo }, timeoutMs: 55000 });
      if (alive.current) onRead(result);
    } catch (e) { if (alive.current) setError(e instanceof Error ? e.message : 'The receipt could not be read.'); }
    finally { working.current = false; if (alive.current) setBusy(false); }
  }
  const provider = capabilities.data?.provider === 'gemini' ? 'Google Gemini' : capabilities.data?.provider === 'openai' ? 'OpenAI' : 'the AI reading service';
  return <Modal visible animationType="slide" onRequestClose={() => { if (!working.current) onClose(); }}><Screen>
    <Text style={styles.brand}>Read a receipt</Text><Text style={styles.body}>Take a photo or choose one from your gallery. Keep the whole receipt visible.</Text>
    {photo ? <><Image source={{ uri: photo }} accessibilityLabel="Selected receipt photo" resizeMode="contain" style={{ height: 340, borderRadius: 22, backgroundColor: '#F4F5FC' }} /><Text style={styles.muted}>Check that the items and total are readable. Your photo is sent to {provider} only when you tap Read receipt. It is not attached to the saved expense.</Text></> : <>
      {!permission?.granted ? <View style={styles.card}><Text style={styles.body}>Allow the camera to take a photo, or choose an existing receipt below.</Text><Button title={permission?.canAskAgain === false ? 'Open camera settings' : 'Allow camera'} disabled={busy} onPress={() => {
        void (permission?.canAskAgain === false ? Linking.openSettings() : requestPermission()).catch(() => setError('Camera access failed. Choose a photo or enter items manually.'));
      }} /></View> : foreground ? <View style={{ height: 340, borderRadius: 22, overflow: 'hidden', backgroundColor: '#405AE6' }}><CameraView ref={camera} style={StyleSheet.absoluteFill} facing="back" onCameraReady={() => setReady(true)} onMountError={() => { setReady(false); setError('Your camera could not start. Choose a photo or enter items manually.'); }} /></View> : <Text style={styles.muted}>Return to Roomie to use the camera.</Text>}
      {permission?.granted ? <Button title="Take receipt photo" disabled={busy || !ready || !foreground} onPress={() => { void prepare('camera'); }} /> : null}
    </>}
    <Button title={photo ? 'Choose a different photo' : 'Choose from gallery'} secondary disabled={busy} onPress={() => { void prepare('gallery'); }} />
    {photo ? <><Button title={busy ? 'Reading items and prices…' : 'Read receipt'} loading={busy} disabled={!capabilities.data?.scanningEnabled} onPress={() => { void read(); }} /><Button title="Retake photo" secondary disabled={busy} onPress={() => { setPhoto(null); setReady(false); setError(''); }} /></> : null}
    {!capabilities.loading && !capabilities.data?.scanningEnabled ? <Text style={styles.notice}>AI reading is unavailable right now. You can still enter items manually and split the receipt.</Text> : null}
    {error || capabilities.error ? <Text style={styles.error} accessibilityRole="alert">{error || capabilities.error}</Text> : null}
    <Text style={styles.muted}>Review the detected items, prices and total before saving. You choose an equal split or let roommates select their own items.</Text>
    <Button title="Enter items manually" secondary disabled={busy} onPress={onClose} />
  </Screen></Modal>;
}
