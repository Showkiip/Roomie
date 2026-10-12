import { CameraView, useCameraPermissions } from 'expo-camera';
import { useEffect, useRef, useState } from 'react';
import { AppState, Linking, Modal, StyleSheet, Text, View } from 'react-native';
import { useSession } from '../context/session';
import { Button, Screen, styles } from './ui';

export type ScannedReceipt = { items: { name: string; amountMinor: number }[]; totalMinor: number | null; currency: string };
export function ReceiptScanner({ onRead, onClose }: { onRead: (result: ScannedReceipt) => void; onClose: () => void }) {
  const { request } = useSession();
  const camera = useRef<CameraView>(null);
  const alive = useRef(true);
  const capturing = useRef(false);
  const [permission, requestPermission] = useCameraPermissions();
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    alive.current = true;
    const sub = AppState.addEventListener('change', state => { setForeground(state === 'active'); if (state !== 'active') setReady(false); });
    return () => { alive.current = false; sub.remove(); };
  }, []);
  async function capture() {
    if (capturing.current || !ready || !camera.current) return;
    capturing.current = true; setBusy(true); setError('');
    try {
      const photo = await camera.current.takePictureAsync({ base64: true, quality: 0.5 });
      if (!photo?.base64) throw new Error('Could not take a photo. Try again.');
      const result = await request<ScannedReceipt>('/receipts/scan', { method: 'POST', body: { image: `data:image/jpeg;base64,${photo.base64}` }, timeoutMs: 55000 });
      if (alive.current) onRead(result);
    } catch (e) { if (alive.current) setError(e instanceof Error ? e.message : 'The photo could not be read.'); }
    finally { capturing.current = false; if (alive.current) setBusy(false); }
  }
  return <Modal visible animationType="slide" onRequestClose={onClose}><Screen>
    <Text style={styles.brand}>Scan a receipt</Text><Text style={styles.body}>Keep the whole receipt in view, with good lighting.</Text>
    <Text style={styles.muted}>Your photo is sent to OpenAI to read items and prices. Review the result before sharing it. People are never assigned automatically.</Text>
    {!permission?.granted ? <View style={styles.card}><Text style={styles.body}>Allow the camera to photograph your receipt.</Text><Button title={permission?.canAskAgain === false ? 'Open camera settings' : 'Allow camera'} onPress={() => {
      void (permission?.canAskAgain === false ? Linking.openSettings() : requestPermission()).catch(() => setError('Camera access failed. You can enter the items manually.'));
    }} /></View> : foreground ? <View style={{ height: 360, borderRadius: 22, overflow: 'hidden', backgroundColor: '#225648' }}><CameraView ref={camera} style={StyleSheet.absoluteFill} facing="back" onCameraReady={() => setReady(true)} onMountError={() => { setReady(false); setError('Your camera could not start. Enter the items manually instead.'); }} /></View> : <Text style={styles.muted}>Return to Roomie to use the camera.</Text>}
    {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
    {permission?.granted ? <Button title={busy ? 'Reading items and prices…' : 'Take photo & read receipt'} loading={busy} disabled={!ready || !foreground} onPress={() => { void capture(); }} /> : null}
    <Button title="Enter items manually" secondary onPress={onClose} />
  </Screen></Modal>;
}
