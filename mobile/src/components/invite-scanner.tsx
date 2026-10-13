import { CameraView, useCameraPermissions } from 'expo-camera';
import { useEffect, useRef, useState } from 'react';
import { AppState, Linking, Modal, StyleSheet, Text, View } from 'react-native';
import { parseApartmentInvite } from '../lib/invitations';
import { parseRecoveryKey } from '../lib/recovery';
import { Button, Screen, styles } from './ui';

export function InviteScanner({ onCode, onClose, recovery = false }: { onCode: (code: string) => void; onClose: () => void; recovery?: boolean }) {
  const [permission, requestPermission, getPermission] = useCameraPermissions();
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const [error, setError] = useState('');
  const [cameraError, setCameraError] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const consumed = useRef(false);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      setForeground(state === 'active');
      if (state === 'active') {
        void getPermission().catch(() => setError('Could not check camera access. You can enter the invite code instead.'));
      }
    });
    return () => subscription.remove();
  }, [getPermission]);

  async function allowCamera() {
    setRequesting(true);
    setError('');
    try { await requestPermission(); }
    catch { setError('Could not access your camera. You can enter the invite code instead.'); }
    finally { setRequesting(false); }
  }

  function scanned(data: string) {
    if (consumed.current) return;
    const code = recovery ? parseRecoveryKey(data) : parseApartmentInvite(data);
    if (!code) {
      setError(recovery ? 'That is not a private Roomie recovery key. Scan your saved recovery QR code.' : 'That is not a Roomie apartment invitation. Scan your roommate’s QR code or enter the code instead.');
      return;
    }
    consumed.current = true;
    onCode(code);
  }

  return <Modal visible animationType="slide" onRequestClose={onClose}>
    <Screen>
      <Text style={styles.brand}>{recovery ? 'Scan recovery key' : 'Scan invitation'}</Text>
      <Text style={styles.body}>{recovery ? 'Scan the private recovery QR code you saved from your own profile.' : 'Ask your roommate to open the Apartment tab and show you their QR code.'}</Text>
      {!permission ? <Text style={styles.body}>Checking camera access…</Text> : !permission.granted ?
        <View style={styles.card}>
          <Text style={styles.title}>Camera access</Text>
          <Text style={styles.body}>Roomie uses your camera to read apartment QR codes. You can also enter the invite code by hand.</Text>
          {permission.status === 'denied' ? <Text style={styles.notice}>Camera access was not allowed. You can try allowing it again or enter the invite code instead.</Text> : null}
          {permission.canAskAgain ? <Button title="Allow camera" loading={requesting} onPress={() => { void allowCamera(); }} /> : <>
            <Text style={styles.body}>Camera access is disabled. Enable it in your device settings to scan.</Text>
            <Button title="Open settings" onPress={() => {
              void Linking.openSettings().catch(() => setError('Open your device settings to enable camera access, or enter the code instead.'));
            }} />
          </>}
        </View> : cameraError ? <Button title="Try camera again" onPress={() => { setCameraError(false); setError(''); }} /> :
          foreground ? <View style={s.preview}>
            <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={({ data }) => scanned(data)}
              onMountError={() => { setCameraError(true); setError('The camera could not start. Try again or enter the invite code instead.'); }} />
          </View> : <Text style={styles.body}>Return to Roomie to continue scanning.</Text>}
      {permission?.granted && !cameraError ? <Text style={styles.muted}>Hold the QR code steady inside the camera view.</Text> : null}
      {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
      <Button title="Enter code instead" secondary onPress={onClose} />
    </Screen>
  </Modal>;
}

const s = StyleSheet.create({
  preview: { height: 320, borderRadius: 18, overflow: 'hidden', backgroundColor: '#214C36' },
});
